import RAPIER from 'rapier';
import { inflateSync } from 'fflate';
import { clamp, damp, lerp, V, VEH, G } from './core.js';
import { N, DS, X, Z, TX, TZ, RX, RZ, SL, W, B, im, at, ground, project, yawAt } from './track.js';

// Rapier integrates the bodies and solves contacts between vehicles, rocks and crushers.
// Suspension, tyres and the track-side barriers are forces computed here at a fixed step.
export const GRAV = 17, REST = .46, HARD = .12, SAG = .19, UPC = .16; // stronger than real gravity keeps jumps short and readable
export const S = { h: 1 / 120, world: null, events: null, acc: 0, a: 0, hit: null, wall: null };
globalThis.__wasm = z => { const s = atob(z), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return inflateSync(b, { out: new Uint8Array(3400000) }).slice().buffer; };

export async function initPhysics() {
  const warn = console.warn; console.warn = () => {}; try { await RAPIER.init(); } finally { console.warn = warn; }
  S.world = new RAPIER.World({ x: 0, y: -GRAV, z: 0 }); S.world.timestep = S.h; S.events = new RAPIER.EventQueue(true);
}
export function setRate(low) { G.low = low; S.h = low ? 1 / 60 : 1 / 120; if (S.world) S.world.timestep = S.h; }

const byCol = new Map(); // collider handle -> car or static obstacle
const CARS = 0x0001ffff, GHOST = 0x00020004;

export function makeBody(c) {
  const d = VEH[c.type], m = d.mass, [hx, hy, hz] = d.h; c.m = m; c.def = d; c.I = { x: m * (hy * hy + hz * hz) / 3 * 1.1, y: m * (hx * hx + hz * hz) / 3, z: m * (hx * hx + hy * hy) / 3 * 1.7 };
  c.body = S.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true).setAdditionalMassProperties(m, { x: 0, y: 0, z: 0 }, c.I, { x: 0, y: 0, z: 0, w: 1 }));
  c.col = S.world.createCollider(RAPIER.ColliderDesc.roundCuboid(hx - .12, hy - .12, hz - .12, .12).setTranslation(0, UPC, 0).setDensity(0).setFriction(.25).setRestitution(.18).setCollisionGroups(CARS).setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(m * .5 / S.h * .5), c.body);
  byCol.set(c.col.handle, c);
  Object.assign(c, { p: V(), pp: V(), q: { x: 0, y: 0, z: 0, w: 1 }, pq: { x: 0, y: 0, z: 0, w: 1 }, v: V(), w: V(), F: V(0, 0, 1), Rt: V(-1, 0, 0), U: V(0, 1, 0), wh: d.wheels.map(w => ({ x: w[0], z: w[1], r: w[2], st: w[3], c: 0, load: 0, on: false, spin: 0, hp: 1, wy: 0 })), i: 0, s: 0, d: 0, vF: 0, vS: 0, steer: 0, yaw: 0, stun: 0, drift: 0, onG: 1, air: 0, ghost: 0 });
}
export function freeBody(c) { byCol.delete(c.col.handle); S.world.removeRigidBody(c.body); }
export function setGhost(c, on) { c.col.setCollisionGroups(on ? GHOST : CARS); }

export function place(c, s, d, speed = 0) {
  const o = at(s, d, {}), y = yawAt(s), q = { x: 0, y: Math.sin(y / 2), z: 0, w: Math.cos(y / 2) }; const pr = project(o.x, o.z); o.y = ground(o.x, o.z, pr.i) + d_ride(c) + .1;
  c.body.setTranslation(o, true); c.body.setRotation(q, true); c.body.setLinvel({ x: Math.sin(y) * speed, y: 0, z: Math.cos(y) * speed }, true); c.body.setAngvel({ x: 0, y: 0, z: 0 }, true); c.p.copy(o); c.pp.copy(o); Object.assign(c.q, q); Object.assign(c.pq, q); c.i = pr.i; c.s = pr.s; c.d = pr.d; c.steer = c.stun = c.drift = 0; c.v.set(Math.sin(y) * speed, 0, Math.cos(y) * speed); for (const w of c.wh) w.c = SAG; axes(c);
}
export const d_ride = c => REST - SAG + c.def.wheels[0][2] - HARD;

function axes(c) { const { x, y, z, w } = c.q; c.F.set(2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)); c.U.set(2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)); c.Rt.set(-(1 - 2 * (y * y + z * z)), -2 * (x * y + w * z), -2 * (x * z - w * y)); }

const J = V(), T = V(), P = V(), r = V(), n = V(), f = V(), side = V(), t1 = V(), t2 = V(), pr = { i: 0, s: 0, d: 0 };
const push = (jx, jy, jz, rx, ry, rz) => { J.x += jx; J.y += jy; J.z += jz; T.x += ry * jz - rz * jy; T.y += rz * jx - rx * jz; T.z += rx * jy - ry * jx; };

// inputs on the car: c.in = { steer -1..1 (right positive), brake 0..1, nitro bool, drift bool, throttle 0..1 }
function stepCar(c, h) {
  const b = c.body, d = c.def, I = c.in; c.pp.copy(c.p); c.pq.x = c.q.x; c.pq.y = c.q.y; c.pq.z = c.q.z; c.pq.w = c.q.w; b.translation(c.p); b.rotation(c.q); b.linvel(c.v); b.angvel(c.w); axes(c);
  if (!isFinite(c.p.x + c.p.y + c.p.z)) { c.broken = true; return; }
  project(c.p.x, c.p.z, c.i, pr); c.i = pr.i; c.s = pr.s; c.d = pr.d; J.set(0, 0, 0); T.set(0, 0, 0); const m = c.m, i = c.i, nW = c.wh.length;
  n.set(-SL[i] * TX[i], 1, -SL[i] * TZ[i]).normalize(); const up = c.U.dot(n);
  // suspension: every wheel reads the ground under itself
  let on = 0, tyre = 0; const k = m * GRAV / (nW * SAG), cd = 1.05 * Math.sqrt(k * m / nW), hpY = HARD - UPC * 0;
  for (const w of c.wh) {
    r.set(-c.Rt.x * w.x + c.U.x * hpY + c.F.x * w.z, -c.Rt.y * w.x + c.U.y * hpY + c.F.y * w.z, -c.Rt.z * w.x + c.U.z * hpY + c.F.z * w.z); P.copy(c.p).add(r);
    const gy = w.gy = ground(P.x, P.z, i); let cmp = up > .25 ? REST - (P.y - gy - w.r) : 0; cmp = clamp(cmp, 0, REST + .2); const vel = (cmp - w.c) / h; w.c = cmp; w.on = cmp > 0;
    if (w.on) { let F = k * cmp + cd * clamp(vel, -6, 6); if (cmp > REST - .06) F += k * 6 * (cmp - REST + .06); F = clamp(F, 0, m * GRAV * 2.2); w.load = F; on += 1; tyre += w.hp > 0 ? 1 : .55; push(n.x * F * h, n.y * F * h, n.z * F * h, r.x, r.y, r.z); } else w.load = 0;
  }
  c.onG = on / nW; tyre = on ? tyre / on : 1; c.tyre = tyre; c.air = on ? 0 : c.air + h;
  // directions in the ground plane
  f.copy(c.F).addScaledVector(n, -c.F.dot(n)); if (f.lengthSq() < .01) f.set(TX[i], 0, TZ[i]); f.normalize(); side.crossVectors(f, n); // right-hand side
  const vF = c.vF = c.v.dot(f), vS = c.vS = c.v.dot(side), sp = Math.abs(vF), off = Math.abs(c.d) > W[i]; c.off = off; c.stun = Math.max(0, c.stun - h);
  const ctl = c.dead > 0 ? 0 : 1, health = lerp(.88, 1, clamp(c.hull / c.max * 2)); const rate = Math.abs(I.steer) > Math.abs(c.steer) || I.steer * c.steer < 0 ? 7 : 10; c.steer += clamp(I.steer * ctl - c.steer, -rate * h, rate * h);
  // drift: handbrake, or full lock held at speed
  c.lock = Math.abs(I.steer) > .93 && sp > 21 ? (c.lock || 0) + h : 0; const wantD = ctl && c.onG > .4 && sp > 13 && (I.drift || c.lock > .28) && Math.abs(c.steer) > .3; c.drift = damp(c.drift, wantD ? 1 : 0, wantD ? 9 : 4.5, h);
  const grip = d.grip * tyre * (off ? .82 : 1) * (c.wet ? .9 : 1), lat = grip * lerp(1, .5, c.drift) * (1 - .6 * clamp(c.stun * 2)) * c.onG;
  if (c.onG > 0) {
    let a = 0; const top = d.top * health * c.pace * (I.nitro && c.nitro > 0 ? 1.26 : 1) * (tyre < 1 ? .94 : 1), acc = d.acc * (I.nitro && c.nitro > 0 ? 1.75 : 1) * health;
    if (ctl) { if (I.brake > .05) a = vF > .6 ? -24 * I.brake : vF > -9 ? -8 * I.brake : 0; else if (vF < top) a = acc * I.throttle * (1 - Math.pow(clamp(vF / top), 2.2) * .92) * (c.slow > 0 ? .45 : 1); else a = -Math.min(7, (vF - top) * 1.6); } else a = -clamp(vF, -1, 1) * 6;
    if (off && sp > 17) a -= 5 * Math.sign(vF); a -= Math.abs(vS) * .22 * c.drift * Math.sign(vF); a *= c.onG;
    const ds = clamp(-vS, -lat * h, lat * h), hc = .3; push((f.x * a * h + side.x * ds) * m, (f.y * a * h + side.y * ds) * m, (f.z * a * h + side.z * ds) * m, -n.x * hc, -n.y * hc, -n.z * hc);
    const ym = Math.min(.95 * d.grip * tyre / Math.max(sp, 4.5), 2.3) * clamp(sp / 5) * (1 + .5 * c.drift), wt = -c.steer * ym * (vF < -.5 ? -1 : 1), wy = c.w.dot(n), ty = c.I.y * (wt - wy) * Math.min(1, 10 * h) * c.onG * (1 - clamp(c.stun * 1.6) * .85); T.x += n.x * ty; T.y += n.y * ty; T.z += n.z * ty;
  }
  // keep the body the right way up: gentle in the air, firm when badly tilted
  if (!(c.dead > 0)) { const tilt = up < .82 || !on ? 1 : .15, kk = (up < .82 ? 22 : 7) * tilt, cc = (up < .82 ? 5 : 2.2) * tilt; t1.crossVectors(c.U, n); if (up < -.6 && t1.lengthSq() < .1) t1.copy(c.F); t2.copy(c.w).addScaledVector(n, -c.w.dot(n)); const Im = (c.I.x + c.I.z) * .5; T.x += Im * h * (t1.x * kk - t2.x * cc); T.y += Im * h * (t1.y * kk - t2.y * cc); T.z += Im * h * (t1.z * kk - t2.z * cc); }
  // body corners against the ground (after a roll-over) and against the barriers
  const [hx, hy, hz] = d.h; let rub = 0, wallJ = 0, wx = 0, wy = 0, wz = 0;
  for (let q = 0; q < 8; q++) {
    const lx = q & 1 ? hx : -hx, lz = q & 2 ? hz : -hz, top = q & 4; if (top && up > .6) break; const ly = UPC + (top ? hy : -hy * .6); r.set(-c.Rt.x * lx + c.U.x * ly + c.F.x * lz, -c.Rt.y * lx + c.U.y * ly + c.F.y * lz, -c.Rt.z * lx + c.U.z * ly + c.F.z * lz); P.copy(c.p).add(r);
    if (up < .75) { const pen = ground(P.x, P.z, i) + .05 - P.y; if (pen > 0) { t1.crossVectors(c.w, r).add(c.v); const jn = Math.max(0, pen * 9 - t1.y * .9) * m * .2; push(-t1.x * m * .012, Math.min(jn, m * 2.4), -t1.z * m * .012, r.x, r.y, r.z); } }
    const st = Math.round(((P.x - X[i]) * TX[i] + (P.z - Z[i]) * TZ[i]) / DS), j = im(i + st), dd = (P.x - X[j]) * RX[j] + (P.z - Z[j]) * RZ[j], pen = Math.abs(dd) - B[j];
    if (pen > 0) {
      const sg = dd > 0 ? -1 : 1, nx = RX[j] * sg, nz = RZ[j] * sg; t1.crossVectors(c.w, r).add(c.v); const vn = t1.x * nx + t1.z * nz, vt = t1.x * TX[j] + t1.z * TZ[j]; const dv = Math.max(0, -vn * 1.12 + Math.min(pen, .5) * 9); if (dv > 0) { const me = m * .42, jn = dv * me, jf = -Math.sign(vt) * Math.min(Math.abs(vt) * me * .5, jn * .16); push(nx * jn + TX[j] * jf, 0, nz * jn + TZ[j] * jf, r.x * .55, 0, r.z * .55); const hit = Math.max(0, -vn); if (hit > wallJ) { wallJ = hit; wx = P.x; wy = P.y; wz = P.z; } rub = 1; c.scrape = Math.max(c.scrape || 0, Math.min(1, sp / 25)); c.sx = P.x; c.sy = P.y; c.sz = P.z; }
    }
  }
  if (rub && sp > 9) { const k = -Math.sign(vF) * 7.5 * h * m; J.x += f.x * k; J.z += f.z * k; } // leaning on a barrier costs speed
  if (wallJ > 3 && S.wall) S.wall(c, wallJ, wx, wy, wz);
  if (c.jx || c.jz || c.jy) { J.x += c.jx; J.y += c.jy; J.z += c.jz; c.jx = c.jy = c.jz = 0; } if (c.tj) { T.y += c.tj; c.tj = 0; }
  b.applyImpulse(J, true); b.applyTorqueImpulse(T, true);
  for (const w of c.wh) { w.spin += vF / w.r * h * (w.on ? 1 : 1.1); w.wy = damp(w.wy, w.on ? w.c : 0, 30, h); }
}

// Queue an outside push (weapons, cable, explosions). Applied on the next step.
export function shove(c, x, y, z, spin = 0) { c.jx = (c.jx || 0) + x; c.jy = (c.jy || 0) + y; c.jz = (c.jz || 0) + z; c.tj = (c.tj || 0) + spin; }

const closest = (a, bp, out) => { const [hx, hy, hz] = a.def.h; t1.copy(bp).sub(a.p); const lx = clamp(-t1.dot(a.Rt), -hx, hx), ly = clamp(t1.dot(a.U) - UPC, -hy, hy) + UPC, lz = clamp(t1.dot(a.F), -hz, hz); return out.copy(a.p).addScaledVector(a.Rt, -lx).addScaledVector(a.U, ly).addScaledVector(a.F, lz); };
const cpt = V();
export function stepWorld(h) {
  for (const c of G.cars) stepCar(c, h); S.world.step(S.events);
  S.events.drainContactForceEvents(e => { const a = byCol.get(e.collider1()), b = byCol.get(e.collider2()); if (!a || !b || !S.hit) return; const j = e.totalForceMagnitude() * h; if (a.body && b.body) { closest(a, b.p, cpt); S.hit(a, b, j, cpt); } else { const c = a.body ? a : b, o = a.body ? b : a; closest(c, o.p, cpt); S.hit(c, o, j, cpt); } });
}

// Static or kinematic boxes and balls: crushers, fallen rocks.
export function obstacle(o, kind) {
  const bd = kind === 'kin' ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.fixed(); bd.setTranslation(o.p.x, o.p.y, o.p.z); if (o.yaw) bd.setRotation({ x: 0, y: Math.sin(o.yaw / 2), z: 0, w: Math.cos(o.yaw / 2) }); o.rb = S.world.createRigidBody(bd);
  const cd = o.r ? RAPIER.ColliderDesc.ball(o.r) : RAPIER.ColliderDesc.cuboid(o.h[0], o.h[1], o.h[2]); o.cl = S.world.createCollider(cd.setFriction(.2).setRestitution(.1).setCollisionGroups(0x0002ffff), o.rb); byCol.set(o.cl.handle, o); return o;
}
export function moveObstacle(o) { o.rb.setNextKinematicTranslation(o.p); }
export function freeObstacle(o) { if (!o.rb) return; byCol.delete(o.cl.handle); S.world.removeRigidBody(o.rb); o.rb = null; }

// Visual pose between two fixed steps.
export function pose(c, a, pos, quat) { pos.lerpVectors(c.pp, c.p, a); const A = c.pq, q = c.q, s = A.x * q.x + A.y * q.y + A.z * q.z + A.w * q.w < 0 ? -1 : 1; quat.set(lerp(A.x, q.x * s, a), lerp(A.y, q.y * s, a), lerp(A.z, q.z * s, a), lerp(A.w, q.w * s, a)).normalize(); }
