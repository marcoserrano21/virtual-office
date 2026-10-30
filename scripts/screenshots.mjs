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

function diff(a, b, rects, skip = []) {
  const A = PNG.sync.read(a), B = PNG.sync.read(b);
  let full = 0, masked = 0, maskedTotal = 0, maskedNoTv = 0, maskedNoTvTotal = 0;
  const inMask = new Uint8Array(A.width * A.height);
  const inSkip = new Uint8Array(A.width * A.height);
  for (const r of skip) {
    for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(A.height, Math.ceil(r.y1)); y++)
      for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(A.width, Math.ceil(r.x1)); x++) inSkip[y * A.width + x] = 1;
  }
  for (const r of rects) {
    for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(A.height, Math.ceil(r.y1)); y++)
      for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(A.width, Math.ceil(r.x1)); x++) inMask[y * A.width + x] = 1;
  }
  for (let i = 0; i < A.width * A.height; i++) {
    const o = i * 4;
    const d = A.data[o] !== B.data[o] || A.data[o + 1] !== B.data[o + 1] || A.data[o + 2] !== B.data[o + 2];
    if (d) full++;
    if (inMask[i]) { maskedTotal++; if (d) masked++; if (!inSkip[i]) { maskedNoTvTotal++; if (d) maskedNoTv++; } }
  }
  // maskedNoTv: bot and tag boxes with the TV pictures cut out (TVs change once a second on purpose)
  return { width: A.width, height: A.height, total: A.width * A.height, full, masked, maskedTotal, maskedNoTv, maskedNoTvTotal };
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
  const checks = async () => page.evaluate(() => ({
    tagOverlaps: window.__office.tagOverlaps(),
    bandViolations: window.__office.bandViolations(),
    botsOnBands: window.__office.botsOnBands(),
    visibleTags: window.__office.visibleTags(),
    onBreak: window.__office.botRects().reduce((m, r) => (r.area && (m[r.area] = (m[r.area] || 0) + 1), m), {}),
  }));
  const overviewChecks = await checks();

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
  const tvs = (await page.evaluate(() => window.__office.tvRects())).map((r) => ({ x0: r.x0 * dpr, y0: r.y0 * dpr, x1: r.x1 * dpr, y1: r.y1 * dpr }));
  // Working bots type and fidget on purpose. Where one sits behind a see-through tag, its
  // motion shows inside the tag box, so those boxes are cut out like the TVs (round 3).
  const movers = bots.filter((r) => r.state !== 'idle').map((r) => ({ x0: r.x0 * dpr, y0: r.y0 * dpr, x1: r.x1 * dpr, y1: r.y1 * dpr }));
  const d = diff(a, b, rects, [...tvs, ...movers]);
  if (d.maskedNoTv) process.exitCode = 1;
  report.results[v.name] = { overviewChecks, idleDiff: d, states: bots.reduce((m, r) => ((m[r.state] = (m[r.state] || 0) + 1), m), {}) };
  console.log(`[${v.name}] idle diff: full frame ${d.full}/${d.total} px (${((100 * d.full) / d.total).toFixed(3)}%), bot+tag regions ${d.masked}/${d.maskedTotal} px, same without the TV pictures and working bots ${d.maskedNoTv}/${d.maskedNoTvTotal} px`);

  // Tag turns (round 3): a crowded-out tag must not stay hidden for good. Watch the idle
  // overview for 40 s; every bot's tag has to show at least once, and no two may overlap.
  {
    const all = await page.evaluate(() => [...document.querySelectorAll('#tags .tag')].map((e) => e.querySelector('.row span:nth-child(2)')?.textContent));
    const seen = new Set();
    let overlapSamples = 0, hiddenAtStart = null;
    const t0 = Date.now();
    while (Date.now() - t0 < 40000) {
      const r = await page.evaluate(() => ({ v: [...document.querySelectorAll('#tags .tag:not(.hidden)')].map((e) => e.querySelector('.row span:nth-child(2)')?.textContent), o: window.__office.tagOverlaps().length }));
      hiddenAtStart ??= all.filter((x) => !r.v.includes(x));
      r.v.forEach((x) => seen.add(x));
      overlapSamples += r.o;
      await page.waitForTimeout(500);
    }
    const neverShown = all.filter((x) => !seen.has(x));
    report.results[v.name].tagTurns = { hiddenAtStart, neverShown, overlapSamples };
    console.log(`[${v.name}] tag turns: hidden at start ${hiddenAtStart.length} (${hiddenAtStart.join(', ')}), never shown in 40 s ${neverShown.length}, overlapping samples ${overlapSamples}`);
    if (neverShown.length || overlapSamples) process.exitCode = 1;
  }

  // Tap test: one synthetic tap (phone) or click (desktop) on Killua must open its card
  // on the first try. On the phone we tap where the name tag sits.
  // If a higher-priority tag (a bot waiting on Marco) hides Killua's tag, test the first bot
  // whose tag is showing instead, and say so in the report. Body taps are tested separately below.
  const shownTags = await page.evaluate(() => [...document.querySelectorAll('#tags .tag:not(.hidden):not(.lead)')].map((e) => e.textContent));
  const tagShown = (r) => shownTags.some((t) => t.startsWith(r.name));
  const killua = bots.find((r) => r.name === 'Killua');
  const target = killua && tagShown(killua) ? killua : bots.find((r) => r.name !== 'Marco' && tagShown(r)) || killua;
  const pt = await page.evaluate((id) => {
    const tag = [...document.querySelectorAll('#tags .tag:not(.hidden)')].find((e) => e.textContent.startsWith(window.__office.botRects().find((r) => r.botId === id).name));
    if (tag) { const r = tag.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, via: 'tag' }; }
    return { ...window.__office.tapPoint(id), via: 'body' };
  }, target.botId);
  if (v.hasTouch) await page.touchscreen.tap(pt.x, pt.y); else await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(1200);
  const cardOpen = await page.isVisible('#card');
  const cardFor = await page.evaluate(() => window.__office.cardFor());
  const tapTest = { bot: target.name, note: target === killua ? undefined : 'Killua tag hidden by a higher-priority tag', via: pt.via, x: Math.round(pt.x), y: Math.round(pt.y), taps: 1, cardOpen, rightBot: cardFor === target.botId, pass: cardOpen && cardFor === target.botId };
  report.results[v.name].tapTest = tapTest;
  console.log(`[${v.name}] tap test:`, JSON.stringify(tapTest));
  if (!tapTest.pass) process.exitCode = 1;
  await shot(page, `${v.name}-3-card`);
  if (cardOpen) await page.click('#card [data-close]');
  if (!v.hasTouch) await page.mouse.move(5, v.viewport.height - 5);

  // Phone gestures through real touch events: a one-finger drag pans and must not open a
  // card, and a two-finger pinch zooms and stays inside the zoom limits.
  if (v.hasTouch) {
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const v0 = await page.evaluate(() => window.__office.view());
    await touch('touchStart', [[200, 600]]);
    for (let i = 1; i <= 12; i++) { await touch('touchMove', [[200 + i * 6, 600 - i * 8]]); await page.waitForTimeout(16); }
    await touch('touchEnd', []);
    await page.waitForTimeout(1200);
    const v1 = await page.evaluate(() => window.__office.view());
    const dragOpenedCard = await page.isVisible('#card');
    await touch('touchStart', [[170, 500], [230, 520]]);
    for (let i = 1; i <= 12; i++) { await touch('touchMove', [[170 - i * 8, 500 - i * 8], [230 + i * 8, 520 + i * 8]]); await page.waitForTimeout(16); }
    await touch('touchEnd', []);
    await page.waitForTimeout(1500);
    const v2 = await page.evaluate(() => window.__office.view());
    // pinch the other way, far past the limit
    await touch('touchStart', [[60, 380], [330, 660]]);
    for (let i = 1; i <= 14; i++) { await touch('touchMove', [[60 + i * 9, 380 + i * 9], [330 - i * 9, 660 - i * 9]]); await page.waitForTimeout(16); }
    await touch('touchEnd', []);
    await page.waitForTimeout(1500);
    const v3 = await page.evaluate(() => window.__office.view());
    const gestures = {
      dragPanned: Math.hypot(v1.tx - v0.tx, v1.tz - v0.tz) > 0.1, dragOpenedCard,
      pinchOutZoomedIn: v2.dist < v1.dist, pinchInZoomedOut: v3.dist > v2.dist,
      inLimits: [v1, v2, v3].every((q) => q.dist >= q.min - 1e-3 && q.dist <= q.max + 1e-3),
      views: [v0, v1, v2, v3],
    };
    gestures.pass = gestures.dragPanned && !dragOpenedCard && gestures.pinchOutZoomedIn && gestures.pinchInZoomedOut && gestures.inLimits;
    report.results[v.name].gestures = gestures;
    console.log(`[${v.name}] gestures:`, JSON.stringify({ ...gestures, views: undefined }));
    if (!gestures.pass) process.exitCode = 1;
    if (dragOpenedCard) await page.click('#card [data-close]');
    // one tap on a bot's body (not its tag) must open that bot's card too. The pinch above
    // ends fully zoomed out, where every body on the bigger floor sits under a tag, so zoom
    // to the open floor first like a person would.
    await page.evaluate(() => window.__office.focus(0, -2.5, 0.25));
    await page.waitForTimeout(1300);
    const rects = await page.evaluate(() => window.__office.botRects());
    const tagBoxes = await page.evaluate(() => [...document.querySelectorAll('#tags .tag:not(.hidden)')].map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left - 10, t: r.top - 10, r: r.right + 10, b: r.bottom + 10 })));
    const body = rects.find((r) => r.name !== 'Marco' && r.x0 > 20 && r.x1 < v.viewport.width - 20 && r.y0 > 140 && r.y1 < v.viewport.height - 100 &&
      !tagBoxes.some((t) => (r.x0 + r.x1) / 2 > t.l && (r.x0 + r.x1) / 2 < t.r && r.y0 + (r.y1 - r.y0) * 0.8 > t.t && r.y0 + (r.y1 - r.y0) * 0.8 < t.b));
    if (!body) { console.log(`[${v.name}] body tap: no bot body clear of tags`); report.results[v.name].bodyTap = { pass: false, reason: "no clear body" }; process.exitCode = 1; }
    if (body) {
      const bx = (body.x0 + body.x1) / 2, by = body.y0 + (body.y1 - body.y0) * 0.8;
      await page.touchscreen.tap(bx, by);
      await page.waitForTimeout(1200);
      const got = await page.evaluate(() => window.__office.cardFor());
      const bodyTap = { bot: body.name, x: Math.round(bx), y: Math.round(by), taps: 1, cardOpen: await page.isVisible('#card'), rightBot: got === body.botId };
      bodyTap.pass = bodyTap.cardOpen && bodyTap.rightBot;
      report.results[v.name].bodyTap = bodyTap;
      console.log(`[${v.name}] body tap:`, JSON.stringify(bodyTap));
      if (!bodyTap.pass) process.exitCode = 1;
      if (bodyTap.cardOpen) await page.click('#card [data-close]');
    }
  }

  // break room close-up (camera only), then back to the overview
  await page.evaluate(() => window.__office.focus(-4.6, 6.4, 0.02));
  await page.waitForTimeout(1500);
  await shot(page, `${v.name}-6-breakroom`);
  report.results[v.name].breakroomChecks = await checks();
  await page.evaluate(() => window.__office.focus(-12.4, 6.4, 0.08));
  await page.waitForTimeout(1500);
  await shot(page, `${v.name}-7-lounge`);
  report.results[v.name].loungeChecks = await checks();

  // ---- round 3: C-suite offices, open floor, close-ups, the profile card ----
  const r3 = {};
  const byName = async (n) => (await page.evaluate(() => window.__office.botRects())).find((r) => r.name.toLowerCase().startsWith(n));
  await page.evaluate(() => window.__office.focus(-6, -9.2, 0.05));
  await page.waitForTimeout(1500);
  await shot(page, `${v.name}-15-csuite`);
  r3.csuiteChecks = await checks();
  await page.evaluate(() => window.__office.focus(2, -2.8, 0.3));
  await page.waitForTimeout(1500);
  await shot(page, `${v.name}-16-openfloor`);
  r3.floorChecks = await checks();
  for (const n of ['gojo', 'yor']) {
    const b = await byName(n);
    const p = await page.evaluate((id) => window.__office.botPos(id), b.botId);
    await page.evaluate(([x, z]) => window.__office.focus(x, z, 0), [p.x, p.z]);
    await page.waitForTimeout(1300);
    await shot(page, `${v.name}-17-${n}`);
  }
  await page.evaluate(() => window.__office.focus(0, 0, 1));
  await page.waitForTimeout(900);
  // every tab of the card for these bots, plus Marco's own card
  r3.cards = {};
  for (const n of ['lelouch', 'gojo', 'rohan', 'yor', 'marco']) {
    const id = n === 'marco' ? 'marco' : (await byName(n)).botId;
    await page.evaluate((id) => window.__office.openCard(id), id);
    await page.waitForTimeout(1300);
    const tabs = await page.locator('#card [role=tab]').allTextContents();
    for (let t = 0; t < tabs.length; t++) {
      await page.locator('#card [role=tab]').nth(t).click();
      await page.waitForTimeout(200);
      await shot(page, `${v.name}-18-card-${n}-${t + 1}-${tabs[t].toLowerCase().replace(/\W+/g, '')}`);
    }
    r3.cards[n] = { tabs, numbers: await page.evaluate(() => /\b\d+\s*\/\s*\d+\b|★|●●/.test(document.querySelector('#card [data-tab="skills"].tabpanel')?.textContent ?? '')) };
    await page.click('#card [data-close]');
    await page.waitForTimeout(300);
  }
  // keyboard: right arrow moves to the next tab, down selects an item, Tab stays inside, Esc closes
  {
    const b = await byName('gojo');
    await page.evaluate((id) => window.__office.openCard(id), b.botId);
    await page.waitForTimeout(1300);
    const sel = () => page.evaluate(() => document.querySelector('#card [role=tab][aria-selected=true]')?.dataset.tab);
    const k = { start: await sel() };
    await page.keyboard.press('ArrowRight'); k.afterRight = await sel();
    await page.keyboard.press('ArrowRight'); k.afterRight2 = await sel();
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown'); k.downFocus = await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 40));
    let inside = true;
    for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); inside = inside && await page.evaluate(() => !!document.activeElement?.closest('#card')); }
    k.trapHeld = inside;
    // Team names jump to that bot
    await page.locator('#card [data-jump]').first().click();
    await page.waitForTimeout(1300);
    k.jumpedTo = await page.evaluate(() => window.__office.cardFor());
    k.jumpOk = k.jumpedTo !== b.botId && !!k.jumpedTo;
    await page.locator('#card [role=tab]').first().focus();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    k.escClosed = !(await page.isVisible('#card'));
    k.pass = k.start === 'role' && k.afterRight === 'resp' && k.afterRight2 === 'team' && !!k.downFocus && k.trapHeld && k.jumpOk && k.escClosed;
    r3.keyboard = k;
    if (!k.pass) process.exitCode = 1;
  }
  r3.noRatings = Object.values(r3.cards).every((c) => !c.numbers);
  if (!r3.noRatings) process.exitCode = 1;
  report.results[v.name].round3 = r3;
  console.log(`[${v.name}] round 3:`, JSON.stringify({ keyboard: r3.keyboard, noRatings: r3.noRatings, tabs: Object.fromEntries(Object.entries(r3.cards).map(([k2, c]) => [k2, c.tabs.length])) }));

  // ---- round 2 UI: feed, filters, search, waiting card, About Me, after hours ----
  await page.evaluate(() => window.__office.focus(0, 0, 1));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const r2 = {};
  // activity feed (open by default on desktop, collapsed on phone)
  if (v.hasTouch) await page.click('#feed-toggle');
  await page.waitForTimeout(400);
  r2.feedItems = await page.locator('#feed-list li button').count();
  await shot(page, `${v.name}-8-feed`);
  if (v.hasTouch) await page.click('#feed-toggle');
  // filters: same draw calls with and without a filter
  const callsBefore = await page.evaluate(() => window.__office.drawCalls());
  await page.click('button[data-panel="filters"]');
  await page.click('#panel-filters .fchip[data-filter="working"]');
  await page.waitForTimeout(900);
  const callsAfter = await page.evaluate(() => window.__office.drawCalls());
  r2.filter = { callsBefore, callsAfter, fadedTags: await page.locator('#tags .tag.faded').count(), pass: callsBefore === callsAfter };
  if (!r2.filter.pass) process.exitCode = 1;
  r2.filterChecks = await checks();
  await shot(page, `${v.name}-9-filters`);
  await page.click('#panel-filters .fchip.clear');
  await page.keyboard.press('Escape').catch(() => {});
  if (await page.isVisible('#panel-filters')) await page.click('button[data-panel="filters"]');
  // search: "/" on desktop, the search button on phone; arrows, then Enter flies to the bot
  if (v.hasTouch) await page.click('button[data-panel="search"]'); else await page.keyboard.press('/');
  await page.waitForSelector('#search-input', { state: 'visible' });
  await page.fill('#search-input', 'ma');
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  r2.searchResults = await page.locator('#search-results li[role=option]').count();
  await shot(page, `${v.name}-10-search`);
  await page.fill('#search-input', 'shikamaru');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1400);
  const waitingCard = await page.evaluate(() => ({
    bot: window.__office.cardFor(),
    ask: !!document.querySelector('#card .ask'),
    href: document.querySelector('#card a.btn')?.getAttribute('href') ?? null,
  }));
  r2.waiting = { ...waitingCard, pass: waitingCard.ask && /^grokbot:\/\/app\/v1\/agent\?id=/.test(waitingCard.href ?? '') };
  if (!r2.waiting.pass) process.exitCode = 1;
  await shot(page, `${v.name}-11-waiting`);
  await page.click('#card [data-close]');
  // About Me: tap Marco's tag
  await page.evaluate(() => window.__office.focus(0, 0, 1));
  await page.waitForTimeout(900);
  const marcoTag = page.locator('#tags .tag.lead');
  const mb = await marcoTag.boundingBox();
  if (mb) { if (v.hasTouch) await page.touchscreen.tap(mb.x + mb.width / 2, mb.y + mb.height / 2); else await page.mouse.click(mb.x + mb.width / 2, mb.y + mb.height / 2); }
  if (!v.hasTouch) await page.mouse.move(5, v.viewport.height - 5);
  await page.waitForTimeout(900);
  r2.aboutMe = { open: await page.isVisible('#card.me'), chips: await page.locator('#card .chip.pj').count() };
  r2.aboutMe.pass = r2.aboutMe.open && r2.aboutMe.chips === 6;
  if (!r2.aboutMe.pass) process.exitCode = 1;
  await shot(page, `${v.name}-12-aboutme`);
  if (r2.aboutMe.open) await page.click('#card [data-close]');
  // after hours (manual toggle), then back to the fixed day look
  await page.click('button[data-panel="settings"]');
  await page.click('#panel-settings input[value="night"]', { force: true });
  await page.waitForTimeout(400);
  await page.click('button[data-panel="settings"]');
  await page.waitForTimeout(2200);
  r2.afterHours = { theme: await page.evaluate(() => document.documentElement.dataset.theme), checks: await checks() };
  await shot(page, `${v.name}-13-afterhours`);
  await page.evaluate(() => localStorage.removeItem('de.light'));
  report.results[v.name].round2 = r2;
  console.log(`[${v.name}] round 2:`, JSON.stringify({ feedItems: r2.feedItems, filter: r2.filter, searchResults: r2.searchResults, waiting: r2.waiting, aboutMe: r2.aboutMe, theme: r2.afterHours.theme }));
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 });
  await page.waitForTimeout(1500);

  // simulation
  await page.click('#sim-btn');
  await page.waitForTimeout(14000);
  await shot(page, `${v.name}-4-simulation`);
  report.results[v.name].simulationChecks = await checks();
  const simStates = await page.evaluate(() => window.__office.botRects().map((r) => r.state));
  report.results[v.name].simStates = simStates.reduce((m, s) => ((m[s] = (m[s] || 0) + 1), m), {});
  await page.click('#sim-btn');
  await ctx.close();
}
// Public demo: no login, sample data only, and the real office still asks for the password.
for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, hasTouch: v.hasTouch });
  const page = await ctx.newPage();
  await page.goto(`${base}/demo/?perf=fixed`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  const demo = await page.evaluate(() => ({
    banner: document.getElementById('demo-banner')?.textContent?.trim() ?? null,
    bannerVisible: !document.getElementById('demo-banner')?.hidden,
    uuids: (document.documentElement.outerHTML.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g) || []).length,
  }));
  demo.checks = await page.evaluate(() => ({ tagOverlaps: window.__office.tagOverlaps(), bandViolations: window.__office.bandViolations(), botsOnBands: window.__office.botsOnBands() }));
  await shot(page, `${v.name}-14-demo`);
  const res = await page.request.get(`${base}/`, { maxRedirects: 0 });
  demo.realOfficeStatus = res.status();
  const api = await page.request.get(`${base}/api/state`, { maxRedirects: 0 });
  demo.apiStatus = api.status();
  demo.pass = demo.banner === 'Sample data. Not live.' && demo.bannerVisible && demo.uuids === 0 && demo.realOfficeStatus !== 200 && demo.apiStatus !== 200 &&
    !demo.checks.tagOverlaps.length && !demo.checks.bandViolations.length && !demo.checks.botsOnBands.length;
  if (!demo.pass) process.exitCode = 1;
  report.results[v.name].demo = demo;
  console.log(`[${v.name}] demo:`, JSON.stringify({ ...demo, checks: undefined }));
  await ctx.close();
}
await browser.close();
for (const [name, r] of Object.entries(report.results)) {
  for (const k of ['overviewChecks', 'breakroomChecks', 'loungeChecks', 'simulationChecks', 'filterChecks', 'afterHoursChecks', 'csuiteChecks', 'floorChecks']) {
    const c = k === 'filterChecks' ? r.round2?.filterChecks : k === 'afterHoursChecks' ? r.round2?.afterHours?.checks : k === 'csuiteChecks' || k === 'floorChecks' ? r.round3?.[k] : r[k];
    if (!c) continue;
    const bad = c.tagOverlaps.length + c.bandViolations.length + c.botsOnBands.length;
    if (bad) { console.log(`[${name}] ${k} FAILED`, JSON.stringify(c)); process.exitCode = 1; }
  }
}
writeFileSync(join(outDir, `${prefix}-report.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.results, null, 1));
