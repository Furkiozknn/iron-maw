import * as THREE from 'three';
import { G, V, VEH, DIFF, R, rng, clamp, damp, lerp, smooth, wrapPi, save, loadSave, writeSave } from './core.js';
import { L, B, W, Y, RX, RZ, im, at, yawAt, ground, project, sm, inSec } from './track.js';
import { S, initPhysics, setRate, d_ride, place } from './phys.js';
import { SUN, makeTextures, makeEnv } from './sky.js';
import { scene, buildWorld, updateWorld, lightAt, dyn } from './world.js';
import { buildCars, views, setWheel, wheels, resetPanels, undent } from './cars.js';
import { initFx, FX, stepFx, drawFx } from './fx.js';
import { audio, unlock, setMute, suspend, sfx, listen, engines, quiet, music, musicTick } from './audio.js';
import { initInput, readInput, applyInput, aimPlayer, releaseAll, onAct, setCam, I } from './input.js';
import * as game from './game.js';
import { UI, initUI, texts, card, show, msg, big, hud, hurtFx, resetHud, result, layout, hideHint } from './ui.js';
import { t, vname, ord } from './lang.js';
import { drive } from './ai.js';

const boot = document.getElementById('boot'), bar = u => { boot.querySelector('u').style.width = u * 100 + '%'; return new Promise(r => { let d = false; const f = () => { if (!d) { d = true; r(); } }; requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 120); }); };
const cv = document.getElementById('gl'), test = /test/.test(location.hash), small = matchMedia('(pointer: coarse)').matches; let rn, cam, sun, fill, env, ok = false;

async function start() {
  loadSave(); G.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; document.documentElement.lang = save.lang; await bar(.08);
  try { rn = new THREE.WebGLRenderer({ canvas: cv, antialias: !/noaa/.test(location.hash), stencil: true, powerPreference: 'high-performance' }); } catch (e) { boot.innerHTML = '<b>IRON MAW</b><p></p>'; boot.lastChild.textContent = t('noGl'); return; }
  rn.toneMapping = THREE.NeutralToneMapping; rn.info.autoReset = false; cam = new THREE.PerspectiveCamera(62, 1, .3, 1100); setCam(cam); cv.addEventListener('webglcontextrestored', () => location.reload());
  makeTextures(small); await bar(.3); env = makeEnv(rn); await bar(.4); buildWorld(); await bar(.7); scene.environment = null; sun = new THREE.DirectionalLight(0xffcf96, 4.2); sun.position.copy(SUN); scene.add(sun); fill = new THREE.DirectionalLight(0xffd2b0, 2.6); scene.add(fill, fill.target); buildCars(scene, env); initFx(scene); game.initHazards(); await bar(.82); await initPhysics(); if (small) setRate(true); await bar(.92);
  initUI(); initInput(); wire(); size(); addEventListener('resize', size); garage(); rn.compile(scene, cam); frame(0, 1 / 60); await bar(1); ok = true; boot.classList.add('out'); setTimeout(() => boot.remove(), 450); requestAnimationFrame(loop);
  if (test) window.IM = { audio, sfx, drive, DIFF, G, S, save, game, views, VEH, frame, cam, rn, scene, R, rng, I, UI, P: Pf, setRate, at, dyn, L, place };
}

// ---------- picture size, kept fast enough by measuring ----------
const Pf = { pr: 1, max: 1, acc: 0, n: 0, sim: 0, w: 0, h: 0, fps: 60, hold: 2, off: false };
function size() { const w = innerWidth, h = innerHeight; if (!w || !h) return; if (!Pf.w) { const mp = v => Math.sqrt(v * 1e6 / (w * h)); Pf.max = Math.min(devicePixelRatio || 1, 2, small ? mp(.95) : mp(4)); Pf.pr = Pf.max; } Pf.w = w; Pf.h = h; rn.setPixelRatio(Pf.pr); rn.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); layout(); }
function adapt(dt, sim) { // aims at 60, accepts about 48 rather than getting blurry
  if (Pf.off || document.hidden) return; Pf.acc += dt; Pf.sim += sim; Pf.n++; if (Pf.acc < .9) return; const ms = Pf.acc / Pf.n * 1000, sm = Pf.sim / Pf.n; Pf.fps = 1000 / ms; Pf.acc = Pf.sim = Pf.n = 0; if (Pf.hold-- > 0) return;
  if (ms > 18.6 && sm > ms * .3 && !G.low) { setRate(true); Pf.hold = 1; return; } const floor = Math.min(Pf.max, Math.sqrt((ms > 21.5 ? .4 : .62) * 1e6 / (Pf.w * Pf.h))); if (ms > 18.6 && Pf.pr > floor + .01) { Pf.pr = Math.max(floor, Pf.pr * clamp(Math.sqrt(17 / ms), .72, .94)); FX.k = Math.max(.5, FX.k - .15); size(); Pf.hold = 1; }
}

// ---------- screens ----------
function garage() { game.clearRace(); G.mode = 'garage'; G.phase = ''; G.paused = false; show('garage'); quiet(); music(true, 0); swap(true); releaseAll(); card(); }
let gT = 0, gSwap = 0, gYaw = .6; function swap(now) { views.forEach((v, i) => { const on = i === save.car; v.root.visible = v.blob.visible = on; if (on) { resetPanels(v); undent(v); v.gun.visible = true; v.mat.userData.u.uWear.value = .06; v.mat.userData.u.uFlash.value = 0; if (v.saws) v.saws.forEach(q => { q.arm.visible = true; }); } else VEH[i].wheels.forEach((_, j) => setWheel(v, j, VEH[i], 0, 0, 0, true)); }); gSwap = now ? 0 : 1; }
const choose = d => { save.car = (save.car + d + 8) % 8; writeSave(); swap(); card(); sfx('ui', null, .6); };
function race(tour) { unlock(); game.startRace(tour); resetHud(); show('race'); document.body.classList.toggle('tour', !!tour); G.paused = false; acc = 0; releaseAll(); cs.init = true; music(true, 1); hot = false; slowmo = 0; resT = 0; }
function pause(on) { if (on === undefined) on = !G.paused; if (G.mode === 'garage' || G.phase === 'done') return; G.paused = on; releaseAll(); show(on ? 'paused' : 'race'); if (on) { quiet(); music(false); } else { unlock(); music(true, hot ? 2 : 1); } }
let hot = false, slowmo = 0, resT = 0;
function wire() {
  const A = UI.on; Object.assign(A, { race: () => race(false), tour: () => race(true), prev: () => choose(-1), next: () => choose(1), pause: () => pause(true), resume: () => pause(false), restart: () => race(G.mode === 'tour'), garage: () => { sfx('ui', null, .6); garage(); }, diff: d => { save.diff = d; writeSave(); card(); sfx('ui', null, .6); }, lang: () => { save.lang = save.lang === 'tr' ? 'en' : 'tr'; writeSave(); texts(); }, mute: () => { save.mute = !save.mute; writeSave(); setMute(save.mute); texts(); }, rep: () => G.player && game.repair(G.player), rec: () => G.player && game.recover(G.player) });
  const enter = () => { if (UI.screen === 'garage') A.race(); else if (UI.screen === 'paused') A.resume(); else if (UI.screen === 'result') A.restart(); }; onAct('enter', enter); onAct('gpA', () => { if (UI.screen !== 'race') enter(); }); onAct('gpL', () => { if (UI.screen === 'garage') choose(-1); }); onAct('gpR', () => { if (UI.screen === 'garage') choose(1); }); onAct('prev', A.prev); onAct('next', A.next); onAct('pause', () => pause()); onAct('mute', A.mute); onAct('rep', () => { if (UI.screen === 'race') A.rep(); }); onAct('rec', () => { if (UI.screen === 'race') A.rec(); }); onAct('cam', () => { if (UI.screen === 'race') { G.cam = (G.cam + 1) % 3; cs.init = true; } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (UI.screen === 'race') pause(true); suspend(true); } else suspend(false); }); for (const e of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(e, unlock, { passive: true });
  game.on('count', n => big(n ? n : t('go'))); game.on('wreck', (c, src) => { if (c === G.player) { big(t('wrecked'), 'dead'); hideHint(); } else if (src === G.player) { msg(t('kill', vname(c.type)), 'kill'); sfx('fixed', null, .7); } }); game.on('respawn', () => big('')); game.on('msg', (k, c) => msg(t(k), c)); game.on('hurt', (d, s) => hurtFx(d, s)); game.on('pass', () => sfx('pass', null, .5));
  game.on('finish', () => { slowmo = 1; resT = 2.1; big(G.mode === 'tour' ? t('tourEnd') : G.player.rank === 1 ? t('win') : t('place', ord(G.player.rank)), 'end'); hideHint(); releaseAll(); music(true, 0); });
}

// ---------- cameras ----------
const cs = { yaw: 0, y: 0, init: true, fov: 62, p: V(), l: V(), sx: 0 }, a1 = V(), a2 = V(), pj = { i: 0, s: 0, d: 0 }; const CAMS = [{ d: 7.6, h: 2.75, a: 7, u: 1.25, f: 60 }, { d: 11.5, h: 5.6, a: 8, u: .6, f: 58 }, { d: -.35, h: 1.35, a: 12, u: 1.05, f: 70 }];
function setFov(f, dt) { const por = Pf.w < Pf.h, k = por ? 78 + (f - 60) * .8 : f; cs.fov = dt ? damp(cs.fov, k, 5, dt) : k; if (Math.abs(cam.fov - cs.fov) > .02) { cam.fov = cs.fov; cam.updateProjectionMatrix(); } }
function follow(dt) {
  const P = G.player, v = P.view.root.position, C = CAMS[G.cam], big = P.def.h[2] / 2.3, por = Pf.w < Pf.h; let want = Math.atan2(P.F.x, P.F.z); const sp = Math.hypot(P.v.x, P.v.z); if (sp > 5 && P.vF > 2) want += wrapPi(Math.atan2(P.v.x, P.v.z) - want) * .45; if (P.dead > 0) want = cs.yaw + dt * .5; if (cs.init) { cs.yaw = want; cs.y = v.y; } const road = G.cam === 2; cs.yaw = road ? Math.atan2(P.F.x, P.F.z) : cs.yaw + wrapPi(want - cs.yaw) * (1 - Math.exp(-6.5 * dt)); cs.y = road ? v.y : damp(cs.y, v.y, 12, dt);
  let yaw = cs.yaw + (G.rear ? Math.PI : 0), d = C.d * (road ? 1 : lerp(.8, 1, big) * (por ? 1.08 : 1)) + (P.boost && !road ? .9 : 0), h = C.h * (road ? 1 : lerp(.75, 1, big)) * (por && !road ? 1.3 : 1); let up = C.u, ah = C.a; cs.dd = cs.init ? d : damp(cs.dd, d, 4, dt); d = cs.dd;
  const intro = G.phase === 'count' ? smooth(.9, 3.5, G.count) : 0; if (intro) { yaw += intro * 2.5; d += intro * 2.2; h += intro * -.4; ah *= 1 - intro; } if (G.phase === 'done') { const k = smooth(0, 1.6, G.after || 0); yaw += k * 2.6; d += k * 1.5; ah *= 1 - k; h -= k * .5; }
  const sx = Math.sin(yaw), sz = Math.cos(yaw); a1.set(v.x - sx * d, cs.y + h, v.z - sz * d); project(a1.x, a1.z, P.i, pj); const lim = B[pj.i] + (inSec(pj.s, 'tunnel') ? -.5 : .3); if (Math.abs(pj.d) > lim && !road) { const e = (Math.abs(pj.d) - lim) * Math.sign(pj.d); a1.x -= RX[pj.i] * e; a1.z -= RZ[pj.i] * e; } a1.y = Math.max(a1.y, ground(a1.x, a1.z, pj.i) + .9);
  a2.set(v.x + sx * ah, cs.y + up + (road ? -.1 : 0), v.z + sz * ah); if (!road && !intro) { const s = P.i + 6, q = im(s); a2.y += clamp((Y[q] - Y[P.i]) * .35, -1, 1); }
  G.shake = Math.max(0, G.shake - dt * 1.9); const q = G.reduced ? 0 : G.shake * G.shake * .55 + (P.boost ? .02 : 0), T = G.t * 38; a1.x += Math.sin(T * 1.1) * q; a1.y += Math.sin(T * 1.7 + 1) * q; a1.z += Math.sin(T * 1.3 + 2) * q; cam.position.copy(a1); cam.up.set(0, 1, 0); cam.lookAt(a2); if (road) cam.up.copy(P.U); cam.rotateZ(clamp(-P.steer * P.vF * .0007, -.04, .04) * (road ? 0 : 1)); setFov(C.f + clamp((P.vF - 20) / 25) * 7 + (P.boost ? 8 : 0), cs.init ? 0 : dt); cs.init = false; if (cam.view && cam.view.enabled) cam.clearViewOffset();
}
const GS = L - 13; function showroom(dt) {
  const v = views[save.car], d = VEH[save.car], o = at(GS, 0, a1), i = im(Math.round(GS / 2)), y = ground(o.x, o.z, i), por = Pf.w < Pf.h; gT += dt; gYaw += dt * .32; gSwap = damp(gSwap, 0, 9, dt); const ride = .46 - .19 + d.wheels[0][2] - .12; v.root.position.set(o.x, y + ride + gSwap * 1.1, o.z); v.root.rotation.set(0, yawAt(GS) + Math.PI + .75 + Math.sin(gT * .22) * .6, 0); v.root.updateMatrixWorld(true); if (!v.saws) { v.gun.rotation.set(0, Math.sin(gT * .7) * .35, 0); v.gun.position.copy(v.pivot); } else v.saws.forEach(s => { s.disc.rotation.y += dt * 3; s.arm.rotation.z = 0; }); d.wheels.forEach((_, j) => setWheel(v, j, d, .12 - .46 + .19 - gSwap * .25, Math.sin(gT * .5) * .3, 0)); const u = v.mat.userData.u; u.uLit.value.set(1, 1, .1); v.sm.uniforms.uG.value.set(o.x, y, o.z); v.sm.uniforms.uN.value.set(0, 1, 0); v.sm.uniforms.uA.value = .62; v.blob.position.set(o.x, y + .07, o.z); v.blob.quaternion.setFromAxisAngle(a2.set(0, 1, 0), v.root.rotation.y); wheels.material.userData.u.uLit.value.set(1, 1, .1);
  const yw = yawAt(GS) - .32, D = (por ? 17.5 : 9.6) * lerp(.86, 1.08, (d.h[2] - 1.95) / 1.05), sx = Math.sin(yw), sz = Math.cos(yw); cam.up.set(0, 1, 0); cam.position.set(o.x - sx * D, y + 2.1, o.z - sz * D); cam.lookAt(o.x, y + 1.15, o.z); setFov(por ? 34 : 46, 0); if (por && cam.fov !== 44) { cam.fov = 44; cam.updateProjectionMatrix(); } const w = Pf.w, h = Pf.h; cam.setViewOffset(w, h, por ? 0 : w * .17, por ? h * .245 : h * -.045, w, h);
}

// ---------- frame ----------
let prev = 0, acc = 0; function loop(now) { requestAnimationFrame(loop); if (test && window.HOLD) { prev = now; return; } const dt = Math.min(.1, (now - prev) / 1000 || .016); prev = now; frame(now, dt); }
function frame(now, dt) {
  const t0 = performance.now(); let sd = dt; readInput(); if (test && window.OTO && G.player && G.mode !== 'garage') window.OTO(G.player, I, sd); const racing = G.mode !== 'garage'; if (slowmo > 0) { slowmo -= dt * .9; sd = dt * lerp(1, .38, clamp(slowmo * 2.5)); }
  if (racing && !G.paused) {
    if (G.phase !== 'done') aimPlayer(G.player); acc += sd; let n = 0; while (acc >= S.h && n++ < 13) { acc -= S.h; game.step(S.h, applyInput); } if (acc > S.h) acc = 0; game.stepArms(sd); if (!hot && G.phase === 'play' && G.player.prog > L * .86) { hot = true; music(true, 2); msg(t('last'), 'good'); }
    if (resT > 0 && (resT -= dt) <= 0) { result(); quiet(); }
  } const sim = performance.now() - t0;
  if (racing) { if (!G.paused) { stepFx(sd); game.draw(sd, clamp(acc / S.h)); follow(sd); if (!(test && window.NOR)) hud(dt, cam); engines(G.cars, G.player, sd, UI.screen === 'race'); } } else { G.t += dt; showroom(dt); }
  if (!G.paused) updateWorld(sd); if (test && window.YON) { window.YON(cam, G, sd); cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); { const m = cam.matrixWorld.elements; fill.position.set(m[8] + m[4] * .9, m[9] + m[5] * .9, m[10] + m[6] * .9); } listen(cam); musicTick(); drawFx(); rn.info.reset(); if (!(test && window.NOR)) rn.render(scene, cam); if (!G.paused && ok) adapt(dt, sim);
}
start().catch(e => { console.error(e); boot.innerHTML = '<b>IRON MAW</b><p></p>'; boot.lastChild.textContent = String(e && e.message || e); });
