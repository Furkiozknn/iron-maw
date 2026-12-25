import { clamp, damp, lerp, G, VEH } from './core.js';
import { L, DS, im, X, Z, TX, TZ, RX, RZ, W, LINE, VMAX, sm } from './track.js';

export const gap = (a, b) => { let g = a - b; if (g > L / 2) g -= L; if (g < -L / 2) g += L; return g; }; // signed metres along the lap
// Steers c towards the racing line, with an offset for overtaking and avoiding. Writes c.in.
export function drive(c, dt, o = {}) {
  const I = c.in, sp = Math.max(4, c.vF), look = clamp(sp * .55, 7, 24), i = c.i, j = im(i + Math.round(look / DS)); const skill = o.pace || 1;
  let want = LINE[j] * .92, side = 0, block = null, bg = 1e9;
  for (const q of G.cars) { if (q === c || q.gone) continue; const g = gap(q.s, c.s); if (g > -4 && g < 26 && g < bg && Math.abs(q.d - c.d) < 3.6 && (q.vF < c.vF + 1.5 || g < 8)) { bg = g; block = q; } }
  for (const h of o.avoid || []) { const g = gap(h.s, c.s); if (g > -3 && g < 46 && Math.abs(h.d - want) < h.w + 1.9) { const lim = W[im(Math.round(h.s / DS))] - 1.4, l = h.d - h.w - 2.2, r = h.d + h.w + 2.2; const okL = l > -lim, okR = r < lim; want = okL && (!okR || Math.abs(l - c.d) < Math.abs(r - c.d)) ? l : okR ? r : want; side = 9; } }
  if (block && !side) { if (!c.pass || c.passT <= 0) { const room = W[j] - 1.6; const l = block.d - 3.5, r = block.d + 3.5; c.pass = (l > -room && (r > room || Math.abs(l - want) < Math.abs(r - want))) ? -1 : 1; c.passT = 1.6; } want = clamp(block.d + c.pass * 3.5, -W[j] + 1.5, W[j] - 1.5); }
  c.passT = (c.passT || 0) - dt; if (o.bias) want += o.bias; want = clamp(want, -W[j] + 1.5, W[j] - 1.5); c.want = damp(c.want === undefined ? c.d : c.want, want, side ? 5 : 2.6, dt);
  const tx = X[j] + RX[j] * c.want - c.p.x, tz = Z[j] + RZ[j] * c.want - c.p.z, lf = tx * c.F.x + tz * c.F.z, lr = tx * c.Rt.x + tz * c.Rt.z, ang = Math.atan2(lr, lf), dist = Math.hypot(tx, tz);
  const yawNeed = 2 * sp * Math.sin(ang) / dist, yawMax = Math.min(.95 * c.def.grip * (c.tyre || 1) / Math.max(sp, 4.5), 2.3) * clamp(sp / 5); I.steer = clamp(yawNeed / Math.max(yawMax, .05), -1, 1); if (lf < 0) I.steer = lr > 0 ? 1 : -1;
  // speed: slow down in time for the tightest metre ahead
  let v = 99; const g = Math.sqrt(c.def.grip * (c.tyre || 1)) * .93 * skill, n = Math.round(sp * sp / 44 / DS) + 4; for (let k = 0; k < n; k += 2) { const lim = VMAX[im(i + k)] * g, d = k * DS; v = Math.min(v, Math.sqrt(lim * lim + 2 * 17 * d)); }
  I.brake = sp > v + 1.2 ? clamp((sp - v) / 6, .2, 1) : 0; I.throttle = sp > v ? .2 : 1; I.drift = false;
  if (o.keep && block === null) { /* nothing */ }
  return v;
}
