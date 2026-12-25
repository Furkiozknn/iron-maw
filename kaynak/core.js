import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const wrapPi = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Race randomness can be seeded by the automated checks.
export const R = { f: Math.random };
export const rnd = (a = 1, b) => (b === undefined ? R.f() * a : a + R.f() * (b - a));
export const pick = a => a[(R.f() * a.length) | 0];

// Smooth 2D value noise, used for terrain and textures.
const PERM = (() => { const r = rng(77), p = new Uint8Array(512); for (let i = 0; i < 256; i++) p[i] = i; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t; } for (let i = 0; i < 256; i++) p[i + 256] = p[i]; return p; })();
export function noise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), X = xi & 255, Y = yi & 255, h = (a, b) => PERM[PERM[a & 255] + (b & 255)] / 255; return lerp(lerp(h(X, Y), h(X + 1, Y), u), lerp(h(X, Y + 1), h(X + 1, Y + 1), u), v); }
export const fbm = (x, y, o = 4) => { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * noise(x * f, y * f); n += a; a *= .5; f *= 2.03; } return s / n; };

// Shared state. Everything that more than one module needs lives here.
export const G = {
  mode: 'garage',   // garage | race | tour
  phase: '',        // count | play | done
  t: 0, time: 0, paused: false, reduced: false,
  cars: [], player: null, shake: 0, low: false, cam: 0, rear: false,
};

// en/tr names, body half extents in metres, wheels [x, z, radius, steered], tuning
export const VEH = [
  { id: 'shakal', en: 'SHAKAL', tr: 'ÇAKAL', mass: 1400, h: [1.05, .5, 2.15], wheels: [[1.12, 1.5, .5, 1], [-1.12, 1.5, .5, 1], [1.16, -1.45, .56, 0], [-1.16, -1.45, .56, 0]], acc: 11.6, top: 38, grip: 17.2, hull: 100, gun: 'mg', col: [0xe8a21c, 0x23201f], bars: [.75, .75, .45, .6] },
  { id: 'kostolom', en: 'KOSTOLOM', tr: 'KEMİKKIRAN', mass: 2700, h: [1.3, .62, 2.6], wheels: [[1.35, 1.75, .62, 1], [-1.35, 1.75, .62, 1], [1.35, -1.7, .68, 0], [-1.35, -1.7, .68, 0]], acc: 9.8, top: 37, grip: 15.4, hull: 150, gun: 'cannon', col: [0xb3261a, 0xe9dcc3], bars: [.5, .45, .8, .85] },
  { id: 'grom', en: 'GROM', tr: 'GÜRLEYEN', mass: 1950, h: [1.15, .55, 2.35], wheels: [[1.22, 1.6, .55, 1], [-1.22, 1.6, .55, 1], [1.24, -1.55, .6, 0], [-1.24, -1.55, .6, 0]], acc: 10.4, top: 37.2, grip: 16, hull: 115, gun: 'rocket', col: [0x4f6b3a, 0xf0c43a], bars: [.65, .65, .55, .8] },
  { id: 'pilorez', en: 'PILOREZ', tr: 'HIZAR', mass: 1750, h: [1.05, .5, 2.3], wheels: [[1.1, 1.65, .52, 1], [-1.1, 1.65, .52, 1], [1.12, -1.6, .58, 0], [-1.12, -1.6, .58, 0]], acc: 11, top: 38.2, grip: 16.5, hull: 128, gun: 'saw', col: [0xd9d4c8, 0xc92a1c], bars: [.75, .7, .65, .9] },
  { id: 'bastion', en: 'BASTION', tr: 'BURÇ', mass: 3900, h: [1.4, .78, 3.0], wheels: [[1.45, 2.05, .7, 1], [-1.45, 2.05, .7, 1], [1.45, -1.15, .7, 0], [-1.45, -1.15, .7, 0], [1.45, -2.45, .7, 0], [-1.45, -2.45, .7, 0]], acc: 9.4, top: 36.6, grip: 14.8, hull: 185, gun: 'rotary', col: [0x3f5a6b, 0xe07b1f], bars: [.4, .35, 1, .75] },
  { id: 'klyk', en: 'KLYK', tr: 'AZI', mass: 980, h: [.85, .42, 1.95], wheels: [[0, 1.65, .5, 1], [1.12, -1.15, .56, 0], [-1.12, -1.15, .56, 0]], acc: 12.4, top: 38.2, grip: 18, hull: 80, gun: 'pulse', col: [0x1fa3a0, 0xf3ead6], bars: [.95, 1, .3, .55] },
  { id: 'zhar', en: 'ZHAR', tr: 'KOR', mass: 1850, h: [1.12, .52, 2.3], wheels: [[1.18, 1.6, .54, 1], [-1.18, 1.6, .54, 1], [1.2, -1.5, .6, 0], [-1.2, -1.5, .6, 0]], acc: 11, top: 37.8, grip: 16, hull: 112, gun: 'flame', col: [0x2a2422, 0xff6a13], bars: [.7, .65, .55, .95] },
  { id: 'skorpion', en: 'SKORPION', tr: 'AKREP', mass: 1750, h: [1.1, .52, 2.3], wheels: [[1.16, 1.6, .53, 1], [-1.16, 1.6, .53, 1], [1.18, -1.55, .6, 0], [-1.18, -1.55, .6, 0]], acc: 10.8, top: 37.6, grip: 16.4, hull: 112, gun: 'harpoon', col: [0x6a3f78, 0xe7d08a], bars: [.7, .7, .55, .65] },
];

// Easy, medium, hard
export const DIFF = [
  { id: 'easy', pace: .84, aim: .4, dmg: .22, rub: .15, rest: 2 },
  { id: 'medium', pace: .89, aim: .6, dmg: .34, rub: .1, rest: 1.3 },
  { id: 'hard', pace: .945, aim: .8, dmg: .42, rub: .06, rest: .9 },
];

const KEY = 'ironmaw.v1';
export const save = { car: 0, diff: 0, mute: false, lang: '', seen: 0, best: {} };
export function loadSave() {
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') { Object.assign(save, o); if (typeof save.best !== 'object' || !save.best) save.best = {}; } } catch (e) { /* storage blocked: defaults */ }
  const ok = (v, n) => (Number.isInteger(v) && v >= 0 && v < n ? v : 0); save.car = ok(save.car, VEH.length); save.diff = ok(save.diff, 3); if (save.lang !== 'tr' && save.lang !== 'en') save.lang = /^tr/i.test(navigator.language || '') ? 'tr' : 'en';
}
export function writeSave() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } }
export const bkey = (car, d) => VEH[car].id + '-' + d;
