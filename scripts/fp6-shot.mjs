// FP6 evidence: chibi GLB characters unmistakably in office (Marco Dec 29).
// All 29 GLB always visible overview+FP; priority close-ups; mobile; recording.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const out = process.env.HOME + '/workspace/your_files/virtual-office-first-person-preview/';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const errors = [];
async function page(w, h, touch = false, video = false) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch,
    ...(video ? { recordVideo: { dir: out, size: { width: 960, height: 600 } } } : {}) });
  const p = await ctx.newPage();
  p.on('console', m => { if (m.type() === 'error' && !m.text().includes('501')) errors.push(m.text()); });
  p.on('pageerror', e => errors.push(String(e)));
  await p.goto('http://127.0.0.1:8917/demo/?perf=fixed', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__office?.ready(), null, { timeout: 30000 }).catch(() => {});
  await p.waitForFunction(() => window.__office.glbStats().loaded >= 29, null, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(600);
  return [ctx, p];
}
const qa = {};
let [ctx, p] = await page(1280, 800, false, true);
qa.glbOverview = await p.evaluate(() => window.__office.glbStats());
qa.drawOverview = await p.evaluate(() => window.__office.drawCalls());
await p.screenshot({ path: out + 'fp6-desktop-overview.png', animations: 'disabled' });
// priority close-ups in office
const floor = await p.evaluate(() => window.__office.floor());
for (const name of ['Marco', 'Iggy', 'Killua', 'Yor', 'Senku', 'Levi']) {
  const b = floor.find(x => x.name.toLowerCase().includes(name.toLowerCase()));
  if (!b) { qa['missing_' + name] = true; continue; }
  await p.evaluate(([x, z]) => window.__office.closeUp(x, 0.62, z, 2.0, 1.25, 0), [b.x, b.z]);
  await p.waitForTimeout(450);
  await p.screenshot({ path: out + `fp6-close-${name.toLowerCase()}.png` });
}
qa.glbAfterCloseups = await p.evaluate(() => window.__office.glbStats());
qa.drawClose = await p.evaluate(() => window.__office.drawCalls());
// FP spawn view + walk + talk (recording beats)
await p.evaluate(() => window.__office.fitView());
await p.keyboard.press('v'); await p.waitForTimeout(800);
qa.glbFP = await p.evaluate(() => window.__office.glbStats());
await p.screenshot({ path: out + 'fp6-desktop-fp.png', animations: 'disabled' });
await p.keyboard.down('w'); await p.waitForTimeout(1600); await p.keyboard.up('w');
await p.keyboard.press('e'); await p.waitForTimeout(900);
await p.screenshot({ path: out + 'fp6-desktop-talk.png', animations: 'disabled' });
qa.talk = await p.evaluate(() => ({ open: !document.getElementById('marco-talk').hidden,
  name: document.getElementById('talk-name').textContent }));
await p.keyboard.press('Escape');
const vid = p.video();
await ctx.close();
if (vid) { const path = await vid.path(); const { renameSync } = await import('node:fs'); renameSync(path, out + 'fp6-recording.webm'); }
// mobile 390 + 320
for (const [w, h, name] of [[390, 780, '390'], [320, 700, '320']]) {
  const [c2, p2] = await page(w, h, true);
  await p2.screenshot({ path: out + `fp6-mobile${name}-overview.png`, animations: 'disabled' });
  await p2.evaluate(() => window.__office.fitView());
  await p2.keyboard.press('v'); await p2.waitForTimeout(800);
  qa['glbMobile' + name] = await p2.evaluate(() => window.__office.glbStats());
  qa['drawMobile' + name] = await p2.evaluate(() => window.__office.drawCalls());
  qa['overflow' + name] = await p2.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await p2.screenshot({ path: out + `fp6-mobile${name}-fp.png`, animations: 'disabled' });
  await c2.close();
}
qa.consoleErrors = errors;
writeFileSync(out + 'fp6-qa.json', JSON.stringify(qa, null, 2));
console.log(JSON.stringify(qa, null, 2));
await browser.close();
