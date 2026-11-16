#!/usr/bin/env node
// Phase 1 screenshots: waiting banner, blocked tag, "No update yet", the filter chips, phone. Local only.
//   node scripts/shots-p1.mjs http://127.0.0.1:8797
// Uses the local SITE_PASSWORD from .dev.vars (typed, never logged) and the /demo/ build.
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
const base = (process.argv[2] || 'http://127.0.0.1:8797').replace(/\/$/, '');
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(base)) { console.error('local only'); process.exit(1); }
const pw = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^SITE_PASSWORD=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const outDir = process.env.SHOTS_DIR || '/tmp/office-shots/p1'; // never in the repo
mkdirSync(outDir, { recursive: true });
const FERN = '9a0beac9-176c-4652-b57b-5699eab0d92e', CLIP = 'd950075f-4c90-4536-9dca-b4f8f7652817', KURAPIKA = 'e7d6687b-842f-4f23-98d1-dfd8018ac6c3';
const out = [];
const browser = await chromium.launch();
async function ready(page) {
  await page.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 });
  await page.waitForTimeout(2500);
}
async function shot(page, name) { const p = `${outDir}/p1-${name}.png`; await page.screenshot({ path: p }); out.push(p); }
async function card(page, id, name) {
  await page.evaluate((i) => window.__office.openCard(i), id);
  await page.waitForTimeout(1800);
  await shot(page, name);
  const txt = await page.locator('#card').innerText().catch(() => '');
  if (await page.isVisible('#card [data-close]')) await page.click('#card [data-close]');
  await page.waitForTimeout(400);
  return txt;
}
const VIEWS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];
const report = {};
try {
  for (const v of VIEWS) {
    const ctx = await browser.newContext(v);
    const page = await ctx.newPage();
    // Local office with seeded statuses.
    await page.goto(`${base}/?perf=fixed`, { waitUntil: 'networkidle' });
    await page.fill('#pw', pw);
    await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
    if (!page.url().includes('perf=fixed')) await page.goto(`${base}/?perf=fixed`, { waitUntil: 'load' });
    await ready(page);
    await shot(page, `local-${v.name}-1-banner`);
    report[`local-${v.name}`] = {
      banner: await page.locator('#needs').isVisible() ? await page.locator('#needs').innerText() : '(hidden)',
      summary: await page.locator('#summary').innerText().catch(() => ''),
      pill: await page.locator('.pill, #live').first().innerText().catch(() => ''),
      fern: await card(page, FERN, `local-${v.name}-2-blocked-fern`),
      clip: await card(page, CLIP, `local-${v.name}-3-no-update-yet-clipbot`),
      kurapika: await card(page, KURAPIKA, `local-${v.name}-4-waiting-kurapika`),
    };
    // The filter chips, by state kind, with the separate "No update" chip.
    await page.click('[data-panel="filters"]');
    await page.waitForTimeout(800);
    await shot(page, `local-${v.name}-5-filter-chips`);
    report[`local-${v.name}`].chips = (await page.locator('#panel-filters .fchip:not(.clear)').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
    await page.click('[data-panel="filters"]');
    await page.waitForTimeout(400);
    // Demo build: has the 5h and 26h waits, a blocked bot and a never-pushed bot.
    await page.goto(`${base}/demo/?perf=fixed`, { waitUntil: 'load' });
    await ready(page);
    await shot(page, `demo-${v.name}-1-banner-levels`);
    report[`demo-${v.name}`] = { banner: await page.locator('#needs').isVisible() ? await page.locator('#needs').innerText() : '(hidden)', summary: await page.locator('#summary').innerText().catch(() => '') };
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(JSON.stringify(report, null, 1));
console.log(out.join('\n'));
