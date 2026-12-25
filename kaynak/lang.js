import { save, VEH } from './core.js';
const T = {
  goal: ['ONE LAP. FINISH FIRST.', 'BİR TUR. İLK SEN BİTİR.'], race: ['RACE', 'YARIŞ'], tour: ['TRACK TOUR', 'PİST TURU'],
  d0: ['EASY', 'KOLAY'], d1: ['MEDIUM', 'ORTA'], d2: ['HARD', 'ZOR'],
  b0: ['SPEED', 'HIZ'], b1: ['GRIP', 'TUTUŞ'], b2: ['ARMOUR', 'ZIRH'], b3: ['POWER', 'GÜÇ'],
  mg: ['TWIN GUNS', 'ÇİFT MAKİNELİ'], cannon: ['CANNON AND RAM', 'AĞIR TOP VE KOÇ'], rocket: ['HOMING ROCKETS', 'GÜDÜMLÜ ROKET'], saw: ['SIDE SAWS', 'YAN TESTERELER'], rotary: ['ROTARY GUN', 'DÖNER TOP'], pulse: ['PULSE GUNS', 'DARBE TOPLARI'], flame: ['FLAMETHROWERS', 'ALEV PÜSKÜRTÜCÜ'], harpoon: ['HARPOON', 'ZIPKIN'],
  fire: ['FIRE', 'ATEŞ'], nitro: ['NITRO', 'NİTRO'], rep: ['REPAIR', 'TAMİR'], rec: ['BACK TO ROAD', 'YOLA DÖN'],
  go: ['GO!', 'BAŞLA!'], wrecked: ['WRECKED', 'PARÇALANDIN'], kill: ['{0} WRECKED', '{0} PARÇALANDI'], 'TYRE GONE': ['TYRE GONE', 'TEKER GİTTİ'], REPAIRED: ['REPAIRED', 'TAMİR BİTTİ'], rocks: ['ROCKFALL!', 'KAYA DÜŞÜYOR!'], hot: ['TOO HOT', 'AŞIRI ISINDI'], last: ['LAST STRETCH', 'SON DÜZLÜK'],
  hSteer: ['SLIDE TO STEER', 'KAYDIR, YÖN VER'], hSteerK: ['A  D   STEER', 'A  D   YÖN VER'], hFire: ['HOLD TO FIRE', 'BASILI TUT, ATEŞ ET'], hFireK: ['E   FIRE', 'E   ATEŞ ET'], hNitro: ['TAP TO BOOST', 'BAS, HIZLAN'], hNitroK: ['SHIFT   BOOST', 'SHIFT   HIZLAN'],
  win: ['YOU WIN!', 'KAZANDIN!'], place: ['{0} PLACE', '{0} OLDUN'], tourEnd: ['TOUR DONE', 'TUR BİTTİ'], best: ['NEW BEST', 'YENİ REKOR'], kills: ['WRECKED', 'PARÇALADIĞIN'], again: ['AGAIN', 'TEKRAR'], garage: ['GARAGE', 'GARAJ'], you: ['YOU', 'SEN'],
  paused: ['PAUSED', 'DURAKLADI'], resume: ['RESUME', 'DEVAM'], restart: ['RESTART', 'BAŞTAN'], noBest: ['NOT RACED YET', 'HENÜZ YARIŞMADI'],
  noGl: ['This game needs WebGL 2. Please update your browser or turn on hardware acceleration.', 'Bu oyun WebGL 2 ister. Tarayıcını güncelle ya da donanım hızlandırmayı aç.'],
};
export const tr = () => save.lang === 'tr';
export const t = (k, a) => { const q = T[k]; return q ? q[tr() ? 1 : 0].replace('{0}', a) : k; };
export const ord = n => (tr() ? n + '.' : n + (['ST', 'ND', 'RD'][n - 1] || 'TH'));
export const vname = i => VEH[i][tr() ? 'tr' : 'en'];
export const clock = s => { const m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1).replace('.', tr() ? ',' : '.'); };
