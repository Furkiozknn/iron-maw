import * as THREE from 'three';
import { noise, fbm, clamp, lerp, smooth, rng } from './core.js';

// Golden hour over the quarry. The same sky function lights fog, water and puddles, so reflections always agree with the sky.
export const SUN = new THREE.Vector3(.5, .4, -.8).normalize();
export const U = { uTime: { value: 0 }, uNoise: { value: null }, uRamp: { value: null }, uRoad: { value: null }, uSun: { value: SUN } };
export const SKY = /* glsl */`
const vec3 SUN = vec3(${SUN.x.toFixed(5)}, ${SUN.y.toFixed(5)}, ${SUN.z.toFixed(5)});
vec3 skyCol(vec3 d) { float y = max(d.y, 0.), s = max(dot(d, SUN), 0.), a = .5 + .5 * dot(normalize(d.xz + 1e-4), normalize(SUN.xz));
  vec3 hz = mix(vec3(.52, .23, .20), vec3(1.15, .50, .15), a * a), md = mix(vec3(.20, .27, .38), vec3(.72, .40, .21), a * a), zn = vec3(.02, .13, .25);
  vec3 c = mix(hz, md, smoothstep(0., .2, y)); c = mix(c, zn, smoothstep(.1, .62, y)); return c + vec3(1., .55, .2) * (pow(s, 7.) * .38 + pow(s, 48.) * .7); }
vec3 fogged(vec3 c, vec3 v) { float l = length(v); vec3 d = v / l; float f = 1. - exp(-pow(l * .0023, 1.5)); d.y = max(d.y, .02) * .5; return mix(c, skyCol(normalize(d)) * .74, f); }
vec4 fogAt(vec3 v) { float l = length(v); vec3 d = v / l; d.y = max(d.y, .02) * .5; return vec4(skyCol(normalize(d)) * .74, 1. - exp(-pow(l * .0023, 1.5))); }
`;
// Every built-in material uses the same fog.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec4 vFg;\n' + SKY + '\n#endif'; THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFg = fogAt(transpose(mat3(viewMatrix)) * mvPosition.xyz);\n#endif';
THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\nvarying vec4 vFg;\n#endif'; THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, vFg.rgb, vFg.a);\n#endif';

// ---- generated textures ----
const tileNoise = (x, y, f, o) => { let s = 0, a = .5, n = 0; for (let i = 0; i < o; i++) { const w = f, u = x * f, v = y * f, xi = Math.floor(u), yi = Math.floor(v), k = i * 17, g = (p, q) => hash(((p % w) + w) % w + k, ((q % w) + w) % w + k * 3), fx = u - xi, fy = v - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); s += a * lerp(lerp(g(xi, yi), g(xi + 1, yi), sx), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), sx), sy); n += a; a *= .5; f *= 2; } return s / n; };
const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function tex(n, fn, m = n) { const d = new Uint8Array(n * m * 4); for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) { const c = fn(x / n, y / m, x, y), i = (y * n + x) * 4; for (let k = 0; k < 4; k++) d[i + k] = clamp(c[k]) * 255; } const t = new THREE.DataTexture(d, n, m); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }
export function makeTextures(small) {
  const n = small ? 256 : 512;
  // R fine grain, G cracks, B large blotches, A streaks
  U.uNoise.value = tex(n, (x, y) => { const a = tileNoise(x, y, 16, 4), b = tileNoise(x + .37, y + .11, 6, 4), c = tileNoise(x, y, 3, 3); return [a, 1 - Math.pow(1 - Math.abs(b * 2 - 1), 7), c, tileNoise(x, y * .25, 32, 3) * .6 + a * .4]; });
  // R gravel albedo, G stone height, B tyre tread, A clods
  const st = rng(5), stones = []; for (let i = 0; i < 520; i++) stones.push([st(), st(), .004 + st() * st() * .019, .35 + st() * .65]); const S = new Float32Array(n * n); for (const [sx, sy, r, h] of stones) { const R = Math.ceil(r * n); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const q = 1 - (i * i + j * j) / (R * R + .01); if (q > 0) { const X = ((sx * n + i) % n + n) % n | 0, Y = ((sy * n + j) % n + n) % n | 0; S[Y * n + X] = Math.max(S[Y * n + X], Math.sqrt(q) * h); } } }
  U.uRoad.value = tex(n, (x, y, i, j) => { const s = S[j * n + i], g = tileNoise(x, y, 32, 3), t = (Math.sin((x * 24 + Math.abs(((y * 16) % 1) - .5) * 1.1) * Math.PI * 2) > -.1 ? 1 : 0) * (g > .4 ? 1 : .45); return [.3 + g * .35 + s * .35, s, t, tileNoise(x, y, 5, 4)]; });
  for (const t of [U.uRoad.value, U.uNoise.value]) t.anisotropy = small ? 2 : 8;
  // rock strata, bottom to top
  const C = [0x4e2a2a, 0x7d3a22, 0xa9522a, 0x8c4326, 0xc87a3c, 0xb9622f, 0x6d3128, 0xd29550, 0xa04c28, 0x3f7f74, 0x7a3a26, 0xc06a35, 0xdca25c, 0x8f4527, 0x5a2f2e, 0xb75c2d].map(c => new THREE.Color(c)); const r = rng(9), band = []; while (band.length < 256) { const c = C[(r() * C.length) | 0], w = c === C[9] ? 2 + r() * 3 : 3 + r() * 13, k = .82 + r() * .36; for (let i = 0; i < w; i++) band.push([Math.sqrt(c.r * k), Math.sqrt(c.g * k), Math.sqrt(c.b * k), 1]); }
  const ramp = tex(256, x => band[(x * 256) | 0], 1); ramp.generateMipmaps = false; ramp.minFilter = THREE.LinearFilter; U.uRamp.value = ramp;
}

export function makeSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 12), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }', fragmentShader: 'uniform sampler2D uNoise; uniform float uTime; varying vec3 vD;' + SKY + `
  void main(){ vec3 d = normalize(vD); vec3 c = skyCol(d); float s = max(dot(d, SUN), 0.); vec2 p = d.xz / (d.y + .16); vec4 a = texture2D(uNoise, p * .055 + uTime * .0006), b = texture2D(uNoise, p * vec2(.13, .19) - uTime * .0009);
  float cl = smoothstep(.43, .62, a.b * .72 + b.r * .33) * smoothstep(.015, .16, d.y); c = mix(c, mix(vec3(.42, .19, .20), vec3(1.7, .82, .33), clamp(s * .75 + (a.b - b.b) * 1.1 + .12, 0., 1.)), cl * .78);
  c += vec3(3.2, 2.0, .95) * smoothstep(.9988, .9994, s); gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }` })); m.frustumCulled = false; m.renderOrder = 5; return m;
}
export function makeEnv(renderer) { const s = new THREE.Scene(), sky = makeSky(); s.add(sky); const fl = new THREE.Mesh(new THREE.CircleGeometry(600, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7a4426, fog: false })); fl.position.y = -8; s.add(fl); const p = new THREE.PMREMGenerator(renderer), t = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; const r = p.fromScene(s, 0, .1, 1500); renderer.toneMapping = t; p.dispose(); return r.texture; }
