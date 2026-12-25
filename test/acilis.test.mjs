// Açılış testi: oyunu gerçek tarayıcıda açar, başlat düğmesine basar, oyunun başladığına bakar.
// Yakaladıkları: açılışta ya da oyunun ilk saniyelerinde hata, boş ya da donmuş ekran, basılamayan düğme, internetten dosya isteme.
// Çalıştırma: npm install --no-save playwright-core@1.66.1 && node test/acilis.test.mjs
// Chrome başka yerdeyse: CHROME=/yol/chrome node test/acilis.test.mjs
import { chromium } from 'playwright-core';

const BASLAT = '#race';   // menüdeki başlat düğmesi
const OYUNDA = '#pause';   // yalnız oyun sürerken görünen düğme
const EKRANLAR = [
  { ad: 'bilgisayar', viewport: { width: 960, height: 540 }, locale: 'tr-TR' },
  { ad: 'telefon', viewport: { width: 844, height: 390 }, locale: 'en-US', hasTouch: true, isMobile: true },
];
const SURE = 120000;   // ekran kartı olmayan makinede açılış yavaştır
const CANLI = 200;     // 96x54 noktanın kaçı değişmeli; yalnız düğme animasyonu en çok 150 nokta oynatıyor

const oyun = new URL('../index.html', import.meta.url).href;
const bekle = ms => new Promise(r => setTimeout(r, ms));

// Düğme görünüyor ve üstü örtülü değilse ortasını verir
const yeri = (sayfa, secici) => sayfa.evaluate(s => {
  for (const e of document.querySelectorAll(s)) {
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const k = e.getBoundingClientRect(), x = k.left + k.width / 2, y = k.top + k.height / 2;
    const ust = document.elementFromPoint(x, y);
    if (k.width && ust && e.contains(ust)) return { x, y };
  }
  return null;
}, secici);

async function gorun(sayfa, secici, ad, gecerken) {
  for (const son = Date.now() + SURE; Date.now() < son; await bekle(500)) {
    const y = await yeri(sayfa, secici);
    if (y) return y;
    if (gecerken) await gecerken();
  }
  throw new Error(`${ad} (${secici}) ${SURE / 1000} saniyede görünmedi`);
}

// Ekran görüntüsünü küçültüp renklerini okur
async function renkler(sayfa) {
  const png = (await sayfa.screenshot({ timeout: SURE })).toString('base64');
  return sayfa.evaluate(async b => {
    const resim = await createImageBitmap(await (await fetch('data:image/png;base64,' + b)).blob());
    const t = new OffscreenCanvas(96, 54).getContext('2d');
    t.drawImage(resim, 0, 0, 96, 54);
    return Array.from(t.getImageData(0, 0, 96, 54).data);
  }, png);
}
const cesit = r => { const k = new Set(); for (let i = 0; i < r.length; i += 4) k.add((r[i] >> 4) * 256 + (r[i + 1] >> 4) * 16 + (r[i + 2] >> 4)); return k.size; };
const fark = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) n++; return n; };

async function dene(tarayici, { ad, ...ayar }) {
  const baglam = await tarayici.newContext(ayar), sayfa = await baglam.newPage(), hata = [];
  sayfa.on('pageerror', e => hata.push('hata: ' + e.message));
  sayfa.on('console', m => { if (m.type() === 'error') hata.push('konsol: ' + m.text()); });
  sayfa.on('request', i => { if (/^(https?|wss?):/.test(i.url())) hata.push('internet isteği: ' + i.url()); });
  try {
    await sayfa.goto(oyun, { timeout: SURE });
    const d = await gorun(sayfa, BASLAT, 'başlat düğmesi');
    await sayfa.mouse.click(d.x, d.y);
    await gorun(sayfa, OYUNDA, 'oyun ekranı');
    await bekle(10000);   // geçiş sahnesi bitsin, oyun biraz sürsün
    const once = await renkler(sayfa), n = cesit(once);
    if (n < 12) hata.push(`ekran boş görünüyor (${n} renk)`);
    let f = 0;
    for (let i = 0; i < 10 && f < CANLI; i++) { await bekle(1000); f = fark(once, await renkler(sayfa)); }
    if (f < CANLI) hata.push(`ekran donmuş, 10 saniyede ${f} nokta değişti`);
    if (!hata.length) console.log(`geçti  ${ad}: ${n} renk, ${f} nokta değişti`);
  } catch (e) { hata.push(e.message); }
  await baglam.close();
  for (const h of new Set(hata)) console.error(`KALDI  ${ad}: ${h}`);
  return hata.length === 0;
}

const tarayici = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
let tamam = true;
for (const e of EKRANLAR) tamam = await dene(tarayici, e) && tamam;
await tarayici.close();
console.log(tamam ? 'AÇILIŞ TESTİ GEÇTİ' : 'AÇILIŞ TESTİ KALDI');
process.exit(tamam ? 0 : 1);
