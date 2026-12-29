import { chromium } from 'playwright';
const out = process.env.HOME + '/workspace/your_files/virtual-office-first-person-preview/';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const errors = [];
async function page(w, h, touch = false, video = false) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch,
    ...(video ? { recordVideo: { dir: out, size: { width: 760, height: 520 } } } : {}) });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error' && !m.text().includes('501')) errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto('http://127.0.0.1:8917/demo/?perf=fixed', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__office?.ready(), null, { timeout: 30000 }).catch(() => {});
  await p.waitForFunction(() => window.__office.glbStats().loaded >= 29, null, { timeout: 60000 }).catch(() => {});
  return [ctx, p];
}
let [ctx, p] = await page(760, 520, false, true);
await p.keyboard.press('v'); await p.waitForTimeout(900);
await p.screenshot({ path: out + 'fp5-desktop-fp-minimap.png', timeout: 120000, animations: 'disabled' });
await p.keyboard.down('w'); await p.waitForTimeout(2200); await p.keyboard.up('w');
await p.keyboard.down('Control'); await p.waitForTimeout(600);
await p.screenshot({ path: out + 'fp5-desktop-crouch.png', timeout: 120000, animations: 'disabled' });
await p.keyboard.up('Control'); await p.keyboard.press(' '); await p.waitForTimeout(600);
const prompt = await p.evaluate(() => { const e = document.getElementById('marco-prompt'); return { hidden: e.hidden, text: e.textContent }; });
if (!prompt.hidden) { await p.evaluate(() => document.getElementById('marco-prompt').click()); await p.waitForTimeout(900); }
await p.screenshot({ path: out + 'fp5-desktop-talk.png', timeout: 120000, animations: 'disabled' });
const talk = await p.evaluate(() => ({ open: !document.getElementById('marco-talk').hidden,
  name: document.getElementById('talk-name').textContent,
  panel: (() => { const r = document.getElementById('marco-talk').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), vh: innerHeight }; })(),
  glb: window.__office.glbStats(), draws: window.__office.drawCalls() }));
await ctx.close();
const [c2, m] = await page(390, 780, true);
await m.evaluate(() => document.getElementById('fp-toggle').click());
await m.waitForTimeout(1200);
await m.screenshot({ path: out + 'fp5-mobile390-fp.png', timeout: 120000, animations: 'disabled' });
const mob = await m.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth,
  minimap: !document.getElementById('fp-minimap').hidden, compass: !document.getElementById('fp-compass').hidden,
  draws: window.__office.drawCalls(), glb: window.__office.glbStats() }));
await c2.close();
console.log(JSON.stringify({ prompt, talk, mob, errors }, null, 2));
await browser.close();
