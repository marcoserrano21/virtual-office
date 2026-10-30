#!/usr/bin/env node
// Headless screenshots + idle pixel diff.
//   node scripts/screenshots.mjs [baseUrl] [prefix]
// Password: SITE_PASSWORD from .dev.vars for localhost, OFFICE_SITE_PASSWORD from env for the live site.
// It is typed into the field but never logged, and no screenshot is taken while it is filled in.
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = (process.argv[2] || 'http://127.0.0.1:8787').replace(/\/$/, '');
const prefix = process.argv[3] || 'local';
const outDir = join(root, 'screenshots');
mkdirSync(outDir, { recursive: true });

const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(base);
function password() {
  if (!isLocal && process.env.OFFICE_SITE_PASSWORD) return process.env.OFFICE_SITE_PASSWORD;
  const f = join(root, '.dev.vars');
  if (existsSync(f)) {
    const m = readFileSync(f, 'utf8').match(/^SITE_PASSWORD=(.*)$/m);
    if (m) return m[1].trim().replace(/^"|"$/g, '');
  }
  throw new Error('no password available');
}

function diff(a, b, rects) {
  const A = PNG.sync.read(a), B = PNG.sync.read(b);
  let full = 0, masked = 0, maskedTotal = 0;
  const inMask = new Uint8Array(A.width * A.height);
  for (const r of rects) {
    for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(A.height, Math.ceil(r.y1)); y++)
      for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(A.width, Math.ceil(r.x1)); x++) inMask[y * A.width + x] = 1;
  }
  for (let i = 0; i < A.width * A.height; i++) {
    const o = i * 4;
    const d = A.data[o] !== B.data[o] || A.data[o + 1] !== B.data[o + 1] || A.data[o + 2] !== B.data[o + 2];
    if (d) full++;
    if (inMask[i]) { maskedTotal++; if (d) masked++; }
  }
  return { width: A.width, height: A.height, total: A.width * A.height, full, masked, maskedTotal };
}

const VIEWS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];

const browser = await chromium.launch({
  executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const report = { base, results: {} };
const shot = async (page, name) => {
  const p = join(outDir, `${prefix}-${name}.png`);
  await page.screenshot({ path: p });
  console.log('saved', p);
  return p;
};

for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, hasTouch: v.hasTouch });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[${v.name} console]`, m.text()); });
  page.on('pageerror', (e) => console.log(`[${v.name} pageerror]`, e.message));

  await page.goto(`${base}/?perf=fixed`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#pw');
  await shot(page, `${v.name}-1-login`); // empty field
  await page.fill('#pw', password());
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
  if (!page.url().includes('perf=fixed')) await page.goto(`${base}/?perf=fixed`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  await shot(page, `${v.name}-2-overview`);

  // idle pair, 1 s apart
  const a = await page.screenshot();
  await page.waitForTimeout(1000);
  const b = await page.screenshot();
  writeFileSync(join(outDir, `${prefix}-${v.name}-5a-idle.png`), a);
  writeFileSync(join(outDir, `${prefix}-${v.name}-5b-idle.png`), b);
  const dpr = v.deviceScaleFactor;
  const bots = await page.evaluate(() => window.__office.botRects());
  const tagRects = await page.evaluate(() => [...document.querySelectorAll('.tag:not(.hidden)')].map((e) => { const r = e.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; }));
  const rects = [...bots.filter((r) => r.state === 'idle'), ...tagRects].map((r) => ({ x0: r.x0 * dpr, y0: r.y0 * dpr, x1: r.x1 * dpr, y1: r.y1 * dpr }));
  const d = diff(a, b, rects);
  report.results[v.name] = { idleDiff: d, states: bots.reduce((m, r) => ((m[r.state] = (m[r.state] || 0) + 1), m), {}) };
  console.log(`[${v.name}] idle diff: full frame ${d.full}/${d.total} px (${((100 * d.full) / d.total).toFixed(3)}%), bot+tag regions ${d.masked}/${d.maskedTotal} px`);

  // open a bot card (Goji if visible, else first non-lead)
  const target = bots.find((r) => r.name === 'Goji') || bots.find((r) => r.name !== 'Marco');
  const cx = (target.x0 + target.x1) / 2, cy = target.y0 + (target.y1 - target.y0) * 0.55;
  if (v.hasTouch) await page.touchscreen.tap(cx, cy); else await page.mouse.click(cx, cy);
  await page.waitForTimeout(1500);
  const cardOpen = await page.isVisible('#card');
  report.results[v.name].cardOpen = cardOpen;
  await shot(page, `${v.name}-3-card`);
  if (cardOpen) await page.click('#card [data-close]');
  if (!v.hasTouch) await page.mouse.move(5, v.viewport.height - 5);

  // simulation
  await page.click('#sim-btn');
  await page.waitForTimeout(14000);
  await shot(page, `${v.name}-4-simulation`);
  const simStates = await page.evaluate(() => window.__office.botRects().map((r) => r.state));
  report.results[v.name].simStates = simStates.reduce((m, s) => ((m[s] = (m[s] || 0) + 1), m), {});
  await page.click('#sim-btn');
  await ctx.close();
}
await browser.close();
writeFileSync(join(outDir, `${prefix}-report.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.results, null, 1));
