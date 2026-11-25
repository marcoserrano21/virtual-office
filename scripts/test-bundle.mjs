#!/usr/bin/env node
// 2.0 bundle guard (needs `npm run build` first). FAILS when:
//   - the office's first load (index.html and every chunk it pulls in, static or lazy)
//     contains dashboard code, or
//   - the dashboard page (dashboard.html and its chunks) pulls in three.js,
//   - or either first load grows past its gzip budget.
// Walks the real import graph of dist/, so a new import anywhere is caught.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!existsSync(join(dist, 'dashboard.html'))) { console.error('dist/ is missing, run npm run build first'); process.exit(1); }
// Strings only the dashboard has, and strings only three.js has.
const DASH_MARKERS = ['/api/dashboard', 'dash-notes-v1', 'pat-unknown', 'Show the numbers', 'data-goal-edit'];
const THREE_MARKERS = ['WebGLRenderer', 'THREE.', 'WEBGL_'];
// gzip budgets (kB) for the JS + CSS of each first load, three.js aside. 2.0.0 measured 78.8 office, 22.8 dashboard; 2.1.0 29.4 dashboard (one-tap logging).
const BUDGET = { office: 95, dashboard: 40 };

function graph(html) {
  const page = readFileSync(join(dist, html), 'utf8');
  const start = [...page.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
  const seen = new Set();
  const walk = (f) => {
    if (seen.has(f) || !existsSync(join(dist, f))) return;
    seen.add(f);
    if (!f.endsWith('.js')) return;
    const src = readFileSync(join(dist, f), 'utf8');
    for (const m of src.matchAll(/(?:import|from)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) walk(posix.join(posix.dirname(f), m[1]));
    for (const m of src.matchAll(/["'](assets\/[^"']+\.(?:js|css))["']/g)) walk(m[1]);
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
const officeDash = has(office, DASH_MARKERS).concat(office.filter((f) => /\/dashboard-/.test(f)));
check(!officeDash.length, `the office load has no dashboard code (${office.length} files)${officeDash.length ? `: ${officeDash.join(', ')}` : ''}`);
const dashThree = has(dash.filter((f) => f.endsWith('.js')), THREE_MARKERS).concat(dash.filter((f) => /\/three-/.test(f)));
check(!dashThree.length, `the dashboard load has no three.js (${dash.length} files)${dashThree.length ? `: ${dashThree.join(', ')}` : ''}`);
// the scan must actually see things, or a broken walk would pass everything
check(has(dash, DASH_MARKERS).length > 0 && has(office, THREE_MARKERS).length > 0, 'self-check: the scan finds the dashboard markers in the dashboard and three.js in the office');
const threeFiles = office.filter((f) => /\/three-/.test(f));
const o = size(office.filter((f) => !threeFiles.includes(f))), d = size(dash), th = size(threeFiles);
check(o <= BUDGET.office, `office first load ${o.toFixed(1)} kB gzip plus three.js ${th.toFixed(1)} kB; office code budget ${BUDGET.office} kB`);
check(d <= BUDGET.dashboard, `dashboard load ${d.toFixed(1)} kB gzip, budget ${BUDGET.dashboard} kB (margin ${(BUDGET.dashboard - d).toFixed(1)} kB)`);
console.log(`\n${fails ? 'BUNDLE FAILED' : 'BUNDLE OK'}`);
process.exit(fails ? 1 : 0);
