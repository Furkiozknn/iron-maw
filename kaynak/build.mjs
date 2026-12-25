// Tek dosyalık index.html üretir.
// Kullanım: node build.mjs <node_modules klasörü> [--dev] [--out <dosya>]
//   Gerekenler: three 0.188, esbuild, @dimforge/rapier3d-compat, @fontsource/big-shoulders-display, @fontsource/saira-condensed
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { deflateRawSync } from 'node:zlib';
const here = dirname(fileURLToPath(import.meta.url)), nm = resolve(process.argv[2] || join(here, 'node_modules')), dev = process.argv.includes('--dev');
const oi = process.argv.indexOf('--out'), hedef = oi > 0 ? resolve(process.argv[oi + 1]) : join(here, '..', 'index.html');
const esbuild = createRequire(pathToFileURL(join(nm, 'x.js')))('esbuild');
const r = f => readFileSync(join(here, f), 'utf8'), b64 = f => readFileSync(f).toString('base64');
const gi = process.argv.indexOf('--giris'), giris = gi > 0 ? resolve(process.argv[gi + 1]) : join(here, 'main.js');
// Rapier'in wasm'ı 3 MB; sıkıştırılıp gömülür, açılışta fflate ile çözülür (rapier.js içindeki __wasm)
const wasm = { name: 'wasm', setup(b) { b.onLoad({ filter: /rapier\.mjs$/ }, a => { const s = readFileSync(a.path, 'utf8'), m = /\w+\.toByteArray\("([A-Za-z0-9+\/=]{20000,})"\)\.buffer/.exec(s); if (!m) throw Error('rapier.mjs içinde wasm bulunamadı'); const z = deflateRawSync(Buffer.from(m[1], 'base64'), { level: 9 }).toString('base64'); return { contents: 'const __z=' + JSON.stringify(z) + ';' + s.replace(m[0], () => 'globalThis.__wasm(__z)').replace(/\/\/# sourceMappingURL.*/, ''), loader: 'js' }; }); } };
const out = await esbuild.build({ entryPoints: [giris], bundle: true, format: 'iife', minify: !dev, write: false, target: 'es2020', legalComments: 'none', alias: { K: here, three: join(nm, 'three/build/three.module.js'), fflate: join(nm, 'three/examples/jsm/libs/fflate.module.js'), rapier: join(nm, '@dimforge/rapier3d-compat/dist/rapier.mjs') }, loader: { '.mp3': 'dataurl' }, plugins: [wasm], logLevel: 'warning', charset: 'utf8' });
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const css = (await esbuild.transform(r('style.css'), { loader: 'css', minify: !dev })).code;
const F = (p, f) => join(nm, '@fontsource', p, 'files', f);
const fonts = [['IMHead', F('big-shoulders-display', 'big-shoulders-display-latin-900-normal.woff2')], ['IMHead', F('big-shoulders-display', 'big-shoulders-display-latin-ext-900-normal.woff2'), 1], ['IMBody', F('saira-condensed', 'saira-condensed-latin-600-normal.woff2')], ['IMBody', F('saira-condensed', 'saira-condensed-latin-ext-600-normal.woff2'), 1]]
  .map(([n, f, ext]) => `@font-face{font-family:${n};font-display:block;src:url(data:font/woff2;base64,${b64(f)}) format('woff2')${ext ? ';unicode-range:U+0100-02FF,U+1E00-1EFF' : ''}}`).join('\n');
const L = p => (existsSync(join(nm, p)) ? readFileSync(join(nm, p), 'utf8') : '');
const lic = `Iron Maw\nCode, models, textures and most sounds were made for this game. Engine, skid and crash recordings: CC0 (Nox Sound Essentials, Kenney).\n\n=== three.js (MIT) ===\n${L('three/LICENSE')}\n=== Rapier (Apache-2.0) ===\n${L('@dimforge/rapier3d-compat/LICENSE')}\n=== Big Shoulders Display (SIL OFL 1.1) ===\n${L('@fontsource/big-shoulders-display/LICENSE')}\n=== Saira Condensed (SIL OFL 1.1) ===\n${L('@fontsource/saira-condensed/LICENSE')}`.replace(/--+/g, m => '='.repeat(m.length));
const html = `<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no"><title>Iron Maw</title><meta name="description" content="One lap. Eight armed machines. Finish first."><meta property="og:type" content="website"><meta property="og:title" content="Iron Maw"><meta property="og:description" content="One lap. Eight armed machines. Finish first."><meta property="og:url" content="https://furkiozknn.github.io/iron-maw/"><meta property="og:image" content="https://furkiozknn.github.io/iron-maw/yayin/gamejolt-kapak.jpg"><meta property="og:image:width" content="1920"><meta property="og:image:height" content="1080"><meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#1b1310"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%231b1310'/%3E%3Cpath d='M4 9h24l-3 6-3-3-3 5-3-5-3 5-3-5-3 3zM6 25l3-5 3 4 4-5 4 5 3-4 3 5z' fill='%23ff8a1e'/%3E%3C/svg%3E">
<!--
${lic}
-->
<style>${fonts}
${css}</style></head>
<body><canvas id="gl"></canvas><div id="boot"><b>IRON MAW</b><i><u></u></i></div><noscript>Iron Maw needs JavaScript.</noscript><script>${js}</script></body></html>
`;
writeFileSync(hedef, html);
console.log(hedef, (html.length / 1024).toFixed(0) + ' KB', /https?:\/\/(?!www\.w3\.org|scripts\.sil\.org|openfontlicense|github\.com|www\.apache\.org|rapier\.rs)[^"'\s)]+/.exec(html.replace(/<!--[\s\S]*?-->/, ''))?.[0] || 'dış adres yok');
