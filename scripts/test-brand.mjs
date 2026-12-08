// The Serrano Signal mark has one source (src/brand-mark.ts). Every copy must match it,
// and every page must link the favicons. Run: npm run test:brand
import { readFileSync, existsSync } from 'node:fs';
const src = readFileSync('src/brand-mark.ts', 'utf8');
const get = (name) => src.match(new RegExp(`export const ${name} = '([^']+)'`))[1];
const ridge = get('MARK_RIDGE'), signal = get('MARK_SIGNAL');
const stroke = src.match(/export const MARK_STROKE = ([\d.]+)/)[1];
let pass = 0, fail = 0;
const t = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL', name); } };
const files = { 'src/site-head.html': true, 'public/brand/serrano-signal-mark.svg': true, 'public/brand/serrano-signal-mark-mono-dark.svg': true, 'public/brand/serrano-signal-mark-mono-light.svg': true, 'public/favicon.svg': false };
for (const [f, sameStroke] of Object.entries(files)) {
  const s = readFileSync(f, 'utf8');
  t(`${f}: ridge path`, s.includes(`d="${ridge}"`));
  t(`${f}: signal path`, s.includes(`d="${signal}"`));
  if (sameStroke) t(`${f}: stroke ${stroke}`, s.includes(`stroke-width="${stroke}"`));
}
for (const f of ['public/favicon.ico', 'public/favicon-32x32.png', 'public/apple-touch-icon.png']) t(`${f} exists`, existsSync(f));
const html = readFileSync('index.html', 'utf8');
const login = readFileSync('worker/login-page.ts', 'utf8');
const dash = readFileSync('dashboard.html', 'utf8');
for (const [name, s] of [['index.html', html], ['login page', login], ['dashboard.html', dash]]) {
  for (const href of ['/favicon.svg', '/favicon-32x32.png', '/favicon.ico', '/apple-touch-icon.png']) t(`${name} links ${href}`, s.includes(`href="${href}"`));
  t(`${name}: no empty data: favicon`, !s.includes('href="data:,"'));
  t(`${name}: no logo placeholder`, !s.includes('logo-slot'));
}
// 2.3: one shared header partial (src/site-head.html) is injected into both pages at build time
const head = readFileSync('src/site-head.html', 'utf8');
t('header mark is decorative next to the wordmark text', /<svg class="logo-mark"[^>]*aria-hidden="true"/.test(head) && head.includes('class="hd-word">Serrano Signal<'));
t('header brand links home', /<a class="hd-brand" href="\/">/.test(head));
t('both pages take the shared header', html.includes('<!--SITE_HEAD:office-->') && dash.includes('<!--SITE_HEAD:dashboard-->'));
t('login uses markSvg', login.includes("markSvg({ cls: 'logo-mark' })"));
const worker = readFileSync('worker/index.ts', 'utf8');
t('worker serves icons before sign-in', worker.includes("'/favicon.svg'") && worker.includes("path.startsWith('/brand/')"));
const css = readFileSync('src/styles/header.css', 'utf8');
t('forced-colors mark uses CanvasText', /forced-colors: active\)[^}]*\{[^}]*\.logo-mark \{ color: CanvasText|forced-colors: active\)[\s\S]*?\.logo-mark \{ color: CanvasText/.test(css));
console.log(fail ? `${pass}/${pass + fail} passed` : `brand: all ${pass} passed`);
process.exit(fail ? 1 : 0);
