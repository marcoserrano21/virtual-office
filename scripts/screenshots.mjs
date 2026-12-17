#!/usr/bin/env node
// Headless screenshots + idle pixel diff.
//   node scripts/screenshots.mjs [baseUrl] [prefix]
//   ONLY=phone node scripts/screenshots.mjs [baseUrl] [prefix]  (one view plus its demo;
//   panel fit runs when phone is included. ONLY=demo runs just the public demo checks
//   for every view. Default runs every view.)
// Password: SITE_PASSWORD from .dev.vars for localhost, OFFICE_SITE_PASSWORD from env for the live site.
// It is typed into the field but never logged, and no screenshot is taken while it is filled in.
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = (process.argv[2] || 'http://127.0.0.1:8797').replace(/\/$/, '');
const prefix = process.argv[3] || 'local';
// Shots never go in the repo (Marco's rule, 1.8.0): /tmp/office-shots/<prefix>/ unless SHOTS_DIR says otherwise.
const outDir = process.env.SHOTS_DIR || join('/tmp/office-shots', prefix);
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

/**
 * Local only: push one test status, so a check sets up its own state instead of relying on
 * whatever an earlier test left behind. Reads the throwaway STATUS_TOKEN from .dev.vars and
 * never prints it. Lines say "Local test".
 */
async function pushLocal(botId, state, line) {
  if (!isLocal) return false;
  const f = join(root, '.dev.vars');
  const token = existsSync(f) ? readFileSync(f, 'utf8').match(/^STATUS_TOKEN\s*=\s*"?([^"\n]+)"?/m)?.[1] : null;
  if (!token) return false;
  const res = await fetch(`${base}/api/status`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ botId, state, line }) });
  return res.ok;
}
const KURAPIKA_ID = 'e7d6687b-842f-4f23-98d1-dfd8018ac6c3';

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

const ALL_VIEWS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];
const ONLY = (process.env.ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const DEMO_ONLY = ONLY.includes('demo');
const VIEWS = DEMO_ONLY ? ALL_VIEWS : ONLY.length ? ALL_VIEWS.filter((v) => ONLY.includes(v.name)) : ALL_VIEWS;
if (!VIEWS.length) throw new Error(`ONLY=${process.env.ONLY} matches no view (${ALL_VIEWS.map((v) => v.name).join(', ')}, demo)`);

const launchBrowser = () => chromium.launch({
  executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
let browser = await launchBrowser();
const report = { base, results: {} };
const shot = async (page, name) => {
  const p = join(outDir, `${prefix}-${name}.png`);
  try {
    await page.screenshot({ path: p, timeout: 90000, animations: 'disabled' });
  } catch (e) {
    // One retry: after ~20 minutes of software rendering a single screenshot can time
    // out from resource exhaustion alone (batch 7 desktop re-run, office-08). The retry
    // takes the same shot; a second failure still crashes the suite.
    console.log('screenshot timed out, retrying once:', name);
    await page.screenshot({ path: p, timeout: 90000, animations: 'disabled' });
  }
  console.log('saved', p);
  return p;
};

for (const v of DEMO_ONLY ? [] : VIEWS) {
  let ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, hasTouch: v.hasTouch });
  let page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[${v.name} console]`, m.text()); });
  page.on('pageerror', (e) => console.log(`[${v.name} pageerror]`, e.message));

  await page.goto(`${base}/?perf=fixed`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('#pw');
  await shot(page, `${v.name}-1-login`); // empty field
  await page.fill('#pw', password());
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
  if (!page.url().includes('perf=fixed')) await page.goto(`${base}/?perf=fixed`, { waitUntil: 'load', timeout: 120000 });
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

  // Idle pair, 1 s apart (1.4.0). Bots now play ambient loops on purpose: working and
  // waiting bots look busy at their desks, idle bots relax on their break. What must never
  // move is status: every name tag's text and state has to be identical (and its position,
  // when it shows in both frames; tag turns may swap which tags show), and the tag pixels,
  // with every bot body and the TV pictures cut out, must not change at all.
  const tagState = () => page.evaluate(() => [...document.querySelectorAll('#tags .tag')].map((e) => {
    const r = e.getBoundingClientRect();
    return { text: e.textContent, cls: [...e.classList].filter((c) => c !== 'hidden').sort().join(' '), shown: !e.classList.contains('hidden'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  }));
  // Tag turns swap crowded tags by design, and a waiting tag's age ticks by the minute.
  // Screenshot capture itself can take seconds under software rendering, so a pair of
  // frames is not always 1 s apart in wall time. The pixel rule therefore covers only
  // tags with identical text, state and position in both captures. Every other tag's
  // before and after rects are cut out, so a swapped pill cannot pollute a stable one.
  // A swap can also happen while a slow screenshot is being captured, then swap back
  // before the after-capture. Sample tag state through the whole pair window and treat
  // any tag that moved, hid, showed or changed text at any sample as unstable.
  const startTagSampler = () => page.evaluate(() => {
    const read = () => [...document.querySelectorAll('#tags .tag')].map((e) => {
      const r = e.getBoundingClientRect();
      return { text: e.textContent, cls: [...e.classList].filter((c) => c !== 'hidden').sort().join(' '), shown: !e.classList.contains('hidden'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    });
    window.__tagSamples = [read()];
    window.__tagTimer = setInterval(() => window.__tagSamples.push(read()), 250);
  });
  const stopTagSampler = () => page.evaluate(() => { clearInterval(window.__tagTimer); return window.__tagSamples; });
  const stableFromSamples = (samples) => {
    const first = samples[0];
    const mask = [], skip = [];
    first.forEach((t, i) => {
      const rect = (q) => ({ x0: q.x, y0: q.y, x1: q.x + q.w, y1: q.y + q.h });
      const stable = samples.every((s) => { const u = s[i]; return u.shown === t.shown && u.text === t.text && u.cls === t.cls && u.x === t.x && u.y === t.y && u.w === t.w; });
      if (stable && t.shown) mask.push(rect(t));
      else if (!stable) for (const s of samples) if (s[i].shown) skip.push(rect(s[i]));
    });
    return { mask, skip, unstable: first.length - mask.length, samples: samples.length };
  };
  await startTagSampler();
  const tagsA = await tagState();
  const a = await page.screenshot();
  await page.waitForTimeout(1000);
  const b = await page.screenshot();
  const tagsB = await tagState();
  const tagSamples = await stopTagSampler();
  writeFileSync(join(outDir, `${prefix}-${v.name}-5a-idle.png`), a);
  writeFileSync(join(outDir, `${prefix}-${v.name}-5b-idle.png`), b);
  const dpr = v.deviceScaleFactor;
  const scale = (r) => ({ x0: r.x0 * dpr, y0: r.y0 * dpr, x1: r.x1 * dpr, y1: r.y1 * dpr });
  const bots = await page.evaluate(() => window.__office.botRects());
  const tagRects = await page.evaluate(() => [...document.querySelectorAll('.tag:not(.hidden)')].map((e) => { const r = e.getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom }; }));
  const tvs = (await page.evaluate(() => window.__office.tvRects())).map(scale);
  const stable = stableFromSamples(tagSamples);
  const d = diff(a, b, stable.mask.map(scale), [...tvs, ...bots.map(scale), ...stable.skip.map(scale)]);
  // Status text and state never change in an idle pair. Position may, when tag turns
  // swap a crowded cluster; stable-tag pixels above cover the tags that did not move.
  const tagsSame = tagsA.length === tagsB.length && tagsA.every((t, i) => {
    const u = tagsB[i];
    return t.cls === u.cls && t.text.replace(/\d+/g, '#') === u.text.replace(/\d+/g, '#'); // age labels tick by the minute
  });
  // where bots are has to follow the real status: idle bots are on a break, never at a desk
  const idleAtDesk = bots.filter((r) => r.name !== 'Marco' && r.state === 'idle' && !r.area && !r.scenery).map((r) => r.name);
  // and the ambient loops have to actually run: some bot's pixels change over 2.5 s
  const ambientBots = bots.filter((r) => r.name !== 'Marco' && (r.area || r.state === 'waiting')).map(scale);
  await page.waitForTimeout(1500);
  const c2 = await page.screenshot();
  const amb = diff(a, c2, ambientBots, [...tvs, ...tagRects.map(scale)]);
  const ambient = { bots: ambientBots.length, changedPx: amb.maskedNoTv, pass: !ambientBots.length || amb.maskedNoTv > 0 };
  if (d.maskedNoTv || !tagsSame || idleAtDesk.length || !ambient.pass) process.exitCode = 1;
  report.results[v.name] = { overviewChecks, idleDiff: d, tagsSame, idleAtDesk, ambient, states: bots.reduce((m, r) => ((m[r.state] = (m[r.state] || 0) + 1), m), {}) };
  console.log(`[${v.name}] idle diff: full frame ${d.full}/${d.total} px (${((100 * d.full) / d.total).toFixed(3)}%), stable tag pixels (bots, TVs and swapped tags cut out) ${d.maskedNoTv}/${d.maskedNoTvTotal} px changed, unstable tags ${stable.unstable}, tag text/state identical: ${tagsSame}, idle bots at a desk: ${idleAtDesk.length}, ambient motion on ${ambient.bots} bots: ${ambient.changedPx} px`);

  // Strict still check with Reduce motion on (the pre-1.4.0 rule): idle bots and every tag
  // must be pixel-still. Only the TV pictures and working bots may change.
  {
    await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
    await page.check('#opt-motion');
    await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
    await page.waitForTimeout(1500);
    await startTagSampler();
    const ra = await page.screenshot();
    await page.waitForTimeout(1000);
    const rb = await page.screenshot();
    const rtagSamples = await stopTagSampler();
    const rbots = await page.evaluate(() => window.__office.botRects());
    const rtvs = (await page.evaluate(() => window.__office.tvRects())).map(scale);
    const movers = rbots.filter((r) => r.state !== 'idle').map(scale);
    const rstable = stableFromSamples(rtagSamples);
    const rd = diff(ra, rb, [...rbots.filter((r) => r.state === 'idle'), ...rstable.mask].map(scale), [...rtvs, ...movers, ...rstable.skip.map(scale)]);
    report.results[v.name].reduceMotionIdleDiff = rd;
    console.log(`[${v.name}] reduce motion idle diff: idle bot + stable tag regions without TVs, working bots and age-ticked tags ${rd.maskedNoTv}/${rd.maskedNoTvTotal} px, unstable tags ${rstable.unstable}`);
    if (rd.maskedNoTv) process.exitCode = 1;
    await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
    await page.uncheck('#opt-motion');
    await page.evaluate(() => localStorage.removeItem('de.reduceMotion'));
    await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
    await page.waitForTimeout(800);
  }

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

  // 1.3.1: the full turn. Turn to 0, 90, 180 and 270 degrees from the starting view; at each
  // one the tags must not overlap, sit on a band, or cover a bot, and one tap on a showing
  // tag must still open the right card. Then the compass button has to bring the view home.
  {
    const orbit = {};
    for (const deg of [0, 90, 180, 270]) {
      await page.evaluate((d) => window.__office.orbit(d), deg);
      await page.waitForTimeout(1800);
      const h = await page.evaluate(() => window.__office.heading());
      const c = await checks();
      const draws = await page.evaluate(() => window.__office.drawCalls());
      await shot(page, `${v.name}-orbit-${deg}`);
      // tap the first non-Marco tag that is fully on screen and clear of the HUD
      const tp = await page.evaluate((vh) => {
        const ids = window.__office.botRects();
        for (const e of document.querySelectorAll('#tags .tag:not(.hidden):not(.lead)')) {
          const r = e.getBoundingClientRect();
          // 2.3: clear of the real header (the state chips wrap on phones, so it is taller than the old 170px)
          const hudBottom = Math.max(170, document.querySelector('.hud-top').getBoundingClientRect().bottom + 8);
          if (r.left < 8 || r.right > innerWidth - 8 || r.top < hudBottom || r.bottom > vh - 120) continue;
          const bot = ids.find((b) => e.textContent.startsWith(b.name));
          if (bot) return { x: r.left + r.width / 2, y: r.top + r.height / 2, id: bot.botId, name: bot.name };
        }
        return null;
      }, v.viewport.height);
      let tap = { pass: false, reason: 'no tag clear of the HUD' };
      if (tp) {
        if (v.hasTouch) await page.touchscreen.tap(tp.x, tp.y); else await page.mouse.click(tp.x, tp.y);
        await page.waitForTimeout(1200);
        const got = await page.evaluate(() => window.__office.cardFor());
        tap = { bot: tp.name, cardOpen: await page.isVisible('#card'), rightBot: got === tp.id };
        tap.pass = tap.cardOpen && tap.rightBot;
        if (tap.cardOpen) await page.click('#card [data-close]');
        if (!v.hasTouch) await page.mouse.move(5, v.viewport.height - 5);
        await page.waitForTimeout(300);
      }
      const bad = c.tagOverlaps.length + c.bandViolations.length + c.botsOnBands.length;
      orbit[deg] = { heading: h.deg, cut: h.cut, draws, visibleTags: c.visibleTags, tagOverlaps: c.tagOverlaps.length, bandViolations: c.bandViolations.length, botsOnBands: c.botsOnBands.length, tap, pass: !bad && tap.pass && Math.abs(((h.deg - deg + 540) % 360) - 180) <= 1 };
      if (!orbit[deg].pass) { process.exitCode = 1; console.log(`[${v.name}] orbit ${deg} FAILED`, JSON.stringify(c)); }
    }
    // compass: turned a quarter, one press glides home
    await page.evaluate(() => window.__office.orbit(120));
    await page.waitForTimeout(600);
    const turnedClass = await page.evaluate(() => document.getElementById('compass').classList.contains('turned'));
    if (v.hasTouch) { const bb = await page.locator('#compass').boundingBox(); await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); } else await page.click('#compass');
    await page.waitForFunction(() => { const d = window.__office.heading().deg; return d <= 1 || d >= 359; }, null, { timeout: 10000 }).catch(() => {});
    const back = await page.evaluate(() => window.__office.heading());
    orbit.compass = { turnedClass, headingAfter: back.deg, cut: back.cut, pass: turnedClass && (back.deg <= 1 || back.deg >= 359) };
    if (!orbit.compass.pass) process.exitCode = 1;
    if (!v.hasTouch) {
      await page.evaluate(() => window.__office.orbit(200));
      await page.waitForTimeout(500);
      await page.keyboard.press('r');
      await page.waitForFunction(() => { const d = window.__office.heading().deg; return d <= 1 || d >= 359; }, null, { timeout: 10000 }).catch(() => {});
      const k = await page.evaluate(() => window.__office.heading().deg);
      orbit.rKey = { headingAfter: k, pass: k <= 1 || k >= 359 };
      if (!orbit.rKey.pass) process.exitCode = 1;
    }
    report.results[v.name].orbit = orbit;
    console.log(`[${v.name}] orbit:`, JSON.stringify(orbit));
  }

  // Phone gestures through real touch events (1.3.1): a one-finger drag turns the office
  // without sliding it and must not open a card, a two-finger drag slides it, and a
  // two-finger pinch zooms and stays inside the zoom limits.
  if (v.hasTouch) {
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    const h0 = await page.evaluate(() => window.__office.heading().deg);
    const v0 = await page.evaluate(() => window.__office.view());
    await touch('touchStart', [[120, 600]]);
    for (let i = 1; i <= 12; i++) { await touch('touchMove', [[120 + i * 12, 600 - i * 2]]); await page.waitForTimeout(16); }
    await touch('touchEnd', []);
    await page.waitForTimeout(1200);
    const v1 = await page.evaluate(() => window.__office.view());
    const h1 = await page.evaluate(() => window.__office.heading().deg);
    const dragOpenedCard = await page.isVisible('#card');
    if (dragOpenedCard) await page.click('#card [data-close]');
    // two fingers moving together slide the view
    await touch('touchStart', [[150, 560], [240, 560]]);
    for (let i = 1; i <= 12; i++) { await touch('touchMove', [[150 + i * 6, 560 - i * 8], [240 + i * 6, 560 - i * 8]]); await page.waitForTimeout(16); }
    await touch('touchEnd', []);
    await page.waitForTimeout(1200);
    const vPan = await page.evaluate(() => window.__office.view());
    const twoFingerOpenedCard = await page.isVisible('#card');
    if (twoFingerOpenedCard) await page.click('#card [data-close]');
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
    const turned = Math.abs(((h1 - h0 + 540) % 360) - 180);
    const gestures = {
      oneFingerTurned: turned >= 10, turnedDeg: turned, oneFingerKeptTarget: Math.hypot(v1.tx - v0.tx, v1.tz - v0.tz) < 0.05, dragOpenedCard,
      twoFingerSlid: Math.hypot(vPan.tx - v1.tx, vPan.tz - v1.tz) > 0.1, twoFingerOpenedCard,
      pinchOutZoomedIn: v2.dist < v1.dist, pinchInZoomedOut: v3.dist > v2.dist,
      inLimits: [v1, v2, v3].every((q) => q.dist >= q.min - 1e-3 && q.dist <= q.max + 1e-3),
      views: [v0, v1, vPan, v2, v3],
    };
    gestures.pass = gestures.oneFingerTurned && gestures.oneFingerKeptTarget && !dragOpenedCard && gestures.twoFingerSlid && !twoFingerOpenedCard && gestures.pinchOutZoomedIn && gestures.pinchInZoomedOut && gestures.inLimits;
    report.results[v.name].gestures = gestures;
    console.log(`[${v.name}] gestures:`, JSON.stringify({ ...gestures, views: undefined }));
    if (!gestures.pass) process.exitCode = 1;
    // Reduce motion: no glide after letting go of a turn
    await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
    await page.check('#opt-motion');
    await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
    await touch('touchStart', [[120, 600]]);
    for (let i = 1; i <= 10; i++) { await touch('touchMove', [[120 + i * 18, 600]]); await page.waitForTimeout(16); }
    await touch('touchEnd', []);
    const r0 = await page.evaluate(() => window.__office.heading().deg);
    await page.waitForTimeout(700);
    const r1 = await page.evaluate(() => window.__office.heading().deg);
    gestures.reduceMotionNoGlide = { atRelease: r0, after700ms: r1, pass: r0 === r1 };
    if (!gestures.reduceMotionNoGlide.pass) process.exitCode = 1;
    console.log(`[${v.name}] reduce motion, no glide after release:`, JSON.stringify(gestures.reduceMotionNoGlide));
    await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
    await page.uncheck('#opt-motion');
    await page.evaluate(() => localStorage.removeItem('de.reduceMotion'));
    await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
    await page.evaluate(() => window.__office.orbit(0));
    await page.waitForTimeout(600);
    // one tap on a bot's body (not its tag) must open that bot's card too. The pinch above
    // ends fully zoomed out, where every body on the bigger floor sits under a tag, so zoom
    // to the open floor first like a person would.
    await page.evaluate(() => window.__office.focus(0, -2.5, 0.25));
    await page.waitForTimeout(1300);
    const rects = await page.evaluate(() => window.__office.botRects());
    const tagBoxes = await page.evaluate(() => [...document.querySelectorAll('#tags .tag:not(.hidden)')].map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left - 10, t: r.top - 10, r: r.right + 10, b: r.bottom + 10 })));
    const body = rects.find((r) => r.name !== 'Marco' && r.x0 > 20 && r.x1 < v.viewport.width - 20 && r.y0 > 140 && r.y1 < v.viewport.height - 100 &&
      !tagBoxes.some((t) => (r.x0 + r.x1) / 2 > t.l && (r.x0 + r.x1) / 2 < t.r && r.y0 + (r.y1 - r.y0) * 0.8 > t.t && r.y0 + (r.y1 - r.y0) * 0.8 < t.b) &&
      // 1.3.1: and not where another bot's body overlaps it on screen (the one in front wins the tap, as it should)
      !rects.some((o) => o !== r && (r.x0 + r.x1) / 2 > o.x0 && (r.x0 + r.x1) / 2 < o.x1 && r.y0 + (r.y1 - r.y0) * 0.8 > o.y0 && r.y0 + (r.y1 - r.y0) * 0.8 < o.y1));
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

  // cafe close-up (camera only), then the other 1.4.0 rooms, then back to the overview
  await page.evaluate(() => window.__office.focus(-4.6, 6.4, 0.02));
  await page.waitForTimeout(1500);
  await shot(page, `${v.name}-6-cafe`);
  report.results[v.name].cafeChecks = await checks();
  for (const [name, x, z, zoom] of [['meeting', 10.1, 6.4, 0.02], ['library', 15.4, 6.4, 0.02], ['killua-office', 16.0, -9.4, 0.02]]) {
    await page.evaluate(([x, z, k]) => window.__office.focus(x, z, k), [x, z, zoom]);
    await page.waitForTimeout(1500);
    await shot(page, `${v.name}-6-${name}`);
    report.results[v.name][`${name}Checks`] = await checks();
  }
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
  for (const n of ['lelouch', 'gojo', 'will', 'momo', 'yor', 'killua', 'izuku', 'marco']) {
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
  // the waiting card check sets its own state: Kurapika waiting, pushed fresh (local only)
  const kurapikaSet = await pushLocal(KURAPIKA_ID, 'waiting', 'Local test: spec ready for review');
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
  // 2.3 (spec 2.6): the filters are always-on chips above the scene, no panel to open
  await page.click('#panel-filters .fchip[data-filter="working"]');
  await page.waitForTimeout(900);
  const callsAfter = await page.evaluate(() => window.__office.drawCalls());
  r2.filter = { callsBefore, callsAfter, fadedTags: await page.locator('#tags .tag.faded').count(), pass: callsBefore === callsAfter };
  if (!r2.filter.pass) process.exitCode = 1;
  r2.filterChecks = await checks();
  await shot(page, `${v.name}-9-filters`);
  await page.click('#panel-filters .fchip.clear');
  await page.keyboard.press('Escape').catch(() => {});
  // search: "/" on desktop, the search button on phone; arrows, then Enter flies to the bot
  if (v.hasTouch) await page.click('button[data-panel="search"]'); else await page.keyboard.press('/');
  await page.waitForSelector('#search-input', { state: 'visible' });
  await page.fill('#search-input', 'ma');
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  r2.searchResults = await page.locator('#search-results li[role=option]').count();
  await shot(page, `${v.name}-10-search`);
  await page.fill('#search-input', 'kurapika');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1400);
  const waitingCard = await page.evaluate(() => ({
    bot: window.__office.cardFor(),
    ask: !!document.querySelector('#card .ask'),
    href: document.querySelector('#card a.btn')?.getAttribute('href') ?? null,
  }));
  r2.waiting = { ...waitingCard, stateSet: kurapikaSet, pass: waitingCard.ask && /^grokbot:\/\/app\/v1\/agent\?id=/.test(waitingCard.href ?? '') };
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
  await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
  await page.click('#panel-settings input[value="night"]', { force: true });
  await page.waitForTimeout(400);
  await page.$eval('[data-panel="settings"]', (b) => b.click()); // 2.3: Settings lives in the menu (spec 2.6)
  await page.waitForTimeout(2200);
  r2.afterHours = { theme: await page.evaluate(() => document.documentElement.dataset.theme), checks: await checks() };
  await shot(page, `${v.name}-13-afterhours`);
  await page.evaluate(() => localStorage.removeItem('de.light'));
  report.results[v.name].round2 = r2;
  console.log(`[${v.name}] round 2:`, JSON.stringify({ feedItems: r2.feedItems, filter: r2.filter, searchResults: r2.searchResults, waiting: r2.waiting, aboutMe: r2.aboutMe, theme: r2.afterHours.theme }));
  // Recycle the whole browser before the close-up sections. After ~20 minutes of
  // software rendering the renderer wedges and screenshots hang past any timeout
  // (desktop office-04, office-06 and office-08, batches 7 to 9). A fresh context
  // alone did not help, the wedge is in the browser GPU process. A fresh browser
  // and login keeps every remaining check identical, on a renderer that can draw.
  await ctx.close();
  await browser.close();
  browser = await launchBrowser();
  ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, hasTouch: v.hasTouch });
  page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log(`[${v.name} console]`, m.text()); });
  page.on('pageerror', (e) => console.log(`[${v.name} pageerror]`, e.message));
  await page.goto(`${base}/?perf=fixed`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.waitForSelector('#pw');
  await page.fill('#pw', password());
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
  if (!page.url().includes('perf=fixed')) await page.goto(`${base}/?perf=fixed`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  console.log(`[${v.name}] browser recycled before lobby/offices`);

  // ---- 1.5.0: the lobby and main door, then the ten C-suite offices up close ----
  const r5 = { offices: {} };
  await page.evaluate(() => window.__office.focus(3, 11.4, 0.05));
  await page.waitForTimeout(1300);
  await shot(page, `${v.name}-20-lobby`);
  r5.lobbyDraws = await page.evaluate(() => window.__office.drawCalls());
  await page.evaluate(() => window.__office.closeUp(3, 1.0, 11.6, 7.5, 1.22, -8));
  await page.waitForTimeout(1300);
  await shot(page, `${v.name}-21-door`);
  r5.doorDraws = await page.evaluate(() => window.__office.drawCalls());
  const offices = await page.evaluate(() => window.__office.offices());
  for (const [i, o] of offices.entries()) {
    await page.evaluate(([x, d]) => window.__office.closeUp(x, 0.7, -10.2, d, 0.95, 0), [o.cx, v.isMobile ? 9 : 6.5]);
    await page.waitForTimeout(1200);
    const name = o.id.replace(' Office', '').toLowerCase();
    await shot(page, `${v.name}-22-office-${String(i + 1).padStart(2, '0')}-${name}`);
    r5.offices[name] = await page.evaluate(() => window.__office.drawCalls());
  }
  await page.evaluate(() => window.__office.fitView());
  await page.waitForTimeout(900);
  report.results[v.name].lobbyAndOffices = r5;
  console.log(`[${v.name}] 1.5.0 lobby/offices draws:`, JSON.stringify(r5));

  // ---- 1.5.0: the arrival, held on its first frame (the real one plays once per session) ----
  await page.goto(`${base}/?perf=fixed&intro=hold`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  await shot(page, `${v.name}-19-intro-start`);
  const introHeld = await page.evaluate(() => window.__office.intro());
  await page.evaluate(() => window.__office.skipIntro());
  await page.waitForTimeout(900);
  report.results[v.name].intro = { held: introHeld, afterSkip: await page.evaluate(() => window.__office.intro()), view: await page.evaluate(() => window.__office.view()) };
  console.log(`[${v.name}] intro:`, JSON.stringify(report.results[v.name].intro));

  // simulation
  await page.$eval('#sim-btn', (b) => b.click());
  await page.waitForTimeout(14000);
  await shot(page, `${v.name}-4-simulation`);
  report.results[v.name].simulationChecks = await checks();
  const simStates = await page.evaluate(() => window.__office.botRects().map((r) => r.state));
  report.results[v.name].simStates = simStates.reduce((m, s) => ((m[s] = (m[s] || 0) + 1), m), {});

  // ---- 1.5.0: the with field in Simulate work: a meeting, then a handoff walk ----
  const r6 = {};
  await page.evaluate(() => window.__office.simMeet('lelouch'));
  let seated = 0;
  for (let i = 0; i < 24 && seated < 4; i++) {
    await page.waitForTimeout(1500);
    seated = (await page.evaluate(() => window.__office.gathering())).filter((g) => g.kind === 'meeting' && !g.walking).length;
  }
  r6.meeting = await page.evaluate(() => window.__office.gathering());
  await page.evaluate(() => window.__office.focus(10.1, 6.4, 0.02));
  await page.waitForTimeout(1300);
  await shot(page, `${v.name}-23-sim-meeting`);
  r6.meetingDraws = await page.evaluate(() => window.__office.drawCalls());
  // Yor reports to Killua, who is not in Lelouch's meeting (a bot never visits a host who is in a meeting).
  await page.evaluate(() => window.__office.simHandoff('yor'));
  await page.waitForTimeout(1200);
  const walker = (await page.evaluate(() => window.__office.gathering())).find((g) => g.kind === 'visit');
  if (walker) {
    await page.evaluate(([x, z]) => window.__office.focus(x, z, 0.08), [walker.x, walker.z]);
    await page.waitForTimeout(700);
    await shot(page, `${v.name}-24-handoff-walk`);
    const t0 = Date.now();
    // 90 s cap: under slow software rendering the walk runs in dilated sim time and a
    // cross-floor handoff took just over the old 30 s cap on desktop (batch 6 probe:
    // arrived at 30.4 s). The walk itself is the check, not the wall clock.
    for (let i = 0; i < 60; i++) {
      await page.waitForTimeout(1500);
      const g = (await page.evaluate(() => window.__office.gathering())).find((g) => g.kind === 'visit');
      if (!g || !g.walking) { r6.handoffArrived = g || null; r6.handoffS = +((Date.now() - t0) / 1000 + 1.9).toFixed(1); break; }
    }
    if (r6.handoffArrived) {
      await page.evaluate(([x, z]) => window.__office.focus(x, z, 0.02), [r6.handoffArrived.x, r6.handoffArrived.z]);
      await page.waitForTimeout(1200);
      await shot(page, `${v.name}-25-handoff-at-desk`);
    }
  }
  r6.walker = walker || null;
  r6.pass = seated >= 4 && !!walker && !!r6.handoffArrived;
  if (!r6.pass) process.exitCode = 1;
  report.results[v.name].withField = r6;
  console.log(`[${v.name}] with field:`, JSON.stringify({ seated: r6.meeting.filter((g) => !g.walking).length, meetingDraws: r6.meetingDraws, walker: !!walker, arrived: !!r6.handoffArrived, handoffS: r6.handoffS ?? null, pass: r6.pass }));
  await page.$eval('#sim-btn', (b) => b.click());
  await ctx.close();
}
// 1.3.1: panel fit. At 320, 360, 390 and 430 wide, open every popover and sheet and fail if
// any visible element inside it pokes past the panel or the screen, or if text is cut off
// inside its own box (scrollWidth wider than clientWidth).
if (!DEMO_ONLY && VIEWS.some((v) => v.name === 'phone')) {
  const audit = { widths: {} };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[fit pageerror]', e.message));
  await page.goto(`${base}/?perf=fixed`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.fill('#pw', password());
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
  if (!page.url().includes('perf=fixed')) await page.goto(`${base}/?perf=fixed`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 });
  const fit = (sel) => page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root || !root.checkVisibility()) return { sel, missing: true, issues: ['not visible'] };
    const pr = root.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = innerHeight, issues = [];
    const name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') + ' "' + (e.textContent || '').trim().slice(0, 24) + '"';
    if (pr.left < -0.5 || pr.right > vw + 0.5 || pr.top < -0.5 || pr.bottom > vh + 0.5) issues.push(`panel outside screen ${Math.round(pr.left)},${Math.round(pr.top)},${Math.round(pr.right)},${Math.round(pr.bottom)}`);
    if (root.scrollWidth > root.clientWidth + 1) issues.push(`panel scrolls sideways ${root.scrollWidth}>${root.clientWidth}`);
    for (const e of root.querySelectorAll('*')) {
      if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: false }) || e.closest('.sr-only')) continue;
      const cs = getComputedStyle(e);
      if (cs.position === 'fixed') continue;
      const r = e.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // also skips 1px visually hidden screen reader text
      // a sideways scroller (the card's tab strip) may run past its own box on purpose, but not past the panel
      const scroller = e.parentElement && e.parentElement !== root && /auto|scroll/.test(getComputedStyle(e.parentElement).overflowX) ? e.parentElement.getBoundingClientRect() : null;
      const box = scroller ?? pr;
      // 2.3: an item scrolled out of a sideways scroller is clipped by it on purpose (the phone state chips); only check what shows
      let clip = e.parentElement; while (clip && clip !== root && !/auto|scroll/.test(getComputedStyle(clip).overflowX)) clip = clip.parentElement;
      const cr = clip && clip !== root ? clip.getBoundingClientRect() : null;
      if (cr && (r.left < cr.left - 1 || r.right > cr.right + 1)) continue;
      if (r.left < box.left - 1 || r.right > box.right + 1) issues.push(`sticks out sideways: ${name(e)} ${Math.round(r.left)}..${Math.round(r.right)} vs ${Math.round(box.left)}..${Math.round(box.right)}`);
      if (r.left < -1 || r.right > vw + 1) issues.push(`off screen: ${name(e)}`);
      const hasText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (hasText && e.clientWidth > 0 && !/auto|scroll/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1) issues.push(`text wider than its box: ${name(e)} ${e.scrollWidth}>${e.clientWidth}`);
      // clipped without an ellipsis (catches pseudo-element text like the phone feed pill)
      // (an ellipsis only works on plain text, not inside a flex or grid box)
      else if (e.clientWidth > 4 && cs.overflowX === 'hidden' && !(cs.textOverflow === 'ellipsis' && !/flex|grid/.test(cs.display)) && e.scrollWidth > e.clientWidth + 1) issues.push(`text cut off: ${name(e)} ${e.scrollWidth}>${e.clientWidth}`);
    }
    return { sel, w: Math.round(pr.width), h: Math.round(pr.height), issues: [...new Set(issues)].slice(0, 12) };
  }, sel);
  const closeAll = async () => { await page.keyboard.press('Escape').catch(() => {}); await page.evaluate(() => document.querySelectorAll('.icon[aria-expanded="true"]').forEach((b) => b.click())); await page.waitForTimeout(200); };
  for (const w of [320, 360, 390, 430]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.waitForTimeout(900);
    const res = [];
    await closeAll();
    res.push(await fit('.hud-top')); // the header, status pill and toolbar
    // 2.3: the shortcuts list is keyboard only, so its button leaves the phone toolbar (all these widths are phones)
    // 2.3 (spec 2.6): Settings and About open from the menu
    for (const p of ['search', 'menu', 'settings', 'about', 'roster']) {
      await closeAll();
      if (p === 'settings' || p === 'about') { await page.click('#menu-btn'); await page.click(`#panel-menu [data-panel="${p}"]`); }
      else await page.click(`button[data-panel="${p}"]`);
      await page.waitForTimeout(350);
      if (p === 'search') { await page.fill('#search-input', 'a'); await page.waitForTimeout(200); }
      const sel = p === 'roster' ? '#roster' : `#panel-${p}`;
      res.push(await fit(sel));
      if (p === 'settings' && w === 320) await shot(page, 'fit-320-settings');
      if (p === 'settings' && w === 390) await shot(page, 'fit-390-settings');
    }
    await closeAll();
    // activity feed, opened
    if ((await page.getAttribute('#feed-toggle', 'aria-expanded')) !== 'true') await page.click('#feed-toggle');
    await page.waitForTimeout(400);
    res.push(await fit('#feed'));
    await page.click('#feed-toggle');
    // the card sheet: every tab for one bot, plus Marco's own card
    for (const id of [await page.evaluate(() => window.__office.botRects().find((r) => r.name === 'Lelouch').botId), 'marco']) {
      await page.evaluate((id) => window.__office.openCard(id), id);
      await page.waitForTimeout(1000);
      const tabs = await page.locator('#card [role=tab]').count();
      for (let t = 0; t < Math.max(1, tabs); t++) {
        if (tabs) { await page.locator('#card [role=tab]').nth(t).click(); await page.waitForTimeout(150); }
        const r = await fit('#card'); r.sel = `#card ${id === 'marco' ? 'marco' : 'bot'} tab ${t + 1}`; res.push(r);
      }
      if (w === 320 && id !== 'marco') await shot(page, 'fit-320-card');
      await page.click('#card [data-close]');
      await page.waitForTimeout(300);
    }
    audit.widths[w] = res;
    const bad = res.filter((r) => r.issues.length);
    console.log(`[fit ${w}] ${res.length} panels, ${bad.length} with problems`, bad.length ? JSON.stringify(bad) : '');
    if (bad.length) process.exitCode = 1;
  }
  report.results.panelFit = audit;
  await ctx.close();
}
// Public demo: no login, sample data only, and the real office still asks for the password.
for (const v of VIEWS) {
  const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, hasTouch: v.hasTouch });
  const page = await ctx.newPage();
  await page.goto(`${base}/demo/?perf=fixed`, { waitUntil: 'load', timeout: 120000 });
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
  (report.results[v.name] ??= {}).demo = demo;
  console.log(`[${v.name}] demo:`, JSON.stringify({ ...demo, checks: undefined }));
  await ctx.close();
}
await browser.close();
for (const [name, r] of Object.entries(report.results)) {
  for (const k of ['overviewChecks', 'cafeChecks', 'meetingChecks', 'libraryChecks', 'killua-officeChecks', 'loungeChecks', 'simulationChecks', 'filterChecks', 'afterHoursChecks', 'csuiteChecks', 'floorChecks']) {
    const c = k === 'filterChecks' ? r.round2?.filterChecks : k === 'afterHoursChecks' ? r.round2?.afterHours?.checks : k === 'csuiteChecks' || k === 'floorChecks' ? r.round3?.[k] : r[k];
    if (!c) continue;
    const bad = c.tagOverlaps.length + c.bandViolations.length + c.botsOnBands.length;
    if (bad) { console.log(`[${name}] ${k} FAILED`, JSON.stringify(c)); process.exitCode = 1; }
  }
}
writeFileSync(join(outDir, `${prefix}-report.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.results, null, 1));
