import { G, VEH, V, clamp, save, writeSave, bkey } from './core.js';
import { N, L, X, Z, at } from './track.js';
import { t, vname, clock, tr, ord } from './lang.js';
import { I } from './input.js';
import { REPAIR_CD } from './game.js';

const $ = s => document.querySelector(s), mk = (h, id) => { const d = document.createElement('div'); d.id = id; d.innerHTML = h; document.body.appendChild(d); return d; };
const S = (p, v = 24) => `<svg viewBox="0 0 ${v} ${v}">${p}</svg>`;
const IC = {
  pause: S('<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>'), left: S('<path d="M16 3 6 12l10 9z"/>'), right: S('<path d="m8 3 10 9L8 21z"/>'), snd: S('<path d="M3 9v6h4l6 5V4L7 9z"/><path d="M16 8q3 4 0 8M18.500 5q5.500 7 0 14" fill="none" stroke="currentColor" stroke-width="2"/>'), mute: S('<path d="M3 9v6h4l6 5V4L7 9z"/><path d="m16 9 6 6m0-6-6 6" stroke="currentColor" stroke-width="2.400"/>'),
  fire: S('<path d="M12 1v5M12 18v5M1 12h5M18 12h5" stroke="currentColor" stroke-width="3"/><circle cx="12" cy="12" r="6.500" fill="none" stroke="currentColor" stroke-width="2.500"/><circle cx="12" cy="12" r="2"/>'), nitro: S('<path d="M13 1 4 14h6l-2 9 11-14h-7z"/>'), rep: S('<path d="M21 6.500a5 5 0 0 1-6.500 5L7 19a2.800 2.800 0 0 1-4-4l7.500-7.500A5 5 0 0 1 17 2l-3 3.500 1 3 3 1z"/>'), rec: S('<path d="M12 4a8 8 0 1 1-7.500 5.200" fill="none" stroke="currentColor" stroke-width="3"/><path d="M13 0v9L6 4.500z"/>'), shield: S('<path d="M12 1 3 4.500v7C3 17 7 21 12 23c5-2 9-6 9-11.500v-7z"/>'),
};
let map, mc, path, hudT = 0, msgT = 0, last = {}; const q = {}; const pr = V();
export const UI = { screen: '', on: {} }; const act = (n, ...a) => UI.on[n] && UI.on[n](...a);

export function initUI() {
  mk(`<div id="pad"></div><div id="knob"><u></u></div><div id="edge"></div><div id="dir"><i></i></div><div id="tgt"><b></b><i><u></u></i></div>
  <div id="pos"><b>8</b><s>/8</s><em>0:00.0</em></div><div id="hull">${IC.shield}<i><u></u><s></s></i><em><b>0</b> km/h</em></div><canvas id="map"></canvas><button id="pause" aria-label="Pause">${IC.pause}</button>
  <div id="msg"></div><div id="big"></div><div id="hint"></div>
  <button id="fire" class="act"><i></i>${IC.fire}<span></span><kbd>E</kbd></button><button id="nitro" class="act"><i></i>${IC.nitro}<span></span><kbd>SHIFT</kbd></button><button id="rep" class="act sm">${IC.rep}<span></span><kbd>T</kbd></button><button id="rec" class="act sm">${IC.rec}<span></span><kbd>X</kbd></button>`, 'hud');
  mk(`<header><h1>IRON MAW</h1><p id="goal"></p></header><nav><button id="lang"></button><button id="snd"></button></nav><button id="prev" class="arr" aria-label="Previous">${IC.left}</button><button id="next" class="arr" aria-label="Next">${IC.right}</button>
  <section id="card"><h2></h2><h3></h3><div id="bars">${[0, 1, 2, 3].map(i => `<div><span></span><i><u></u></i></div>`).join('')}</div><p id="rec1"></p><div id="diff">${[0, 1, 2].map(i => `<button data-d="${i}"></button>`).join('')}</div><button id="race"></button><button id="tour"></button></section>`, 'garage');
  mk(`<div class="box"><h2></h2><button id="p1" class="main"></button><button id="p2"></button><button id="p3"></button><nav><button id="lang2"></button><button id="snd2"></button></nav></div>`, 'paused');
  mk(`<div class="box"><h2></h2><p id="rsub"></p><ol></ol><button id="r1" class="main"></button><button id="r2"></button></div>`, 'result');
  for (const k of ['pos', 'hull', 'msg', 'big', 'hint', 'fire', 'nitro', 'rep', 'rec', 'tgt', 'edge', 'dir']) q[k] = $('#' + k); q.posb = $('#pos b'); q.time = $('#pos em'); q.hb = $('#hull u'); q.hs = $('#hull s'); q.spd = $('#hull em b'); q.tb = $('#tgt u'); q.tn = $('#tgt b'); q.di = $('#dir');
  const click = (s, n, ...a) => $(s).addEventListener('click', e => { e.currentTarget.blur(); act(n, ...a); }); click('#race', 'race'); click('#tour', 'tour'); click('#prev', 'prev'); click('#next', 'next'); click('#pause', 'pause'); click('#p1', 'resume'); click('#p2', 'restart'); click('#p3', 'garage'); click('#r1', 'restart'); click('#r2', 'garage'); for (const k of ['', '2']) { click('#lang' + k, 'lang'); click('#snd' + k, 'mute'); } document.querySelectorAll('#diff button').forEach(b => b.addEventListener('click', () => { b.blur(); act('diff', +b.dataset.d); }));
  for (const [b, n] of [['#rep', 'rep'], ['#rec', 'rec']]) $(b).addEventListener('pointerdown', e => { e.preventDefault(); act(n); });
  // swipe between vehicles
  let sx = null; const g = $('#garage'); g.addEventListener('pointerdown', e => { sx = e.target === g || e.target.tagName === 'HEADER' ? e.clientX : null; }); g.addEventListener('pointerup', e => { if (sx !== null && Math.abs(e.clientX - sx) > 40) act(e.clientX < sx ? 'next' : 'prev'); sx = null; });
  map = $('#map'); mc = map.getContext('2d'); path = new Path2D(); for (let i = 0; i <= N; i += 4) { const k = i % N; path[i ? 'lineTo' : 'moveTo'](X[k], Z[k]); } texts();
}
export function texts() {
  document.documentElement.lang = save.lang; const set = (s, x) => { $(s).textContent = x; }; set('#goal', t('goal')); set('#race', t('race')); set('#tour', t('tour')); set('#fire span', t('fire')); set('#nitro span', t('nitro')); set('#rep span', t('rep')); set('#rec span', t('rec')); set('#p1', t('resume')); set('#p2', t('restart')); set('#p3', t('garage')); set('#paused h2', t('paused')); set('#r1', t('again')); set('#r2', t('garage')); document.querySelectorAll('#bars span').forEach((e, i) => { e.textContent = t('b' + i); }); document.querySelectorAll('#diff button').forEach((e, i) => { e.textContent = t('d' + i); }); for (const k of ['', '2']) { set('#lang' + k, tr() ? 'EN' : 'TR'); $('#snd' + k).innerHTML = save.mute ? IC.mute : IC.snd; $('#snd' + k).setAttribute('aria-label', 'Sound'); } card();
}
export function card() {
  const d = VEH[save.car], b = save.best[bkey(save.car, save.diff)]; $('#card h2').textContent = vname(save.car); $('#card h3').textContent = t(d.gun); document.querySelectorAll('#bars u').forEach((e, i) => { e.style.width = d.bars[i] * 100 + '%'; }); document.querySelectorAll('#diff button').forEach((e, i) => e.classList.toggle('on', i === save.diff)); $('#rec1').innerHTML = b ? `<b>${b.r}.</b> ${clock(b.t)}` : '&nbsp;'; $('#rec1').className = b && b.r <= 3 ? 'top' : ''; document.documentElement.style.setProperty('--car', '#' + d.col[0].toString(16).padStart(6, '0'));
}
export function show(n) { UI.screen = n; document.body.dataset.scr = n; }

// ---------- during the race ----------
export function msg(x, k = '', d = 1.4) { q.msg.textContent = x; q.msg.className = 'on ' + k; msgT = d; void q.msg.offsetWidth; q.msg.style.animation = 'none'; void q.msg.offsetWidth; q.msg.style.animation = ''; }
export function big(x, k = '') { q.big.textContent = x; q.big.className = ''; void q.big.offsetWidth; q.big.className = x ? 'on ' + k : ''; }
let edge = 0, dirT = 0, dirA = 0; export function hurtFx(d, src) { edge = clamp(edge + d * .035, 0, 1); const P = G.player; if (src && src !== P) { dirT = .9; dirA = Math.atan2(src.p.clone().sub(P.p).dot(P.Rt), src.p.clone().sub(P.p).dot(P.F)); } }
const set = (k, v, f) => { if (last[k] !== v) { last[k] = v; f(v); } };
let hintDone = [0, 0, 0], hintT = 0, hintN = -1; export function resetHud() { last = {}; hintDone = save.seen ? [1, 1, 1] : G.mode === 'tour' ? [0, 1, 0] : [0, 0, 0]; hintT = 0; hintN = -1; q.hint.className = ''; q.msg.className = ''; q.big.className = ''; edge = dirT = 0; layout(); }
export function layout() { const r = Math.min(2, devicePixelRatio || 1), w = map.clientWidth || 110, h = map.clientHeight || 90; map.width = w * r; map.height = h * r; q.sz = [r, w, h]; }
export function hud(dt, cam) {
  const P = G.player; if (!P) return; const f = clamp(P.hull / P.max), R = Math.round;
  set('rank', P.rank, v => { q.posb.textContent = v; q.pos.classList.toggle('lead', v === 1); }); set('time', R(G.time * 10), v => { q.time.textContent = clock(v / 10); }); set('hull', R(f * 100), v => { q.hb.style.width = v + '%'; q.hull.classList.toggle('low', v < 35); }); set('hs', R(damped(dt, f) * 100), v => { q.hs.style.width = v + '%'; }); set('spd', R(Math.max(0, P.vF) * 3.6), v => { q.spd.textContent = v; });
  set('heat', R(P.heat * 40), v => { q.fire.style.setProperty('--v', v / 40); }); set('over', !!P.over, v => { q.fire.classList.toggle('over', v); }); set('nit', R(P.nitro * 40), v => { q.nitro.style.setProperty('--v', v / 40); q.nitro.classList.toggle('full', v > 13); }); set('rep', P.rep > 0 ? 2 : P.repCd <= 0 && f < .62 && !(P.dead > 0) && G.phase === 'play' ? 1 : 0, v => { q.rep.classList.toggle('show', v > 0); q.rep.classList.toggle('busy', v === 2); }); set('rec', (P.stuck > 1.1 || (P.off && P.vF < 3 && P.stuck > .7)) && !(P.dead > 0) ? 1 : 0, v => { q.rec.classList.toggle('show', !!v); });
  if (msgT > 0 && (msgT -= dt) <= 0) q.msg.className = ''; edge = Math.max(0, edge - dt * 1.6); set('edge', R(Math.max(edge, f < .25 && !(P.dead > 0) ? .35 + .2 * Math.sin(G.t * 7) : 0) * 20), v => { q.edge.style.opacity = v / 20; }); dirT = Math.max(0, dirT - dt); set('dir', R(dirT * 10), v => { q.di.style.opacity = Math.min(1, v / 5); q.di.style.transform = `rotate(${dirA}rad)`; });
  // target bracket
  const T = P.tgt; let vis = false; if (T && !(P.dead > 0) && !T.gone && G.phase === 'play' && !G.rear) { pr.copy(T.view.root.position); pr.y += .5; const dist = pr.distanceTo(cam.position); pr.project(cam); if (pr.z < 1 && Math.abs(pr.x) < 1.05) { vis = true; const s = clamp(innerHeight / dist * 2.7 / Math.tan(cam.fov * Math.PI / 360) / 2, 26, 190); q.tgt.style.transform = `translate(${((pr.x * .5 + .5) * innerWidth).toFixed(1)}px,${((.5 - pr.y * .5) * innerHeight).toFixed(1)}px)`; set('ts', R(s), v => { q.tgt.style.setProperty('--s', v + 'px'); }); set('tn', T.type, v => { q.tn.textContent = vname(v); }); set('th', R(T.hull / T.max * 100), v => { q.tb.style.width = v + '%'; }); set('ton', !!P.on, v => q.tgt.classList.toggle('lock', v)); } } set('tv', vis, v => q.tgt.classList.toggle('on', v));
  if ((hudT -= dt) <= 0) { hudT = .09; drawMap(); } hints(dt, P);
}
let hv = 1; const damped = (dt, f) => { hv = f > hv ? f : hv + (f - hv) * Math.min(1, dt * 2.5); return hv; };
function drawMap() { const [r, w, h] = q.sz, k = Math.min(w / 560, h / 440) * 1.12; mc.setTransform(r, 0, 0, r, 0, 0); mc.clearRect(0, 0, w, h); mc.translate(w / 2, h / 2); mc.scale(k, k); mc.lineJoin = 'round'; mc.lineWidth = 30; mc.strokeStyle = 'rgba(27,14,10,.75)'; mc.stroke(path); mc.lineWidth = 13; mc.strokeStyle = '#f4e3c4'; mc.stroke(path); const P = G.player, o = at(0, 0, {}); mc.fillStyle = '#1b0e0a'; mc.fillRect(o.x - 13, o.z - 13, 26, 26); mc.fillStyle = '#fff'; mc.fillRect(o.x - 8, o.z - 8, 16, 16); for (const c of G.cars) { if (c === P || c.gone) continue; dot(c, 14, c.dead > 0 ? '#555' : '#e5341f'); } dot(P, 22, '#ffc21a'); }
const dot = (c, r, f) => { mc.beginPath(); mc.arc(c.p.x, c.p.z, r, 0, 7); mc.fillStyle = '#1b0e0a'; mc.fill(); mc.beginPath(); mc.arc(c.p.x, c.p.z, r - 5, 0, 7); mc.fillStyle = f; mc.fill(); };
function hints(dt, P) {
  if (G.phase !== 'play' || hintDone.every(Boolean)) { set('hn', '', () => { q.hint.className = ''; }); return; } const n = hintDone.indexOf(0), done = [Math.abs(P.steer) > .4, I.fire && P.heat > 0, P.boost][n], ok = [true, !!P.tgt, P.nitro > .35 && P.vF > 15][n]; if (done && ok) hintT += dt; if (hintT > (n ? .25 : .5)) { hintDone[n] = 1; hintT = 0; return; } set('hn', ok && !(P.dead > 0) ? n + (I.touch ? 't' : 'k') : '', v => { q.hint.className = v ? 'on h' + n : ''; if (v) q.hint.textContent = t(['hSteer', 'hFire', 'hNitro'][n] + (I.touch ? '' : 'K')); });
}
export const hideHint = () => { last.hn = ''; q.hint.className = ''; };

export function result() {
  const P = G.player, tour = G.mode === 'tour'; $('#result').className = tour ? 'tour' : P.rank === 1 ? 'win' : ''; $('#result h2').textContent = tour ? t('tourEnd') : P.rank === 1 ? t('win') : t('place', ord(P.rank)); $('#rsub').innerHTML = `<b>${clock(P.fin)}</b>` + (tour ? '' : `<span>${t('kills')} <b>${P.kills}</b></span>` + (G.newBest || G.newRank ? `<em>${t('best')}</em>` : '')); const ol = $('#result ol'); ol.innerHTML = tour ? '' : G.table.map((r, i) => `<li class="${r.player ? 'me' : ''}"><i style="background:#${VEH[r.type].col[0].toString(16).padStart(6, '0')}"></i><span>${vname(r.type)}</span><b>${clock(r.t)}</b></li>`).join(''); show('result');
}
