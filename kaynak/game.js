import * as THREE from 'three';
import { G, V, VEH, DIFF, R, clamp, damp, lerp, rnd, pick, save, writeSave, bkey } from './core.js';
import { L, DS, N, X, Y, Z, W, B, RX, RZ, TX, TZ, LINE, im, sm, at, yawAt, ground, project, inSec } from './track.js';
import { S, makeBody, freeBody, place, stepWorld, shove, setGhost, obstacle, moveObstacle, freeObstacle, pose, UPC } from './phys.js';
import { drive, gap } from './ai.js';
import { views, setWheel, wheels, dent, undent, resetPanels } from './cars.js';
import { GUN, W as WP, stepGun, stepShots, stepRope, drawRope, pickTarget, aimable, center, resetShots, muzzle } from './weapons.js';
import { part, sprite, dust, splash, smoke, flame, sparks, boom, skid, throwPart, clearFx, stepFx } from './fx.js';
import { dyn, lightAt, wetAt, scene } from './world.js';
import { sfx } from './audio.js';

export const REPAIR = 2, REPAIR_CD = 25, WRECK = 3, GHOST = 2.4;
const cb = {}; export const on = (n, f) => { cb[n] = f; }; const call = (n, ...a) => cb[n] && cb[n](...a);
const v1 = V(), v2 = V(), v3 = V();

// ---------- setting up ----------
function newCar(type, player) {
  const d = VEH[type], c = { type, player, name: d, hull: d.hull, max: d.hull, pace: 1, in: { steer: 0, brake: 0, throttle: 0, nitro: false, drift: false }, nitro: .45, heat: 0, hot: 0, cool: 0, over: false, over2: 0, dead: 0, ghost: 0, rep: 0, repCd: 0, slow: 0, burn: 0, lap: 0, prog: 0, fin: 0, rank: 8, kills: 0, wrecks: 0, view: views[type], gy: 0, gp: 0, gone: false, flash: 0 };
  makeBody(c); const v = c.view; v.root.visible = v.blob.visible = true; v.gun.visible = true; if (v.gm) v.gm.visible = true; resetPanels(v); undent(v); v.mat.userData.u.uWear.value = .1; v.saws && v.saws.forEach(s => { s.arm.visible = true; }); return c;
}
export function clearRace() { for (const c of G.cars) { freeBody(c); c.view.root.visible = c.view.blob.visible = false; for (let j = 0; j < c.wh.length; j++) setWheel(c.view, j, c.def, 0, 0, 0, true); } G.cars.length = 0; G.player = null; resetShots(); clearFx(); for (const r of rocks) { freeObstacle(r); r.mesh.visible = false; r.on = false; } for (const k of dyn.crushers) { freeObstacle(k); k.p.y = k.base + 7.6; k.mesh.position.copy(k.p); k.lamp.visible = false; k.st = 0; } fall.state = 0; for (const m of fall.marks) m.visible = false; }

export function startRace(tour) {
  clearRace(); G.mode = tour ? 'tour' : 'race'; G.phase = 'count'; G.count = 3.6; G.time = 0; G.done = 0; G.shake = 0; G.cam = G.cam || 0; G.hint = 0; G.first = false; G.leadDone = null; S.acc = 0;
  const rest = VEH.map((_, i) => i).filter(i => i !== save.car); for (let i = rest.length - 1; i > 0; i--) { const j = (R.f() * (i + 1)) | 0; [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const D = DIFF[save.diff], order = tour ? [save.car] : [...rest, save.car]; // the player starts last: seven targets ahead
  order.forEach((t, i) => { const c = newCar(t, t === save.car), s = L - 9 - (i >> 1) * 8.5 - (i & 1 ? 3.2 : 0); place(c, tour ? L - 12 : s, tour ? 0 : i & 1 ? 3.4 : -3.4); c.prog = c.s - L; c.grid = i; if (c.player) G.player = c; else { c.ai = { ...D, pace: D.pace * (1 + (rest.length - 1 - i) * .006 - .018), react: rnd(.3, .9), burst: 0, think: rnd(.3), bias: rnd(-.5, .5), grudge: 0 }; } G.cars.push(c); }); // front rows a touch quicker: the field spreads out
  for (const k of dyn.crushers) { k.st = 0; k.t = k.side > 0 ? 1.5 : 4.2; } sortRank(); call('start');
}

// ---------- damage ----------
WP.hurt = hurt; const near = (a, b) => a.distanceTo(b);
export function hurt(c, dmg, src, p, kind) {
  if (c.dead > 0 || c.ghost > 0 || G.phase === 'count' || c.gone) return; const D = DIFF[save.diff];
  if (src && src !== c) { if (c.player) dmg *= D.dmg * (kind === 'blast' && src.tgt !== c ? .45 : 1); else if (!src.player) dmg *= .34; } else if (c.player) dmg *= lerp(D.dmg, 1, .35); else dmg *= .5;
  if (c.fin) return; c.hull -= dmg; if (c.player && G.dl) { const k = kind + (src && src !== c ? '' : '*'); G.dl[k] = (G.dl[k] || 0) + dmg; } c.flash = Math.min(1, c.flash + dmg * .05); if (src && src !== c) { c.last = src; c.lastT = 6; src.nitro = Math.min(1, src.nitro + dmg * .0075); if (src.player) { G.hitT = .18; G.hitD = (G.hitD || 0) + dmg; call('hit', c, dmg, p, kind); } }
  if (c.player) { call('hurt', dmg, src, kind); if (dmg > 4) G.shake = Math.max(G.shake, clamp(dmg / 40, .15, .8)); }
  if (p) { v1.copy(p).sub(c.p); const lx = -v1.dot(c.Rt), ly = v1.dot(c.U), lz = v1.dot(c.F); c.dentA = (c.dentA || 0) + dmg; if (c.dentA > 7) { dent(c.view, clamp(lx, -c.def.h[0], c.def.h[0]), clamp(ly, -.2, .9), clamp(lz, -c.def.h[2], c.def.h[2]), clamp(c.dentA / 90, .05, .2)); c.dentA = 0; } if (ly < .45 && kind !== 'flame') for (const w of c.wh) if (w.hp > 0 && Math.hypot(w.x - lx, w.z - lz) < .75) { w.hp -= dmg / (c.max * .3); if (w.hp <= 0) { sfx('pop', c.p, 1); sparks(p.x, p.y, p.z, 6); if (c.player) call('msg', 'TYRE GONE', 'bad'); } } }
  const f = c.hull / c.max, P = c.view.pans; P.forEach((n, i) => { const lim = [.72, .55, .38][i % 3]; if (n.state === 0 && f < lim) n.state = 1; else if (n.state === 1 && f < lim - .16) loosePanel(c, n); });
  if (c.hull <= 0) wreck(c, src && src !== c ? src : c.lastT > 0 ? c.last : null);
}
function loosePanel(c, n) { if (n.state === 2) return; n.state = 2; const g = Y[c.i]; throwPart(n.m, c.v.x * .7 + rnd(-3, 3), rnd(5, 9), c.v.z * .7 + rnd(-3, 3), g); n.h.visible = false; sfx('hit', c.p, .6); }
export function wreck(c, src) {
  if (c.dead > 0) return; c.hull = 0; c.dead = WRECK; c.wrecks++; c.rope = null; c.burn = 0; c.rep = 0; boom(c.p.x, c.p.y + .4, c.p.z, 1.25, c.v.x * .4, c.v.z * .4); sfx('wreck', c.p, 1); shove(c, rnd(-1.5, 1.5) * c.m, 7.5 * c.m, rnd(-1.5, 1.5) * c.m, rnd(-3, 3) * c.I.y); c.stun = 2; const g = Y[c.i], v = c.view; for (const n of v.pans) loosePanel(c, n);
  c.wh.forEach((w, j) => { if (j % 2 === 0 || rnd() < .5) { w.lost = true; M.identity(); wheels.getMatrixAt(v.wb + j, M); const m = throwPart(wheels, c.v.x * .6 + rnd(-6, 6), rnd(6, 11), c.v.z * .6 + rnd(-6, 6), g + .3, 4); M.decompose(m.position, m.quaternion, m.scale); } }); if (v.gm) { throwPart(v.gm, c.v.x * .5 + rnd(-4, 4), rnd(8, 12), c.v.z * .5 + rnd(-4, 4), g, 4); v.gun.visible = false; }
  if (v.saws) v.saws.forEach(s => { s.arm.visible = false; }); if (src) { src.kills++; if (src.player) { src.nitro = Math.min(1, src.nitro + .35); } } call('wreck', c, src); if (G.player) G.shake = Math.max(G.shake, clamp(1.1 - near(c.p, G.player.p) / 45));
}
const M = new THREE.Matrix4();
// A spot is safe when no vehicle, rock or crusher is within reach.
export function findSafe(s, me) { for (let b = 0; b < 12; b++) for (const d of [LINE[im(Math.round((s - b * 5) / DS))] * .6, 0, 3.6, -3.6]) { const q = sm(s - b * 5), i = im(Math.round(q / DS)); if (Math.abs(d) > W[i] - 1.5) continue; let ok = true; for (const c of G.cars) if (c !== me && !c.gone && Math.abs(gap(c.s, q)) < 7.5 && Math.abs(c.d - d) < 3.1) ok = false; for (const r of rocks) if (r.on && Math.abs(gap(r.s, q)) < 7 && Math.abs(r.d - d) < 4) ok = false; for (const k of dyn.crushers) if (Math.abs(gap(k.s, q)) < 8) ok = false; if (ok) return [q, d]; } return [s, 0]; }
export function respawn(c, full, speed = 13) { const [s, d] = findSafe(c.s, c), old = c.prog, os = c.s; place(c, s, d, speed); c.prog = old + gap(s, os); c.dead = 0; c.ghost = GHOST; setGhost(c, true); c.stuck = 0; if (full) { c.hull = c.max * .8; undent(c.view, .35); c.heat = 0; c.over = false; c.repCd = Math.min(c.repCd, 6); resetPanels(c.view); c.view.gun.visible = true; if (c.view.saws) c.view.saws.forEach(q => { q.arm.visible = true; }); } for (const w of c.wh) { w.hp = 1; w.lost = false; w.mx = undefined; } if (c.player) { G.snap = true; call('respawn'); } }
export function repair(c) { if (c.rep > 0 || c.repCd > 0 || c.dead > 0 || c.hull > c.max * .96 || G.phase !== 'play') return false; c.rep = REPAIR; c.repCd = REPAIR_CD; if (c.player) sfx('repair', null, .8); return true; }
export function recover(c) { if (c.dead > 0 || c.ghost > 0 || G.phase !== 'play') return false; c.nitro = Math.max(0, c.nitro - .15); c.hull = Math.min(c.max, Math.max(c.hull, c.max * .4)); respawn(c, false, 9); return true; }

// ---------- contacts ----------
S.hit = (a, b, j, p) => {
  if (!b.body) { const dv = j / a.m; if (dv > .8) { hurt(a, (dv - .6) * 2.4, null, p, 'crash'); crash(a, p, dv); } return; }
  const da = j / a.m, dbb = j / b.m, m = Math.max(da, dbb); if (m < .5) return; for (const [c, o, dv] of [[a, b, da], [b, a, dbb]]) { v1.copy(p).sub(o.p); const ram = o.def.id === 'kostolom' && v1.dot(o.F) > o.def.h[2] * .72, own = c.def.id === 'kostolom' && v2.copy(p).sub(c.p).dot(c.F) > c.def.h[2] * .72; const d = Math.max(0, dv - .55) * 3.1 * (ram ? 2.6 : 1) * (own ? .3 : 1); if (d > .4) hurt(c, Math.min(d, ram ? 60 : 34), o, p, ram ? 'ram' : 'crash'); if (dv > 2.4) c.stun = Math.max(c.stun, clamp((dv - 2) * .07, 0, .45)); } crash(a, p, m);
};
function crash(c, p, dv) { if ((c.crT || 0) > G.t) return; c.crT = G.t + .1; sfx('hit', p, clamp(dv / 6, .15, 1)); sparks(p.x, p.y, p.z, clamp(dv * 2, 3, 16) | 0, 7, c.v.x * .4, 0, c.v.z * .4); if ((c.player) && dv > 1.5) G.shake = Math.max(G.shake, clamp(dv / 9, .1, .7)); }
S.wall = (c, vn, x, y, z) => { v3.set(x, y, z); if (vn > 5.5) { hurt(c, (vn - 5) * 1.7, null, v3, 'crash'); c.stun = Math.max(c.stun, clamp((vn - 6) * .03, 0, .3)); } if (vn > 3.4) crash(c, v3, vn * .7); };

// ---------- hazards ----------
const rocks = [], fall = { state: 0, t: 0, s: 1168, open: 0, marks: [] }; export const hazards = { rocks, fall };
export function initHazards() { for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(dyn.rock, dyn.mat); m.scale.setScalar(1.9); m.visible = false; scene.add(m); rocks.push({ mesh: m, r: 1.75, on: false, p: V(), s: 0, d: 0, w: 1.7 }); const k = new THREE.Mesh(new THREE.RingGeometry(1.5, 2.3, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff2408, transparent: true, opacity: .8, depthWrite: false, fog: false })); k.renderOrder = 4; k.visible = false; scene.add(k); fall.marks.push(k); } }
const CY = 7.2; // crusher cycle: raised, 2 s warning, slam, hold, lift
const crusherY = k => { const t = k.t % CY; return t < 5 ? 7.6 : t < 5.18 ? lerp(7.6, 1.75, ((t - 5) / .18) ** 2) : t < 6.1 ? 1.75 : lerp(1.75, 7.6, (t - 6.1) / 1.1); };
function stepHazards(dt) {
  if (G.mode === 'tour') return; for (const k of dyn.crushers) { const o = k.t % CY; k.t += dt; const t = k.t % CY; k.p.y = k.base + crusherY(k); k.mesh.position.copy(k.p); const w = t > 3 && t < 6; k.lamp.visible = w && (t * 5 % 1) < .6; if (o < 3 && t >= 3 || o < 4 && t >= 4) sfx('warn', k.p, 1.6);
    if (o < 5.16 && t >= 5.16) { sfx('slam', k.p, 1.8); for (let i = 0; i < 12; i++) dust(k.x + rnd(-3, 3), k.base + .4, k.z + rnd(-2, 2), rnd(-7, 7), rnd(-7, 7), 1.3, .4); if (G.player) G.shake = Math.max(G.shake, .8 * clamp(1 - near(k.p, G.player.p) / 45)); for (const c of G.cars) { if (c.gone || c.ghost > 0 || c.dead > 0) continue; const a = Math.abs(gap(c.s, k.s)), e = Math.abs(c.d - k.d); if (a < 1.5 + c.def.h[2] * .7 && e < 3.5 + c.def.h[0] * .5) { v1.copy(c.p); v1.y += .8; hurt(c, 62, null, v1, 'crush'); const q = -k.side, i = c.i; shove(c, RX[i] * q * c.m * 9, 0, RZ[i] * q * c.m * 9, rnd(-1, 1) * c.I.y * 2); c.stun = .6; } } }
    if (t > 5.3 && t < 6.2 && !k.rb) obstacle(k, 'kin'); if (k.rb) { moveObstacle(k); if (t > 6.6 || t < 5) freeObstacle(k); } }
  const F = fall; F.t -= dt; if (F.state === 0) { if (F.t <= 0 && G.phase === 'play') for (const c of G.cars) { const g = gap(F.s, c.s); if (g > 34 && g < 34 + Math.max(12, c.vF * 2) && (c.player || G.player && rnd() < .02 && Math.abs(gap(F.s, G.player.s) - 62) < 45)) { F.state = 1; F.t = 2; F.open = (R.f() * 3) | 0; let j = 0; for (let l = 0; l < 3; l++) { const last = l === F.open, r = rocks[l], d = (l - 1) * 5.1, s = F.s + (last ? 26 : j++ * 10), dd = last ? ((l + 1) % 3 - 1) * 5.1 : d; r.s = s; r.d = dd; at(s, dd, r.p); r.y = ground(r.p.x, r.p.z, im(Math.round(s / DS))); const m = F.marks[l]; m.visible = true; m.position.set(r.p.x, r.y + .12, r.p.z); } sfx('rumble', rocks[0].p, 2); sfx('warn', rocks[0].p, 2); if (G.player && Math.abs(gap(F.s, G.player.s)) < 90) call('msg', 'rocks', 'bad'); break; } } }
  else if (F.state === 1) { for (let l = 0; l < 3; l++) { const m = F.marks[l]; m.material.opacity = .45 + .45 * Math.sin(G.t * 16); m.scale.setScalar(lerp(1.25, .85, 1 - F.t / 2)); if (rnd() < .25) part(rocks[l].p.x + rnd(-2, 2), rocks[l].y + rnd(6, 14), rocks[l].p.z + rnd(-2, 2), 0, -4, 0, .9, .1, .1, .3, .14, .08, 1, { kind: 4, g: 16 }); } if (F.t <= 0) { F.state = 2; F.t = .62; for (const r of rocks) { r.on = true; r.mesh.visible = true; r.land = false; r.p.y = r.y + 24; r.sp = rnd(-2, 2); } } }
  else if (F.state === 2) { const u = clamp(1 - F.t / .62); for (const r of rocks) { r.p.y = r.y + 1.35 + 23 * (1 - u * u); r.mesh.position.copy(r.p); r.mesh.rotation.x += dt * 6; } if (F.t <= 0) { F.state = 3; F.t = 7.5; for (const m of F.marks) m.visible = false; for (const r of rocks) { r.p.y = r.y + 1.35; r.mesh.position.copy(r.p); sfx('slam', r.p, 1.2); for (let i = 0; i < 9; i++) dust(r.p.x, r.y + .3, r.p.z, rnd(-8, 8), rnd(-8, 8), 1.3, .45); for (const c of G.cars) if (!c.gone && !(c.ghost > 0) && !(c.dead > 0) && Math.hypot(c.p.x - r.p.x, c.p.z - r.p.z) < 1.5 + c.def.h[0]) { v1.copy(c.p); v1.y += .8; hurt(c, 48, null, v1, 'crush'); c.stun = .5; } obstacle(r, 'fix'); } if (G.player) G.shake = Math.max(G.shake, .7 * clamp(1 - near(rocks[0].p, G.player.p) / 60)); } }
  else if (F.t <= 0) { for (const r of rocks) { freeObstacle(r); r.on = false; r.mesh.visible = false; for (let i = 0; i < 6; i++) dust(r.p.x, r.p.y, r.p.z, rnd(-3, 3), rnd(-3, 3), 1.4, .4); } F.state = 0; F.t = 9; }
}
const avoid = []; export function hazardList(c) { avoid.length = 0; if (G.mode === 'tour') return avoid; for (const k of dyn.crushers) { const g = gap(k.s, c.s); if (g < -3 || g > 60) continue; const eta = g / Math.max(8, c.vF), t = (k.t + eta) % CY; if (t > 4.3 && t < 7.1) avoid.push({ s: k.s, d: k.d, w: 3.6 }); } if (fall.state) for (const r of rocks) avoid.push({ s: r.s, d: r.d, w: 1.9 }); return avoid; }

// ---------- rivals ----------
let tokens = 0; const front = V();
function think(c, dt) {
  const A = c.ai, P = G.player; A.think -= dt; A.grudge = Math.max(0, A.grudge - dt); drive(c, dt, { pace: A.pace, bias: A.bias, avoid: hazardList(c) }); const I = c.in; if (G.phase !== 'play') { if (G.phase === 'count') { I.throttle = 0; I.brake = 0; I.steer = 0; } c.fire = false; if (G.phase === 'count') return; }
  const lead = P ? clamp((P.prog - c.prog) / 140, -1, 1) : 0; c.pace = damp(c.pace, A.pace * (1 + lead * A.rub * (lead < 0 ? 1.5 : 1)), 1.5, dt); // gentle rubber band
  const straight = Math.abs(c.steer) < .25 && c.vF > 20; I.nitro = c.nitro > (I.nitro ? .04 : .55) && straight && !I.brake; if (c.hull < c.max * .42) repair(c);
  if (c.stuck > 1.6) { recover(c); c.stuck = 0; }
  if (A.think <= 0) { A.think = .14; const pf = P && aimable(c, P) && G.time > 5 ? P : null; let t = pickTarget(c, { prefer: pf, bonus: A.grudge > 0 ? 34 : 14 }); if (t === P && P) { const close = c.def.gun === 'saw' || c.def.gun === 'flame'; if (!pf || (!close && tokens >= 2 && !A.tok)) t = pickTarget({ ...c, def: c.def, p: c.p, F: c.F, Rt: c.Rt, U: c.U, s: c.s }, {}) === P ? null : t; } if (t !== c.tgt) { A.hold = 0; } c.tgt = t; }
  A.tok = c.tgt === P && P ? 1 : 0; const g = GUN[c.def.gun]; if (c.tgt) { A.hold = (A.hold || 0) + dt; A.burst -= dt; if (A.burst < -(c.tgt === P ? A.rest : A.react)) A.burst = rnd(.5, 1.3); c.fire = A.hold > A.react && A.burst > 0 && c.heat < .9; if (c.def.gun === 'harpoon') c.fire = A.hold > A.react && !c.rope; if (c.def.gun === 'saw') { c.fire = near(c.p, c.tgt.p) < 4.6; } if (c.def.gun === 'saw' && c.tgt === P) A.bias = clamp(P.d - c.d, -2, 2); } else c.fire = false;
}

// ---------- one fixed step ----------
export function sortRank() { const l = G.cars.slice().sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.prog - a.prog)); l.forEach((c, i) => { c.rank = i + 1; }); return l; }
let aiT = 0;
export function step(h, input) {
  G.t += h; const P = G.player; if (G.phase === 'count') { const o = Math.ceil(G.count); G.count -= h; const n = Math.ceil(G.count); if (n !== o && n > 0 && n <= 3) { sfx('count', null, .7); call('count', n); } if (G.count <= 0) { G.phase = 'play'; sfx('go', null, .8); call('count', 0); } } else G.time += h;
  if (P) { input(P, h); if (G.phase === 'count') { P.in.throttle = 0; P.in.brake = 0; P.in.steer *= .5; P.in.nitro = false; P.fire = false; } if (P.fin) { drive(P, h, { pace: .7 }); P.fire = P.in.nitro = false; } }
  tokens = 0; for (const c of G.cars) if (c.ai && c.ai.tok && c.fire) tokens++; aiT += h; if (aiT >= 1 / 60 - 1e-4) { for (const c of G.cars) if (c.ai && !c.gone) think(c, aiT); aiT = 0; }
  for (const c of G.cars) { const o = c.s; c._s = o; } stepWorld(h);
  for (const c of G.cars) {
    if (c.broken) { c.broken = false; c.s = c._s; c.p.set(X[c.i], Y[c.i] + 1, Z[c.i]); respawn(c, false); }
    c.prog += gap(c.s, c._s); c.lastT = Math.max(0, (c.lastT || 0) - h); c.slow = Math.max(0, c.slow - h); c.flash = Math.max(0, c.flash - h * 5); c.wet = wetAt(c.s, c.d) > .5;
    if (c.dead > 0) { c.dead -= h; if (c.dead <= 0) respawn(c, true, 21); }
    if (c.ghost > 0) { c.ghost -= h; if (c.ghost <= 0) { let clear = true; for (const k of G.cars) if (k !== c && !k.gone && near(k.p, c.p) < 4.4) clear = false; if (clear) { c.ghost = 0; setGhost(c, false); } else c.ghost = .12; } }
    if (c.rep > 0) { c.rep -= h; c.hull = Math.min(c.max, c.hull + c.max * .5 / REPAIR * h); if (c.rep <= 0) { for (const w of c.wh) w.hp = 1; undent(c.view, .4); if (c.player) { sfx('fixed', null, .8); call('msg', 'REPAIRED', 'good'); } } } c.repCd = Math.max(0, c.repCd - h);
    if (c.burn > 0) { c.burn -= h; hurt(c, 6 * h, c.burnBy, null, 'flame'); }
    const using = c.in.nitro && c.nitro > 0 && !(c.dead > 0) && c.vF > 3; if (using) { c.nitro = Math.max(0, c.nitro - .3 * h); if (!c.boost) { c.boost = true; if (c.player || near(c.p, G.player.p) < 30) sfx('nitro', c.p, c.player ? .8 : .5); } if (c.nitro <= 0) c.in.nitro = false; } else { c.boost = false; if (G.phase === 'play') c.nitro = Math.min(1, c.nitro + h * (.022 + (c.drift > .5 && Math.abs(c.vS) > 2 ? .2 : 0))); }
    if (G.phase !== 'count' && !(c.dead > 0) && Math.abs(c.vF) < 1.6 && !c.fin) c.stuck = (c.stuck || 0) + h; else c.stuck = 0; if (c.player && c.stuck > 5) recover(c);
    if (!c.fin && c.prog >= L && G.phase === 'play') { c.fin = G.time; if (c.player) finish(); else if (!G.leadDone) G.leadDone = c; }
    if (c.fin && !c.player && c.prog > L + 130) { c.gone = true; c.view.root.visible = c.view.blob.visible = false; for (let j = 0; j < c.wh.length; j++) setWheel(c.view, j, c.def, 0, 0, 0, true); place(c, L / 2 + c.type * 9, 0); setGhost(c, true); }
  }
  if (P && !P.fin) { const r = P.rank; sortRank(); if (G.phase === 'play' && G.time > 2.5 && P.rank < r) { call('pass', P.rank); const b = G.cars.find(c => c.rank === P.rank + 1); if (b && b.ai) b.ai.grudge = 4.5; } } else if (P) { G.after = (G.after || 0) + h; }
  stepHazards(h);
}
function finish() { const P = G.player; G.phase = 'done'; G.after = 0; for (const c of G.cars) c.fire = false; if (G.mode === 'race') { for (const c of G.cars) if (!c.fin) c.est = G.time + Math.max(.4, (L - c.prog) / Math.max(14, 25 * c.pace)); const l = G.cars.slice().sort((a, b) => (a.fin || a.est) - (b.fin || b.est)); l.forEach((c, i) => { c.rank = i + 1; }); G.table = l.map(c => ({ type: c.type, player: c.player, t: c.fin || c.est, kills: c.kills })); const k = bkey(P.type, save.diff), o = save.best[k]; G.newBest = !o || P.fin < o.t; G.newRank = !o || P.rank < o.r; save.best[k] = { t: Math.min(P.fin, o ? o.t : 1e9), r: Math.min(P.rank, o ? o.r : 9) }; save.seen = (save.seen || 0) + 1; writeSave(); } sfx(G.mode === 'tour' || P.rank <= 3 ? 'win' : 'lose', null, .8); call('finish'); }

// ---------- weapons run once per rendered frame slice ----------
export function stepArms(dt) { for (const c of G.cars) { if (c.gone) continue; stepGun(c, dt); stepRope(c, dt); } stepShots(dt); }

// ---------- drawing ----------
const lt = [1, 1, 0], pos = V(), qt = new THREE.Quaternion(); export function draw(dt, a) {
  for (const c of G.cars) {
    if (c.gone) continue; const v = c.view, d = c.def; pose(c, a, v.root.position, v.root.quaternion); c.kick = damp(c.kick || 0, 0, 14, dt); const blink = c.ghost > 0 && Math.sin(G.t * 34) > .6 && !(c.player && c.ghost < .3); v.root.visible = !blink; v.root.updateMatrixWorld(true);
    if (!v.saws) { v.gun.rotation.set(-c.gp, -c.gy, 0, 'YXZ'); v.gun.position.copy(v.pivot); if (c.def.gun !== 'harpoon') v.gun.position.addScaledVector(v1.set(-Math.sin(c.gy), 0, -Math.cos(c.gy)), c.kick * (d.gun === 'cannon' ? .4 : .08)); } else for (const s of v.saws) { const e = c.ext || 0; s.arm.rotation.z = s.s * lerp(.55, 0, e); s.arm.position.y = .58 + (1 - e) * .1; s.disc.rotation.y += dt * (4 + e * 34); } if (v.brl) v.brl.rotation.z = v.spin; if (v.fore) v.fore.rotation.x = damp(v.fore.rotation.x, Math.abs(c.gy) > 1.7 ? .32 : 0, 8, dt);
    v.pans.forEach((n, i) => { if (n.state === 1) { const f = clamp(Math.abs(c.vF) / 26), tgt = n.axis === 'x' ? -(.12 + f * .55 + Math.sin(G.t * 21 + i) * .13 * f) : (.1 + f * .35 + Math.sin(G.t * 17 + i) * .16 * f) * n.s; n.a = damp(n.a, tgt, 10, dt); if (n.axis === 'x') n.h.rotation.x = n.a; else n.h.rotation.z = n.a; } else if (n.state === 0 && n.a) { n.a = damp(n.a, 0, 8, dt); if (n.axis === 'x') n.h.rotation.x = n.a; else n.h.rotation.z = n.a; } });
    c.wh.forEach((w, j) => setWheel(v, j, d, .12 - .46 + clamp(w.c, 0, .5) - (w.hp <= 0 ? .12 : 0), w.st ? c.steer * .5 : 0, w.spin, w.lost || blink)); lightAt(c.i, c.d, lt); const u = v.mat.userData.u; u.uLit.value.x = damp(u.uLit.value.x, lt[0], 12, dt); u.uLit.value.y = damp(u.uLit.value.y, lt[1], 12, dt); u.uLit.value.z = damp(u.uLit.value.z, lt[2], 12, dt); u.uFlash.value = c.flash * .35; u.uWear.value = lerp(1.25, .1, clamp(c.hull / c.max)) + (c.dead > 0 ? .6 : 0);
    const gy = ground(v.root.position.x, v.root.position.z, c.i); v.sm.uniforms.uG.value.set(v.root.position.x, gy, v.root.position.z); const i = c.i; v.sm.uniforms.uN.value.set(-TX[i] * ((Y[im(i + 1)] - Y[im(i - 1)]) / (2 * DS)), 1, -TZ[i] * ((Y[im(i + 1)] - Y[im(i - 1)]) / (2 * DS))).normalize(); v.sm.uniforms.uA.value = .62 * u.uLit.value.x; v.blob.visible = !blink; v.blob.position.set(v.root.position.x, gy + .07, v.root.position.z); v.blob.quaternion.setFromUnitVectors(UPV, v.sm.uniforms.uN.value); qt.setFromAxisAngle(UPV, Math.atan2(c.F.x, c.F.z)); v.blob.quaternion.multiply(qt); drawRope(c); if (!(G.paused)) trail(c, dt);
  }
  wheels.material.userData.u.uLit.value.set(.8, .9, .15);
}
const UPV = V(0, 1, 0);
function trail(c, dt) {
  const v = c.view, sp = Math.abs(c.vF), near = !G.player || c.p.distanceToSquared(G.player.p) < 4900; if (!near) return; c.trT = (c.trT || 0) + dt; const slip = clamp(Math.abs(c.vS) / 7) * (c.onG > .3 ? 1 : 0), bridge = inSec(c.s, 'bridge');
  if (c.trT > .035) { c.trT = 0; if (sp > 6 && c.onG > .3 && !bridge) for (const w of c.wh) { if (w.st || !w.on) continue; v1.set(w.x, -.5, w.z); v.root.localToWorld(v1); if (c.wet) splash(v1.x, w.gy + .1, v1.z, c.v.x * .3, c.v.z * .3); else if (rnd() < .3 + slip) dust(v1.x, w.gy + .2, v1.z, c.v.x * .22, c.v.z * .22, .7 + slip * .7 + sp / 70, .13 + slip * .22 + (c.off ? .12 : 0)); }
    const f = c.hull / c.max; if (f < .5 && c.dead <= 0) smoke(v.root.position.x + c.F.x * .8, v.root.position.y + .9, v.root.position.z + c.F.z * .8, c.v.x * .55, 2.4, c.v.z * .55, .7, f < .25 ? .05 : .22, lerp(.5, .2, f * 2)); if ((f < .22 || c.burn > 0 || c.dead > 0) && rnd() < .7) flame(v.root.position.x + rnd(-.5, .5), v.root.position.y + .8, v.root.position.z + rnd(-.5, .5), c.v.x * .7, 2.6, c.v.z * .7, .9, .4);
    if (c.scrape > .1) { sparks(c.sx, c.sy, c.sz, 4, 4, c.v.x * .6, 0, c.v.z * .6); } if (c.rep > 0) { sparks(v.root.position.x + rnd(-1, 1), v.root.position.y + .9, v.root.position.z + rnd(-1, 1), 3, 4, c.v.x, 0, c.v.z); } }
  c.scrape = Math.max(0, (c.scrape || 0) - dt * 5); if (c.boost && c.view.root.visible) for (const s of [-1, 1]) { v1.set(s * c.def.h[0] * .5, .25, -c.def.h[2] - .1); v.root.localToWorld(v1); const l = rnd(1.5, 2.3); sprite(v1.x - c.F.x * l * .5, v1.y - c.F.y * l * .5, v1.z - c.F.z * l * .5, c.F.x, c.F.y, c.F.z, .95, l * 1.25, 5, 1.6, .2, .9, 5); sprite(v1.x - c.F.x * l * .24, v1.y - c.F.y * l * .24, v1.z - c.F.z * l * .24, c.F.x, c.F.y, c.F.z, .5, l * .62, 1.6, 3.4, 7, 1, 5); sprite(v1.x, v1.y, v1.z, 0, 0, 0, 1.5, 0, 1.6, 1, .8, .7, 2); if (rnd() < .4) part(v1.x, v1.y, v1.z, c.v.x * .7 + rnd(-2, 2), c.v.y * .8 + rnd(0, 2), c.v.z * .7 + rnd(-2, 2), .3, .07, .02, 6, 2.4, .5, 1, { add: 1, kind: 2 }); }
  if (c.onG > .3 && (slip > .25 || c.in.brake > .4 && sp > 8) && !bridge) for (const w of c.wh) { if (w.st || !w.on) { continue; } v1.set(w.x, -.5, w.z); v.root.localToWorld(v1); skid(w, v1.x, w.gy + .05, v1.z, c.Rt.x, c.Rt.z, .16 + slip * .34); } else for (const w of c.wh) w.mx = undefined;
}
