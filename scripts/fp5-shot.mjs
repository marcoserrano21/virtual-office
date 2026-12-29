// FP5 evidence: GLB chibi lineup close-ups (all cast), minimap legibility,
// mobile/desktop FP, QA measurements, recording. Headless labeled.
import { chromium } from 'playwright';
import { writeFileSync, existsSync } from 'node:fs';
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
  return [ctx, p];
}
const qa = {};
let [ctx, p] = await page(760, 520, false, false);
// wait for GLB loads (staggered ~5s for all 29)
await p.waitForFunction(() => window.__office.glbStats().loaded >= 29, null, { timeout: 60000 }).catch(() => {});
qa.glb = await p.evaluate(() => window.__office.glbStats());
await p.waitForTimeout(800);
await p.screenshot({ path: out + 'fp5-desktop-overview.png', timeout: 120000, animations: 'disabled' });
// close-ups every cast member (GLB swaps in when camera near)
const floor = await p.evaluate(() => window.__office.floor());
qa.cast = floor.map(b => b.name);
for (const b of floor) {
  const slug0 = b.name.toLowerCase().replace(/[^a-z]+/g, '-');
  if (existsSync(out + `fp5-close-${slug0}.png`)) continue;
  await p.evaluate(([x, z]) => window.__office.closeUp(x, 0.62, z, 2.0, 1.25, 0), [b.x, b.z]);
  await p.waitForTimeout(300);
  const slug = b.name.toLowerCase().replace(/[^a-z]+/g, '-');
  await p.screenshot({ path: out + `fp5-close-${slug}.png` });
}
qa.glbAfterCloseups = await p.evaluate(() => window.__office.glbStats());
qa.drawCallsClose = await p.evaluate(() => window.__office.drawCalls());
// FP walk + minimap + talk + crouch (recording beats)
await p.evaluate(() => window.__office.fitView());
await p.keyboard.press('v'); await p.waitForTimeout(700);
await p.screenshot({ path: out + 'fp5-desktop-fp-minimap.png', timeout: 120000, animations: 'disabled' });
await p.keyboard.down('w'); await p.waitForTimeout(1800); await p.keyboard.up('w');
await p.keyboard.down('Shift'); await p.keyboard.down('w'); await p.waitForTimeout(900);
await p.keyboard.up('w'); await p.keyboard.up('Shift');
await p.keyboard.press('e'); await p.waitForTimeout(900);
await p.screenshot({ path: out + 'fp5-desktop-talk.png', timeout: 120000, animations: 'disabled' });
qa.talk = await p.evaluate(() => ({ open: !document.getElementById('marco-talk').hidden,
  name: document.getElementById('talk-name').textContent,
  panel: (() => { const r = document.getElementById('marco-talk').getBoundingClientRect(); return { w: r.width, h: r.height, vh: innerHeight }; })() }));
await p.keyboard.press('Escape'); await p.waitForTimeout(400);
await p.keyboard.down('Control'); await p.waitForTimeout(700);
await p.screenshot({ path: out + 'fp5-desktop-crouch.png', timeout: 120000, animations: 'disabled' });
await p.keyboard.up('Control');
await p.keyboard.press(' '); await p.waitForTimeout(500);
await p.keyboard.press('v'); await p.waitForTimeout(700);
qa.drawCallsOverview = await p.evaluate(() => window.__office.drawCalls());
qa.overflowDesktop = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
await ctx.close();
// mobile 390 + 320 + landscape
for (const [w, h, name] of [[390, 780, '390'], [320, 700, '320'], [780, 390, 'landscape']]) {
  const [c2, m] = await page(w, h, true);
  await m.waitForFunction(() => window.__office.glbStats().loaded >= 6, null, { timeout: 30000 }).catch(() => {});
  await m.evaluate(() => document.getElementById('fp-toggle').click());
  await m.waitForTimeout(1200);
  await m.screenshot({ path: out + `fp5-mobile${name}-fp.png` });
  qa['mobile' + name] = await m.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - innerWidth,
    minimap: !document.getElementById('fp-minimap').hidden,
    compass: !document.getElementById('fp-compass').hidden,
    glb: window.__office.glbStats(),
    draws: window.__office.drawCalls(),
  }));
  await c2.close();
}
qa.consoleErrors = errors.slice(0, 10);
writeFileSync(out + 'fp5-qa.json', JSON.stringify(qa, null, 2));
console.log(JSON.stringify(qa, null, 2));
await browser.close();
