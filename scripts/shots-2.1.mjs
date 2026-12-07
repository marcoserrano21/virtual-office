#!/usr/bin/env node
// 2.1 one-tap logging: a browser test plus the review screenshots, on the LOCAL office only.
// Desktop 1280x800 and phone 390x844, light, dark and high contrast (forced colours on desktop).
// Posts the labeled example fixture, then: the Log sheet (focus, 44 px, Sent, toast, Undo, focus
// return), Follow-up needed into Follow-up due (Snooze, undo it, Done), Hours (bad input, the
// running total, the KPI), Paid (the revenue chart), the drawer's "Your log" with Undo, and the
// follow-up rule editor. FAILS on any broken check, a page error, sideways scroll, or three.js.
// Never port 8787. Reads SITE_PASSWORD and STATUS_TOKEN from .dev.vars and never prints them.
//   node scripts/shots-2.1.mjs http://127.0.0.1:8797 /tmp/office-shots/2.1
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const base = (process.argv[2] || 'http://127.0.0.1:8797').replace(/\/$/, '');
const out = process.argv[3] || '/tmp/office-shots/2.1';
const u = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(u.hostname) || u.port === '8787') { console.error('local only, and not port 8787'); process.exit(1); }
if (!out.startsWith('/tmp/')) { console.error('screenshots go under /tmp only'); process.exit(1); }
mkdirSync(out, { recursive: true });
const vars = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8');
const v = (k) => vars.match(new RegExp(`^${k}\\s*=\\s*"?([^"\\n]+)"?`, 'm'))?.[1];
const pw = v('SITE_PASSWORD'), token = v('STATUS_TOKEN');
if (!pw || !token) { console.error('.dev.vars needs SITE_PASSWORD and STATUS_TOKEN'); process.exit(1); }
const fixture = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));
const seed0 = await fetch(`${base}/api/dashboard`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...fixture, generatedAt: Date.now() }) });
if (seed0.status !== 200) { console.error('could not post the example fixture', seed0.status); process.exit(1); }

const VIEWS = [
  { name: 'desktop', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];
const THEMES = [
  { name: 'light', dash: 'light', media: { colorScheme: 'light' } },
  { name: 'dark', dash: 'dark', media: { colorScheme: 'dark' } },
  { name: 'hc', dash: 'light', media: { colorScheme: 'light', contrast: 'more' } },
  { name: 'forced', dash: 'dark', media: { colorScheme: 'dark', forcedColors: 'active' }, desktopOnly: true },
  { name: 'reduced', dash: 'light', media: { colorScheme: 'light', reducedMotion: 'reduce' } },
];
const browser = await chromium.launch({ executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined });
const report = { base, at: new Date().toISOString(), shots: [], checks: [] };
let fails = 0;
const check = (ok, msg) => { report.checks.push({ ok: !!ok, msg }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const save = async (page, name, opts = {}) => { const p = join(out, `${name}.png`); await page.screenshot({ path: p, ...opts }); report.shots.push(p); };
const settle = (page) => page.waitForTimeout(250);
const closed = async (page, id) => { await page.waitForFunction((i) => !document.getElementById(i)?.open, id); await page.waitForTimeout(150); };
const hideToast = (page) => page.evaluate(() => { const t = document.getElementById('toast'); if (t) t.hidden = true; });
const focusIs = (page, sel) => page.evaluate((s) => !!document.activeElement?.matches(s), sel);
/** every visible control in the panel and open dialogs is at least 44 px tall */
const smallTargets = (page) => page.evaluate(() => [...document.querySelectorAll('#panel .btn, #panel [data-log], #panel [data-tap], dialog[open] .btn, #toast:not([hidden]) .btn, dialog[open] input, dialog[open] select, dialog[open] summary')]
  .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => (e.textContent || e.getAttribute('name') || e.tagName).trim().slice(0, 30)));
// taps share one 30-a-minute window (fixed, aligned to the minute), so wait for a fresh one when a view could run over
const tapHits = [];
const freshWindow = async (need) => { const w = Date.now() - (Date.now() % 60000); if (tapHits.filter((x) => x >= w).length + need > 30) await new Promise((r) => setTimeout(r, w + 60000 - Date.now() + 500)); };
/** undo every live tap so the next view starts from the files again (one shared local office) */
async function cleanUp(page) {
  await freshWindow(30);
  await page.evaluate(async () => {
    const d = await (await fetch('/api/dashboard', { credentials: 'same-origin' })).json();
    for (const t of (d.taps || []).filter((x) => !x.undoneAt)) await fetch(`/api/dashboard/tap/${t.id}/undo`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' });
  });
}
/** a motion is off when it has no name or lasts under 20 ms (the global reduce rule) */
const motionOff = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const c = getComputedStyle(e);
  const ms = (v) => Math.max(...v.split(',').map((x) => parseFloat(x) * (x.trim().endsWith('ms') ? 1 : 1000)));
  return (c.animationName === 'none' || ms(c.animationDuration) < 20) && ms(c.transitionDuration) < 20; }, sel);
/** the phone Week menu shows its whole label (Frieren P2-2) */
const weekFits = (page) => page.evaluate(() => { const s = document.querySelector('#log [data-form="hours"] select'); if (!s) return false;
  const c = getComputedStyle(s); const ctx = document.createElement('canvas').getContext('2d'); ctx.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
  const room = s.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - 16; return ctx.measureText(s.options[s.selectedIndex].text).width <= room; });
// the dashboard push allows 6 a minute: space the fixture posts out the same way as the taps
const pushHits = [Date.now()];
const pushWindow = async () => { const w = Date.now() - (Date.now() % 60000); if (pushHits.filter((x) => x >= w).length >= 5) await new Promise((r) => setTimeout(r, w + 60000 - Date.now() + 500)); pushHits.push(Date.now()); };
const rawPost = (f) => fetch(`${base}/api/dashboard`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...f, generatedAt: Date.now() }) });
const postFixture = async (f) => { await pushWindow(); return rawPost(f); };
/** a keyboard focus ring is drawn (outline or box-shadow) on the focused element */
const ringOn = (page) => page.evaluate(() => { const e = document.activeElement; if (!e) return false; const c = getComputedStyle(e); return (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2) || (c.boxShadow && c.boxShadow !== 'none'); });
/** dropped from a sync: the reload and the orphan section, then the full example goes back */
async function orphanShot(page, tag, dropKey, re) {
  const [kind, id] = [dropKey.slice(0, dropKey.indexOf(':')), dropKey.slice(dropKey.indexOf(':') + 1)];
  const list = kind === 'comm' ? 'communications' : kind === 'project' ? 'projects' : 'prospects';
  const drop = await postFixture({ ...fixture, [list]: fixture[list].filter((x) => x.id !== id) });
  check(drop.status === 200, `${tag}: a sync without ${dropKey} is accepted`);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#panel .stack');
  await go(page, 'overview');
  const orph = page.locator('#panel section[aria-labelledby="orph-h"]');
  const txt = (await orph.count()) ? await orph.innerText() : '';
  check(re.test(txt) && /Your taps are kept/.test(txt), `${tag}: taps on a dropped item show under Logged, not in files, by name (${txt.split('\n')[2] ?? ''})`);
  if (await orph.count()) await orph.scrollIntoViewIfNeeded();
  await save(page, `${tag}-11-orphan`);
  check((await postFixture(fixture)).status === 200, `${tag}: the full example sync goes back`);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#panel .stack');
}
async function emptyDrawerShot(page, tag) {
  await go(page, 'projects');
  await page.locator(`#panel [data-item="${SCOPING}"]`).first().click();
  await page.waitForSelector('#drawer .drawer-log');
  check(/Nothing logged yet/.test(await page.locator('#drawer .drawer-log').innerText()), `${tag}: an item with no taps says Nothing logged yet`);
  await page.waitForTimeout(300); // let the drawer finish opening before the shot
  await save(page, `${tag}-12-drawer-empty`);
  await page.keyboard.press('Escape');
  await closed(page, 'drawer');
}
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function unlock(page) {
  await page.goto(`${base}/login`, { waitUntil: 'load' });
  await page.fill('#pw', pw);
  await Promise.all([page.waitForURL((x) => !x.pathname.startsWith('/login')), page.click('button[type=submit]')]);
  await page.goto(`${base}/dashboard`, { waitUntil: 'load' });
  await page.fill('input[type=password]', pw);
  await Promise.all([page.waitForURL((x) => x.pathname === '/dashboard'), page.click('button[type=submit]')]);
  await page.waitForSelector('#panel .stack', { timeout: 15000 });
}
async function go(page, tab) {
  await page.evaluate((t) => { location.hash = t; }, tab);
  await page.waitForSelector(`#tab-${tab}[aria-selected="true"]`, { state: "attached" }); // 2.2: under 720 px the tabs are the bottom bar
  await settle(page);
}
async function openLog(page, key) {
  await page.locator(`#panel [data-log="${key}"]`).first().click();
  await page.waitForSelector('#log[open]');
  await settle(page);
}
const rowText = (page, key) => page.locator(`#panel tr:has([data-item="${key}"])`).innerText();

const BAKERY = 'comm:sample-street-bakery-outreach'; // Draft prepared
const BIKE = 'comm:mock-bike-repair-intro'; // Approved
const SCOPING = 'project:example-river-florist-orders'; // Scoping, a proposal
const DELIVERED = 'project:sample-portfolio-refresh'; // Delivered, hours and paid

for (const vw of VIEWS) {
  for (const th of THEMES) {
    if (th.desktopOnly && vw.name !== 'desktop') continue;
    const tag = `${vw.name}-${th.name}`;
    const full = th.name === 'light';
    await freshWindow(full ? 20 : 8);
    const ctx = await browser.newContext({ viewport: vw.viewport, deviceScaleFactor: vw.deviceScaleFactor, isMobile: vw.isMobile, hasTouch: vw.hasTouch });
    await ctx.addInitScript((d) => { try { localStorage.setItem('dash-theme', d); } catch {} }, th.dash);
    const page = await ctx.newPage();
    const errors = [], threeHits = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // the network-failure check aborts the tap request on purpose (and older builds sent bad hours
    // for a 400); anything else is a failure
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|429/.test(m.text()) && !(/status of 400|net::ERR_FAILED/.test(m.text()) && /\/api\/dashboard\/tap$/.test(m.location()?.url || ''))) errors.push(m.text()); });
    page.on('request', (r) => { if (/three-/.test(r.url())) threeHits.push(r.url()); if (/\/api\/dashboard\/tap(\/|$)/.test(r.url()) && r.method() === 'POST') tapHits.push(Date.now()); });
    await page.emulateMedia(th.media);
    await unlock(page);
    threeHits.length = 0; // the sign-in lands on the office first, which is allowed to load three.js

    // --- the Log sheet on a message: Sent, toast, Undo
    await go(page, 'communications');
    check(await page.locator('#panel [data-log]').count() >= 5, `${tag}: every message row has a Log button`);
    await openLog(page, BAKERY);
    check(await focusIs(page, '#log .tap-btn'), `${tag}: the Log sheet opens with focus on its first tap`);
    if (th.name === 'reduced') check(await motionOff(page, '#log'), `${tag}: reduced motion: the Log sheet opens without animating`);
    check(/Sent/.test(await page.locator('#log .tap-grid').innerText()) && /Follow-up needed/.test(await page.locator('#log .tap-grid').innerText()), `${tag}: a message offers Sent, Replied and Follow-up needed`);
    const small1 = await smallTargets(page);
    check(!small1.length, `${tag}: the Log sheet's targets are at least 44 px${small1.length ? ` (${small1.join(' | ')})` : ''}`);
    if (vw.name === 'phone') {
      const box = await page.locator('#log').boundingBox();
      check(box && Math.abs(box.y + box.height - vw.viewport.height) < 2, `${tag}: on a phone the Log sheet sits at the bottom`);
    }
    await save(page, `${tag}-1-log-sheet`);
    // keyboard focus on the status buttons (Tab moves from Sent to Replied)
    await page.keyboard.press('Tab');
    check(await focusIs(page, '#log [data-tap="replied"]') && await ringOn(page), `${tag}: Tab reaches Replied and draws a focus ring`);
    await save(page, `${tag}-13-focus-ring`);
    await page.keyboard.press('Shift+Tab');
    await page.locator('#log [data-tap="sent"]').click();
    await closed(page, 'log');
    await page.waitForSelector('#toast:not([hidden])');
    check(/Sent logged/.test(await page.locator('#toast').innerText()), `${tag}: a toast says what was logged, with Undo`);
    check(await focusIs(page, `[data-log="${BAKERY}"]`), `${tag}: focus goes back to the row's Log button`);
    check(/Sent/.test(await rowText(page, BAKERY)) && /logged by you/.test(await rowText(page, BAKERY)), `${tag}: the row now reads Sent, logged by you`);
    const chip = await page.evaluate((k) => { const tr = document.querySelector(`#panel tr:has([data-item="${k}"])`);
      // desktop shows the Status column, the phone shows the status under the name: count what is on screen
      const seen = (e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height > 8 && !e.closest('.sr-only');
      const vis = (sel) => [...(tr?.querySelectorAll(sel) ?? [])].filter(seen);
      return { badges: vis('.badge').filter((e) => !/test/i.test(e.textContent)).length, mark: vis('.tap-mark').length === 1, file: vis('.file-was')[0]?.textContent ?? '' }; }, BAKERY);
    check(chip.badges === 1 && chip.mark && chip.file === 'File: Draft prepared.', `${tag}: one status chip, a visible "logged by you", and one line for the file (${chip.badges} chips, "${chip.file}")`);
    if (th.name === 'reduced') check(await motionOff(page, '#toast'), `${tag}: reduced motion: the toast does not slide`);
    await save(page, `${tag}-2-toast`);
    if (full) {
      await page.locator('#toast-undo').click();
      await page.waitForFunction(() => /Undone/.test(document.getElementById('toast-msg').textContent));
      check(/Draft prepared/.test(await rowText(page, BAKERY)) && !/logged by you/.test(await rowText(page, BAKERY)), `${tag}: Undo puts the file status back`);
    }
    await hideToast(page);

    // --- Follow-up needed, then the Follow-up due list
    await openLog(page, BIKE);
    await page.locator('#log [data-tap="followup"]').click();
    await closed(page, 'log');
    await hideToast(page);
    await go(page, 'overview');
    const order = await page.evaluate(() => [...document.querySelectorAll('#panel h2')].map((h) => h.id));
    check(order[0] === 'needs-h' && order[1] === 'fu-h', `${tag}: Follow-up due comes right after Needs you (${order.slice(0, 3).join(', ')})`);
    check(!/Follow-up required/.test(await page.locator('#panel').innerText()), `${tag}: one follow-up term on the page (never "Follow-up required")`);
    const fu = page.locator('#panel .fu');
    check(/Mock Bike Repair/i.test(await fu.innerText()) && /marked it Follow-up needed/.test(await fu.innerText()), `${tag}: the marked message is in Follow-up due`);
    check(/5 business days/.test(await fu.innerText()), `${tag}: the rule shows its default, 5 business days`);
    const edge = await fu.evaluate((el) => { const s = getComputedStyle(el); return [s.borderLeftWidth, s.borderLeftColor, s.borderTopColor]; });
    check(th.name === 'hc' || th.name === 'forced' || edge[0] === '0px', `${tag}: no accent border on Follow-up due (${edge[0]})`);
    const small2 = await smallTargets(page);
    check(!small2.length, `${tag}: overview targets are at least 44 px${small2.length ? ` (${small2.join(' | ')})` : ''}`);
    check(await noSideways(page), `${tag}: nothing scrolls sideways`);
    await save(page, `${tag}-3-followup-due`, { fullPage: true });
    if (full) {
      await fu.locator(`[data-tap="snooze"][data-key="${BIKE}"]`).click();
      await page.waitForSelector('#toast:not([hidden])');
      check(!/Mock Bike Repair/i.test(await page.locator('#panel .fu').innerText()), `${tag}: Snooze 3 days hides it`);
      check(await focusIs(page, '#fu-h, [data-log]'), `${tag}: focus lands on Follow-up due, not the page body`);
      await page.locator('#toast-undo').click();
      await page.waitForFunction(() => /Undone/.test(document.getElementById('toast-msg').textContent));
      check(/Mock Bike Repair/i.test(await page.locator('#panel .fu').innerText()), `${tag}: undoing the snooze brings it back`);
      await hideToast(page);
      // the follow-up rule editor: bad input, save 7, back to 5
      await page.locator('#panel [data-frule-edit]').click();
      await page.waitForSelector('#frule[open]');
      check(await focusIs(page, '#frule-days'), `${tag}: Edit the rule opens with focus on the days`);
      check(await page.locator('#frule .goal-log, #frule-log').count() === 0, `${tag}: the rule editor has no change list (2.2 cut 2)`);
      await page.fill('#frule-days', '0');
      await page.click('#frule-form button[type=submit]');
      check(/1 to 30/.test(await page.locator('#frule-err').innerText()) && await page.getAttribute('#frule-days', 'aria-invalid') === 'true', `${tag}: 0 days is refused with a clear error`);
      await page.fill('#frule-days', '7');
      await save(page, `${tag}-4-rule-editor`);
      await page.click('#frule-form button[type=submit]');
      await closed(page, 'frule');
      check(/7 business days/.test(await page.locator('#panel .fu').innerText()), `${tag}: the saved rule shows on the overview`);
      check(await focusIs(page, '[data-frule-edit]'), `${tag}: focus returns to Edit the rule`);
      await page.locator('#panel [data-frule-edit]').click();
      await page.waitForSelector('#frule[open]');
      await page.fill('#frule-days', '5');
      await page.keyboard.press('Enter');
      await closed(page, 'frule');
      check(/5 business days/.test(await page.locator('#panel .fu').innerText()), `${tag}: the rule is back to 5`);
    }
    await page.locator(`#panel .fu [data-tap="done"][data-key="${BIKE}"]`).click();
    await page.waitForSelector('#toast:not([hidden])');
    check(!/Mock Bike Repair/i.test(await page.locator('#panel .fu').innerText()), `${tag}: Done clears it`);
    await hideToast(page);
    check(/No follow-ups due/.test(await page.locator('#panel .fu').innerText()), `${tag}: an empty Follow-up due says so`);
    await page.locator('#panel .fu').scrollIntoViewIfNeeded();
    await save(page, `${tag}-10-followup-empty`);

    // --- projects: a proposal offers Sent, Replied, Paid; a delivered project Hours and Paid
    await go(page, 'projects');
    await openLog(page, SCOPING);
    const prop = await page.locator('#log-body').innerText();
    check(/Sent/.test(prop) && /Replied/.test(prop) && /Paid/.test(prop) && !/Hours/.test(prop), `${tag}: a proposal offers Sent, Replied and Paid`);
    await page.keyboard.press('Escape');
    await closed(page, 'log');
    check(await focusIs(page, `[data-log="${SCOPING}"]`), `${tag}: Esc closes the sheet and focus goes back`);
    if (full) {
      await openLog(page, DELIVERED);
      if (vw.name === 'phone') check(await weekFits(page), `${tag}: the Week menu shows its whole label on the phone`);
      await page.fill('#log [data-form="hours"] input[name="hours"]', 'abc');
      await page.click('#log [data-form="hours"] button[type=submit]');
      await page.waitForFunction(() => /Not logged/.test(document.getElementById('log-err').textContent));
      check(await page.locator('#log[open]').count() === 1, `${tag}: bad hours are refused and the sheet stays open`);
      await page.fill('#log [data-form="hours"] input[name="hours"]', '2.5');
      check(/2\.5 h of 24 planned, 30 max/.test(await page.locator('#log [data-hours-hint]').innerText()), `${tag}: the sheet shows the week's running total against 24 planned, 30 max`);
      await save(page, `${tag}-5-hours-sheet`);
      await page.click('#log [data-form="hours"] button[type=submit]');
      await closed(page, 'log');
      await hideToast(page);
      await openLog(page, DELIVERED);
      await page.fill('#log [data-form="paid"] input[name="amount"]', '250');
      await page.click('#log [data-form="paid"] button[type=submit]');
      await closed(page, 'log');
      await hideToast(page);
      // the funnel marks what your taps count (Paid, the first Paid per client). 2.3: the funnel lives on Scorecards (Overview de-dupe)
      await go(page, 'scorecards');
      const fn = await page.locator('#panel table.funnel').innerText();
      check(/Logged by you/.test(fn) && !/logged, earlier unknown/.test(fn), `${tag}: the funnel marks logged rows in plain words`);
      check(/Rows marked Logged by you use your taps/.test(await page.locator('#panel').innerText()), `${tag}: the funnel note explains the mark`);
      await page.locator('#panel table.funnel').scrollIntoViewIfNeeded();
      await save(page, `${tag}-8-funnel-logged`);
      // a scorecard before your taps with revenue unknown: the mark says earlier weeks are unknown
      const early = { ...fixture.scorecards[fixture.scorecards.length - 1], week: '2026-10-05', funnel: { ...fixture.scorecards[0].funnel, revenue: { week: null, total: null } } };
      check((await postFixture({ ...fixture, scorecards: [...fixture.scorecards, early] })).status === 200, `${tag}: a sync with an unknown earlier week is accepted`);
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('#panel .stack');
      await go(page, 'scorecards');
      check(/Logged by you\. Earlier weeks unknown\./.test(await page.locator('#panel table.funnel').innerText()), `${tag}: with an unknown earlier week the mark says Earlier weeks unknown`);
      await page.locator('#panel table.funnel').scrollIntoViewIfNeeded();
      await save(page, `${tag}-14-funnel-partial`);
      check((await postFixture(fixture)).status === 200, `${tag}: the example sync goes back`);
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('#panel .stack');
      // the example scorecards are dated 2030, so this week's logged hours get their own week row
      await go(page, 'scorecards');
      const thisWeek = await page.evaluate(() => { const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(Date.now()); const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10); });
      await page.selectOption('#week-select', thisWeek);
      await settle(page);
      const wk = await page.locator('#panel').innerText();
      check(/2\.5 used, 24 planned \/ 30 max \(logged by you\)/.test(wk), `${tag}: the week's hours read the logged hours against 24 planned, 30 max`);
      check(/No scorecard file for this week yet/.test(wk), `${tag}: a week with taps but no scorecard file says so`);
      const hist = await page.locator('#panel section[aria-labelledby="hist-h"]').innerText();
      check(/Logged by you/.test(hist), `${tag}: the scorecard history marks the weeks your taps count in`);
      await save(page, `${tag}-9-scorecards-logged`, { fullPage: true });
      await go(page, 'analytics');
      const rev = await page.locator('#panel figure:has(#ch-rev-t)').innerText();
      check(/Charts use synced facts plus what you log here/.test(await page.locator('#panel').innerText()), `${tag}: Analytics says charts include your taps`);
      check(/\$250/.test(rev) && /including what you logged as Paid/.test(rev) && /not a forecast/i.test(rev), `${tag}: the revenue chart counts the Paid tap, still not a forecast`);
      check(await page.locator('#panel figure.chart').count() === 5, `${tag}: still five charts`);
      await save(page, `${tag}-6-charts`, { fullPage: true });
      // the drawer: Your log, Undo there
      await go(page, 'projects');
      await page.locator(`#panel [data-item="${DELIVERED}"]`).first().click();
      await page.waitForSelector('#drawer[open]');
      await page.waitForSelector('#drawer .drawer-log');
      const dl = await page.locator('#drawer .drawer-log').innerText();
      check(/Your log/.test(dl) && /Paid: \$250/.test(dl) && /Hours: 2\.5 h/.test(dl), `${tag}: the drawer lists the item's taps`);
      await page.waitForTimeout(300);
      await save(page, `${tag}-7-drawer-log`);
      await page.locator('#drawer .drawer-log [data-undo]').first().click();
      await page.waitForFunction(() => document.querySelector('#drawer .tap-row.undone'));
      check(true, `${tag}: Undo in the drawer marks the tap undone and keeps it listed`);
      await page.keyboard.press('Escape');
      await closed(page, 'drawer');
      // an item with nothing logged, then a sync that drops an item keeps its taps by name
      await emptyDrawerShot(page, tag);
      await orphanShot(page, tag, DELIVERED, /Project: Portfolio refresh/);
      // a network failure: the tap is not logged and the toast says so
      await page.route('**/api/dashboard/tap', (r) => r.abort());
      await go(page, 'communications');
      await openLog(page, BIKE);
      await page.locator('#log [data-tap="replied"]').click();
      await page.waitForSelector('#toast:not([hidden])');
      check(/Not logged\. The office did not answer\./.test(await page.locator('#toast').innerText()), `${tag}: a network failure says Not logged, the office did not answer`);
      await page.unroute('**/api/dashboard/tap');
      check(await page.locator('#log[open]').count() === 1, `${tag}: after a network failure the sheet stays open to try again`);
      await page.keyboard.press('Escape');
      await closed(page, 'log');
      await save(page, `${tag}-15-network-error`);
      await hideToast(page);
    } else {
      // look of the Log sheet with forms, and the drawer log, in this theme
      await openLog(page, DELIVERED);
      if (vw.name === 'phone') check(await weekFits(page), `${tag}: the Week menu shows its whole label on the phone`);
      await save(page, `${tag}-5-hours-sheet`);
      await page.keyboard.press('Escape');
      await closed(page, 'log');
      if (th.name !== 'reduced') {
        await emptyDrawerShot(page, tag);
        await orphanShot(page, tag, BAKERY, /Message: Outreach draft for Sample Street Bakery/);
        await go(page, 'projects');
      }
    }
    check(await noSideways(page), `${tag}: nothing scrolls sideways on Projects`);
    check(!threeHits.length, `${tag}: the dashboard never loads three.js`);
    check(!errors.length, `${tag}: no page errors or CSP violations${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
    await cleanUp(page);
    await ctx.close();
  }
}
await browser.close();
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
console.log(`\n${report.checks.length - fails}/${report.checks.length} checks passed, ${report.shots.length} shots in ${out}`);
process.exit(fails ? 1 : 0);
