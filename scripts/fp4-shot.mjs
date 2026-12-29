import { chromium } from 'playwright';
const out = process.env.HOME + '/workspace/your_files/virtual-office-first-person-preview/';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const errors = [];
async function page(w, h, touch=false, video=false) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch,
    ...(video ? { recordVideo: { dir: out, size: { width: 960, height: 600 } } } : {}) });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error' && !m.text().includes('501')) errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto('http://127.0.0.1:8917/demo/?perf=fixed', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__office?.ready(), null, { timeout: 30000 }).catch(()=>{}); await p.waitForTimeout(900);
  return [ctx, p];
}
let [ctx, p] = await page(1100, 700);
await p.screenshot({ path: out + 'fp4-desktop-overview.png' });
// priority close-ups vs sheets
for (const id of ['Marco','Iggy','Killua','Yor','Senku','Levi']) {
  const pos = await p.evaluate((n) => window.__office.floor().find((b) => b.name === n), id);
  if (!pos) { console.log('no pos', id); continue; }
  await p.evaluate(([x, z]) => window.__office.closeUp(x, 0.62, z, 2.0, 1.25, 0), [pos.x, pos.z]);
  await p.waitForTimeout(450);
  await p.screenshot({ path: out + `fp4-close-${id.toLowerCase()}.png` });
}
await p.evaluate(() => window.__office.fitView());
await p.keyboard.press('v'); await p.waitForTimeout(800);
await p.keyboard.down('w'); await p.waitForTimeout(1600); await p.keyboard.up('w');
await p.screenshot({ path: out + 'fp4-desktop-fp.png' });
await p.keyboard.press('e'); await p.waitForTimeout(1000);
await p.screenshot({ path: out + 'fp4-desktop-talk.png' });
const talkVisible = await p.evaluate(() => !document.getElementById('marco-talk').hidden);
const talkName = await p.evaluate(() => document.getElementById('talk-name').textContent);
await p.keyboard.press('p'); await p.waitForTimeout(600);
await p.screenshot({ path: out + 'fp4-desktop-pause.png' });
const hud = await p.evaluate(() => ({
  minimap: !document.getElementById('fp-minimap').hidden,
  objective: document.getElementById('fp-objective').textContent,
  pause: !document.getElementById('fp-pause').hidden,
  drawCalls: window.__office.drawCalls(),
  overflow: document.documentElement.scrollWidth - innerWidth,
}));
await ctx.close();
for (const w of [390, 320]) {
  const [c2, m] = await page(w, 780, true);
  await m.evaluate(() => document.getElementById('fp-toggle').click());
  await m.waitForTimeout(1000);
  await m.screenshot({ path: out + `fp4-mobile${w}-fp.png` });
  const meas = await m.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    minimap: !document.getElementById('fp-minimap').hidden,
    topbarH: document.getElementById('fp-topbar').getBoundingClientRect().height,
  }));
  console.log('mobile', w, JSON.stringify(meas));
  await c2.close();
}
console.log('desktop', JSON.stringify({ talkVisible, talkName, ...hud }));
console.log('console errors', JSON.stringify(errors.slice(0, 5)));
await browser.close();
