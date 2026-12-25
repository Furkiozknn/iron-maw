import * as THREE from 'three';
import { G, V, VEH, DIFF, clamp, damp, lerp, rnd, wrapPi, save } from './core.js';
import { B, X, Y, Z, RX, RZ, im, DS, project, ground, SEC } from './track.js';
import { GRAV, UPC, shove } from './phys.js';
import { gap } from './ai.js';
import { part, sprite, sparks, smoke, flame, boom, cable, dust } from './fx.js';
import { sfx } from './audio.js';

// range in metres, arc: how far the mount turns (radians), rate per second, heat per shot (or per second when marked)
export const GUN = {
  mg: { range: 78, arc: .75, rate: 11, dmg: 2.7, heat: .052, spread: .012 },
  cannon: { range: 90, arc: .7, rate: .95, dmg: 30, heat: .34, speed: 125, splash: 2.6 },
  rocket: { range: 95, arc: .6, rate: 1.9, dmg: 19, heat: .23, speed: 58, splash: 4 },
  saw: { range: 5, arc: 3.2, dps: 52, heat: .2 },
  rotary: { range: 72, arc: 1.3, rate: 18, dmg: 2.15, heat: .036, spread: .02, spin: .45 },
  pulse: { range: 80, arc: .55, rate: 6.4, dmg: 5.2, heat: .083, speed: 140 },
  flame: { range: 15, arc: .6, dps: 44, heat: .27 },
  harpoon: { range: 48, arc: .8, rate: .55, dmg: 16, heat: .42, speed: 95 },
};
export const shots = []; export const W = { hurt: null };
const d1 = V(), d2 = V(), o1 = V(), t1 = V(), t2 = V(), t3 = V(), q = new THREE.Quaternion();
export const center = (c, out) => out.copy(c.p).addScaledVector(c.U, .3);

// Ray against a vehicle box; returns distance or -1.
export function rayCar(c, o, d, max, pad = .15) { const h = c.def.h; t1.copy(o).sub(c.p).addScaledVector(c.U, -UPC - .25); let a = 0, b = max; for (const [ax, e] of [[c.Rt, h[0] + pad], [c.U, h[1] + .35 + pad], [c.F, h[2] + pad]]) { const p = t1.dot(ax), v = d.dot(ax); if (Math.abs(v) < 1e-5) { if (Math.abs(p) > e) return -1; } else { let x = (-e - p) / v, y = (e - p) / v; if (x > y) [x, y] = [y, x]; a = Math.max(a, x); b = Math.min(b, y); if (a > b) return -1; } } return a; }
// First wall or ground hit along a ray, near the lap position of the shooter.
export function rayWorld(c, o, d, max) { for (let t = 3; t < max; t += 3) { const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t, p = project(x, z, im(c.i + Math.round(t / DS * d.dot(c.F)))); if (y < Y[p.i] - .1) return t; if (p.d > B[p.i] + .8 && !(p.s > SEC.bridge[0] && p.s < SEC.bridge[1])) return t; if (p.d < -B[p.i] - .8 && y < Y[p.i] + .8) return t; } return max; }

export function aimable(c, k) { return k !== c && !(k.dead > 0) && !(k.ghost > 0) && !k.gone; }
// Best target inside the arc. aim: optional world direction from the mouse.
export function pickTarget(c, o = {}) {
  const g = GUN[c.def.gun]; let best = null, bs = 1e9; for (const k of G.cars) { if (!aimable(c, k)) continue; t2.copy(k.p).sub(c.p); const l = t2.length(); if (l > g.range || Math.abs(gap(k.s, c.s)) > g.range * 1.25) continue; t2.divideScalar(l || 1); const f = t2.dot(c.F), a = Math.atan2(t2.dot(c.Rt), f); const rear = c.def.gun === 'harpoon' && Math.abs(Math.abs(a) - Math.PI) < .75; if (Math.abs(a) > g.arc && !rear) continue; let s = l * .6 + Math.abs(a) * 26 + (rear ? 60 : 0) - (o.prefer === k ? o.bonus || 18 : 0); if (o.dir) { const m = t2.dot(o.dir); if (m < .965) continue; s = (1 - m) * 900 + l * .1; } if (s < bs) { bs = s; best = k; } } return best;
}
export const muzzle = (c, i, out) => { const v = c.view, m = v.muz[i % v.muz.length]; return v.gun.localToWorld(out.copy(m)); };

// Turn the mount, handle heat and trigger. c.fire is the trigger, c.tgt the current target, c.aim an optional free direction.
export function stepGun(c, dt) {
  const g = GUN[c.def.gun], v = c.view, kind = c.def.gun; c.cool = Math.max(0, c.cool - dt); c.hot = Math.max(0, c.hot - dt); if (c.hot <= 0) c.heat = Math.max(0, c.heat - dt * (c.over ? .45 : .4)); if (c.over && c.heat < .25) c.over = false; if (c.dead > 0) { c.shoot = false; return; }
  let want = 0, pit = 0; const T = c.tgt; if (T) { center(T, d1); const lead = g.speed ? d1.distanceTo(c.p) / (g.speed + c.vF * .6) : 0; d1.addScaledVector(T.v, lead).addScaledVector(c.v, -lead * (g.speed ? .6 : 0)).sub(v.gun.getWorldPosition(o1)); } else if (c.aim) d1.copy(c.aim); else d1.copy(c.F);
  const f = d1.dot(c.F), r = d1.dot(c.Rt), u = d1.dot(c.U); want = Math.atan2(r, f); pit = Math.atan2(u, Math.hypot(f, r)); let back = false; if (kind === 'harpoon' && Math.abs(want) > 1.7) back = true; if (!back && kind !== 'saw') want = clamp(want, -g.arc, g.arc); c.gy = c.gy || 0; c.gp = c.gp || 0; const rate = kind === 'harpoon' ? 7 : 9; c.gy = wrapPi(c.gy + clamp(wrapPi(want - c.gy), -rate * dt, rate * dt)); c.gp = damp(c.gp, clamp(pit, -.25, .35), 10, dt); c.on = Math.abs(wrapPi(want - c.gy)) < .07;
  const can = c.fire && !c.over && !(c.rep > 0) && G.phase === 'play'; c.shoot = false;
  if (kind === 'saw') { c.ext = damp(c.ext || 0, can ? 1 : 0, 9, dt); if (can) { heat(c, g.heat * dt); c.shoot = true; for (const s of v.saws) { s.disc.getWorldPosition(d2); for (const k of G.cars) { if (!aimable(c, k)) continue; t1.copy(d2).sub(k.p); const h = k.def.h, a = clamp(t1.dot(k.Rt), -h[0], h[0]), b = clamp(t1.dot(k.F), -h[2], h[2]), y = t1.dot(k.U); t2.copy(k.p).addScaledVector(k.Rt, a).addScaledVector(k.F, b).addScaledVector(k.U, clamp(y, -.4, 1.4)); if (t2.distanceTo(d2) < .92) { W.hurt(k, g.dps * dt, c, t2, 'saw'); if (rnd() < .6) sparks(t2.x, t2.y, t2.z, 3, 8, c.v.x * .6, 0, c.v.z * .6); if ((c.sawT = (c.sawT || 0) - dt) <= 0) { sfx('cut', t2, .8); c.sawT = .16; } } } } } return; }
  if (kind === 'flame') { if (can) { heat(c, g.heat * dt); c.shoot = true; c.flT = (c.flT || 0) + dt; for (let i = 0; i < 2; i++) { muzzle(c, i, o1); dir(c, d2, .09); if (c.flT > .022) flame(o1.x, o1.y, o1.z, c.v.x + d2.x * 25, c.v.y + d2.y * 25 + 1, c.v.z + d2.z * 25, 1.5, .5); } if (c.flT > .022) c.flT = 0; dir(c, d2, 0); for (const k of G.cars) { if (!aimable(c, k)) continue; t2.copy(k.p).sub(c.p); const l = t2.length(); if (l < g.range + 2 && t2.dot(d2) / l > .9) { W.hurt(k, g.dps * dt * lerp(1, .5, l / g.range), c, center(k, t3), 'flame'); k.burn = 1.6; k.burnBy = c; } } } return; }
  if (kind === 'rotary') { c.spin = damp(c.spin || 0, can ? 1 : 0, can ? 6 : 2, dt); v.spin += c.spin * dt * 34; if (c.spin < .75) return; }
  if (!can || c.cool > 0 || !(c.on || !T)) return; c.cool = 1 / g.rate; c.shoot = true; c.mz = (c.mz || 0) + 1; heat(c, g.heat); muzzle(c, c.mz, o1);
  if (kind === 'mg' || kind === 'rotary') { dir(c, d2, g.spread * (c.ai ? 1.6 + (1 - c.ai.aim) * 4 : 1)); let m = rayWorld(c, o1, d2, g.range + 12), hit = null; for (const k of G.cars) { if (!aimable(c, k)) continue; const t = rayCar(k, o1, d2, m, .28); if (t >= 0 && t < m) { m = t; hit = k; } } t3.copy(o1).addScaledVector(d2, m); if (hit) { W.hurt(hit, g.dmg, c, t3, 'bullet'); if (c.mz % 2) sparks(t3.x, t3.y, t3.z, 3, 6); } else if (c.mz % 3 === 0) { dust(t3.x, t3.y, t3.z, 0, 0, .4, .4); sparks(t3.x, t3.y, t3.z, 1, 5); } c.kick = 1; tracers.push({ x: o1.x, y: o1.y, z: o1.z, dx: d2.x, dy: d2.y, dz: d2.z, t: 0, m }); flash(o1, d2, kind === 'rotary' ? 1.1 : .9); sfx(kind, o1, c === G.player ? .8 : .5); return; }
  dir(c, d2, c.ai ? (1 - c.ai.aim) * .05 : .003); const s = { kind, c, p: o1.clone(), v: d2.clone().multiplyScalar(g.speed).addScaledVector(c.v, .6), t: 1.6, g, tgt: T, sm: 0 }; if (kind === 'harpoon') { if (c.rope) return; s.t = .62; s.back = back; } shots.push(s); c.kick = 1; flash(o1, d2, kind === 'pulse' ? .8 : 1.7, kind === 'pulse'); sfx(kind, o1, c === G.player ? 1 : .6); if (kind === 'cannon') { shove(c, -d2.x * c.m * 1.6, 0, -d2.z * c.m * 1.6); for (let i = 0; i < 4; i++) smoke(o1.x, o1.y, o1.z, c.v.x * .8 + d2.x * 5 + rnd(-1, 1), rnd(0, 2), c.v.z * .8 + d2.z * 5 + rnd(-1, 1), .8, .3, .3); if (c === G.player) G.shake = Math.max(G.shake, .35); }
}
const heat = (c, h) => { c.heat += h * (c === G.player ? 1 : 1.15); c.hot = .28; if (c.heat >= 1) { c.heat = 1; c.over = true; if (c === G.player) sfx('over', null, .7); } };
function dir(c, out, sp) { const a = c.gy, p = c.gp + sp * rnd(-1, 1) * .6, y = a + sp * rnd(-1, 1), k = Math.cos(p); return out.set(0, 0, 0).addScaledVector(c.F, Math.cos(y) * k).addScaledVector(c.Rt, Math.sin(y) * k).addScaledVector(c.U, Math.sin(p)).normalize(); }
const flash = (o, d, s, cy) => { sprite(o.x + d.x * .3, o.y + d.y * .3, o.z + d.z * .3, d.x, d.y, d.z, .5 * s, .8 * s, cy ? .5 : 6, cy ? 5 : 3.4, cy ? 5 : 1, 1, 2); part(o.x, o.y, o.z, 0, 0, 0, .06, 1.1 * s, .6 * s, cy ? .3 : 4, cy ? 3 : 2.2, cy ? 3 : .7, .8, { add: 1, kind: 2 }); };
const tracers = [];

export function stepShots(dt) {
  for (let i = tracers.length - 1; i >= 0; i--) { const t = tracers[i]; const a = t.t * 260; t.t += dt; if (a > t.m) { tracers.splice(i, 1); continue; } const m = Math.min(a + 2, t.m); sprite(t.x + t.dx * m, t.y + t.dy * m, t.z + t.dz * m, t.dx, t.dy, t.dz, .09, 3.4, 5, 3.2, 1, .9, 1); }
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i], g = s.g; s.t -= dt; const sp = s.v.length(); if (s.kind === 'rocket') { if (s.tgt && aimable(s.c, s.tgt)) { center(s.tgt, d1).sub(s.p).normalize(); s.v.normalize().lerp(d1, Math.min(1, 3.4 * dt)).normalize().multiplyScalar(Math.min(88, sp + 46 * dt)); } else s.v.multiplyScalar(1 + .5 * dt); } if (s.kind === 'cannon') s.v.y -= 5 * dt;
    d2.copy(s.v).normalize(); const l = s.v.length() * dt; let hit = null, m = l; for (const k of G.cars) { if (!aimable(s.c, k)) continue; const t = rayCar(k, s.p, d2, l + .4, s.kind === 'harpoon' ? .45 : .3); if (t >= 0 && t <= m + .4) { m = t; hit = k; } } const pr = project(s.p.x, s.p.z, s.i === undefined ? s.c.i : s.i); s.i = pr.i; let wall = s.p.y < Y[pr.i] + .05 || Math.abs(pr.d) > B[pr.i] + 1 && (pr.d > 0 || s.p.y < Y[pr.i] + 1); if (s.kind === 'harpoon' && wall) s.t = 0;
    s.p.addScaledVector(d2, m);
    if (hit) { if (s.kind === 'harpoon') { W.hurt(hit, g.dmg, s.c, s.p, 'harpoon'); s.c.rope = { k: hit, t: 2.3, back: s.back }; sfx('latch', s.p, 1); } else if (g.splash) blast(s, hit); else { W.hurt(hit, g.dmg, s.c, s.p, 'pulse'); hit.slow = .35; part(s.p.x, s.p.y, s.p.z, 0, 0, 0, .2, .5, 2.4, .3, 2.4, 2.4, .8, { add: 1, kind: 3 }); } shots.splice(i, 1); continue; }
    if (wall || s.t <= 0) { if (g.splash) blast(s, null); else if (s.kind === 'pulse') sparks(s.p.x, s.p.y, s.p.z, 3, 6); if (s.kind === 'harpoon') s.c.cool = Math.min(s.c.cool, .5); shots.splice(i, 1); continue; }
    if (s.kind === 'cannon') sprite(s.p.x, s.p.y, s.p.z, d2.x, d2.y, d2.z, .3, 1.8, 6, 3, .8, 1, 2); else if (s.kind === 'pulse') sprite(s.p.x, s.p.y, s.p.z, d2.x, d2.y, d2.z, .34, 1.5, .3, 4.5, 4.2, 1, 2); else if (s.kind === 'rocket') { sprite(s.p.x, s.p.y, s.p.z, d2.x, d2.y, d2.z, .2, .9, .1, .08, .06, 1, 1, false); sprite(s.p.x - d2.x * .7, s.p.y - d2.y * .7, s.p.z - d2.z * .7, d2.x, d2.y, d2.z, .5, 1, 6, 2.6, .5, 1, 2); s.sm += dt; if (s.sm > .03) { s.sm = 0; smoke(s.p.x - d2.x, s.p.y - d2.y, s.p.z - d2.z, rnd(-.5, .5), rnd(.2, .8), rnd(-.5, .5), .42, .5, .32); } }
  }
}
function blast(s, direct) { const g = s.g, p = s.p; boom(p.x, p.y, p.z, s.kind === 'cannon' ? .55 : .7); sfx('boom', p, .7); for (const k of G.cars) { if (k !== direct && !aimable(s.c, k)) continue; t2.copy(k.p).sub(p); const l = t2.length(), r = g.splash + k.def.h[2] * .5; if (k !== direct && l > r) continue; const f = k === direct ? 1 : (1 - l / r) * .6; W.hurt(k, g.dmg * f, s.c, p, 'blast'); t2.y = 0; t2.normalize(); shove(k, t2.x * k.m * 3.4 * f, k.m * 2.6 * f, t2.z * k.m * 3.4 * f, rnd(-1, 1) * k.I.y * .9 * f); k.stun = Math.max(k.stun, .28 * f); } if (G.player) G.shake = Math.max(G.shake, .7 * clamp(1 - G.player.p.distanceTo(p) / 34)); }

// Harpoon cable: a one-sided spring acting on both vehicles.
export function stepRope(c, dt) {
  const r = c.rope, v = c.view; if (!r) return; r.t -= dt; const k = r.k; if (r.t <= 0 || !aimable(c, k) || c.dead > 0) { c.rope = null; cable.m.visible = false; c.cool = Math.max(c.cool, .7); return; }
  d1.copy(k.p).sub(c.p); const l = d1.length(); if (l > 62) { r.t = 0; return; } d1.divideScalar(l || 1); if (l > 7) { const F = clamp((l - 6) * 1.1, 2, 13) * dt, me = c.m, mk = k.m, tot = me + mk; shove(k, -d1.x * F * mk * (me / tot) * 2.1, 0, -d1.z * F * mk * (me / tot) * 2.1, (d1.dot(k.Rt) > 0 ? 1 : -1) * k.I.y * .25 * dt); shove(c, d1.x * F * me * (mk / tot) * 1.7, 0, d1.z * F * me * (mk / tot) * 1.7); k.slow = Math.max(k.slow || 0, .1); }
}
export function drawRope(c) { const r = c.rope, v = c.view; if (!v.hook) return; const fly = shots.find(s => s.kind === 'harpoon' && s.c === c); v.hook.visible = !r && !fly; const m = cable.m; if (!r && !fly) { if (c.def.gun === 'harpoon') m.visible = false; return; } v.fore.localToWorld(o1.set(0, .3, 2.5)); if (r) { t3.copy(r.k.view.root.position); t3.y += .5; } else t3.copy(fly.p); m.visible = true; m.position.copy(o1).add(t3).multiplyScalar(.5); m.scale.set(1, 1, o1.distanceTo(t3)); m.lookAt(t3); if (fly) sprite(t3.x, t3.y, t3.z, fly.v.x, fly.v.y, fly.v.z, .22, .7, 1.2, 1, .7, 1, 1, false); }
export const resetShots = () => { shots.length = tracers.length = 0; };
