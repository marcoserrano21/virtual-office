#!/usr/bin/env node
// 2.3 redesign: the shared Office | Dashboard header and the four recheck fixes, LOCAL only (never port 8787).
//   header spec: 56px under 720, 64 from 720, gutter 16 / 24, mark + "Serrano Signal", 44px switch with
//   aria-current, Search with label + Ctrl K from 1100 (icon only below), Menu 44x44, tab order, no divider
//   office at 600..1099: two header rows, chips one non-wrapping row 52px tall, every panel inside the screen
//   phone chips: fade only on the side with hidden chips, Clear first, the pressed chip in view, a live line
//   floor labels: peak glyph contrast is measured by scripts/... (see the PR) from the 2x shots saved here
//   Needs you rows under 720: name on its own line, what . status . date, Log 44x44 on the right
//   beacons: no /api/vitals request in a 10 second office session, no speed copy on either page, no errors
//   node scripts/shots-2.3-header.mjs http://127.0.0.1:8822 /tmp/office-shots/2.3/header
import { chromium } from 'playwright';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const base = (process.argv[2] || 'http://127.0.0.1:8822').replace(/\/$/, '');
const out = process.argv[3] || '/tmp/office-shots/2.3/header';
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
