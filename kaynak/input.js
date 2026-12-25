import * as THREE from 'three';
import { G, V, clamp, wrapPi } from './core.js';
import { pickTarget, aimable } from './weapons.js';

// One state object, filled from keyboard, mouse, touch and gamepad; the race reads it once per physics step.
export const I = { steer: 0, brake: 0, fire: false, nitro: false, drift: false, touch: matchMedia('(pointer: coarse)').matches, used: '' };
const K = {}, act = {}; let fireId = null, nitId = null, padId = null, px = 0, py = 0, tx = 0, ty = 0, mouseFire = false, mx = 0, my = 0, mT = -9, gp = null; const gpb = [];
export const onAct = (n, f) => { act[n] = f; }; const go = n => act[n] && act[n]();
const el = i => document.getElementById(i);
export function releaseAll() { for (const k in K) K[k] = false; fireId = nitId = padId = null; mouseFire = false; tx = ty = 0; const f = el('fire'), n = el('nitro'), b = el('knob'); if (f) { f.classList.remove('on'); n.classList.remove('on'); b.classList.remove('on'); } }
const KEYS = { KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyS: 'b', ArrowDown: 'b', KeyW: 'g', ArrowUp: 'g', Space: 'd', ShiftLeft: 'n', ShiftRight: 'n', KeyE: 'f', KeyV: 'v' }, ONCE = { KeyT: 'rep', KeyX: 'rec', KeyC: 'cam', Escape: 'pause', KeyP: 'pause', KeyM: 'mute', Enter: 'enter' };
export function initInput() {
  addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; const k = KEYS[e.code], o = ONCE[e.code]; if (k) { K[k] = true; if (G.mode !== 'garage' || /Arrow|Space/.test(e.code)) e.preventDefault(); mode(false); if (G.mode === 'garage' && !e.repeat && (k === 'l' || k === 'r')) go(k === 'l' ? 'prev' : 'next'); if (G.mode === 'garage' && k === 'd' && !e.repeat) go('enter'); } if (o && !e.repeat) { if (o === 'enter' && document.activeElement && document.activeElement.tagName === 'BUTTON' && document.activeElement.matches(':focus-visible')) return; mode(false); go(o); } });
  addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) K[k] = false; }); addEventListener('blur', releaseAll); addEventListener('contextmenu', e => e.preventDefault());
  const pad = el('pad'), fire = el('fire'), nit = el('nitro'), knob = el('knob');
  const hold = (b, set) => { b.addEventListener('pointerdown', e => { e.preventDefault(); if (e.pointerType !== 'mouse') mode(true); try { b.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } set(e.pointerId); b.classList.add('on'); }); const up = e => { b.classList.remove('on'); set(null, e.pointerId); }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up); };
  hold(fire, id => { fireId = id; }); hold(nit, id => { nitId = id; });
  pad.addEventListener('pointerdown', e => { e.preventDefault(); if (e.pointerType === 'mouse') { if (e.button === 0) mouseFire = true; return; } mode(true); if (padId !== null) return; padId = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } px = e.clientX; py = e.clientY; tx = ty = 0; knob.style.transform = `translate(${px}px,${py}px)`; knob.classList.add('on'); knob.firstChild.style.transform = ''; });
  pad.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mx = e.clientX; my = e.clientY; mT = G.t; return; } if (e.pointerId !== padId) return; const R = 52; let dx = e.clientX - px, dy = e.clientY - py; if (Math.abs(dx) > R * 1.25) { px = e.clientX - Math.sign(dx) * R * 1.25; dx = e.clientX - px; knob.style.transform = `translate(${px}px,${py}px)`; } tx = clamp(dx / R, -1, 1); ty = clamp((dy - 34) / 30); knob.firstChild.style.transform = `translate(${clamp(dx, -R, R)}px,${clamp(dy, -20, R)}px)`; });
  const up = e => { if (e.pointerType === 'mouse') { mouseFire = false; return; } if (e.pointerId === padId) { padId = null; tx = ty = 0; knob.classList.remove('on'); } }; pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up); addEventListener('pointerup', e => { if (e.pointerType === 'mouse') mouseFire = false; });
  mode(I.touch);
}
function mode(t) { I.touch = t; document.body.classList.toggle('touch', t); }
const curve = v => Math.sign(v) * Math.pow(Math.abs(v), 1.35);
export function readInput() {
  gp = null; if (navigator.getGamepads) try { for (const g of navigator.getGamepads()) if (g && g.connected && g.mapping === 'standard') { gp = g; break; } } catch (e) { /* blocked in a frame */ }
  let s = (K.r ? 1 : 0) - (K.l ? 1 : 0), b = K.b ? 1 : 0, f = !!K.f || mouseFire || fireId !== null, n = !!K.n || nitId !== null, d = !!K.d; if (padId !== null) { s = curve(tx); b = Math.max(b, ty); }
  if (gp) { const x = gp.axes[0] || 0, B = i => gp.buttons[i] && gp.buttons[i].value > .35; if (Math.abs(x) > .14) s = curve(clamp((Math.abs(x) - .14) / .8) * Math.sign(x)); if (B(14)) s = -1; if (B(15)) s = 1; if (B(6)) b = 1; f = f || B(7) || B(2); n = n || B(0); d = d || B(5); [[3, 'rep'], [8, 'rec'], [9, 'pause'], [4, 'cam'], [0, 'gpA'], [14, 'gpL'], [15, 'gpR']].forEach(([i, a]) => { const q = !!B(i); if (q && !gpb[i]) go(a); gpb[i] = q; }); }
  I.steer = s; I.brake = b; I.fire = f; I.nitro = n; I.drift = d; G.rear = !!K.v;
}
const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), dir = V(), pt = V(); let cam = null; export const setCam = c => { cam = c; };
// Called each physics step for the player.
export function applyInput(P) {
  const c = P.in; c.throttle = 1; c.steer = I.steer; c.brake = I.brake; c.nitro = I.nitro; c.drift = I.drift; P.fire = I.fire;
}
// Target choice once per frame: the mouse points, touch and keyboard get the nearest rival in the arc.
export function aimPlayer(P) {
  const mouse = !I.touch && G.t - mT < 3 && G.phase === 'play'; if (mouse) { nd.set(mx / innerWidth * 2 - 1, 1 - my / innerHeight * 2); ray.setFromCamera(nd, cam); pt.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 60); dir.copy(pt).sub(P.p).normalize(); const t = pickTarget(P, { dir }); P.tgt = t; P.aim = t ? null : (P.aimV = (P.aimV || V()).copy(dir)); if (!t && Math.abs(wrapPi(Math.atan2(dir.dot(P.Rt), dir.dot(P.F)))) > 1.2) P.aim = null; } else { P.aim = null; P.tgt = pickTarget(P, { prefer: P.tgt && aimable(P, P.tgt) ? P.tgt : null, bonus: 9 }); }
}
