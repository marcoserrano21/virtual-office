#!/usr/bin/env node
// Chibi face QA: serve dist-preview, close-up screenshots of named bots
// (Marco walks over and talks, so the bot turns to face him), desktop +
// mobile, plus a short recording. Usage: node scripts/qa-chibi-faces.mjs [outDir]
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';

const out = process.argv[2] || '/tmp/chibi-faces-qa';
mkdirSync(out, { recursive: true });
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
async function shoot(viewport, label, names, record) {
  const ctx = await browser.newContext({ viewport, recordVideo: record ? { dir: out, size: viewport } : undefined });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(label + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push(label + ': ' + e.message));
  await page.goto(base + '/demo/?perf=fixed', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__office?.ready(), null, { timeout: 30000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(out, label + '-default.png') });
  const rects = await page.evaluate(() => window.__office.botRects());
  for (const name of names) {
    const bot = rects.find((r) => r.name === name);
    if (!bot) { console.log('missing', name); continue; }
    await page.evaluate((id) => window.__office.marcoVisit(id), bot.botId);
    // wait until Marco is talking to this bot (arrival), capped
    await page.waitForFunction((n) => window.__office.marco().talking === n, name, { timeout: 60000 }).catch(() => {});
    const pos = await page.evaluate((id) => window.__office.botPos(id), bot.botId);
    await page.evaluate(([x, z]) => window.__office.closeUp(x, 0.8, z, 3.4, 1.22, 0), [pos.x, pos.z]);
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, `${label}-${name.toLowerCase()}.png`) });
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__office.fitView());
    await page.waitForTimeout(600);
  }
  const calls = await page.evaluate(() => window.__office.drawCalls());
  console.log(label, 'drawCalls', calls);
  await ctx.close();
}
// angle sweep on seated bots to catch a front face, then mobile default
{
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, recordVideo: process.env.RECORD ? { dir: out, size: { width: 1000, height: 700 } } : undefined });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push('sweep: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('sweep: ' + e.message));
  await page.goto(base + '/demo/?perf=fixed', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__office?.ready(), null, { timeout: 30000 });
  await page.waitForTimeout(1000);
  const rects = await page.evaluate(() => window.__office.botRects());
  for (const name of (process.env.NAMES || 'Frieren,Iggy,Yor,Marco').split(',')) {
    const bot = rects.find((r) => r.name === name);
    if (!bot) continue;
    const pos = await page.evaluate((id) => window.__office.botPos(id), bot.botId);
    for (const deg of (process.env.DEGS || '0,90,180,270').split(',').map(Number)) {
      await page.evaluate(([x, z, d]) => window.__office.closeUp(x, 0.8, z, 2.3, 1.18, d), [pos.x, pos.z, deg]);
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(out, `sweep-${name.toLowerCase()}-${deg}.png`) });
    }
  }
  console.log('sweep drawCalls', await page.evaluate(() => window.__office.drawCalls()));
  await ctx.close();
}
await shoot({ width: 390, height: 844 }, 'mobile', [], false);
await browser.close();
server.close();
console.log('console errors:', errors.length ? errors : 'none');
console.log('shots in', out);
