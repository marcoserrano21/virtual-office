#!/usr/bin/env node
// 2.3 redesign (spec Phases 1 and 2): browser checks plus the review screenshots, LOCAL office only
// (never port 8787). Office: toolbar is Search, Bot list, Dashboard and a menu (Dashboard on phones too),
// always-on state chips, no summary line, "Latest" with 4 rows, the private view without tagline / How
// it's built / Simulate, the closed roster inert with focus back on its toggle, the menu handing focus
// back. Dashboard: the Phase 1 deletions, 64px Needs you rows, dot status chips, second person, ghost
// card menus, Hours at 24 planned / 30 max. Light / dark / high contrast / forced colors at 375 and 1280.
// One theme rule (Phase 3): device setting plus a remembered Light / Dark choice, shared by both pages. Reads SITE_PASSWORD and STATUS_TOKEN from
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
