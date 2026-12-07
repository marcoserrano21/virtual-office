#!/usr/bin/env node
// 2.0 dashboard browser check: an e2e UI test plus the review screenshots.
// Desktop 1280x800 and phone 390x844, in light, dark and high contrast (forced colours on
// desktop too). Covers the unlock step-up, the overview, the drawer (open, focus trap, Esc,
// focus return, deep link), the kanban, the Ctrl K palette, the goal editor (bad input,
// save, every reader updates, restore), the charts, the shelf and its local notes. FAILS on
// any broken check, a page error, a CSP violation, or three.js loading on the dashboard.
// LOCAL ONLY (localhost, never port 8787). Reads SITE_PASSWORD from .dev.vars, never prints it.
//   node scripts/shots-2.0.mjs http://127.0.0.1:8797 /tmp/office-shots/2.0
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const base = (process.argv[2] || 'http://127.0.0.1:8797').replace(/\/$/, '');
const out = process.argv[3] || '/tmp/office-shots/2.0';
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

    // analytics
    await page.evaluate(() => { location.hash = 'analytics'; });
    await page.waitForSelector('#panel figure.chart');
    await settle(page);
    await save(page, `${tag}-4-charts`, { fullPage: true });
    if (full) {
      check(await page.locator('#panel figure.chart').count() === 5, `${tag}: five charts`);
      check(/not a forecast/i.test(await page.locator('#ch-rev-d').innerText()), `${tag}: the revenue chart says it is not a forecast`);
      await page.locator('#panel details.chart-data summary').first().click();
      check(await page.locator('#panel details.chart-data[open] table').count() === 1, `${tag}: Show the numbers opens a data table`);
    }

    // shelf and notes
    await page.evaluate(() => { location.hash = 'shelf'; });
    await page.waitForSelector('#panel .notes-panel');
    if (full) {
      await page.fill('#notes-text', 'Local test note');
      await page.fill('#check-new', 'Check the scorecard');
      await page.press('#check-new', 'Enter');
      await page.waitForTimeout(600);
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('#panel .notes-panel');
      check(await page.inputValue('#notes-text') === 'Local test note', `${tag}: notes survive a reload (this device only)`);
      check(/Check the scorecard/.test(await page.locator('#check-list').innerText()), `${tag}: the checklist item survives a reload`);
    }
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
      check(/\$6,500 stretch goal by Aug 31, 2027/.test(ov) && /stretch target, not a forecast/i.test(ov), `${tag}: the saved goal shows on the overview, still a stretch target`);
      // 2.3: the revenue chart lives on Analytics only (Overview de-dupe)
      await page.evaluate(() => { location.hash = 'analytics'; });
      await page.waitForSelector('#ch-rev-d');
      check(/\$6,500 by Aug 31, 2027/.test(await page.locator('#ch-rev-d').innerText()), `${tag}: the revenue chart reads the new goal`);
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
