#!/usr/bin/env node
// Chibi hair QA (3.6.2): serve dist-preview, front close-up of every
// character (Marco placed south, bot turns to him, Marco moved away),
// desktop + mobile defaults, recording. Usage:
//   node scripts/qa-chibi-hair.mjs [outDir]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';

const out = process.argv[2] || '/tmp/chibi-hair-qa';
mkdirSync(join(out, 'lineup'), { recursive: true });
const root = join(process.cwd(), 'dist-preview');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  try {
    const data = await readFile(join(root, p));
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end('nf'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
console.log('serving', base);

const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({
  viewport: { width: 800, height: 560 },
  recordVideo: process.env.RECORD ? { dir: out, size: { width: 800, height: 560 } } : undefined,
});
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base + '/demo/?perf=fixed', { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.__office?.ready(), null, { timeout: 30000 });
await page.waitForTimeout(1200);
await page.screenshot({ path: join(out, 'desktop-default.png'), timeout: 30000 });
// QA framing: stop camera following Marco, hide HUD/talk overlays for close-ups
await page.evaluate(() => {
  const follow = document.querySelector('#marco-follow');
  if (follow?.getAttribute('aria-pressed') === 'true') follow.click();
  const style = document.createElement('style');
  style.textContent = '#marco-talk,.hud,#tags,.topbar,.feed,.zoom-controls,.sample-banner{display:none!important}';
  document.head.appendChild(style);
});

const rects = await page.evaluate(() => window.__office.botRects());
console.log('bots', rects.length);
const only = process.env.NAMES ? process.env.NAMES.split(',') : null;
for (const bot of rects.filter((r) => !only || only.includes(r.name))) { console.log('shot', bot.name);
  const slug = bot.name.toLowerCase().replace(/[^a-z]+/g, '-');
  if (bot.name !== 'Marco') {
    const pos = await page.evaluate((id) => window.__office.botPos(id), bot.botId);
    await page.evaluate(([x, z]) => window.__office.marcoPlace(x, z), [pos.x, pos.z + 0.6]);
    await page.evaluate((id) => window.__office.marcoOpenTalk(id), bot.botId);
    await page.waitForTimeout(250);
    await page.evaluate(([x, z]) => window.__office.marcoPlace(x + 0.4, z - 0.7), [pos.x, pos.z]);
    await page.evaluate(([x, z]) => window.__office.closeUp(x, 0.82, z, 2.1, 1.18, 0), [pos.x, pos.z]);
  } else {
    const pos = await page.evaluate((id) => window.__office.botPos(id), bot.botId);
    await page.evaluate(([x, z]) => window.__office.closeUp(x, 0.82, z, 2.1, 1.18, 0), [pos.x, pos.z]);
  }
  await page.waitForTimeout(380);
  await page.screenshot({ path: join(out, 'lineup', slug + '.png'), clip: { x: 230, y: 30, width: 340, height: 440 } });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
}
console.log('drawCalls', await page.evaluate(() => window.__office.drawCalls()));
await ctx.close();

const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const mpage = await mctx.newPage();
mpage.on('console', (m) => { if (m.type() === 'error') errors.push('mobile: ' + m.text()); });
mpage.on('pageerror', (e) => errors.push('mobile: ' + e.message));
await mpage.goto(base + '/demo/?perf=fixed', { waitUntil: 'networkidle' });
await mpage.waitForFunction(() => window.__office?.ready(), null, { timeout: 30000 });
await mpage.waitForTimeout(1200);
await mpage.screenshot({ path: join(out, 'mobile-default.png'), timeout: 30000 });
await mctx.close();

await browser.close();
server.close();
console.log('console errors:', errors.length ? errors : 'none');
console.log('shots in', out);
