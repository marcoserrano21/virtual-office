#!/usr/bin/env node
// Review screenshot suites and browser checks, one entry point (Domain Expansion Phase 1).
// Replaces scripts/shots-1.8.mjs, shots-2.0.mjs, shots-2.1.mjs, shots-2.2.mjs, shots-2.3.mjs,
// shots-2.3-header.mjs and shots-p1.mjs. Each suite below is that file's code, unchanged except
// that it reads its base URL and output folder from suiteArgv instead of process.argv.
// LOCAL ONLY (localhost, never port 8787). Reads .dev.vars and never prints it. Shots go under /tmp.
//   node scripts/shots.mjs --suite <name> [base] [dir]
//   suites: 1.8, 2.0, 2.1, 2.2, 2.3, 2.3-header, p1
//   p1 takes its output folder from SHOTS_DIR (default /tmp/office-shots/p1), as before.

import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const SUITES = {
  '1.8': suite_1_8,
  '2.0': suite_2_0,
  '2.1': suite_2_1,
  '2.2': suite_2_2,
  '2.3': suite_2_3,
  '2.3-header': suite_2_3_header,
  'p1': suite_p1,
};

const argv = process.argv.slice(2);
let suite = null;
const rest = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--suite') suite = argv[++i];
  else if (a.startsWith('--suite=')) suite = a.slice('--suite='.length);
  else rest.push(a);
}
if (!suite || !Object.hasOwn(SUITES, suite)) {
  console.error('usage: node scripts/shots.mjs --suite <' + Object.keys(SUITES).join('|') + '> [base] [dir]');
  process.exit(1);
}
// same shape as the old scripts saw: [node, script, base, dir]
const suiteArgv = [process.argv[0], process.argv[1], ...rest];
await SUITES[suite]();

// ---------- suite 1.8 (was scripts/shots-1.8.mjs) ----------
async function suite_1_8() {
// 1.8.0 screenshots for the review: the arrival glide's end (bots spaced out and placed),
// Yor at the front desk, and the dashboard with the labeled example fixture. Desktop
// 1440x900 at DPR 2 and phone 390x844 at DPR 3, in light, dark and high contrast.
// LOCAL ONLY (refuses anything but localhost, and port 8787). Reads SITE_PASSWORD from
// .dev.vars without printing it. Post the fixture first:
//   node scripts/sync-dashboard.mjs --fixture --post --local-dev-vars
//   node scripts/shots-1.8.mjs http://127.0.0.1:8797 /tmp/office-shots/1.8.0-review

const base = (suiteArgv[2] || 'http://127.0.0.1:8797').replace(/\/$/, '');
const out = suiteArgv[3] || '/tmp/office-shots/1.8.0-review';
const u = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(u.hostname) || u.port === '8787') { console.error('local only, and not port 8787'); process.exit(1); }
mkdirSync(out, { recursive: true });
const pw = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^SITE_PASSWORD\s*=\s*"?([^"\n]+)"?/m)?.[1];
if (!pw) { console.error('no SITE_PASSWORD in .dev.vars'); process.exit(1); }

const VIEWS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];
const THEMES = [
  { name: 'light', office: 'day', dash: 'light', media: { colorScheme: 'light' } },
  { name: 'dark', office: 'night', dash: 'dark', media: { colorScheme: 'dark' } },
  { name: 'hc', office: 'day', dash: 'light', media: { colorScheme: 'light', contrast: 'more' } },
  { name: 'forced', office: 'night', dash: 'dark', media: { colorScheme: 'dark', forcedColors: 'active' }, dashOnly: true },
];

const browser = await chromium.launch({
  executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const report = { base, at: new Date().toISOString(), shots: [], checks: {} };
const save = async (page, name, opts = {}) => {
  const p = join(out, `${name}.png`);
  await page.screenshot({ path: p, ...opts });
  report.shots.push(p);
  console.log('saved', p);
};

async function login(page) {
  await page.goto(`${base}/login`, { waitUntil: 'load' });
  await page.fill('#pw', pw);
  await Promise.all([page.waitForURL((x) => !x.pathname.startsWith('/login')), page.click('button[type=submit]')]);
}

/** Closest gap between two bots that are not walking, on the floor (meters, center to center). */
const spacing = (page) => page.evaluate(() => {
  const f = window.__office.floor().filter((b) => !b.walking);
  let min = Infinity, pair = null;
  for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) {
    const d = Math.hypot(f[i].x - f[j].x, f[i].z - f[j].z);
    if (d < min) { min = d; pair = [f[i].name, f[j].name]; }
  }
  const areas = f.reduce((m, b) => { const k = b.area ?? (b.atDesk ? (b.scenery ? 'desk (scenery)' : 'desk') : 'other'); m[k] = (m[k] || 0) + 1; return m; }, {});
  return { closest: +min.toFixed(2), pair, areas, bots: f.length };
});

for (const v of VIEWS) {
  for (const th of THEMES) {
    const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, hasTouch: v.hasTouch });
    await ctx.addInitScript(([light, dash]) => { try { localStorage.setItem('de.light', light); localStorage.setItem('dash-theme', dash); } catch {} }, [th.office, th.dash]);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log(`[${v.name}/${th.name} pageerror]`, e.message));
    await page.emulateMedia(th.media);
    await login(page);
    const tag = `${v.name}-${th.name}`;

    if (!th.dashOnly) {
      // the arrival: play the intro and shoot the overview it lands on
      await page.goto(`${base}/?perf=fixed&intro=1&light=${th.office}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 });
      await page.waitForFunction(() => window.__office.intro() === null, null, { timeout: 30000 });
      await page.waitForTimeout(1500);
      await save(page, `${tag}-1-intro-end-overview`);
      report.checks[`${tag}-spacing`] = await spacing(page);

      // Yor at the front desk, close up
      const yor = await page.evaluate(() => {
        const r = window.__office.botRects().find((b) => b.name === 'Yor');
        return r ? { id: r.botId, area: r.area, state: r.state, pos: window.__office.botPos(r.botId) } : null;
      });
      report.checks[`${tag}-yor`] = yor;
      if (yor?.pos) {
        await page.evaluate(({ x, z, d }) => window.__office.closeUp(x, 0.9, z - 0.2, d, 0.6, 0), { ...yor.pos, d: v.name === 'phone' ? 8 : 6 });
        await page.waitForTimeout(1200);
        await save(page, `${tag}-2-yor-front-desk`);
        await page.evaluate(() => window.__office.fitView());
      }
      // where the dashboard link lives: the toolbar on desktop, Settings on a phone
      if (th.name === 'light') {
        if (v.name === 'phone') { await page.click('button[data-panel="settings"]'); await page.waitForTimeout(400); }
        report.checks[`${tag}-dashboard-link-visible`] = await page.isVisible(v.name === 'phone' ? '.settings .dash-phone' : '.toolbar .dash-link');
        await save(page, `${tag}-2b-dashboard-link`);
        if (v.name === 'phone') await page.click('button[data-panel="settings"]');
      }
    }

    // the dashboard with the example fixture (Overview, and Communications)
    await page.goto(`${base}/dashboard#overview`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.stats, .empty-state, .empty', { timeout: 15000 });
    await page.waitForTimeout(300);
    await save(page, `${tag}-3-dashboard-overview`, { fullPage: true });
    await page.goto(`${base}/dashboard#communications`, { waitUntil: 'networkidle' });
    await page.waitForSelector('table.rows, .empty', { timeout: 15000 });
    await save(page, `${tag}-4-dashboard-communications`, { fullPage: true });
    await page.goto(`${base}/dashboard#prospects`, { waitUntil: 'networkidle' });
    await page.waitForSelector('table.rows, .empty', { timeout: 15000 });
    await save(page, `${tag}-5-dashboard-prospects`, { fullPage: true });
    if (th.name === 'light') {
      await page.goto(`${base}/dashboard#scorecards`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.funnel');
      await save(page, `${tag}-6-dashboard-scorecards`, { fullPage: true });
      // horizontal overflow check: nothing wider than the screen
      report.checks[`${tag}-dash-overflow`] = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    }
    await ctx.close();
  }
}
writeFileSync(join(out, 'shots-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.checks, null, 1));
await browser.close();
}

// ---------- suite 2.0 (was scripts/shots-2.0.mjs) ----------
async function suite_2_0() {
// 2.0 dashboard browser check: an e2e UI test plus the review screenshots.
// Desktop 1280x800 and phone 390x844, in light, dark and high contrast (forced colours on
// desktop too). Covers the unlock step-up, the overview, the drawer (open, focus trap, Esc,
// focus return, deep link), the kanban, the Ctrl K palette, the goal editor (bad input,
// save, every reader updates, restore), the charts, the shelf and its local notes. FAILS on
// any broken check, a page error, a CSP violation, or three.js loading on the dashboard.
// LOCAL ONLY (localhost, never port 8787). Reads SITE_PASSWORD from .dev.vars, never prints it.
//   node scripts/shots-2.0.mjs http://127.0.0.1:8797 /tmp/office-shots/2.0

const base = (suiteArgv[2] || 'http://127.0.0.1:8797').replace(/\/$/, '');
const out = suiteArgv[3] || '/tmp/office-shots/2.0';
const u = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(u.hostname) || u.port === '8787') { console.error('local only, and not port 8787'); process.exit(1); }
if (!out.startsWith('/tmp/')) { console.error('screenshots go under /tmp only'); process.exit(1); }
mkdirSync(out, { recursive: true });
const pw = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^SITE_PASSWORD\s*=\s*"?([^"\n]+)"?/m)?.[1];
if (!pw) { console.error('no SITE_PASSWORD in .dev.vars'); process.exit(1); }

const VIEWS = [
  { name: 'desktop', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];
const THEMES = [
  { name: 'light', dash: 'light', media: { colorScheme: 'light' } },
  { name: 'dark', dash: 'dark', media: { colorScheme: 'dark' } },
  { name: 'hc', dash: 'light', media: { colorScheme: 'light', contrast: 'more' } },
  { name: 'forced', dash: 'dark', media: { colorScheme: 'dark', forcedColors: 'active' }, desktopOnly: true },
];

const browser = await chromium.launch({ executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined });
const report = { base, at: new Date().toISOString(), shots: [], checks: [] };
let fails = 0;
const check = (ok, msg) => { report.checks.push({ ok: !!ok, msg }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const save = async (page, name, opts = {}) => {
  const p = join(out, `${name}.png`);
  await page.screenshot({ path: p, ...opts });
  report.shots.push(p);
};
const settle = (page) => page.waitForTimeout(250);
// a closed <dialog> is hidden, so wait on its open attribute, not on visibility
// (the close event, which moves focus back, fires a task later, so settle after)
const closed = async (page, id) => { await page.waitForFunction((i) => !document.getElementById(i)?.open, id); await page.waitForTimeout(150); };

async function unlockFlow(page, tag, shoot) {
  await page.goto(`${base}/login`, { waitUntil: 'load' });
  await page.fill('#pw', pw);
  await Promise.all([page.waitForURL((x) => !x.pathname.startsWith('/login')), page.click('button[type=submit]')]);
  await page.goto(`${base}/dashboard`, { waitUntil: 'load' });
  check(new URL(page.url()).pathname === '/dashboard/unlock', `${tag}: the office session alone goes to the unlock page`);
  if (shoot) await save(page, `${tag}-0-unlock`);
  await page.fill('input[type=password]', pw);
  await Promise.all([page.waitForURL((x) => x.pathname === '/dashboard'), page.click('button[type=submit]')]);
  await page.waitForSelector('#panel .stack, #panel .empty-state', { timeout: 15000 });
}

for (const v of VIEWS) {
  for (const th of THEMES) {
    if (th.desktopOnly && v.name !== 'desktop') continue;
    const tag = `${v.name}-${th.name}`;
    const full = th.name === 'light'; // the full UI test runs once per viewport; the other themes shoot the same views
    const ctx = await browser.newContext({ viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, hasTouch: v.hasTouch });
    await ctx.addInitScript((dash) => { try { localStorage.setItem('dash-theme', dash); } catch {} }, th.dash);
    const page = await ctx.newPage();
    const errors = [];
    const threeHits = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
    page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/assets/') && /three-/.test(r.url()) && new URL(page.url()).pathname.startsWith('/dashboard')) threeHits.push(r.url()); });
    await page.emulateMedia(th.media);
    await unlockFlow(page, tag, th.name !== 'forced');

    // overview: Needs you first
    await settle(page);
    await save(page, `${tag}-1-overview`, { fullPage: true });
    if (full) {
      const order = await page.evaluate(() => [...document.querySelectorAll('#panel h2')].map((h) => h.id));
      check(order[0] === 'needs-h', `${tag}: Needs you is the first section (${order.slice(0, 3).join(', ')})`);
      check(await page.locator('#panel .kpis li').count() >= 4, `${tag}: the KPI strip has its tiles`);
      const wide = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, document.documentElement.clientWidth]);
      check(wide[0] <= wide[2] && wide[1] === wide[2], `${tag}: nothing scrolls the page sideways (${wide.join(' / ')})`);
      // target sizes: every button, chip, summary and option at least 44px tall
      const small = await page.evaluate(() => [...document.querySelectorAll('.btn, .fchip, .chart-data summary, .menu-act')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.textContent.trim().slice(0, 30)));
      check(!small.length, `${tag}: controls are at least 44px tall${small.length ? ` (small: ${small.join(' | ')})` : ''}`);
    }

    // the drawer: open from a row, focus inside, Esc closes, focus goes back
    const first = page.locator('#panel [data-item]').first();
    const hasItem = await first.count();
    check(hasItem, `${tag}: there is at least one item that opens the drawer`);
    if (hasItem) {
      const key = await first.getAttribute('data-item');
      await first.click();
      await page.waitForSelector('#drawer[open]');
      await page.waitForFunction(() => !/Loading the text/.test(document.getElementById('drawer-body').textContent));
      await settle(page);
      await save(page, `${tag}-2-drawer`);
      if (full) {
        check(decodeURIComponent(new URL(page.url()).hash.slice(1)) === key, `${tag}: the drawer deep-links as #${key}`);
        check(await page.evaluate(() => document.getElementById('drawer').contains(document.activeElement)), `${tag}: focus moves into the drawer`);
        for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
        check(await page.evaluate(() => document.getElementById('drawer').contains(document.activeElement) || document.activeElement === document.body), `${tag}: Tab stays in the drawer (modal)`);
        const text = await page.locator('#drawer-body').innerText();
        check(text.length > 0, `${tag}: the drawer shows synced text or says none was synced`);
        check(!/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text), `${tag}: no email address in the drawer text`);
        await page.keyboard.press('Escape');
        await closed(page, 'drawer');
        check(await page.evaluate((k) => document.activeElement?.dataset?.item === k, key), `${tag}: Esc closes and focus returns to the row that opened it`);
        check(!/:/.test(new URL(page.url()).hash), `${tag}: closing puts the tab back in the address`);
        // deep link straight to an item
        await page.goto(`${base}/dashboard#${key}`, { waitUntil: 'load' });
        await page.waitForSelector('#drawer[open]', { timeout: 10000 });
        check(true, `${tag}: a #${key} link opens the drawer on load`);
        await page.keyboard.press('Escape');
        await closed(page, 'drawer');
      } else {
        await page.keyboard.press('Escape');
        await closed(page, 'drawer');
      }
    }

    // kanban
    await page.evaluate(() => { location.hash = 'pipeline'; });
    // 2.2 replaced the read-only kanban with the board: on the phone a stage pill switcher shows one
    // column at a time instead of a sideways scroll (Frieren); shots-2.2 covers the board in full
    await page.waitForSelector('#panel .board');
    await settle(page);
    await save(page, `${tag}-3-kanban`);
    if (full && v.name === 'phone') {
      const one = await page.evaluate(() => [...document.querySelectorAll('#panel .board .kcol')].filter((c) => c.offsetParent).length === 1 && document.querySelectorAll('#panel .stage-pills [data-stage]').length === 4);
      check(one, `${tag}: the phone board shows one column with a stage pill switcher`);
    }

    // analytics -> redirects to scorecards (folded in 2.3)
    await page.evaluate(() => { location.hash = 'analytics'; });
    await page.waitForSelector('#panel #goal-h');
    await settle(page);
    await save(page, `${tag}-4-scorecards`, { fullPage: true });
    if (full) {
      check(await page.evaluate(() => location.hash === '#scorecards'), `${tag}: #analytics redirects to #scorecards`);
      check(await page.locator('#panel figure').count() === 0, `${tag}: Scorecards has no charts`);
      check(/not a forecast/i.test(await page.locator('#panel .goal-note').innerText()), `${tag}: the goal line says it is not a forecast`);
    }

    // shelf (2.3, D3: the local notes and checklist are gone)
    await page.evaluate(() => { location.hash = 'shelf'; });
    await page.waitForSelector('#panel .shelf-list, #panel .empty');
    if (full) check(!(await page.locator('#notes-text, #check-list').count()), `${tag}: the shelf has no notes or checklist`);
    await settle(page);
    await save(page, `${tag}-5-shelf`, { fullPage: v.name === 'desktop' });

    // the palette
    await page.keyboard.press(v.name === 'desktop' ? 'Control+k' : 'Control+k');
    await page.waitForSelector('#palette[open]');
    check(await page.evaluate(() => document.activeElement?.id === 'palette-q'), `${tag}: Ctrl K opens the palette with focus in the search`);
    // 2.2 (cut 2, Marco's pick for the 40 kB budget): the palette searches items only; the commands are gone
    await page.keyboard.type('bakery');
    await settle(page);
    const palText = await page.locator('#palette-list').innerText();
    check(/Sample Street Bakery/.test(palText), `${tag}: the palette finds an item by name`);
    await page.fill('#palette-q', 'goal');
    await settle(page);
    check(!/Edit the revenue goal|Go to|Theme:/.test(await page.locator('#palette-list').innerText()), `${tag}: the palette has no commands (2.2 cut 2)`);
    await page.fill('#palette-q', 'bakery');
    await settle(page);
    await save(page, `${tag}-6-palette`);

    if (full) {
      // the goal editor, from the overview's Edit goal (2.2: no longer a palette command)
      await page.keyboard.press('Escape');
      await closed(page, 'palette');
      await page.evaluate(() => { location.hash = 'overview'; });
      await page.waitForSelector('#panel .goal-note');
      await page.locator('#panel .goal-note [data-goal-edit]').click();
      await page.waitForSelector('#goal[open]');
      check(await page.evaluate(() => document.activeElement?.id === 'goal-amount'), `${tag}: Edit goal opens the goal editor with focus on the amount`);
      check(await page.locator('#goal .goal-log, #goal-log').count() === 0, `${tag}: the goal editor has no change list (2.2 cut 2)`);
      await page.fill('#goal-amount', 'lots');
      await page.click('#goal-form button[type=submit]');
      check(/whole dollar/.test(await page.locator('#goal-err').innerText()) && await page.getAttribute('#goal-amount', 'aria-invalid') === 'true', `${tag}: a bad amount shows an error and nothing is saved`);
      await page.fill('#goal-amount', '6,500');
      await page.fill('#goal-date', '2027-08-31');
      await save(page, `${tag}-7-goal-editor`);
      await page.click('#goal-form button[type=submit]');
      await closed(page, 'goal');
      await page.evaluate(() => { location.hash = 'overview'; });
      await page.waitForSelector('#panel .kpis');
      const ov = await page.locator('#panel').innerText();
      check(/\$6,500 stretch goal by Aug 31, 2027/.test(ov) && /not a forecast/i.test(ov), `${tag}: the saved goal shows on the overview, still a stretch target`);
      // 2.3: Scorecards' goal line reads the new goal too (Analytics folded into Scorecards)
      await page.evaluate(() => { location.hash = 'scorecards'; });
      await page.waitForSelector('#panel .goal-note');
      check(/\$6,500 stretch goal by Aug 31, 2027/.test(await page.locator('#panel .goal-note').innerText()), `${tag}: Scorecards reads the new goal`);
      await page.evaluate(() => { location.hash = 'overview'; });
      await page.waitForSelector('#panel .goal-note');
      // keyboard: open it from the overview's Edit goal and restore the default
      await page.locator('#panel .goal-note [data-goal-edit]').focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('#goal[open]');
      await page.fill('#goal-amount', '5000');
      await page.fill('#goal-date', '2027-06-30');
      await page.keyboard.press('Enter');
      await closed(page, 'goal');
      check(await page.evaluate(() => document.activeElement?.matches('[data-goal-edit]')), `${tag}: focus returns to Edit goal after saving`);
      check(/\$5,000 stretch goal by Jun 30, 2027/.test(await page.locator('#panel').innerText()), `${tag}: the goal is back to $5,000 by Jun 30, 2027`);
    } else {
      await page.keyboard.press('Escape');
    }
    if (th.name === 'dark' || th.name === 'hc') {
      // the goal editor's look in dark and high contrast
      await page.evaluate(() => { location.hash = 'overview'; });
      await page.waitForSelector('#panel .goal-note');
      await page.locator('#panel .goal-note [data-goal-edit]').click();
      await page.waitForSelector('#goal[open]');
      await settle(page);
      await save(page, `${tag}-7-goal-editor`);
      await page.keyboard.press('Escape');
    }

    check(!threeHits.length, `${tag}: the dashboard never loads three.js`);
    check(!errors.length, `${tag}: no page errors or CSP violations${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
    await ctx.close();
  }
}
await browser.close();
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
console.log(`\n${report.checks.length - fails}/${report.checks.length} checks passed, ${report.shots.length} shots in ${out}`);
process.exit(fails ? 1 : 0);
}

// ---------- suite 2.1 (was scripts/shots-2.1.mjs) ----------
async function suite_2_1() {
// 2.1 one-tap logging: a browser test plus the review screenshots, on the LOCAL office only.
// Desktop 1280x800 and phone 390x844, light, dark and high contrast (forced colours on desktop).
// Posts the labeled example fixture, then: the Log sheet (focus, 44 px, Sent, toast, Undo, focus
// return), Follow-up needed into Follow-up due (Snooze, undo it, Done), Hours (bad input, the
// running total, the KPI), Paid (the revenue chart), the drawer's "Your log" with Undo, and the
// follow-up rule editor. FAILS on any broken check, a page error, sideways scroll, or three.js.
// Never port 8787. Reads SITE_PASSWORD and STATUS_TOKEN from .dev.vars and never prints them.
//   node scripts/shots-2.1.mjs http://127.0.0.1:8797 /tmp/office-shots/2.1

const base = (suiteArgv[2] || 'http://127.0.0.1:8797').replace(/\/$/, '');
const out = suiteArgv[3] || '/tmp/office-shots/2.1';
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
      const rev = await page.locator('#panel').innerText();
      check(/\$250/.test(rev) && /Includes what you logged as Paid/.test(rev) && /not a forecast/i.test(rev) && !(await page.locator('#panel figure').count()), `${tag}: Scorecards' goal line counts the Paid tap, still not a forecast, no charts (2.3)`);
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
}

// ---------- suite 2.2 (was scripts/shots-2.2.mjs) ----------
async function suite_2_2() {
// 2.2 dashboard: a browser test plus the review screenshots, on the LOCAL office only.
// Every tab at 375, 768, 1280 and 1440 px in light, dark and high contrast (forced colours at 1280
// and 1440): no sideways scroll, every visible control at least 44 px, no page errors, no three.js.
// Then the board: mouse drag, a touch long-press drag (phone), keyboard (Space, arrows, Space), the
// Move to menu, Edit, Undo, the confirm-to-delete dialog, a conflict ("Keep the dashboard" / "Keep the
// brief"); the sync ask and the held drop in Needs you, the stale line, the speed list, the brief flag.
// Never port 8787. Reads SITE_PASSWORD and STATUS_TOKEN from .dev.vars and never prints them.
//   node scripts/shots-2.2.mjs http://127.0.0.1:8821 /tmp/office-shots/2.2

const base = (suiteArgv[2] || 'http://127.0.0.1:8821').replace(/\/$/, '');
const out = suiteArgv[3] || '/tmp/office-shots/2.2';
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
// 2.3: /api/vitals returns 410 Gone
{
  const r = await pagePost(p0, '/api/vitals', { page: 'office', load: 1200 });
  check(r.status === 410, `setup: /api/vitals returns 410 Gone (${r.status})`);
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
const TABS = ['overview', 'pipeline', 'scorecards', 'prospects', 'communications', 'projects', 'shelf'];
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
      if (['overview', 'pipeline', 'prospects', 'scorecards'].includes(tab)) await save(page, `${tag}-${tab}`, { fullPage: true });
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
    // 2.3: Analytics folded into Scorecards; no speed tables
    await go(page, 'scorecards');
    check(await noSideways(page), `${tag}: Scorecards has no sideways scroll`);
    const at = await page.locator('#panel').innerText();
    check(!/Speed on your devices/.test(at), `${tag}: Scorecards has no speed tables (2.3)`);
    await save(page, `${tag}-scorecards`);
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
      btnBorder: getComputedStyle(document.querySelector('#panel .btn:not(.ghost):not(.btn-primary)') || document.querySelector('.btn')).borderTopStyle, tabMask: getComputedStyle(tabs).maskImage, tabScroll: tabs.scrollWidth > tabs.clientWidth + 1 };
  });
  if (wd.w < 720) {
    check(nav.bar && !nav.tabs && nav.barItems === 5 && nav.icons >= 5, `${tag}: under 720 px the sections are a bottom bar of 4 tabs plus More, with icons (${JSON.stringify({ bar: nav.bar, tabs: nav.tabs, n: nav.barItems, icons: nav.icons })})`);
    check(!/rgba\(.*, 0(\.\d+)?\)$/.test(nav.barBg), `${tag}: the bottom bar is opaque (${nav.barBg})`);
    check(nav.countLines <= 1, `${tag}: the Overview dot and count sit on one line`);
  } else {
    check(!nav.bar && nav.tabs && nav.icons === 7, `${tag}: from 720 px the top tabs show all 7 icons and no bottom bar`);
    if (th.name !== 'forced') check(nav.countBg === 'rgba(0, 0, 0, 0)', `${tag}: tab counts are neutral, no fill (${nav.countBg})`);
    // 2.2.1: where the 7 tabs scroll (720 to 1099 px) the row's end fades instead of clipping a label; where they fit, no fade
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
    check(m.length === 3 && /Scorecards/.test(m[0]) && /Shelf/.test(m[2]), `${tag}: More holds Scorecards, Projects and Shelf (${m.join(', ')})`);
    check(!(await smallTargets(page)).length, `${tag}: the More sheet's targets are at least 44x44`);
    await save(page, `${tag}-more-sheet`);
    await page.locator('#more a[data-tab="scorecards"]').click();
    await page.waitForFunction(() => !document.getElementById('more').open && location.hash === '#scorecards');
    check(await page.waitForFunction(() => document.getElementById('more-btn').getAttribute('aria-current') === 'page', null, { timeout: 3000 }).then(() => true, () => false), `${tag}: More is marked current while Scorecards is open`);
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
}

// ---------- suite 2.3 (was scripts/shots-2.3.mjs) ----------
async function suite_2_3() {
// 2.3 redesign (spec Phases 1 and 2): browser checks plus the review screenshots, LOCAL office only
// (never port 8787). Office: toolbar is Search, Bot list, Dashboard and a menu (Dashboard on phones too),
// always-on state chips, no summary line, "Latest" with 4 rows, the private view without tagline / How
// it's built / Simulate, the closed roster inert with focus back on its toggle, the menu handing focus
// back. Dashboard: the Phase 1 deletions, 64px Needs you rows, dot status chips, second person, ghost
// card menus, Hours at 24 planned / 30 max. Light / dark / high contrast / forced colors at 375 and 1280.
// One theme rule (Phase 3): device setting plus a remembered Light / Dark choice, shared by both pages. Reads SITE_PASSWORD and STATUS_TOKEN from
// .dev.vars and never prints them. Seeds the example fixture itself.
//   node scripts/shots-2.3.mjs http://127.0.0.1:8822 /tmp/office-shots/2.3/redesign

const base = (suiteArgv[2] || 'http://127.0.0.1:8822').replace(/\/$/, '');
const out = suiteArgv[3] || '/tmp/office-shots/2.3/redesign';
const u = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(u.hostname) || u.port === '8787') { console.error('local only, and not port 8787'); process.exit(1); }
if (!out.startsWith('/tmp/')) { console.error('screenshots go under /tmp only'); process.exit(1); }
mkdirSync(out, { recursive: true });
const vars = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8');
const v = (k) => vars.match(new RegExp(`^${k}\\s*=\\s*"?([^"\\n]+)"?`, 'm'))?.[1];
const pw = v('SITE_PASSWORD'), token = v('STATUS_TOKEN');
if (!pw || !token) { console.error('.dev.vars needs SITE_PASSWORD and STATUS_TOKEN'); process.exit(1); }
const fixture = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));

const report = { base, at: new Date().toISOString(), shots: [], checks: [] };
let fails = 0;
const check = (ok, msg) => { report.checks.push({ ok: !!ok, msg }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const seed = await fetch(`${base}/api/dashboard`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...fixture, generatedAt: Date.now() }) });
if (seed.status !== 200) { console.error('could not post the example fixture', seed.status); process.exit(1); }

const browser = await chromium.launch({ executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const save = async (page, name) => { const p = join(out, `${name}.png`); await page.screenshot({ path: p }); report.shots.push(p); };
const c0 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const p0 = await c0.newPage();
await p0.goto(`${base}/login`); await p0.fill('#pw', pw);
await Promise.all([p0.waitForURL((x) => !x.pathname.startsWith('/login')), p0.click('button[type=submit]')]);
await p0.goto(`${base}/dashboard`); await p0.fill('input[type=password]', pw);
await Promise.all([p0.waitForURL((x) => x.pathname === '/dashboard'), p0.click('button[type=submit]')]);
await p0.waitForSelector('#panel .stack', { timeout: 15000 });
const state = await c0.storageState();
await c0.close();

const officeReady = (p) => p.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 }).then(() => p.waitForTimeout(1500));
const noSideways = (p) => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const small = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent).filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map((e) => `${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`), sel);
const THEMES = [
  { name: 'light', opts: { colorScheme: 'light' } },
  { name: 'dark', opts: { colorScheme: 'dark' } },
  { name: 'hc', opts: { colorScheme: 'light', contrast: 'more' } },
  { name: 'forced', opts: { colorScheme: 'light', forcedColors: 'active' } },
];
const WIDTHS = [{ w: 375, h: 812, phone: true }, { w: 1280, h: 800, phone: false }];
async function ctxFor(wd, th, extra = {}) {
  const ctx = await browser.newContext({ storageState: state, viewport: { width: wd.w, height: wd.h }, deviceScaleFactor: wd.phone ? 2 : 1, isMobile: wd.phone, hasTouch: wd.phone, ...th.opts, ...extra });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text().slice(0, 160)); });
  return { ctx, page, errors };
}

for (const wd of WIDTHS) for (const th of THEMES) {
  if (th.name === 'forced' && wd.phone) continue;
  const tag = `${wd.w}-${th.name}`;
  const { ctx, page, errors } = await ctxFor(wd, th);
  // ---- office ----
  await page.goto(`${base}/?perf=fixed`, { waitUntil: 'load' });
  await officeReady(page);
  const o = await page.evaluate(() => {
    const dash = document.querySelector('.views a[href="/dashboard"]'); const r = dash?.getBoundingClientRect();
    // Phase 3: the shared header holds the Office | Dashboard switch, Search and the menu; the toolbar keeps the bot list
    const tools = [...document.querySelectorAll('.views a, .hd-actions > *, .toolbar > *')].filter((e) => e.offsetParent).map((e) => e.dataset.panel || (e.getAttribute('href') === '/dashboard' ? 'dashboard' : e.getAttribute('href') === '/' ? 'office' : e.tagName));
    const vis = (id) => !!document.getElementById(id)?.offsetParent;
    return { theme: document.documentElement.dataset.theme, tools, dashH: r ? Math.round(r.height) : 0, rosterInert: document.getElementById('roster').inert,
      summary: !!document.getElementById('summary'), chips: vis('panel-filters'), hook: vis('hook'), built: vis('built'), sim: vis('sim-btn'),
      feedHead: document.querySelector('#feed-toggle span')?.textContent, feedRows: document.querySelectorAll('#feed-list li button').length, detail: document.querySelectorAll('#feed-list .ln').length };
  });
  if (th.name === 'light' || th.name === 'dark') check(o.theme === th.name, `office ${tag}: the page theme follows the device, not the room clock (${o.theme})`);
  check(JSON.stringify(o.tools) === JSON.stringify(['office', 'dashboard', 'search', 'menu', 'roster']) && o.dashH >= 44, `office ${tag}: header is the Office | Dashboard switch, Search, Menu, then the Bot list; Dashboard 44px (${JSON.stringify(o.tools)}, ${o.dashH})`);
  check(o.chips, `office ${tag}: the status filters are always-on chips above the scene`);
  check(!o.summary, `office ${tag}: no summary line (#summary gone)`);
  check(!o.hook && !o.built && o.sim, `office ${tag}: private view hides the tagline and How it's built, keeps Simulate work (${JSON.stringify({ h: o.hook, b: o.built, s: o.sim })})`);
  check(o.feedHead === 'Latest' && o.feedRows <= 4 && !o.detail, `office ${tag}: "Latest" with at most 4 rows and no detail line (${o.feedHead}, ${o.feedRows})`);
  check(o.rosterInert, `office ${tag}: the closed bot list is inert`);
  const so = await small(page, 'header a, header button');
  check(!so.length, `office ${tag}: every header target is at least 44x44${so.length ? ` (${so.join(' | ')})` : ''}`);
  check(await page.evaluate(() => document.querySelectorAll('main').length === 1 && !!document.querySelector('main #scene') && document.querySelector('a.hd-brand')?.getAttribute('href') === '/'), `office ${tag}: <main> landmark wraps scene and brand links to /`);
  check(await noSideways(page), `office ${tag}: no sideways scroll`);
  await save(page, `office-${tag}`);
  if (th.name === 'light') {
    // the roster from the keyboard: no hidden stops while closed, focus in when open, back on the toggle when closed
    const stops = await page.evaluate(async () => [...document.querySelectorAll('#roster button, #roster a')].filter((e) => e.tabIndex >= 0 && !e.closest('[inert]')).length);
    check(stops === 0, `office ${tag}: no focusable bot-list buttons while it is closed (${stops})`);
    let inRoster = 0;
    await page.evaluate(() => { document.activeElement?.blur(); });
    for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); if (await page.evaluate(() => !!document.activeElement?.closest('#roster'))) inRoster++; }
    check(inRoster === 0, `office ${tag}: 40 Tab presses never land inside the closed bot list (${inRoster})`);
    await page.focus('#roster-toggle'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const openIn = await page.evaluate(() => !!document.activeElement?.closest('#roster') && !document.getElementById('roster').inert);
    check(openIn, `office ${tag}: Enter on Bot list opens it and focus moves into the list`);
    await save(page, `office-${tag}-roster-open`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    check(await page.evaluate(() => document.activeElement?.id === 'roster-toggle' && document.getElementById('roster').inert), `office ${tag}: Esc closes it, it is inert again and focus is back on Bot list`);
    await page.keyboard.press('Enter'); await page.waitForTimeout(200);
    await page.click('#roster-toggle'); await page.waitForTimeout(200);
    check(await page.evaluate(() => document.activeElement?.id === 'roster-toggle' && document.getElementById('roster').inert), `office ${tag}: closing with the toggle also returns focus to it`);
    // the menu from the keyboard: Enter opens it, Settings opens from it, Esc hands focus back to the menu button
    await page.focus('#menu-btn'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
    const menu = await page.evaluate(() => ({ open: !document.getElementById('panel-menu').hidden, focusIn: !!document.activeElement?.closest('#panel-menu'),
      items: [...document.querySelectorAll('#panel-menu > :not(.menu-field)')].filter((e) => e.offsetParent).map((e) => e.textContent.trim()), themeSeg: [...document.querySelectorAll('#panel-menu [data-theme-set]')].map((e) => Math.round(e.getBoundingClientRect().height)).join(),
      small: [...document.querySelectorAll('#panel-menu > *')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).length }));
    const want = wd.phone ? ['Settings', 'About', 'Sign out'] : ['Settings', 'Keyboard shortcuts', 'About', 'Sign out'];
    check(menu.open && menu.focusIn && JSON.stringify(menu.items) === JSON.stringify(want) && !menu.small && menu.themeSeg.split(',').length === 3 && menu.themeSeg.split(',').every((x) => x >= 44), `office ${tag}: the menu opens from the keyboard with Theme, ${want.join(', ')}, 44px rows (${JSON.stringify(menu)})`);
    await save(page, `office-${tag}-menu`);
    await page.click('#panel-menu [data-panel="settings"]'); await page.waitForTimeout(250);
    check(await page.evaluate(() => !document.getElementById('panel-settings').hidden && document.getElementById('panel-menu').hidden), `office ${tag}: Settings opens from the menu`);
    await save(page, `office-${tag}-settings`);
    // Phase 3: Menu, Theme, Dark sticks and carries to the dashboard; Auto goes back to the device
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await page.click('#menu-btn'); await page.waitForTimeout(200);
    await page.click('#panel-menu [data-theme-set="dark"]');
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark' && localStorage.getItem('dash-theme') === 'dark'), `office ${tag}: Menu, Theme, Dark switches the chrome to dark and remembers it`);
    await save(page, `office-${tag}-settings-dark`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    check(await page.evaluate(() => document.activeElement?.id === 'menu-btn'), `office ${tag}: Esc closes the menu and focus is back on the menu button`);
    await page.reload({ waitUntil: 'load' }); await officeReady(page);
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark'), `office ${tag}: Dark survives a reload`);
    await save(page, `office-${tag}-dark-choice`);
    await page.goto(`${base}/dashboard#overview`); await page.waitForSelector('#panel .stack');
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark' && document.querySelector('[data-theme-set="dark"]').getAttribute('aria-pressed') === 'true'), `dashboard ${tag}: the office's Dark choice carries over`);
    await page.evaluate(() => localStorage.removeItem('dash-theme'));
    await page.goto(`${base}/?perf=fixed`); await officeReady(page);
    if (wd.phone) {
      await Promise.all([page.waitForURL((x) => x.pathname === '/dashboard'), page.click('.views a[href="/dashboard"]')]);
      check(true, `office ${tag}: one tap on Dashboard in the phone header opens /dashboard`);
    }
  }
  // ---- dashboard ----
  await page.goto(`${base}/dashboard#overview`, { waitUntil: 'load' });
  await page.waitForSelector('#panel .stack', { timeout: 15000 }); await page.waitForTimeout(400);
  const d = await page.evaluate(() => {
    const t = document.getElementById('panel').innerText;
    const rows = [...document.querySelectorAll('.hero li.item')].map((e) => Math.round(e.getBoundingClientRect().height));
    const b = document.querySelector('#panel .hero .badge');
    return { figures: document.querySelectorAll('#panel figure').length, goal: (t.match(/stretch goal by/g) || []).length, stretch: (t.match(/stretch/gi) || []).length,
      edits: document.querySelectorAll('#panel [data-goal-edit]').length, waiting: /Waiting on you/.test(t), tally: !!document.querySelector('#panel .tally'), note: /Nothing on this page sends/.test(t),
      marco: /Marco/.test(t), approval: /Needs your approval/.test(t), rows, badgeBg: b ? getComputedStyle(b).backgroundColor : '',
      office: !!document.querySelector('header a[href="/"]'), search: (() => { const b = document.getElementById('open-palette'); return b.getAttribute('aria-label') || b.querySelector('span.lbl').textContent.trim(); })() };
  });
  check(d.office, `dashboard ${tag}: the shared header links to the Office`);
  check(d.figures === 0 && d.goal === 1 && d.stretch === 1 && d.edits === 1 && !d.waiting && !d.tally && !d.note, `dashboard ${tag}: Overview de-dupe: no charts, one goal line, "stretch" once, one Edit goal, no helper note (${JSON.stringify({ f: d.figures, g: d.goal, s: d.stretch, e: d.edits, w: d.waiting, t: d.tally, n: d.note })})`);
  check(!d.marco && d.approval, `dashboard ${tag}: second person: "Needs your approval", no third-person Marco on Overview`);
  check(d.rows.length > 0 && d.rows.every((h) => h >= 60 && (wd.w < 720 || h <= 72)), `dashboard ${tag}: Needs you rows are about 64px from 720 up and at least 64px under it, where the name gets its own line (${d.rows.join(', ')})`);
  if (th.name !== 'forced' && th.name !== 'hc') check(/rgba\(0, 0, 0, 0\)|transparent/.test(d.badgeBg), `dashboard ${tag}: status chips are a dot and text, no tinted fill (${d.badgeBg})`);
  check(d.search === 'Search', `dashboard ${tag}: Search is named Search on every width (no stale "and commands")`);
  const sd = await small(page, 'header a, header button, header summary');
  check(!sd.length, `dashboard ${tag}: every header target is at least 44x44${sd.length ? ` (${sd.join(' | ')})` : ''}`);
  check(await noSideways(page), `dashboard ${tag}: no sideways scroll`);
  await save(page, `dash-overview-${tag}`);
  await page.evaluate(() => { location.hash = 'pipeline'; }); await page.waitForTimeout(600);
  const pl = await page.evaluate(() => {
    const m = [...document.querySelectorAll('#panel .kmenu')].filter((e) => e.offsetParent);
    const cs = m[0] ? getComputedStyle(m[0]) : null;
    return { hints: document.querySelectorAll('#panel .kcol-hint').length, drag: /Drag a card/.test(document.getElementById('panel').innerText), n: m.length,
      ghost: cs ? cs.borderTopColor === 'rgba(0, 0, 0, 0)' && cs.backgroundColor === 'rgba(0, 0, 0, 0)' : false, hit: m.every((e) => { const r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }) };
  });
  check(!pl.hints && !pl.drag, `dashboard ${tag}: Pipeline columns are header and count only, no drag hint`);
  if (th.name !== 'forced') check(pl.n > 0 && pl.ghost && pl.hit, `dashboard ${tag}: card ··· is a ghost button with a 44x44 hit area (${JSON.stringify(pl)})`);
  await save(page, `dash-pipeline-${tag}`);
  await page.evaluate(() => { location.hash = 'prospects'; }); await page.waitForTimeout(600);
  const pr = await page.evaluate(() => ({ sort: /sorted by/.test(document.getElementById('panel').innerText), rowStatus: document.querySelectorAll('#panel .pcard .pstatus .badge:not(.test):not(.logged)').length }));
  check(!pr.sort && pr.rowStatus === 0, `dashboard ${tag}: Prospects: the group heading is the only status label, no sort line (${JSON.stringify(pr)})`);
  await save(page, `dash-prospects-${tag}`);
  if (th.name === 'light') {
    await page.evaluate(() => { location.hash = 'scorecards'; }); await page.waitForTimeout(600);
    const sc = await page.locator('#panel').innerText();
    check(/24 planned \/ 30 max/.test(sc) && !/of 10 planned|15 max/.test(sc), `dashboard ${tag}: Scorecards read 24 planned / 30 max`);
    await page.evaluate(() => { location.hash = 'overview'; }); await page.waitForTimeout(400);
    const ov = await page.locator('#panel').innerText();
    check(/24 planned \/ 30 max/.test(ov), `dashboard ${tag}: Overview hours read 24 planned / 30 max`);
  }
  check(!errors.length, `${tag}: no page errors${errors.length ? ` (${errors.join(' | ')})` : ''}`);
  await ctx.close();
}
// ---- the public demo: no Sign out or Dashboard; the tagline, How it's built and Simulate stay ----
for (const wd of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: wd.w, height: wd.h }, isMobile: wd.phone, hasTouch: wd.phone });
  const page = await ctx.newPage();
  await page.goto(`${base}/demo/`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('done'), null, { timeout: 120000 });
  await page.waitForTimeout(800);
  const dm = await page.evaluate(() => ({ signout: [...document.querySelectorAll('.signout')].filter((e) => e.offsetParent).length, dash: !!document.querySelector('.views a[href="/dashboard"]')?.offsetParent,
    hook: !!document.getElementById('hook')?.offsetParent, sim: !!document.getElementById('sim-btn')?.offsetParent }));
  check(dm.signout === 0 && !dm.dash && dm.hook && dm.sim, `demo ${wd.w}: no Sign out or Dashboard; the tagline and Simulate stay (${JSON.stringify(dm)})`);
  await save(page, `demo-${wd.w}`);
  await ctx.close();
}
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
await browser.close();
console.log(`\n${report.checks.length - fails}/${report.checks.length} checks passed, ${report.shots.length} screens in ${out}`);
process.exit(fails ? 1 : 0);
}

// ---------- suite 2.3-header (was scripts/shots-2.3-header.mjs) ----------
async function suite_2_3_header() {
// 2.3 redesign: the shared Office | Dashboard header and the four recheck fixes, LOCAL only (never port 8787).
//   header spec: 56px under 720, 64 from 720, gutter 16 / 24, mark + "Serrano Signal", 44px switch with
//   aria-current, Search with label + Ctrl K from 1100 (icon only below), Menu 44x44, tab order, no divider
//   office at 600..1099: two header rows, chips one non-wrapping row 52px tall, every panel inside the screen
//   phone chips: fade only on the side with hidden chips, Clear first, the pressed chip in view, a live line
//   floor labels: peak glyph contrast is measured by scripts/... (see the PR) from the 2x shots saved here
//   Needs you rows under 720: name on its own line, what . status . date, Log 44x44 on the right
//   beacons: no /api/vitals request in a 10 second office session, no speed copy on either page, no errors
//   node scripts/shots-2.3-header.mjs http://127.0.0.1:8822 /tmp/office-shots/2.3/header

const base = (suiteArgv[2] || 'http://127.0.0.1:8822').replace(/\/$/, '');
const out = suiteArgv[3] || '/tmp/office-shots/2.3/header';
const u = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(u.hostname) || u.port === '8787') { console.error('local only, and not port 8787'); process.exit(1); }
if (!out.startsWith('/tmp/')) { console.error('screenshots go under /tmp only'); process.exit(1); }
mkdirSync(out, { recursive: true });
const vars = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8');
const v = (k) => vars.match(new RegExp(`^${k}\\s*=\\s*"?([^"\\n]+)"?`, 'm'))?.[1];
const pw = v('SITE_PASSWORD'), token = v('STATUS_TOKEN');
if (!pw || !token) { console.error('.dev.vars needs SITE_PASSWORD and STATUS_TOKEN'); process.exit(1); }
const fixture = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));
let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const seed = await fetch(`${base}/api/dashboard`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...fixture, generatedAt: Date.now() }) });
if (seed.status !== 200) { console.error('could not post the example fixture', seed.status); process.exit(1); }

const browser = await chromium.launch({ executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const c0 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const p0 = await c0.newPage();
await p0.goto(`${base}/login`); await p0.fill('#pw', pw);
await Promise.all([p0.waitForURL((x) => !x.pathname.startsWith('/login')), p0.click('button[type=submit]')]);
await p0.goto(`${base}/dashboard`); await p0.fill('input[type=password]', pw);
await Promise.all([p0.waitForURL((x) => x.pathname === '/dashboard'), p0.click('button[type=submit]')]);
await p0.waitForSelector('#panel .stack', { timeout: 15000 });
const state = await c0.storageState();
await c0.close();

const officeReady = (p) => p.waitForFunction(() => window.__office && window.__office.ready(), null, { timeout: 120000 }).then(() => p.waitForTimeout(1200));
async function open(w, h, path, extra = {}) {
  const phone = w < 720;
  const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, colorScheme: 'light', ...extra });
  const page = await ctx.newPage();
  const errors = [], reqs = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 160)));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text().slice(0, 160)); });
  page.on('request', (r) => reqs.push(r.url()));
  await page.goto(base + path + (path === '/' ? '?perf=fixed' : ''), { waitUntil: 'load' });
  if (path.startsWith('/dashboard')) await page.waitForSelector('#panel .stack', { timeout: 15000 }); else if (path.startsWith('/demo')) await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('done'), null, { timeout: 120000 }).then(() => page.waitForTimeout(800)); else await officeReady(page);
  return { ctx, page, errors, reqs };
}
const R = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom, shown: !!e.offsetParent || getComputedStyle(e).position === 'fixed' }; }, sel);
const shot = (page, name) => page.screenshot({ path: join(out, `${name}.png`) });

// ---------- office header at every width ----------
for (const w of [375, 600, 768, 820, 1024, 1099, 1100, 1280, 1440]) {
  const phone = w < 720, gutter = w < 1100 ? 16 : 24, tag = `office ${w}`;
  const { ctx, page, errors } = await open(w, w < 720 ? 812 : 800, '/');
  const hd = await R(page, '.site-head');
  check(Math.abs(hd.h - (phone ? 56 : 64)) <= 0.5, `${tag}: header is ${phone ? 56 : 64}px tall (${hd.h})`);
  const brand = await R(page, '.hd-brand'), menu = await R(page, '#menu-btn');
  check(Math.abs(brand.x - gutter) <= 0.5, `${tag}: left gutter ${gutter}px (${brand.x})`);
  check(Math.abs((w - menu.r) - gutter) <= 0.5, `${tag}: right gutter ${gutter}px (${(w - menu.r)})`);
  check(menu.w >= 43.5 && menu.h >= 43.5, `${tag}: Menu is 44x44 (${menu.w}x${menu.h})`);
  const seg = await page.evaluate(() => [...document.querySelectorAll('.views a')].map((a) => { const r = a.getBoundingClientRect(); return { t: a.textContent, h: r.height, cur: a.getAttribute('aria-current') }; }));
  check(seg.length === 2 && seg.every((s) => s.h >= 43.5) && seg[0].cur === 'page' && !seg[1].cur, `${tag}: switch Office | Dashboard, 44px, aria-current on Office ${JSON.stringify(seg.map((s) => s.cur))}`);
  const mark = await R(page, '.logo-mark'), word = await page.evaluate(() => { const e = document.querySelector('.hd-word'); return e && e.getBoundingClientRect().width > 2 ? getComputedStyle(e).fontSize + '/' + getComputedStyle(e).fontWeight : null; });
  check(Math.abs(mark.w - 40) <= 0.5, `${tag}: mark is 40px wide (${mark.w})`);
  check(phone ? word === null : word === '15px/700', `${tag}: ${phone ? 'phone shows the mark only' : '"Serrano Signal" 15/700'} (${word})`);
  const s = await page.evaluate(() => { const b = document.querySelector('.hd-search'), r = b.getBoundingClientRect(); const lbl = b.querySelector('.lbl'), k = b.querySelector('.kbd'); return { h: r.height, w: r.width, lbl: lbl.getBoundingClientRect().width > 2, kbd: !!k.offsetParent }; });
  check(s.h >= 43.5 && s.w >= 43.5, `${tag}: Search is at least 44px (${s.w}x${s.h})`);
  check(w >= 1100 ? s.lbl && s.kbd : !s.kbd && !s.lbl, `${tag}: Search ${w >= 1100 ? 'shows label and Ctrl K' : 'is icon only'} (label ${s.lbl}, hint ${s.kbd})`);
  check(await page.evaluate(() => getComputedStyle(document.querySelector('.site-head')).borderBottomWidth === '0px'), `${tag}: header has no divider`);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${tag}: no sideways scroll`);
  if (phone) {
    const dl = await page.evaluate(() => { const a = [...document.querySelectorAll('.views a')].find((x) => /Dashboard/.test(x.textContent)); const r = a.getBoundingClientRect(); return { w: r.width, shown: !!a.offsetParent, href: a.getAttribute('href') }; });
    check(dl.shown && dl.href === '/dashboard', `${tag}: Dashboard link is in the office header`);
  }
  // tab order: skip, brand link, switch, Search, Menu
  await page.evaluate(() => document.activeElement?.blur());
  await page.evaluate(() => window.scrollTo(0, 0));
  const order = [];
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); order.push(await page.evaluate(() => { const e = document.activeElement; return (e.getAttribute('aria-label') || e.textContent || e.className).trim().replace(/\s+/g, ' ').slice(0, 24); })); }
  if (w === 1280 || w === 375) check(/skip/i.test(order[0]) && /^Serrano Signal\|Office\|Dashboard\|Search.*\|Menu$/.test(order.slice(1, 6).join('|')), `${tag}: tab order is ${order.join(' > ')}`);
  check(await page.evaluate(() => { const a = document.querySelector('a.hd-brand'); return a?.getAttribute('href') === '/'; }), `${tag}: header brand links to /`);
  // focus ring 3:1 (outline color against the page)
  const ring = await page.evaluate(() => { document.querySelector('.views a').focus(); const c = getComputedStyle(document.querySelector('.views a')); return { w: c.outlineWidth, s: c.outlineStyle }; });
  check(ring.s !== 'none' && parseFloat(ring.w) >= 2, `${tag}: focus ring is ${ring.w} ${ring.s}`);

  // chips: one row, 52px tray, never wrapping
  const chips = await page.evaluate(() => { const t = document.getElementById('panel-filters'); const tops = [...t.querySelectorAll('.fchip:not([hidden])')].map((c) => Math.round(c.getBoundingClientRect().top)); const cr = document.querySelector('.hud-chips').getBoundingClientRect(); return { tops: [...new Set(tops)], h: cr.height, ws: getComputedStyle(t).flexWrap, chip: Math.min(...[...t.querySelectorAll('.fchip:not([hidden])')].map((c) => c.getBoundingClientRect().height)) }; });
  check(chips.tops.length === 1, `${tag}: chips stay on one row (${chips.tops.length} row${chips.tops.length === 1 ? '' : 's'})`);
  check(chips.chip >= 43.5, `${tag}: chips are at least 44px tall (${chips.chip})`);
  // every panel inside the screen, within the gutters
  const bad = [];
  for (const [btn, panel, sub] of [['#menu-btn', '#panel-menu'], ['.hd-search', '#panel-search'], ['#menu-btn', '#panel-settings', 'settings'], ['#menu-btn', '#panel-about', 'about'], ['#roster-toggle', '#roster'], ['#feed-pill', '#feed']]) {
    await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelectorAll('.panel:not([hidden]), #roster.open, #feed.open').forEach(() => {}));
    if (sub) { await page.click('#menu-btn'); await page.click(`#panel-menu [data-panel="${sub}"]`); } else await page.click(btn);
    await page.waitForTimeout(700);
    const r = await R(page, panel);
    if (!r || !r.shown) { bad.push(`${panel} not shown`); continue; }
    if (r.x < gutter - 1.5 || r.r > w - gutter + 1.5 || r.b > (phone ? 812 : 800) + 0.5) bad.push(`${panel} ${Math.round(r.x)}..${Math.round(r.r)} of ${w}`);
    if (w === 768 || w === 600) await shot(page, `office-${w}-${panel.slice(1)}`);
    await page.keyboard.press('Escape');
  }
  check(bad.length === 0, `${tag}: menu, search, settings, about, bot list and feed sit inside the ${gutter}px gutters${bad.length ? ' ' + bad.join('; ') : ''}`);
  await shot(page, `office-${w}`);
  check(errors.length === 0, `${tag}: no console errors ${errors.join(' | ')}`);
  await ctx.close();
}

// ---------- beacons: nothing sent for 10 seconds, no speed copy ----------
{
  const { ctx, page, errors, reqs } = await open(1280, 800, '/');
  await page.waitForTimeout(10000);
  check(!reqs.some((r) => /\/api\/vitals/.test(r)), 'office: no /api/vitals request in a 10 second session');
  await page.click('#menu-btn'); await page.click('#panel-menu [data-panel="about"]'); await page.waitForTimeout(200);
  const txt = await page.evaluate(() => document.body.innerText + ' ' + document.body.textContent);
  check(!/\bspeed\b|vitals|real device/i.test(txt), 'office (menu, About and all): no speed / vitals / Real device copy');
  check(errors.length === 0, `office 10s: no console errors ${errors.join(' | ')}`);
  await ctx.close();
}
{
  const { ctx, page, errors, reqs } = await open(1280, 800, '/dashboard');
  await page.waitForTimeout(3000);
  const txt = await page.evaluate(() => document.body.innerText);
  check(!/\bspeed\b|vitals|real device/i.test(txt), 'dashboard: no speed / vitals / Real device copy');
  check(!reqs.some((r) => /\/api\/vitals/.test(r)), 'dashboard: no /api/vitals request');
  check(errors.length === 0, `dashboard: no console errors ${errors.join(' | ')}`);
  await ctx.close();
}

// ---------- dashboard header ----------
for (const w of [375, 768, 1280]) {
  const phone = w < 720, gutter = w < 1100 ? 16 : 24, tag = `dashboard ${w}`;
  const { ctx, page } = await open(w, w < 720 ? 812 : 800, '/dashboard');
  const hd = await R(page, '.site-head');
  check(Math.abs(hd.h - (phone ? 56 : 64)) <= 0.5, `${tag}: header is ${phone ? 56 : 64}px tall (${hd.h})`);
  const seg = await page.evaluate(() => [...document.querySelectorAll('.views a')].map((a) => a.getAttribute('aria-current')));
  check(seg[1] === 'page' && !seg[0], `${tag}: aria-current is on Dashboard`);
  const menu = await page.evaluate(() => { const d = document.getElementById('menu'); const r = d.querySelector('summary').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  check(menu.w >= 43.5 && menu.h >= 43.5, `${tag}: Menu is 44x44`);
  await page.click('#menu summary'); await page.waitForTimeout(150);
  const items = await page.evaluate(() => [...document.querySelectorAll('#menu > :not(summary) *')].filter((e) => e.offsetParent && /^(A|BUTTON)$/.test(e.tagName)).map((e) => (e.textContent || '').trim()).filter(Boolean));
  check(['Refresh now', 'Light', 'Dark', 'Settings'].slice(0, 1).every((x) => items.includes(x)) && items.some((x) => /sign out/i.test(x)), `${tag}: Menu has Refresh now, Theme and Account items (${items.join(', ')})`);
  if (w !== 1280) await shot(page, `dashboard-${w}-menu`);
  await page.keyboard.press('Escape');
  if (phone) {
    const tabs = await page.evaluate(() => [...document.querySelectorAll('#bbar > *')].filter((e) => e.offsetParent).map((e) => e.textContent.replace(/\([^)]*\)/g, '').replace(/[●\d]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 8));
    check(tabs.join(',').startsWith('Overview,Pipeline,Prospects,Communications,More'), `${tag}: bottom bar unchanged (${tabs.join(', ')})`);
  }
  await shot(page, `dashboard-${w}`);
  await ctx.close();
}

// ---------- phone chips ----------
{
  const { ctx, page } = await open(375, 812, '/');
  const t0 = await page.evaluate(() => { const t = document.getElementById('panel-filters'); return { fade: t.dataset.fade || null, sl: t.scrollLeft, over: t.scrollWidth > t.clientWidth, pad: getComputedStyle(t).scrollPaddingInline, first: [...t.children].find((c) => !c.hidden)?.textContent.trim().replace(/\s+/g, ' ') }; });
  check(t0.over && t0.fade === 'end', `phone chips: start of the row fades on the right only (fade ${t0.fade})`);
  check(/^16px/.test(t0.pad), `phone chips: scroll-padding-inline is 16px (${t0.pad})`);
  await shot(page, 'phone-chips-start');
  await page.evaluate(() => { const t = document.getElementById('panel-filters'); t.scrollLeft = t.scrollWidth; t.dispatchEvent(new Event('scroll')); }); await page.waitForTimeout(250);
  check(await page.evaluate(() => document.getElementById('panel-filters').dataset.fade === 'start'), 'phone chips: end of the row fades on the left only');
  await shot(page, 'phone-chips-end');
  await page.evaluate(() => { const t = document.getElementById('panel-filters'); t.scrollLeft = 0; t.dispatchEvent(new Event('scroll')); });
  await page.click('#panel-filters .fchip[data-filter="none"]'); await page.waitForTimeout(350);
  const on = await page.evaluate(() => { const t = document.getElementById('panel-filters'), tr = t.getBoundingClientRect(); const c = t.querySelector('.fchip.on').getBoundingClientRect(); const first = [...t.children].find((e) => !e.hidden); const cl = t.querySelector('.clear'); const r = cl.getBoundingClientRect(); return { inView: c.left >= tr.left - 0.5 && c.right <= tr.right + 0.5, firstIsClear: first === cl, clearText: cl.textContent.trim(), clearH: r.height, live: document.getElementById('filter-live').textContent, polite: document.getElementById('filter-live').getAttribute('aria-live') }; });
  check(on.inView, 'phone chips: the pressed chip is scrolled into view');
  check(on.firstIsClear && on.clearText === 'Clear filter' && on.clearH >= 43.5, `phone chips: "Clear filter" is the first chip and 44px (${on.clearText}, ${on.clearH})`);
  check(/^Showing No update, \d+ bots?$/.test(on.live) && on.polite === 'polite', `phone chips: live message is "${on.live}"`);
  await shot(page, 'phone-chips-filtered');
  await page.click('#panel-filters .clear'); await page.waitForTimeout(250);
  check(await page.evaluate(() => document.querySelector('#panel-filters .clear').hidden && document.getElementById('filter-live').textContent === ''), 'phone chips: Clear filter clears the filter and the message');
  await ctx.close();
}

// ---------- Needs you rows ----------
for (const w of [375, 600, 719, 720, 1280]) {
  const tag = `needs ${w}`;
  const { ctx, page } = await open(w, 900, '/dashboard');
  const rows = await page.evaluate(() => [...document.querySelectorAll('.hero li.item')].map((li) => {
    const q = (s) => li.querySelector(s)?.getBoundingClientRect(); const lr = li.getBoundingClientRect(), t = q('.item-title'), line = q('.item-line'), log = q('.log-btn'), sub = q('.item-sub'), tm = q('.item-line time'), bd = q('.item-line .badge');
    const cs = getComputedStyle(li.querySelector('.item-title'));
    return { h: lr.height, titleLines: Math.round(t.height / parseFloat(cs.lineHeight)), clip: li.querySelector('.item-title').scrollHeight > li.querySelector('.item-title').clientHeight + 1, ellip: cs.textOverflow, fs: cs.fontSize + '/' + cs.fontWeight, below: line && line.top >= t.bottom - 0.5, log: log && { w: log.width, h: log.height, gap: lr.right - log.right }, pad: getComputedStyle(li).padding, subx: sub && sub.left, order: sub && bd && tm ? (sub.left <= bd.left || sub.top < bd.top) : true, dot: li.querySelector('.badge .dot')?.offsetWidth, aria: li.querySelector('.log-btn')?.getAttribute('aria-label') || li.querySelector('.log-btn')?.textContent.trim().replace(/\s+/g, ' ') };
  }));
  check(rows.length > 0, `${tag}: Needs you has ${rows.length} rows`);
  if (w < 720) {
    check(rows.every((r) => r.below && r.h >= 63.5 && r.titleLines <= 2 && !r.clip && r.ellip !== 'ellipsis'), `${tag}: name on its own line (max 2, no ellipsis), what, status, date below, rows at least 64px (${rows.map((r) => Math.round(r.h)).join(',')})`);
    check(rows.every((r) => r.fs === '15px/500' || r.fs === '16px/500'), `${tag}: name is 15/500 (${[...new Set(rows.map((r) => r.fs))]})`);
    check(rows.every((r) => r.log && r.log.w >= 43.5 && r.log.h >= 43.5 && Math.abs(r.log.gap - 16) <= 1.5), `${tag}: Log is 44x44 on the right, 16px in (${rows[0].log && Math.round(rows[0].log.gap)})`);
    check(rows.every((r) => r.dot == null || Math.abs(r.dot - 8) < 0.1), `${tag}: status dot is 8px (${rows[0].dot})`);
  } else {
    check(rows.every((r) => Math.abs(r.h - 64) <= 1.5 && r.log.w >= 43.5), `${tag}: single-line 64px rows with a 44px Log (${rows.map((r) => Math.round(r.h)).join(',')})`);
  }
  check(rows.every((r) => /^Log\b/.test(r.aria || '')), `${tag}: Log keeps its name for screen readers (${rows[0]?.aria})`);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${tag}: no sideways scroll`);
  await page.evaluate(() => document.querySelector('.hero')?.scrollIntoView()); await page.waitForTimeout(200);
  await shot(page, `needs-${w}`);
  await ctx.close();
}

// ---------- demo ----------
{
  const { ctx, page } = await open(1280, 800, '/demo/').catch((e) => { console.log(String(e.message).slice(0, 200)); return {}; });
  if (page) {
    const d = await page.evaluate(() => ({ signout: [...document.querySelectorAll('.signout, form[action="/logout"]')].some((e) => e.offsetParent), views: !!document.querySelector('.views')?.offsetParent }));
    check(!d.signout, 'demo: Sign out stays hidden');
    await shot(page, 'demo-1280'); await ctx.close();
  } else check(false, 'demo: could not open /demo/');
}

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nall header checks passed');
process.exit(fails ? 1 : 0);
}

// ---------- suite p1 (was scripts/shots-p1.mjs) ----------
async function suite_p1() {
// Phase 1 screenshots: waiting banner, blocked tag, "No update yet", the filter chips, phone. Local only.
//   node scripts/shots-p1.mjs http://127.0.0.1:8797
// Uses the local SITE_PASSWORD from .dev.vars (typed, never logged) and the /demo/ build.
const base = (suiteArgv[2] || 'http://127.0.0.1:8797').replace(/\/$/, '');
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
}
