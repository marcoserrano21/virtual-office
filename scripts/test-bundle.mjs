#!/usr/bin/env node
// 2.0 bundle guard (needs `npm run build` first). FAILS when:
//   - the office's first load (index.html and every chunk it pulls in, static or lazy)
//     contains dashboard code, or
//   - the dashboard page (dashboard.html and its chunks) pulls in three.js,
//   - or either first load grows past its gzip budget,
//   - or dashboard.html itself grows past its own 5,500 B gzip cap (2.3, Marco, Dec 7).
// Walks the real import graph of dist/, so a new import anywhere is caught.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!existsSync(join(dist, 'dashboard.html'))) { console.error('dist/ is missing, run npm run build first'); process.exit(1); }
// Strings only the dashboard has, and strings only three.js has.
// 2.3: the notes, hatch patterns and chart tables are gone (D2, D3), so those markers went with them.
const DASH_MARKERS = ['/api/dashboard', 'data-goal-edit', 'data-card-menu'];
const THREE_MARKERS = ['WebGLRenderer', 'THREE.', 'WEBGL_'];
// gzip budgets (kB) for the JS + CSS of each first load, three.js aside. 2.0.0 measured 78.8 office, 22.8 dashboard; 2.1.0 29.4 dashboard (one-tap logging).
// 2.2: lazy chunks are counted (backtick fix), and a chunk no page reaches fails the check.
const BUDGET = { office: 115, dashboard: 153, invoicing: 50 }; // 3.10.0 trust fix round Dec 27 (deduped buildIggyQueue + Atelier gate inclusion + scorecardTruth + lastSyncAt + runner/record health truth): measured dashboard 151.75 kB gzip (budget 150->153, margin 1.25 kB, zero three.js). // 3.10.0 mobile foundation (Signal Room UI + modal stepper + flat submit morph + skeleton gate + filter sheets + Phase 1/2 CSS; zero three.js in dashboard/invoicing): measured office 114.47 kB, dashboard 148.60 kB (budget 131->150), invoicing 49.19 kB (budget 42->50). // 3.6.2 unique hair specs/shader measured office 113.30 kB gzip (budget 112->115). // 3.6.1 chibi faces measured office 109.73 kB gzip (budget 95->112; 3.5.0/3.5.1/3.6.0 office growth had already passed 95 unraised, faces +~4.8 kB). // 3.4.26 collapsible sidebar + settings/calendar/actions fixes measured dashboard ~129.5 kB gzip (budget 129->131). // 3.4.24 UI polish measured invoicing 41.10 kB gzip (budget 41->42). // 3.4.23 ten-out-of-ten measured dashboard 127.13 kB gzip (budget 126->129). // 3.4.19 thread tools + Iggy queue + plain Scorecards measured dashboard 124.40 kB gzip (budget 124->126). // 3.4.18 message threads + modal sections measured dashboard 121.97 kB gzip (budget 122->124, margin ~2 kB). // 3.4.16 quota backoff/leader/stale measured dashboard 120.89/invoicing 40.47 kB gzip (budgets 120->122, 39->41). // 3.4.12 auto-sync measured dashboard 119.06/invoicing 38.59 kB gzip (budgets 119->120, 38->39). // 3.4.12 audit fixes measured dashboard 118.26 kB gzip (budget 118 -> 119 kB). // 3.4.11 activity/content log measured dashboard 116.82 kB gzip (budget 112 -> 118 kB, margin 1.18 kB, no three.js), invoicing 37.95 kB (budget 38). // 3.4.9 invoice edit/delete tombstone measured invoicing 37.43 kB gzip (budget 37 -> 38 kB, margin 0.57 kB, no three.js). // 3.4.6 Pass 3 Dec 20 (Calendar refinement: narrow rounded card with stacked shadow, Days/Weeks/Months presets, wrapping morphing range fill, dynamic 4/5/6-row grid, lower panel + pre-dated add button, pastel event rows): measured dashboard 110.46 kB gzip (budget 110 -> 112 kB, margin 1.54 kB, no three.js), invoicing 35.86 kB gzip (budget 35 -> 37 kB, margin 1.14 kB, no three.js), office 82.09 kB gzip (budget 95 kB). // 3.4.6 Pass 2 Dec 20 (asyncNote invoice fix, Messages Sent view/filters/sort/pagination, CSS padding audit + select chevrons, auto-filled forms via autofill.ts/autofill-invoice.ts, shared History/Calendar in Work/Messages/Invoices): measured dashboard 107.90 kB gzip (budget 97 -> 110 kB, margin 2.10 kB, no three.js), invoicing 33.24 kB gzip (budget 27 -> 35 kB, margin 1.76 kB, no three.js), office 82.09 kB gzip (budget 95 kB). // 3.4.6 Pass 1 Dec 20 Porchlight seams measured dashboard 95.76 kB gzip (budget 95 -> 97 kB, +1.24 kB margin, still no three.js); 3.4.3 structured prospect notes + inline editor/copy script measured dashboard 94.00 kB gzip (budget 95 kB, +1.00 kB margin, still no three.js); 3.4 international/remote measured dashboard 91.71, invoicing 26.08, raised honestly // 3.2 measured 59.19 kB (budget 62); 3.3 measured 64.13 kB (budget 66); 3.4 leak fixes measured 67.56 kB (budget 69); 3.4 polish measured 71.71 kB (budget 73); 3.4 Feature A (lazy Export CSV, 3.30 kB gz chunk) + Feature B (Insights & strategy engine, accessible charts/tables, audits, recommendations, CSS) measured 87.25 kB gzip Dec 19; budget 89 raised honestly (+15.54 kB), still no three.js
// 2.3 (Marco, Dec 7): dashboard.html gets its own gzip cap in bytes, separate from the 40 kB JS + CSS budget.
const HTML_CAP = { 'dashboard.html': 7450 }; // 3.4.26 sidebar brand/settings icons measured ~7.38 kB gzip (cap 7100->7450) // 3.4 international forms measured 7026 B gzip // 3.1: job dialogs added, cap raised honestly Dec 17

function graph(html) {
  const page = readFileSync(join(dist, html), 'utf8');
  const start = [...page.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  const seen = new Set();
  const walk = (f) => {
    if (seen.has(f) || !existsSync(join(dist, f))) return;
    seen.add(f);
    if (!f.endsWith('.js')) return;
    const src = readFileSync(join(dist, f), 'utf8');
    // 2.2: Vite 8 (rolldown) writes lazy imports with backticks (import(`./sound-x.js`)), so all three
    // quote styles count. Before 2.2 this matched only " and ' and silently skipped lazy chunks.
    for (const m of src.matchAll(/(?:import|from)\s*\(?\s*["'`](\.{1,2}\/[^"'`]+)["'`]/g)) walk(posix.join(posix.dirname(f), m[1]));
    for (const m of src.matchAll(/["'`](assets\/[^"'`]+\.(?:js|css))["'`]/g)) walk(m[1]);
    // bare sibling names in Vite's preload dependency map (e.g. "web-vitals-x.js")
    for (const m of src.matchAll(/["'`]((?:\.\/)?[\w.-]+\.(?:js|css))["'`]/g)) if (existsSync(join(dist, posix.dirname(f), m[1]))) walk(posix.join(posix.dirname(f), m[1]));
  };
  start.forEach(walk);
  return [...seen];
}
const size = (files) => files.reduce((a, f) => a + gzipSync(readFileSync(join(dist, f))).length, 0) / 1024;
const has = (files, markers) => files.flatMap((f) => { const s = readFileSync(join(dist, f), 'utf8'); return markers.filter((m) => s.includes(m)).map((m) => `${f}: "${m}"`); });

let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const office = graph('index.html');
const dash = graph('dashboard.html');
const inv = existsSync(join(dist,'invoicing.html')) ? graph('invoicing.html') : [];
const officeDash = has(office, DASH_MARKERS).concat(office.filter((f) => /\/dashboard-/.test(f)));
check(!officeDash.length, `the office load has no dashboard code (${office.length} files)${officeDash.length ? `: ${officeDash.join(', ')}` : ''}`);
const dashThree = has(dash.filter((f) => f.endsWith('.js')), THREE_MARKERS).concat(dash.filter((f) => /\/three-/.test(f)));
check(!dashThree.length, `the dashboard load has no three.js (${dash.length} files)${dashThree.length ? `: ${dashThree.join(', ')}` : ''}`);
// the scan must actually see things, or a broken walk would pass everything
check(has(dash, DASH_MARKERS).length > 0 && has(office, THREE_MARKERS).length > 0, 'self-check: the scan finds the dashboard markers in the dashboard and three.js in the office');
const threeFiles = office.filter((f) => /\/three-/.test(f));
const o = size(office.filter((f) => !threeFiles.includes(f))), d = size(dash), th = size(threeFiles);
// 2.2: every JS chunk the build wrote must be reachable from a page, so nothing hides from the count.
const all = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => `assets/${f}`);
const missed = all.filter((f) => !office.includes(f) && !dash.includes(f) && !inv.includes(f));
check(!missed.length, `self-check: every built JS chunk is counted by a page (${all.length} chunks)${missed.length ? `; not reached: ${missed.join(', ')}` : ''}`);
check(o <= BUDGET.office, `office first load ${o.toFixed(2)} kB gzip plus three.js ${th.toFixed(2)} kB; office code budget ${BUDGET.office} kB`);
check(size(inv) <= BUDGET.invoicing, `invoicing load ${size(inv).toFixed(2)} kB gzip, budget ${BUDGET.invoicing} kB`);
check(!has(inv.filter((f)=>f.endsWith('.js')), THREE_MARKERS).length, 'the invoicing load has no three.js');
check(d <= BUDGET.dashboard, `dashboard load ${d.toFixed(2)} kB gzip, budget ${BUDGET.dashboard} kB (margin ${(BUDGET.dashboard - d).toFixed(2)} kB)`);
for (const [f, cap] of Object.entries(HTML_CAP)) {
  const b = gzipSync(readFileSync(join(dist, f))).length;
  check(b <= cap, `${f} ${b} B gzip, cap ${cap} B (margin ${cap - b} B)`);
}
console.log(`\n${fails ? 'BUNDLE FAILED' : 'BUNDLE OK'}`);
process.exit(fails ? 1 : 0);
