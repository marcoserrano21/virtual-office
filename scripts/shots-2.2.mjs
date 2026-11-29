#!/usr/bin/env node
// 2.2 dashboard: a browser test plus the review screenshots, on the LOCAL office only.
// Every tab at 375, 768, 1280 and 1440 px in light, dark and high contrast (forced colours at 1280
// and 1440): no sideways scroll, every visible control at least 44 px, no page errors, no three.js.
// Then the board: mouse drag, a touch long-press drag (phone), keyboard (Space, arrows, Space), the
// Move to menu, Edit, Undo, the confirm-to-delete dialog, a conflict ("Keep my move" / "Use the
// brief"); the sync ask and the held drop in Needs you, the stale line, the speed list, the brief flag.
// Never port 8787. Reads SITE_PASSWORD and STATUS_TOKEN from .dev.vars and never prints them.
//   node scripts/shots-2.2.mjs http://127.0.0.1:8821 /tmp/office-shots/2.2
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const base = (process.argv[2] || 'http://127.0.0.1:8821').replace(/\/$/, '');
const out = process.argv[3] || '/tmp/office-shots/2.2';
const u = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(u.hostname) || u.port === '8787') { console.error('local only, and not port 8787'); process.exit(1); }
if (!out.startsWith('/tmp/')) { console.error('screenshots go under /tmp only'); process.exit(1); }
mkdirSync(out, { recursive: true });
const vars = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8');
const v = (k) => vars.match(new RegExp(`^${k}\\s*=\\s*"?([^"\\n]+)"?`, 'm'))?.[1];
const pw = v('SITE_PASSWORD'), token = v('STATUS_TOKEN');
if (!pw || !token) { console.error('.dev.vars needs SITE_PASSWORD and STATUS_TOKEN'); process.exit(1); }
const example = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));
// the example plus the brief's browser checks: one claim nobody checked, one checked, one walled site
const CHECKS = { 'example-river-florist': { state: 'unverified' }, 'sample-street-bakery': { state: 'checked', on: '2026-11-27', ctas: 14, broken: 0 }, 'placeholder-pet-grooming': { state: 'blocked', on: '2026-11-27' } };
const fixture = { ...example, prospects: example.prospects.map((p) => (CHECKS[p.id] ? { ...p, check: CHECKS[p.id] } : p)) };

const report = { base, at: new Date().toISOString(), shots: [], checks: [] };
let fails = 0;
const check = (ok, msg) => { report.checks.push({ ok: !!ok, msg }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// fixed one-minute windows: pushes 6, card changes 30, sync checks 6, vitals 10. Wait for a fresh
// minute before a burst that could run over.
const hits = { push: [], card: [], check: [], vitals: [] };
const LIMIT = { push: 6, card: 30, check: 6, vitals: 10 };
async function room(kind, need = 1) {
  const w = Date.now() - (Date.now() % 60000);
  if (hits[kind].filter((x) => x >= w).length + need > LIMIT[kind]) await sleep(w + 60000 - Date.now() + 600);
  for (let i = 0; i < need; i++) hits[kind].push(Date.now());
}
const post = async (f, headers = {}) => { await room('push'); return fetch(`${base}/api/dashboard`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify({ ...f, generatedAt: Date.now() }) }); };
const syncCheck = async (counts) => { await room('check'); return fetch(`${base}/api/dashboard/check`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ hash: randomBytes(32).toString('hex'), counts }) }); };
const countsOf = (f) => ({ prospects: f.prospects.length, communications: f.communications.length, projects: f.projects.length, scorecards: f.scorecards.length });

const browser = await chromium.launch({ executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined });
const save = async (page, name, opts = {}) => { const p = join(out, `${name}.png`); await page.screenshot({ path: p, ...opts }); report.shots.push(p); };
const settle = (page, ms = 250) => page.waitForTimeout(ms);
const focusIs = (page, sel) => page.evaluate((s) => !!document.activeElement?.matches(s), sel);
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
/** every visible button, input, select and tab, in the panel, open dialogs, the toast and the header, is at least 44x44 */
const smallTargets = (page) => page.evaluate(() => [...document.querySelectorAll('#panel button, #panel input, #panel select, #panel .kcard-link, dialog[open] button, dialog[open] input, dialog[open] select, dialog[open] summary, #toast:not([hidden]) button, [role=tab], .seg button')]
  .filter((e) => e.offsetParent && !e.closest('.sr-only')).filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; })
  .map((e) => `${(e.textContent || e.getAttribute('aria-label') || e.getAttribute('name') || e.tagName).trim().slice(0, 24)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
async function go(page, tab) {
  await page.evaluate((t) => { location.hash = t; }, tab);
  await page.waitForSelector(`#tab-${tab}[aria-selected="true"]`);
  await settle(page);
}
const colOf = (page, key) => page.evaluate((k) => document.querySelector(`.board .kcard[data-card="${k}"]`)?.closest('.kcol')?.dataset.col ?? null, key);
const waitCol = (page, key, col) => page.waitForFunction(([k, c]) => document.querySelector(`.board .kcard[data-card="${k}"]`)?.closest('.kcol')?.dataset.col === c, [key, col], { timeout: 8000 }).then(() => true, () => false);
const toastText = (page) => page.locator('#toast-msg').innerText();
const toastUndo = async (page) => { await page.locator('#toast-undo').click(); await page.waitForFunction(() => /Undone/.test(document.getElementById('toast-msg')?.textContent ?? '')); await settle(page, 400); };
const said = (page, re) => page.waitForFunction((src) => new RegExp(src).test(document.getElementById('announce')?.textContent ?? ''), re.source, { timeout: 3000 }).then(() => true, () => false);
/** every board change from this run is undone, so the next pass starts from the files */
async function undoAll(page) {
  const live = await page.evaluate(async () => ((await (await fetch('/api/dashboard', { credentials: 'same-origin' })).json()).cards || []).filter((c) => !c.undoneAt && !c.deleted).map((c) => c.id));
  await room('card', Math.min(live.length, 30));
  await page.evaluate(async (ids) => { for (const id of ids) await fetch(`/api/dashboard/card/${id}/undo`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' }); }, live);
}

// ---------- sign in once; every context reuses the session and the step-up ----------
const seed = await post(fixture);
if (seed.status !== 200) { console.error('could not post the example fixture', seed.status); process.exit(1); }
const ctx0 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const p0 = await ctx0.newPage();
await p0.goto(`${base}/login`, { waitUntil: 'load' });
await p0.fill('#pw', pw);
await Promise.all([p0.waitForURL((x) => !x.pathname.startsWith('/login')), p0.click('button[type=submit]')]);
await p0.goto(`${base}/dashboard`, { waitUntil: 'load' });
await p0.fill('input[type=password]', pw);
await Promise.all([p0.waitForURL((x) => x.pathname === '/dashboard'), p0.click('button[type=submit]')]);
await p0.waitForSelector('#panel .stack', { timeout: 15000 });
const state = await ctx0.storageState();

// ---------- states for the matrix: a conflict, a sync ask, a held drop, speed rows ----------
const BIKE = 'prospect:mock-bike-repair', TEA = 'prospect:fictional-tea-house', BAKERY = 'prospect:sample-street-bakery', YOGA = 'prospect:sample-yoga-loft', FLORIST = 'prospect:example-river-florist';
const pagePost = (page, path, body) => page.evaluate(async ([p, b]) => { const r = await fetch(p, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json().catch(() => null) }; }, [path, body]);
await room('card');
const mv = await pagePost(p0, '/api/dashboard/card', { key: BIKE, op: 'move', status: 'Recommended' });
check(mv.status === 200, `setup: Mock Bike Repair moved to Recommended on the board (${mv.status})`);
const changed = { ...fixture, prospects: fixture.prospects.map((p) => (p.id === 'mock-bike-repair' ? { ...p, status: 'Not a fit' } : p)) };
check((await post(changed)).status === 200, 'setup: a sync then says Mock Bike Repair is Not a fit (a conflict)');
const ask = await syncCheck(countsOf(changed));
check(ask.status === 200 && (await ask.json()).changed === true, 'setup: a sync check with a new hash opens "OK to sync?"');
const shrink = await post({ ...changed, prospects: [] });
check(shrink.status === 409, `setup: a sync that drops every prospect is held (409, got ${shrink.status})`);
await room('vitals', 4);
for (const b of [{ page: 'office', lcp: 1800, inp: 120, cls: 0.02, load: 2100, draws: 61, vw: 1280 }, { page: 'office', lcp: 3200, inp: 260, cls: 0.14, load: 3400, draws: 64, vw: 390 },
  { page: 'dashboard', lcp: 900, inp: 80, cls: 0.01, load: 700, vw: 1280 }, { page: 'dashboard', lcp: 1400, inp: 90, cls: 0.03, load: 1100, vw: 390 }]) {
  const r = await pagePost(p0, '/api/vitals', b);
  if (r.status !== 200) check(false, `setup: a speed row is accepted (${r.status})`);
}
await ctx0.close();

// ---------- the matrix: every tab at four widths, three themes (+ forced colours on desktop) ----------
const WIDTHS = [
  { w: 375, h: 812, dpr: 3, mobile: true },
  { w: 768, h: 1024, dpr: 2, mobile: true },
  { w: 1280, h: 800, dpr: 2 },
  { w: 1440, h: 900, dpr: 2 },
];
const THEMES = [
  { name: 'light', dash: 'light', media: { colorScheme: 'light' } },
  { name: 'dark', dash: 'dark', media: { colorScheme: 'dark' } },
  { name: 'hc', dash: 'light', media: { colorScheme: 'light', contrast: 'more' } },
  { name: 'forced', dash: 'dark', media: { colorScheme: 'dark', forcedColors: 'active' }, desktopOnly: true },
];
const TABS = ['overview', 'pipeline', 'analytics', 'scorecards', 'prospects', 'communications', 'projects', 'shelf'];
async function open(wd, th, { stale = false } = {}) {
  const ctx = await browser.newContext({ storageState: state, viewport: { width: wd.w, height: wd.h }, deviceScaleFactor: wd.dpr, isMobile: !!wd.mobile, hasTouch: !!wd.mobile });
  await ctx.addInitScript((d) => { try { localStorage.setItem('dash-theme', d); } catch {} }, th.dash);
  const page = await ctx.newPage();
  const errors = [], three = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|429/.test(m.text())) errors.push(m.text()); });
  page.on('request', (r) => { if (/three-/.test(r.url())) three.push(r.url()); if (/\/api\/dashboard\/card/.test(r.url()) && r.method() === 'POST') hits.card.push(Date.now()); if (/\/api\/vitals/.test(r.url())) hits.vitals.push(Date.now()); });
  // the stale line needs an old last sync: the office's own answer, with the sync times moved back 80 h
  if (stale) await page.route('**/api/dashboard', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const r = await route.fetch(); const j = await r.json(); const old = j.now - 80 * 3600e3;
    j.receivedAt = old; if (j.sync) { j.sync.postAt = old; j.sync.checkAt = old; }
    return route.fulfill({ response: r, json: j });
  });
  await page.emulateMedia(th.media);
  await page.goto(`${base}/dashboard`, { waitUntil: 'load' });
  await page.waitForSelector('#panel .stack', { timeout: 15000 });
  return { ctx, page, errors, three };
}

for (const wd of process.env.SKIP_MATRIX ? [] : WIDTHS) {
  for (const th of THEMES) {
    if (th.desktopOnly && wd.w < 1280) continue;
    const tag = `${wd.w}-${th.name}`;
    const { ctx, page, errors, three } = await open(wd, th);
    for (const tab of TABS) {
      await go(page, tab);
      check(await noSideways(page), `${tag} ${tab}: no sideways scroll`);
      const small = await smallTargets(page);
      check(!small.length, `${tag} ${tab}: every control is at least 44x44${small.length ? ` (${small.slice(0, 6).join(' | ')})` : ''}`);
      if (['overview', 'pipeline', 'prospects', 'analytics'].includes(tab)) await save(page, `${tag}-${tab}`, { fullPage: true });
    }
    // overview: Needs you has the ask, the held drop and the conflict line
    await go(page, 'overview');
    const needs = await page.locator('#panel').innerText();
    check(/Data changed: .*OK to sync\?/.test(needs) && /OK to sync/.test(needs) && /Not now/.test(needs), `${tag}: Needs you asks "OK to sync?" with OK to sync and Not now`);
    check(/Big drop held: prospects 7 to 0/.test(needs) && /Confirm the drop/.test(needs) && /Keep the old data/.test(needs), `${tag}: Needs you holds the big drop (prospects 7 to 0) with Confirm the drop and Keep the old data`);
    check(/needs? your call/i.test(needs), `${tag}: Needs you points at the conflict`);
    // the board: phone pills or columns; projects too
    await go(page, 'pipeline');
    const cols = await page.locator('.board .kcol').evaluateAll((cs) => new Set(cs.filter((c) => c.offsetParent).map((c) => Math.round(c.getBoundingClientRect().left))).size);
    const want = wd.w < 720 ? 1 : wd.w < 1024 ? 2 : 4;
    check(cols === want, `${tag}: the prospect board shows ${want} column${want > 1 ? 's' : ''} side by side (got ${cols})`);
    check(await page.locator(`.kcard[data-card="${BIKE}"] .badge`, { hasText: 'Needs your call' }).count() > 0 || wd.w < 720, `${tag}: the conflicted card carries "Needs your call"`);
    await page.locator('#panel [data-board="project"]').click();
    await page.waitForSelector('.board[data-kind="project"]');
    check(await noSideways(page), `${tag}: the project board has no sideways scroll`);
    await save(page, `${tag}-pipeline-projects`, { fullPage: true });
    await page.locator('#panel [data-board="prospect"]').click();
    await page.waitForSelector('.board[data-kind="prospect"]');
    // the brief flag on the prospects page and in the drawer
    await go(page, 'prospects');
    const pt = await page.locator('#panel').innerText();
    check(/Unverified claim/.test(pt) && /Brief checked/.test(pt) && /Could not check/.test(pt) && !/broken/i.test(pt.replace(/0 broken/g, '')), `${tag}: prospects flag Unverified claim, Brief checked and Could not check (never "broken")`);
    await page.locator(`#panel [data-item="${FLORIST}"]`).first().click();
    await page.waitForSelector('#drawer[open]');
    await settle(page, 350);
    check(/Unverified/.test(await page.locator('#drawer').innerText()), `${tag}: the drawer says the claim is unverified`);
    await save(page, `${tag}-drawer-flag`);
    await page.keyboard.press('Escape');
    // the conflict compare in the drawer
    await go(page, 'pipeline');
    if (wd.w < 720) { await page.locator('#panel [data-stage][data-col="recommended"]').click(); await settle(page); }
    await page.locator(`#panel .kcard[data-card="${BIKE}"] .kcard-link`).click();
    await page.waitForSelector('#drawer[open] .conflict');
    await settle(page, 350);
    const dt = await page.locator('#drawer .conflict').innerText();
    check(/Dashboard says/.test(dt) && /File says/.test(dt) && /Recommended/.test(dt) && /Not a fit/.test(dt) && /Keep my move/.test(dt) && /Use the brief/.test(dt), `${tag}: the conflict compares Dashboard says Recommended with File says Not a fit`);
    const small = await smallTargets(page);
    check(!small.length, `${tag}: the drawer's controls are at least 44x44${small.length ? ` (${small.slice(0, 6).join(' | ')})` : ''}`);
    await save(page, `${tag}-drawer-conflict`);
    await page.keyboard.press('Escape');
    // the speed list
    await go(page, 'analytics');
    const at = await page.locator('#panel').innerText();
    check(/Speed on your devices/.test(at) && /3,?400|3\.4 s/.test(at), `${tag}: Analytics lists the speed rows`);
    if (await page.locator('#panel table.vit').count()) await page.locator('#panel table.vit').first().scrollIntoViewIfNeeded();
    await save(page, `${tag}-speed`);
    check(!errors.length, `${tag}: no page errors${errors.length ? ` (${errors.slice(0, 3).join(' | ')})` : ''}`);
    check(!three.length, `${tag}: the dashboard never loads three.js`);
    await ctx.close();
  }
}

// ---------- the stale line, phone and desktop, three themes ----------
for (const wd of [WIDTHS[0], WIDTHS[2]]) for (const th of THEMES.slice(0, 3)) {
  const { ctx, page } = await open(wd, th, { stale: true });
  check(/No sync check since .*The daily sync may have missed a run\./.test(await page.locator('#fresh').innerText()), `${wd.w}-${th.name}: an 80 h old sync shows the stale line`);
  await save(page, `${wd.w}-${th.name}-stale`);
  await ctx.close();
}

// ---------- the board at 1280: mouse drag, keyboard, Move to menu, Edit, Undo, delete, conflict ----------
{
  const { ctx, page, errors } = await open(WIDTHS[2], THEMES[0]);
  await room('card', 14);
  await go(page, 'pipeline');
  // mouse drag Fictional Tea House (To review) onto Recommended
  const from = await page.locator(`.kcard[data-card="${TEA}"]`).boundingBox();
  const to = await page.locator('.kcol[data-col="recommended"]').boundingBox();
  await page.mouse.move(from.x + 30, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 50, from.y + 30, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + 80, { steps: 8 });
  check(await page.locator('.kcol[data-col="recommended"].drop-on').count() === 1, '1280: dragging over a column highlights it');
  check(await page.locator('.ghost').count() === 1 && await page.locator(`.kcard.lifting[data-card="${TEA}"]`).count() === 1, '1280: the card lifts with a ghost');
  await save(page, '1280-drag-over');
  await page.mouse.up();
  check(await waitCol(page, TEA, 'recommended'), '1280: a mouse drag moves Fictional Tea House to Recommended');
  check(/Fictional Tea House moved to Recommended, column 2 of 4/.test(await toastText(page)), `1280: the toast says where it went (${await toastText(page)})`);
  await save(page, '1280-drag-done');
  await toastUndo(page);
  check(await waitCol(page, TEA, 'review'), '1280: Undo puts it back in To review');
  // keyboard: Space lifts, ArrowRight, Space drops
  await page.locator(`.kcard[data-card="${BAKERY}"] .kcard-link`).focus();
  await page.keyboard.press('Space');
  check(await page.locator(`.kcard.lifting[data-card="${BAKERY}"]`).count() === 1 && await said(page, /Picked up Sample Street Bakery/), '1280: Space lifts the focused card and says how to move it');
  await page.keyboard.press('ArrowRight');
  check(await page.locator('.kcol[data-col="reaching"].drop-on').count() === 1, '1280: ArrowRight marks Reaching out');
  await save(page, '1280-keyboard-lifted');
  await page.keyboard.press('Space');
  check(await waitCol(page, BAKERY, 'reaching'), '1280: Space drops Sample Street Bakery in Reaching out');
  await settle(page, 300);
  check(await focusIs(page, `.kcard[data-card="${BAKERY}"] *`), '1280: focus stays on the moved card');
  await page.keyboard.press('Space'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Escape');
  check(await page.locator('.lifting, .drop-on').count() === 0 && await said(page, /Move cancelled/), '1280: Escape cancels a keyboard lift');
  await toastUndo(page);
  check(await waitCol(page, BAKERY, 'recommended'), '1280: Undo puts the bakery back');
  // drop on a two-status column asks which one
  await page.locator(`.kcard[data-card="${TEA}"] .kcard-link`).focus();
  await page.keyboard.press('Space'); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.press('Space');
  await page.waitForSelector('#cmenu[open]');
  check(/Which one\?/i.test(await page.locator('#cmenu').innerText()) && await page.locator('#cmenu .move-opt').count() === 2, '1280: dropping on Closed asks Not a fit or Dropped');
  await settle(page, 400);
  await save(page, '1280-which-one');
  await page.keyboard.press('Escape');
  // the Move to menu: open, focus inside, arrows, Enter
  await page.locator(`.kcard[data-card="${TEA}"] [data-card-menu]`).click();
  await page.waitForSelector('#cmenu[open]');
  check(await focusIs(page, '#cmenu .move-opt'), '1280: the Move to menu opens with focus on a column');
  const smallM = await smallTargets(page);
  check(!smallM.length, `1280: the menu's targets are at least 44x44${smallM.length ? ` (${smallM.join(' | ')})` : ''}`);
  await settle(page, 400);
  await save(page, '1280-move-menu');
  await page.keyboard.press('ArrowDown');
  const pick = await page.evaluate(() => document.activeElement?.textContent);
  await page.keyboard.press('Enter');
  check(await waitCol(page, TEA, 'reaching') && /Reaching out/.test(pick), `1280: arrows and Enter in the menu move it (${pick})`);
  await toastUndo(page);
  // Edit: change the note
  await page.locator(`.kcard[data-card="${TEA}"] [data-card-menu]`).click();
  await page.locator('#cmenu [data-cm="edit"]').click();
  await page.waitForSelector('#cedit[open]');
  check(/Edit Fictional Tea House/.test(await page.locator('#cedit-title').innerText()), '1280: Edit opens with the card name');
  await page.locator('#cedit-prospect [name="note"]').fill('Owner asked for a call in December.');
  await settle(page, 400);
  await save(page, '1280-edit');
  await page.locator('#cedit button[type=submit]').click();
  await page.waitForFunction(() => /updated/.test(document.getElementById('toast-msg')?.textContent ?? ''));
  await page.locator(`.kcard[data-card="${TEA}"] .kcard-link`).click();
  await page.waitForSelector('#drawer[open]');
  check(/Owner asked for a call in December/.test(await page.locator('#drawer').innerText()), '1280: the edited note shows in the drawer');
  await page.keyboard.press('Escape');
  // the conflict: Use the brief
  await page.locator(`.kcard[data-card="${BIKE}"] .kcard-link`).click();
  await page.locator('#drawer [data-resolve="file"]').click();
  await page.waitForFunction(() => /Back to the brief/.test(document.getElementById('toast-msg')?.textContent ?? ''));
  await page.keyboard.press('Escape');
  await go(page, 'pipeline');
  check(await waitCol(page, BIKE, 'closed'), '1280: "Use the brief" takes the file\'s Not a fit');
  check(await page.locator(`.kcard[data-card="${BIKE}"] .badge`, { hasText: 'Needs your call' }).count() === 0, '1280: the conflict chip is gone');
  // delete: Cancel is focused, Escape keeps it, then Delete removes it for good
  await page.locator(`.kcard[data-card="${YOGA}"] [data-card-menu]`).click();
  await page.locator('#cmenu [data-cm="delete"]').click();
  await page.waitForSelector('#cdel[open]');
  const dd = await page.locator('#cdel').innerText();
  check(/Delete Sample Yoga Loft\?/.test(dd) && /This removes it for good, with any Paid and Hours logged on it, and the totals drop to match\. You can't undo this\./.test(dd) && /Delete Sample Yoga Loft/.test(await page.locator('#cdel-go').innerText()), '1280: the delete dialog names the item and says it cannot be undone');
  check(await focusIs(page, '#cdel-cancel'), '1280: Cancel has focus in the delete dialog');
  await settle(page, 400);
  await save(page, '1280-delete-confirm');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('cdel')?.open);
  check(await page.locator(`.kcard[data-card="${YOGA}"]`).count() === 1, '1280: Escape keeps the card');
  await page.locator(`.kcard[data-card="${YOGA}"] [data-card-menu]`).click();
  await page.locator('#cmenu [data-cm="delete"]').click();
  await page.locator('#cdel-go').click();
  await page.waitForFunction(() => /Sample Yoga Loft deleted\./.test(document.getElementById('toast-msg')?.textContent ?? ''));
  check(await page.locator(`.kcard[data-card="${YOGA}"]`).count() === 0, '1280: Delete removes Sample Yoga Loft');
  check(await page.locator('#toast-undo').isHidden(), '1280: a delete offers no Undo');
  await save(page, '1280-deleted');
  check(!errors.length, `1280 board: no page errors${errors.length ? ` (${errors.slice(0, 3).join(' | ')})` : ''}`);
  // the sync ask and the held drop, answered in the page
  await go(page, 'overview');
  await page.locator('#panel [data-decision="no"]', { hasText: 'Keep the old data' }).click();
  await page.waitForFunction(() => !/Big drop held/.test(document.getElementById('panel')?.textContent ?? ''));
  check(true, '1280: "Keep the old data" closes the held drop');
  await page.locator('#panel [data-decision="ok"]', { hasText: 'OK to sync' }).click();
  await page.waitForFunction(() => /OK given/.test(document.getElementById('panel')?.textContent ?? ''));
  check(true, '1280: "OK to sync" shows OK given');
  await save(page, '1280-sync-answered', { fullPage: true });
  await ctx.close();
}

// ---------- the phone: a touch long-press drag onto a stage pill, the menu as a sheet ----------
{
  const { ctx, page, errors } = await open(WIDTHS[0], THEMES[0]);
  await room('card', 4);
  await go(page, 'pipeline');
  const box = await page.locator(`.kcard[data-card="${TEA}"]`).boundingBox();
  const pill = await page.locator('#panel [data-stage][data-col="reaching"]').boundingBox();
  const cdp = await ctx.newCDPSession(page);
  const pt = (x, y) => [{ x: Math.round(x), y: Math.round(y), id: 1 }];
  const sx = box.x + 40, sy = box.y + 20;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(sx, sy) });
  await sleep(450);
  check(await page.locator(`.kcard.lifting[data-card="${TEA}"]`).count() === 1, '375: a 300 ms long-press lifts the card');
  for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(sx + (pill.x + pill.width / 2 - sx) * i / 10, sy + (pill.y + pill.height / 2 - sy) * i / 10) });
  check(await page.locator('[data-stage][data-col="reaching"].drop-on').count() === 1, '375: dragging over a stage pill highlights it');
  await save(page, '375-touch-drag');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForFunction(() => /moved to Reaching out/.test(document.getElementById('toast-msg')?.textContent ?? ''), null, { timeout: 8000 }).then(() => check(true, '375: a touch drag onto Reaching out moves it'), () => check(false, '375: a touch drag onto Reaching out moves it'));
  await page.locator('#panel [data-stage][data-col="reaching"]').click();
  check(await waitCol(page, TEA, 'reaching'), '375: Fictional Tea House is in Reaching out');
  await toastUndo(page);
  await page.locator('#panel [data-stage][data-col="review"]').click();
  await page.locator(`.kcard[data-card="${TEA}"] [data-card-menu]`).click();
  await page.waitForSelector('#cmenu[open]');
  check(await noSideways(page), '375: the move sheet has no sideways scroll');
  await settle(page, 400);
  await save(page, '375-move-sheet');
  await page.locator('#cmenu [data-cm="delete"]').click();
  await page.waitForSelector('#cdel[open]');
  const small = await smallTargets(page);
  check(!small.length, `375: the delete dialog's targets are at least 44x44${small.length ? ` (${small.join(' | ')})` : ''}`);
  await settle(page, 400);
  await save(page, '375-delete-confirm');
  await page.locator('#cdel-cancel').click();
  check(!errors.length, `375 board: no page errors${errors.length ? ` (${errors.slice(0, 3).join(' | ')})` : ''}`);
  await undoAll(page);
  await ctx.close();
}

await browser.close();
// put the full example back (the delete stays: it is permanent by design)
await post(example);
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
console.log(`\n${report.checks.length - fails}/${report.checks.length} checks passed; ${report.shots.length} screenshots in ${out}`);
process.exit(fails ? 1 : 0);
