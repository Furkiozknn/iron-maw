import { clamp, lerp, smooth, noise } from './core.js';

// The circuit: a closed spline, resampled every DS metres. Index i, metres s = i * DS, lateral d (right is positive).
export const N = 780, L = 1560, DS = L / N;
export const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), TX = new Float32Array(N), TZ = new Float32Array(N), RX = new Float32Array(N), RZ = new Float32Array(N), SL = new Float32Array(N), K = new Float32Array(N), W = new Float32Array(N), B = new Float32Array(N), LINE = new Float32Array(N), VMAX = new Float32Array(N);
export const im = i => ((i % N) + N) % N;
export const sm = s => ((s % L) + L) % L;

// Plan view, x east and y north, driven counter-clockwise: the pit lake is always on the left. Third value is road height.
const P = [[-70, -128, 3], [0, -134, 3], [70, -132, 3], [135, -118, 3.2], [186, -78, 4.5], [186, -26, 7], [150, 12, 9.5], [160, 58, 11.5], [205, 92, 12.5], [196, 140, 13], [140, 156, 13.5], [80, 138, 14], [22, 112, 14], [-34, 108, 14], [-88, 128, 15.5], [-140, 150, 17], [-196, 128, 18.5], [-214, 74, 18], [-184, 30, 16], [-186, -18, 12.5], [-222, -58, 7.5], [-206, -108, 4], [-150, -128, 3]];

(function build() {
  const M = P.length, fine = [], cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < M; i++) { const a = P[(i + M - 1) % M], b = P[i], c = P[(i + 1) % M], d = P[(i + 2) % M]; for (let k = 0; k < 60; k++) { const t = k / 60; fine.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2], b[2], c[2], d[2], t)]); } }
  const F = fine.length; let len = 0; const acc = [0]; for (let i = 0; i < F; i++) { const a = fine[i], b = fine[(i + 1) % F]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); acc.push(len); }
  const k = L / len; let j = 0; for (let i = 0; i < N; i++) { const s = i * DS / k; while (acc[j + 1] < s) j++; const t = (s - acc[j]) / (acc[j + 1] - acc[j]), a = fine[j], b = fine[(j + 1) % F]; X[i] = lerp(a[0], b[0], t) * k; Z[i] = -lerp(a[1], b[1], t) * k; Y[i] = lerp(a[2], b[2], t); }
  for (let pass = 0; pass < 6; pass++) for (const A of [X, Z, Y]) { const c = A.slice(); for (let i = 0; i < N; i++) A[i] = (c[im(i - 2)] + c[im(i - 1)] + c[i] + c[im(i + 1)] + c[im(i + 2)]) / 5; }
  for (let i = 0; i < N; i++) { const a = im(i - 1), b = im(i + 1), dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz); TX[i] = dx / l; TZ[i] = dz / l; RX[i] = -TZ[i]; RZ[i] = TX[i]; SL[i] = (Y[b] - Y[a]) / l; }
  for (let i = 0; i < N; i++) { const a = im(i - 2), b = im(i + 2); K[i] = (TX[a] * TZ[b] - TZ[a] * TX[b]) / (4 * DS); } // positive bends right
})();

// Named stretches, metres along the lap (start line is s = 0, on the quarry floor straight).
export const SEC = { foundry: [150, 262], gantry: [330, 520], bridge: [742, 866], tunnel: [905, 1040], cliff: [1110, 1330] };
export const inSec = (s, n, pad = 0) => s > SEC[n][0] - pad && s < SEC[n][1] + pad;
for (let i = 0; i < N; i++) {
  const s = i * DS, br = smooth(-26, 0, Math.min(s - SEC.bridge[0], SEC.bridge[1] - s)), tu = smooth(-24, 0, Math.min(s - SEC.tunnel[0], SEC.tunnel[1] - s)), fo = smooth(-20, 0, Math.min(s - SEC.foundry[0], SEC.foundry[1] - s));
  W[i] = lerp(lerp(lerp(8.2, 5.6, br), 6.6, tu), 7.4, fo);
  B[i] = W[i] + lerp(lerp(lerp(2.4, .5, br), .9, tu), .9, fo); // barrier distance from the centre
}

// Racing line: relax lateral offsets towards the shortest-curvature path, then derive a speed for every metre.
(function line() {
  const o = new Float32Array(N); for (let it = 0; it < 900; it++) for (let q = 0; q < N; q++) { const i = q, a = im(i - 6), b = im(i + 6), lim = W[i] - 2.3; const mx = (X[a] + RX[a] * o[a] + X[b] + RX[b] * o[b]) / 2, mz = (Z[a] + RZ[a] * o[a] + Z[b] + RZ[b] * o[b]) / 2; const d = (mx - X[i]) * RX[i] + (mz - Z[i]) * RZ[i]; o[i] = clamp(lerp(o[i], d, .5), -lim, lim); }
  for (let i = 0; i < N; i++) LINE[i] = (o[im(i - 2)] + o[im(i - 1)] + o[i] + o[im(i + 1)] + o[im(i + 2)]) / 5;
  const px = i => X[i] + RX[i] * LINE[i], pz = i => Z[i] + RZ[i] * LINE[i];
  for (let i = 0; i < N; i++) { const a = im(i - 5), b = im(i + 5), x1 = px(i) - px(a), z1 = pz(i) - pz(a), x2 = px(b) - px(i), z2 = pz(b) - pz(i), l1 = Math.hypot(x1, z1), l2 = Math.hypot(x2, z2); const k = Math.abs((x1 * z2 - z1 * x2) / (l1 * l2)) / ((l1 + l2) / 2); VMAX[i] = Math.sqrt(1 / Math.max(k, 1e-4)); } // multiply by sqrt(grip)
})();

const near = { i: 0, s: 0, d: 0 };
// Nearest point on the centre line. hint: last known index, or -1 for a full search. The returned object is reused.
export function project(x, z, hint = -1, out = near) {
  let bi = 0, bd = 1e18; if (hint < 0) { for (let i = 0; i < N; i += 4) { const q = (x - X[i]) ** 2 + (z - Z[i]) ** 2; if (q < bd) { bd = q; bi = i; } } hint = bi; bd = 1e18; }
  for (let k = -5; k <= 5; k++) { const i = im(hint + k), q = (x - X[i]) ** 2 + (z - Z[i]) ** 2; if (q < bd) { bd = q; bi = i; } }
  const ds = (x - X[bi]) * TX[bi] + (z - Z[bi]) * TZ[bi]; out.i = bi; out.s = sm(bi * DS + ds); out.d = (x - X[bi]) * RX[bi] + (z - Z[bi]) * RZ[bi]; return out;
}
// Road surface: gravel swell, two wheel ruts, a soft lip at the shoulder.
export const bumps = (x, z, d, w) => (noise(x * .23, z * .23) - .5) * .16 + (noise(x * .9, z * .9) - .5) * .05 + smooth(w - .4, w + 2.2, Math.abs(d)) * .3;
export function ground(x, z, hint) {
  let i = hint, ds = (x - X[i]) * TX[i] + (z - Z[i]) * TZ[i]; const st = Math.round(ds / DS); if (st) { i = im(i + st); ds = (x - X[i]) * TX[i] + (z - Z[i]) * TZ[i]; }
  const d = (x - X[i]) * RX[i] + (z - Z[i]) * RZ[i], s = i * DS, flat = s > SEC.bridge[0] && s < SEC.bridge[1]; return Y[i] + SL[i] * ds + (flat ? .06 : bumps(x, z, d, W[i]));
}
export const at = (s, d, out) => { s = sm(s); const f = s / DS, i = Math.floor(f) % N, j = im(i + 1), t = f - Math.floor(f); out.x = lerp(X[i], X[j], t) + lerp(RX[i], RX[j], t) * d; out.y = lerp(Y[i], Y[j], t); out.z = lerp(Z[i], Z[j], t) + lerp(RZ[i], RZ[j], t) * d; return out; };
export const yawAt = s => { const i = Math.floor(sm(s) / DS) % N; return Math.atan2(TX[i], TZ[i]); }; // car models look along +Z
