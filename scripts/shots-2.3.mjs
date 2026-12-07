#!/usr/bin/env node
// 2.3 redesign: browser checks plus the review screenshots, LOCAL office only (never port 8787).
// The shared header (Office | Dashboard switch on both pages, phones included), one theme for both
// (device setting plus a manual override), light / dark / high contrast / forced colors, the Overview
// de-dupe, Hours at 24 planned / 30 max, the closed office roster being inert with focus going back
// to its toggle, and the public demo without Sign out. Reads SITE_PASSWORD and STATUS_TOKEN from
// .dev.vars and never prints them. Seeds the example fixture itself.
//   node scripts/shots-2.3.mjs http://127.0.0.1:8822 /tmp/office-shots/2.3/redesign
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const base = (process.argv[2] || 'http://127.0.0.1:8822').replace(/\/$/, '');
const out = process.argv[3] || '/tmp/office-shots/2.3/redesign';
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
    const a = document.querySelector('header .views a[href="/dashboard"]'); const r = a?.getBoundingClientRect();
    return { theme: document.documentElement.dataset.theme, dashVisible: !!a && !!a.offsetParent && r.width > 0, dashH: r ? Math.round(r.height) : 0, inSettings: !!document.querySelector('#panel-settings a[href="/dashboard"]'),
      current: document.querySelector('header .views [aria-current="page"]')?.textContent, rosterInert: document.getElementById('roster').inert };
  });
  if (th.name === 'light' || th.name === 'dark') check(o.theme === th.name, `office ${tag}: the page theme follows the device (${o.theme})`);
  check(o.dashVisible && o.dashH >= 44 && !o.inSettings && o.current === 'Office', `office ${tag}: the Dashboard link is in the header, 44 px tall, not in Settings, and Office is the filled pill (${JSON.stringify(o)})`);
  check(o.rosterInert, `office ${tag}: the closed bot list is inert`);
  const so = await small(page, 'header a, header button');
  check(!so.length, `office ${tag}: every header target is at least 44x44${so.length ? ` (${so.join(' | ')})` : ''}`);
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
    // the shared theme: Dark in office Settings carries to the dashboard, Auto goes back to the device
    await page.click('button[data-panel="settings"]');
    await page.click('#panel-settings [data-theme-set="dark"]');
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark'), `office ${tag}: Settings, Theme, Dark switches the office chrome to dark`);
    await save(page, `office-${tag}-settings-dark`);
    await page.goto(`${base}/dashboard#overview`); await page.waitForSelector('#panel .stack');
    check(await page.evaluate(() => document.documentElement.dataset.theme === 'dark' && document.querySelector('[data-theme-set="dark"]').getAttribute('aria-pressed') === 'true'), `dashboard ${tag}: the office's Dark choice carries over`);
    await page.evaluate(() => localStorage.removeItem('dash-theme'));
  }
  // ---- dashboard ----
  await page.goto(`${base}/dashboard#overview`, { waitUntil: 'load' });
  await page.waitForSelector('#panel .stack', { timeout: 15000 }); await page.waitForTimeout(400);
  const d = await page.evaluate(() => {
    const t = document.getElementById('panel').innerText;
    const cur = document.querySelector('header .views [aria-current="page"]');
    return { cur: cur?.textContent, curBg: cur ? getComputedStyle(cur).backgroundColor : '', ink: getComputedStyle(document.body).color, figures: document.querySelectorAll('#panel figure').length, goal: (t.match(/stretch goal by/g) || []).length, waiting: /Waiting on you/.test(t), tally: !!document.querySelector('#panel .tally'),
      office: !!document.querySelector('header .views a[href="/"]'), search: document.getElementById('open-palette').getAttribute('aria-label') };
  });
  check(d.cur === 'Dashboard' && d.office, `dashboard ${tag}: the shared header has Office and Dashboard, Dashboard is current`);
  if (th.name !== 'forced') check(d.curBg === d.ink, `dashboard ${tag}: the current view is the ink pill (${d.curBg})`);
  check(d.figures === 0 && d.goal === 1 && !d.waiting && !d.tally, `dashboard ${tag}: Overview de-dupe: no charts, the goal once, the needs-you count only in its heading (${JSON.stringify({ f: d.figures, g: d.goal, w: d.waiting, t: d.tally })})`);
  check(d.search === 'Search', `dashboard ${tag}: Search is named Search on every width (no stale "and commands")`);
  const sd = await small(page, 'header a, header button, header summary');
  check(!sd.length, `dashboard ${tag}: every header target is at least 44x44${sd.length ? ` (${sd.join(' | ')})` : ''}`);
  check(await noSideways(page), `dashboard ${tag}: no sideways scroll`);
  await save(page, `dash-overview-${tag}`);
  await page.evaluate(() => { location.hash = 'pipeline'; }); await page.waitForTimeout(600);
  await save(page, `dash-pipeline-${tag}`);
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
// ---- the public demo: no Sign out, no switch ----
for (const wd of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: wd.w, height: wd.h }, isMobile: wd.phone, hasTouch: wd.phone });
  const page = await ctx.newPage();
  await page.goto(`${base}/demo/`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('done'), null, { timeout: 120000 });
  await page.waitForTimeout(800);
  const dm = await page.evaluate(() => ({ signout: [...document.querySelectorAll('.signout')].filter((e) => e.offsetParent).length, views: !!document.querySelector('.views')?.offsetParent, hook: !!document.getElementById('hook')?.offsetParent }));
  check(dm.signout === 0 && !dm.views && dm.hook, `demo ${wd.w}: no Sign out, no switch, the tagline stays (${JSON.stringify(dm)})`);
  await save(page, `demo-${wd.w}`);
  await ctx.close();
}
writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1));
await browser.close();
console.log(`\n${report.checks.length - fails}/${report.checks.length} checks passed, ${report.shots.length} screens in ${out}`);
process.exit(fails ? 1 : 0);
