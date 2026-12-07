#!/usr/bin/env node
// 2.2 dashboard: a browser test plus the review screenshots, on the LOCAL office only.
// Every tab at 375, 768, 1280 and 1440 px in light, dark and high contrast (forced colours at 1280
// and 1440): no sideways scroll, every visible control at least 44 px, no page errors, no three.js.
// Then the board: mouse drag, a touch long-press drag (phone), keyboard (Space, arrows, Space), the
// Move to menu, Edit, Undo, the confirm-to-delete dialog, a conflict ("Keep the dashboard" / "Keep the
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
// plus a Paused project, so the Paused chip in the Active column is seen (Frieren)
const fixture = { ...example, prospects: example.prospects.map((p) => (CHECKS[p.id] ? { ...p, check: CHECKS[p.id] } : p)), projects: example.projects.map((p) => (p.id === 'placeholder-pet-grooming-booking' ? { ...p, stage: 'Paused' } : p)) };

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
const smallTargets = (page) => page.evaluate(() => [...document.querySelectorAll('#panel button, #panel input, #panel select, #panel .kcard-link, dialog[open] button, dialog[open] input, dialog[open] select, dialog[open] summary, #toast:not([hidden]) button, [role=tab], .seg button, #bbar > *, dialog[open] a')]
  .filter((e) => e.offsetParent && !e.closest('.sr-only')).filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; })
  .map((e) => `${(e.textContent || e.getAttribute('aria-label') || e.getAttribute('name') || e.tagName).trim().slice(0, 24)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
async function go(page, tab) {
  await page.evaluate((t) => { location.hash = t; }, tab);
  await page.waitForSelector(`#tab-${tab}[aria-selected="true"]`, { state: "attached" }); // 2.2: under 720 px the tabs are the bottom bar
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
async function open(wd, th, { stale = false, edit = null, media = {} } = {}) {
  const ctx = await browser.newContext({ storageState: state, viewport: { width: wd.w, height: wd.h }, deviceScaleFactor: wd.dpr, isMobile: !!wd.mobile, hasTouch: !!wd.mobile });
  await ctx.addInitScript((d) => { try { localStorage.setItem('dash-theme', d); } catch {} }, th.dash);
  const page = await ctx.newPage();
  const errors = [], three = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|429/.test(m.text())) errors.push(m.text()); });
  page.on('request', (r) => { if (/three-/.test(r.url())) three.push(r.url()); if (/\/api\/dashboard\/card/.test(r.url()) && r.method() === 'POST') hits.card.push(Date.now()); if (/\/api\/vitals/.test(r.url())) hits.vitals.push(Date.now()); });
  // the stale line needs an old last sync: the office's own answer, with the sync times moved back 80 h
  if (stale || edit) await page.route('**/api/dashboard', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const r = await route.fetch(); const j = await r.json(); const old = j.now - 80 * 3600e3;
    if (stale) { j.receivedAt = old; if (j.sync) { j.sync.postAt = old; j.sync.checkAt = old; } }
    if (edit) edit(j);
    return route.fulfill({ response: r, json: j });
  });
  await page.emulateMedia({ ...th.media, ...media });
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
    const callP = await page.evaluate(() => { const p = [...document.querySelectorAll('#panel p')].find((x) => /Your change and the brief disagree/.test(x.textContent)); return p ? { text: p.textContent.trim(), last: p.lastElementChild?.tagName, lines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight || '20')) } : null; });
    const callPad = await page.evaluate(() => { const p = [...document.querySelectorAll('#panel p')].find((x) => /Your change and the brief disagree/.test(x.textContent)); const c = p.closest('.card').getBoundingClientRect(), r = p.getBoundingClientRect(), cs = getComputedStyle(p); return [Math.round(r.left + parseFloat(cs.paddingLeft) - c.left), Math.round(c.right - r.right + parseFloat(cs.paddingRight))]; });
    check(callPad[0] >= 12 && callPad[1] >= 12, `${tag}: the Needs your call line sits inside the card padding (${callPad.join(' / ')})`);
    check(callP && /Needs your call Your change and the brief disagree\. Open the card on the board$/.test(callP.text) && callP.last === 'A', `${tag}: Needs you: the conflict is one sentence with the link at the end (${callP?.text})`);
    // the board: phone pills or columns; projects too
    await go(page, 'pipeline');
    const cols = await page.locator('.board .kcol').evaluateAll((cs) => new Set(cs.filter((c) => c.offsetParent).map((c) => Math.round(c.getBoundingClientRect().left))).size);
    if (wd.w < 720) {
      const pills = await page.locator('#panel .stage-pills [data-stage]').evaluateAll((ps) => ps.map((p) => { const r = p.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; }));
      check(pills.length === 4 && pills.every(Boolean), `${tag}: all four stage pills are on screen (Closed included)`);
    }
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
    // forced colours too: the buttons use Highlight, so they never match the Canvas behind them
    const fills = await page.evaluate(() => { const c = document.querySelector('#drawer .conflict'); const b = c.querySelector('[data-resolve]'); return [getComputedStyle(c).backgroundColor, getComputedStyle(b).backgroundColor, b.getBoundingClientRect().height, getComputedStyle(b).borderTopStyle]; });
    check(fills[0] !== fills[1] && fills[2] >= 44, `${tag}: the conflict choices are filled buttons, not labels (${fills.join(' / ')})`);
    const dt = await page.locator('#drawer .conflict').innerText();
    check(/Dashboard says/.test(dt) && /The brief says/.test(dt) && /Recommended/.test(dt) && /Not a fit/.test(dt) && /Keep the dashboard/.test(dt) && /Keep the brief/.test(dt), `${tag}: the conflict compares Dashboard says Recommended with The brief says Not a fit`);
    const small = await smallTargets(page);
    check(!small.length, `${tag}: the drawer's controls are at least 44x44${small.length ? ` (${small.slice(0, 6).join(' | ')})` : ''}`);
    await save(page, `${tag}-drawer-conflict`);
    await page.keyboard.press('Escape');
    // the speed list
    await go(page, 'analytics');
    const sp = await page.evaluate(() => { const sec = document.getElementById('vit-h').closest('section'); const tds = [...sec.querySelectorAll('td')]; return { inner: [...sec.querySelectorAll('.card')].every((c) => c.scrollWidth <= c.clientWidth + 1), labeled: tds.length > 0 && tds.every((t) => t.dataset.label && (getComputedStyle(t).display === 'table-cell' || getComputedStyle(t, '::before').content.includes(t.dataset.label))), thead: getComputedStyle(sec.querySelector('thead')).position }; });
    check(sp.inner && sp.labeled, `${tag}: the speed rows fit their cards with a label on every value (${JSON.stringify(sp)})`);
    const ov = await page.evaluate(() => [...document.querySelectorAll('#panel .over')].map((o) => { const v = o.parentElement, td = o.closest('td'), lab = td.getBoundingClientRect(); const r = o.getBoundingClientRect(), vr = v.getBoundingClientRect(); return v.classList.contains('v') && r.top >= vr.top - 1 && r.bottom <= vr.bottom + 1 && r.right <= vr.right + 1 && (getComputedStyle(td).display === 'table-cell' ? r.right <= lab.right + 1 : true); }));
    check(ov.length > 0 && ov.every(Boolean), `${tag}: every "over" sits next to its own value (${ov.length} found)`);
    check(await noSideways(page), `${tag}: Analytics with speed rows has no sideways scroll`);
    const at = await page.locator('#panel').innerText();
    check(/Speed on your devices/.test(at) && /3,?400|3\.4 s/.test(at), `${tag}: Analytics lists the speed rows`);
    if (await page.locator('#panel h2#vit-h').count()) await page.locator('#panel h2#vit-h').first().scrollIntoViewIfNeeded();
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
  const tint = await page.evaluate(() => { const on = document.querySelector('.kcol.drop-on'), off = document.querySelector('.kcol:not(.drop-on)'); const c = getComputedStyle(on); return [c.outlineStyle, c.backgroundColor, getComputedStyle(off).backgroundColor]; });
  check(tint[0] === 'none' && tint[1] !== tint[2], `1280: the drop target is a fill with no outline (${tint.join(' / ')})`);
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
  // the conflict: Keep the brief
  await page.locator(`.kcard[data-card="${BIKE}"] .kcard-link`).click();
  await page.locator('#drawer [data-resolve="file"]').click();
  await page.waitForFunction(() => /Back to the brief/.test(document.getElementById('toast-msg')?.textContent ?? ''));
  await page.keyboard.press('Escape');
  await go(page, 'pipeline');
  check(await waitCol(page, BIKE, 'closed'), '1280: "Keep the brief" takes the file\'s Not a fit');
  check(await page.locator(`.kcard[data-card="${BIKE}"] .badge`, { hasText: 'Needs your call' }).count() === 0, '1280: the conflict chip is gone');
  // delete: Cancel is focused, Escape keeps it, then Delete removes it for good
  await page.locator(`.kcard[data-card="${YOGA}"] [data-card-menu]`).click();
  await page.locator('#cmenu [data-cm="delete"]').click();
  await page.waitForSelector('#cdel[open]');
  const dd = await page.locator('#cdel').innerText();
  check(/Delete Sample Yoga Loft\?/.test(dd) && /This removes the item for good, with everything logged on it, not just Paid and Hours\. Totals drop to match\. The bots' brief files don't change\. You can't undo this\./.test(dd) && /^Delete for good$/.test((await page.locator('#cdel-go').innerText()).trim()), '1280: the delete dialog names the item, says everything logged on it goes, and that it cannot be undone');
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
  const sheet = await page.evaluate(() => { const r = document.getElementById('cdel').getBoundingClientRect(); return [Math.round(r.bottom), innerHeight, Math.round(r.width), innerWidth]; });
  check(Math.abs(sheet[0] - sheet[1]) <= 1 && sheet[2] === sheet[3], `375: the delete confirm is a bottom sheet (${sheet.join(' / ')})`);
  await page.evaluate(() => { document.getElementById('toast').hidden = true; });
  await settle(page, 400);
  check(/This removes the item for good, with everything logged on it, not just Paid and Hours\. Totals drop to match\. The bots' brief files don't change\. You can't undo this\./.test(await page.locator('#cdel-body').innerText()), '375: the delete sheet says everything logged on the item goes');
  for (const h of [812, 667]) {
    await page.setViewportSize({ width: 375, height: h });
    await settle(page, 300);
    const fit = await page.evaluate(() => { const d = document.getElementById('cdel').getBoundingClientRect(), g = document.getElementById('cdel-go').getBoundingClientRect(), c = document.getElementById('cdel-cancel').getBoundingClientRect(); return [Math.round(d.top), Math.round(d.bottom), Math.round(g.top), Math.round(g.bottom), Math.round(c.bottom), innerHeight]; });
    check(fit[0] >= 0 && fit[1] <= fit[5] + 1 && fit[2] >= 0 && fit[3] <= fit[5] && fit[4] <= fit[5], `375x${h}: the whole delete sheet fits and Cancel and Delete are on screen (${fit.join(' / ')})`);
    if (h === 667) await save(page, '375x667-delete-confirm');
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await settle(page, 300);
  await save(page, '375-delete-confirm');
  await page.locator('#cdel-cancel').click();
  check(!errors.length, `375 board: no page errors${errors.length ? ` (${errors.slice(0, 3).join(' | ')})` : ''}`);
  await undoAll(page);
  await ctx.close();
}

// ---------- 1280: a failed move (Retry toast, focus on Retry), then Retry works; the Cancel focus ring ----------
{
  const { ctx, page, errors } = await open(WIDTHS[2], THEMES[0]);
  await room('card', 4);
  await go(page, 'pipeline');
  await page.route('**/api/dashboard/card', (r) => r.fulfill({ status: 503, json: { error: 'down' } }));
  await page.locator(`.kcard[data-card="${TEA}"] [data-card-menu]`).click();
  await page.locator('#cmenu [data-move-to="Recommended"]').click();
  await page.waitForFunction(() => /Couldn't move Fictional Tea House\. Try again\./.test(document.getElementById('toast-msg')?.textContent ?? ''));
  check(await focusIs(page, '#toast-undo') && /Retry/.test(await page.locator('#toast-undo').innerText()), '1280: a failed move says "Couldn\'t move Fictional Tea House. Try again." with focus on Retry');
  check(await colOf(page, TEA) === 'review', '1280: after a failed move the card stays in To review');
  await save(page, '1280-move-failed-retry');
  await page.unroute('**/api/dashboard/card');
  await page.keyboard.press('Enter');
  check(await waitCol(page, TEA, 'recommended'), '1280: Retry moves it');
  await toastUndo(page);
  await waitCol(page, TEA, 'review');
  // the delete dialog from the keyboard: Cancel gets a visible focus ring
  await page.locator(`.kcard[data-card="${TEA}"] [data-card-menu]`).focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#cmenu[open]');
  await page.locator('#cmenu [data-cm="delete"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForSelector('#cdel[open]');
  await settle(page, 400);
  const ring = await page.evaluate(() => { const e = document.activeElement, c = getComputedStyle(e); return [e.id, c.outlineStyle, c.outlineWidth, c.boxShadow]; });
  check(ring[0] === 'cdel-cancel' && ((ring[1] !== 'none' && parseFloat(ring[2]) >= 2) || ring[3] !== 'none'), `1280: Cancel has a visible focus ring (${ring.join(' / ')})`);
  await page.evaluate(() => { document.getElementById('toast').hidden = true; });
  await save(page, '1280-delete-cancel-focus');
  await page.keyboard.press('Escape');
  check(!errors.filter((e) => !/503/.test(e)).length, `1280 retry: no page errors other than the 503 on purpose`);
  await undoAll(page);
  await ctx.close();
}
// ---------- the Paused chip in Active (light and dark), board-empty and filtered-empty ----------
for (const th of THEMES.slice(0, 2)) {
  const { ctx, page } = await open(WIDTHS[2], th);
  await go(page, 'pipeline');
  await page.locator('#panel [data-board="project"]').click();
  await page.waitForSelector('.board[data-kind="project"]');
  const act = await page.locator('.kcol[data-col="active"]').innerText();
  check(/Booking page/.test(act) && /Paused/.test(act), `1280-${th.name}: a Paused project sits in Active with a Paused chip`);
  await page.locator('.kcol[data-col="active"]').scrollIntoViewIfNeeded();
  await save(page, `1280-${th.name}-paused`);
  await ctx.close();
}
for (const wd of [WIDTHS[0], WIDTHS[2]]) {
  const { ctx, page } = await open(wd, THEMES[0], { edit: (j) => { if (j.snapshot) { j.snapshot.prospects = []; j.snapshot.projects = []; } } });
  await go(page, 'pipeline');
  check(/Nothing in the pipeline yet\. Briefs show up after the next sync\./.test(await page.locator('#panel').innerText()), `${wd.w}: an empty board says "Nothing in the pipeline yet. Briefs show up after the next sync."`);
  await save(page, `${wd.w}-board-empty`);
  await ctx.close();
  const o = await open(wd, THEMES[0]);
  await go(o.page, 'prospects');
  await o.page.locator('#panel .psearch input').fill('zzzz no such prospect');
  await o.page.waitForFunction(() => /No prospects match/.test(document.getElementById('panel')?.textContent ?? ''));
  check(await o.page.locator('#panel [data-clear]').count() === 1, `${wd.w}: a search with no match says No prospects match, with Clear filters`);
  await save(o.page, `${wd.w}-prospects-filtered-empty`);
  await o.ctx.close();
}
// ---------- 2.2 nav and buttons (Frieren's spec): tab icons, the selected pill, neutral counts with the Overview dot,
// the phone bar with More, the button boundary, the Log 2x2 with Delete… and the shared confirm ----------
const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
for (const wd of WIDTHS.slice(0, 3)) for (const th of THEMES) {
  if (th.desktopOnly && wd.w < 1024) continue;
  const tag = `${wd.w}-${th.name}`;
  const { ctx, page, errors } = await open(wd, th, { media: th.media });
  await go(page, 'overview');
  const nav = await page.evaluate(() => {
    const vis = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
    const bar = document.getElementById('bbar'), tabs = document.getElementById('tabs');
    const sel = (bar && vis(bar) ? bar.querySelector('[aria-current] .bi') : tabs.querySelector('[aria-selected="true"]'));
    const ov = document.querySelector(vis(bar) ? '#bbar [data-tab="overview"] .tab-n' : '#tab-overview .tab-n');
    return { bar: vis(bar), tabs: vis(tabs), barItems: bar ? [...bar.children].filter(vis).length : 0, barBg: getComputedStyle(bar).backgroundColor,
      icons: [...document.querySelectorAll(vis(bar) ? '#bbar svg.ic' : '#tabs a svg.ic')].length,
      selBg: getComputedStyle(sel).backgroundColor, ink: getComputedStyle(document.body).color,
      dot: getComputedStyle(ov, '::before').content, countBg: getComputedStyle(ov).backgroundColor, countLines: Math.round(ov.getBoundingClientRect().height / parseFloat(getComputedStyle(ov).lineHeight || '18')),
      btnBorder: getComputedStyle(document.getElementById('open-palette')).borderTopStyle, tabMask: getComputedStyle(tabs).maskImage, tabScroll: tabs.scrollWidth > tabs.clientWidth + 1 };
  });
  if (wd.w < 720) {
    check(nav.bar && !nav.tabs && nav.barItems === 5 && nav.icons >= 5, `${tag}: under 720 px the sections are a bottom bar of 4 tabs plus More, with icons (${JSON.stringify({ bar: nav.bar, tabs: nav.tabs, n: nav.barItems, icons: nav.icons })})`);
    check(!/rgba\(.*, 0(\.\d+)?\)$/.test(nav.barBg), `${tag}: the bottom bar is opaque (${nav.barBg})`);
    check(nav.countLines <= 1, `${tag}: the Overview dot and count sit on one line`);
  } else {
    check(!nav.bar && nav.tabs && nav.icons === 8, `${tag}: from 720 px the top tabs show all 8 icons and no bottom bar`);
    if (th.name !== 'forced') check(nav.countBg === 'rgba(0, 0, 0, 0)', `${tag}: tab counts are neutral, no fill (${nav.countBg})`);
    // 2.2.1: where the 8 tabs scroll (720 to 1099 px) the row's end fades instead of clipping a label; where they fit, no fade
    check(wd.w < 1100 ? nav.tabScroll && /gradient/.test(nav.tabMask) : !nav.tabScroll && nav.tabMask === 'none', `${tag}: the tab row ${wd.w < 1100 ? 'scrolls and its end fades' : 'fits with no fade'} (${nav.tabMask})`);
  }
  if (th.name !== 'forced') check(nav.selBg === nav.ink, `${tag}: the selected tab is the ink pill (Charcoal in light, Off-White in dark): ${nav.selBg}`);
  check(/●/.test(nav.dot), `${tag}: Overview carries the needs-you dot`);
  check(nav.btnBorder === 'solid', `${tag}: buttons have a boundary (${nav.btnBorder})`);
  check(await noSideways(page), `${tag}: no sideways scroll on Overview`);
  const small0 = await smallTargets(page);
  check(!small0.length, `${tag}: every target on Overview is at least 44x44${small0.length ? ` (${small0.join(' | ')})` : ''}`);
  await save(page, `${tag}-nav`);
  if (wd.w >= 720) {
    // 2.2.2: arrow keys, Home and End select a tab and keep focus on it (the redraw used to move focus to the panel)
    await page.focus('#tab-overview');
    const steps = [['ArrowRight', 'pipeline'], ['ArrowLeft', 'overview'], ['ArrowLeft', 'shelf'], ['ArrowRight', 'overview'], ['End', 'shelf'], ['Home', 'overview'], ['End', 'shelf']];
    const got = [];
    for (const [key, want] of steps) {
      await page.keyboard.press(key);
      const ok = await page.waitForFunction((w) => document.activeElement?.id === `tab-${w}` && document.activeElement.getAttribute('aria-selected') === 'true' && location.hash === `#${w}`, want, { timeout: 3000 }).then(() => true, () => false);
      await settle(page, 150);
      const still = await page.evaluate((w) => document.activeElement?.id === `tab-${w}` && document.activeElement.matches(':focus-visible'), want);
      got.push(`${key}->${ok && still ? want : 'lost:' + (await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName))}`);
    }
    check(got.every((g) => !g.includes('lost')), `${tag}: ArrowLeft, ArrowRight, Home and End select the tab and focus stays on it (${got.join(', ')})`);
    await save(page, `${tag}-tab-arrow-focus`);
    await page.keyboard.press('Home');
    await page.waitForFunction(() => location.hash === '#overview');
    await settle(page, 200);
  }
  if (wd.w < 720) {
    await page.locator('#more-btn').click();
    await page.waitForSelector('#more[open]');
    await settle(page, 300);
    const m = await page.evaluate(() => [...document.querySelectorAll('#more a[data-tab]')].map((a) => a.textContent.trim()));
    check(m.length === 4 && /Analytics/.test(m[0]) && /Shelf/.test(m[3]), `${tag}: More holds Analytics, Scorecards, Projects and Shelf (${m.join(', ')})`);
    check(!(await smallTargets(page)).length, `${tag}: the More sheet's targets are at least 44x44`);
    await save(page, `${tag}-more-sheet`);
    await page.locator('#more a[data-tab="analytics"]').click();
    await page.waitForFunction(() => !document.getElementById('more').open && location.hash === '#analytics');
    check(await page.waitForFunction(() => document.getElementById('more-btn').getAttribute('aria-current') === 'page', null, { timeout: 3000 }).then(() => true, () => false), `${tag}: More is marked current while Analytics is open`);
  }
  // Log on a prospect: 2x2 with Delete… last, and the shared confirm
  await go(page, 'prospects');
  await page.locator('#panel [data-log^="prospect:"]:visible').first().click();
  await page.waitForSelector('#log[open]');
  await settle(page, 300);
  const lg = await page.evaluate(() => { const g = document.querySelector('#log .tap-grid'); const kids = [...g.children]; return { cols: getComputedStyle(g).gridTemplateColumns.split(' ').length, n: kids.length, last: kids.at(-1).textContent.trim(), lastCls: kids.at(-1).className, h: Math.min(...kids.slice(0, -1).map((k) => k.getBoundingClientRect().height)), note: document.querySelector('#log .note')?.textContent ?? '' }; });
  check(lg.cols === 2 && lg.n === 4 && lg.last === 'Delete…' && /tap-del/.test(lg.lastCls) && lg.h >= 56, `${tag}: the Log is a 2x2 (Sent, Replied, Follow-up needed, Delete…) with 56 px tiles (${JSON.stringify(lg)})`);
  check(/Delete is permanent\./.test(lg.note), `${tag}: the Log helper says Delete is permanent`);
  // 2.2.1 (Frieren must-fix): Delete… keeps no fill when not hovered; on touch (375) there is no sticky hover fill at all
  await page.mouse.move(1, 1);
  const delBg = await page.evaluate(() => getComputedStyle(document.querySelector('#log .tap-del')).backgroundColor);
  if (th.name !== 'forced') check(delBg === 'rgba(0, 0, 0, 0)', `${tag}: Delete… has no fill (${delBg})`);
  check(await noSideways(page) && !(await smallTargets(page)).length, `${tag}: the Log sheet fits and its targets are at least 44x44`);
  await save(page, `${tag}-log-2x2`);
  await page.locator('#log .tap-del').click();
  await page.waitForSelector('#cdel[open]');
  await settle(page, 400);
  const cf = await page.evaluate(() => ({ log: document.getElementById('log').open, go: document.getElementById('cdel-go').textContent.trim(), bg: getComputedStyle(document.getElementById('cdel-go')).backgroundColor, body: document.getElementById('cdel-body').textContent }));
  check(!cf.log && cf.go === 'Delete for good' && /everything logged on it/.test(cf.body), `${tag}: Delete… closes the Log and opens the shared confirm ("Delete for good", everything logged on it goes)`);
  if (th.name === 'dark') check(lum(cf.bg) > 0.8, `${tag}: in dark the confirm button is Off-White (${cf.bg})`);
  if (th.name === 'light') check(lum(cf.bg) < 0.05, `${tag}: in light the confirm button is Charcoal (${cf.bg})`);
  check(!(await smallTargets(page)).length, `${tag}: the confirm's targets are at least 44x44`);
  await save(page, `${tag}-log-delete-confirm`);
  await page.locator('#cdel-cancel').click();
  await page.waitForFunction(() => !document.getElementById('cdel').open);
  // a message's Log has no Delete… (the endpoint only deletes prospects and projects)
  await go(page, 'overview');
  await page.locator('#panel [data-log^="comm:"]:visible').first().click();
  await page.waitForSelector('#log[open]');
  await settle(page, 300);
  const cm = await page.evaluate(() => ({ del: document.querySelectorAll('#log .tap-del').length, note: document.querySelector('#log .note')?.textContent ?? '' }));
  check(cm.del === 0 && !/Delete/.test(cm.note), `${tag}: a message's Log offers no Delete… and doesn't mention it`);
  await save(page, `${tag}-log-message`);
  await page.keyboard.press('Escape');
  // Ctrl K after cut 2: item search only, no commands
  await go(page, 'overview');
  await page.locator('#open-palette').click();
  await page.waitForSelector('#palette[open]');
  const pEmpty = await page.locator('#palette-list').innerText();
  await page.keyboard.type('bakery');
  await settle(page);
  const pHit = await page.locator('#palette-list').innerText();
  check(/Sample Street Bakery/.test(pHit) && !/Nothing matches/.test(pEmpty) && !/Go to |Edit the|Theme:|Refresh the data|Lock the dashboard/.test(pEmpty + pHit), `${tag}: Ctrl K searches items only, no commands (cut 2)`);
  check(await noSideways(page) && !(await smallTargets(page)).length, `${tag}: the search sheet fits and its targets are at least 44x44`);
  await save(page, `${tag}-search-only`);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('palette').open);
  for (const [btn, dlg] of [['[data-goal-edit]', 'goal'], ['[data-frule-edit]', 'frule']]) {
    await page.locator(`#panel ${btn}:visible`).first().click();
    await page.waitForSelector(`#${dlg}[open]`);
    await settle(page, 300);
    check(await page.locator(`#${dlg} details, #${dlg}-log`).count() === 0, `${tag}: the ${dlg === 'goal' ? 'goal' : 'follow-up rule'} dialog has no change list (cut 2)`);
    check(!(await smallTargets(page)).length, `${tag}: the ${dlg} dialog's targets are at least 44x44`);
    await save(page, `${tag}-${dlg}-dialog`);
    await page.keyboard.press('Escape');
    await page.waitForFunction((d) => !document.getElementById(d).open, dlg);
  }
  check(!errors.length, `${tag} nav: no page errors${errors.length ? ` (${errors.slice(0, 3).join(' | ')})` : ''}`);
  await ctx.close();
}
// ---------- reduced motion: the board, the Move to sheet and the delete sheet open without animating ----------
for (const wd of [WIDTHS[0], WIDTHS[2]]) {
  const { ctx, page, errors } = await open(wd, THEMES[0], { media: { reducedMotion: 'reduce' } });
  const still = (sel) => page.evaluate((x) => { const c = getComputedStyle(document.querySelector(x)); const t = (v) => Math.max(...v.split(',').map((d) => parseFloat(d) * (d.trim().endsWith('ms') ? 1 : 1000))); return (c.animationName === 'none' || t(c.animationDuration) < 20) && t(c.transitionDuration) < 20; }, sel);
  await go(page, 'pipeline');
  await save(page, `${wd.w}-reduced-board`);
  await page.locator(`.kcard[data-card="${TEA}"] [data-card-menu]`).click();
  await page.waitForSelector('#cmenu[open]');
  check(await still('#cmenu'), `${wd.w} reduced motion: the Move to sheet opens without animating`);
  await save(page, `${wd.w}-reduced-move-sheet`);
  await page.locator('#cmenu [data-cm="delete"]').click();
  await page.waitForSelector('#cdel[open]');
  check(await still('#cdel'), `${wd.w} reduced motion: the delete confirm opens without animating`);
  await save(page, `${wd.w}-reduced-delete`);
  await page.keyboard.press('Escape');
  check(!errors.length, `${wd.w} reduced: no page errors${errors.length ? ` (${errors.slice(0, 3).join(' | ')})` : ''}`);
  await ctx.close();
}

await browser.close();
// put the full example back (the delete stays: it is permanent by design)
await post(example);
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
console.log(`\n${report.checks.length - fails}/${report.checks.length} checks passed; ${report.shots.length} screenshots in ${out}`);
process.exit(fails ? 1 : 0);
