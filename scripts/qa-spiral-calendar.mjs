#!/usr/bin/env node
// Spiral calendar QA (3.6.3): serve dist-preview demo-ops, desktop + mobile,
// filter, day sheet (stacked day), month flip, sort, keyboard, recording.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';

const out = process.argv[2] || '/tmp/spiral-qa';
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
const browser = await chromium.launch();
const errors = [];

async function tour(viewport, label, record) {
  const ctx = await browser.newContext({ viewport, recordVideo: record ? { dir: out, size: viewport } : undefined });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  await page.goto(`${base}/demo/demo-ops.html#calendar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sp-page');
  await page.locator('#calendar').scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(out, `${label}-default.png`) });
  const checks = await page.evaluate(() => ({
    rings: document.querySelectorAll('.sp-ring').length,
    dow: [...document.querySelectorAll('.sp-dow span')].map((s) => s.textContent).join(','),
    today: !!document.querySelector('.sp-cell.is-today'),
    overflow: !!document.querySelector('.sp-overflow'),
    overdue: !!document.querySelector('.sp-tile-flag.is-overdue'),
    done: !!document.querySelector('.sp-tile-flag.is-done'),
    total: document.querySelector('.sp-total')?.textContent.trim(),
    hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  }));
  console.log(label, JSON.stringify(checks));
  const expectedNotes = {
    all: '0 real · 15 sample dates',
    clients: '0 real · 6 sample client dates',
    projects: '0 real · 4 sample project dates',
    business: '0 real · 5 sample business dates',
  };
  for (const [filter, expected] of Object.entries(expectedNotes)) {
    await page.click(`[data-spiral-filter="${filter}"]`);
    await page.waitForTimeout(250);
    const note = await page.locator('.sp-sample-note').textContent();
    console.log(label, filter, note);
    if (note !== expected) throw new Error(`${label} ${filter} count line: expected "${expected}", got "${note}"`);
    if (filter === 'clients') await page.screenshot({ path: join(out, `${label}-clients.png`) });
  }
  await page.click('[data-spiral-filter="all"]');
  await page.waitForTimeout(400);
  // Open stacked day (overflow cell)
  const stackDay = await page.evaluate(() => document.querySelector('.sp-overflow')?.closest('[data-spiral-day]')?.dataset.spiralDay);
  if (stackDay) {
    await page.click(`[data-spiral-day="${stackDay}"]`);
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(out, `${label}-day-sheet.png`) });
    const sheetRows = await page.locator('.sp-sheet .sp-row').count();
    console.log(label, 'sheet day', stackDay, 'rows', sheetRows);
    await page.click('[data-spiral-sheet-close]');
    await page.waitForTimeout(300);
  }
  // Next 3 days only: heading present, no sort control, rows within window
  const next3 = await page.evaluate(() => ({
    head: document.querySelector('.sp-upcoming-head h4')?.textContent.trim(),
    sort: !!document.querySelector('[data-spiral-sort]'),
    rows: [...document.querySelectorAll('.sp-upcoming .sp-row-when')].map((e) => e.textContent.trim()),
    navGap: getComputedStyle(document.querySelector('.sp-nav')).gap,
  }));
  console.log(label, 'next3', JSON.stringify(next3));
  if (next3.head !== 'Next 3 days' || next3.sort) throw new Error(`${label} next-3-days head/sort wrong`);
  // Month flip next + keyboard PageDown + arrow focus
  await page.click('[data-spiral-nav="next"]');
  await page.waitForTimeout(650);
  await page.screenshot({ path: join(out, `${label}-next-month.png`) });
  await page.click('[data-spiral-nav="today"]');
  await page.waitForTimeout(400);
  const firstDay = await page.evaluate(() => document.querySelector('.sp-cell.is-today')?.dataset.spiralDay);
  await page.focus(`[data-spiral-day="${firstDay}"]`);
  await page.keyboard.press('ArrowRight');
  const focused = await page.evaluate(() => document.activeElement?.dataset?.spiralDay);
  console.log(label, 'keyboard ArrowRight', firstDay, '->', focused);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(600);
  const monthAfterKeys = await page.evaluate(() => document.querySelector('.sp-month')?.textContent.trim());
  console.log(label, 'month after PageDown', monthAfterKeys);
  await page.click('[data-spiral-nav="today"]');
  await page.waitForTimeout(500);
  await ctx.close();
}

await tour({ width: 1280, height: 900 }, 'desktop', true);
await tour({ width: 390, height: 844 }, 'mobile', false);
await browser.close();
server.close();
console.log('console errors', errors.length, errors);
if (errors.length) process.exit(1);
