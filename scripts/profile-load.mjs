#!/usr/bin/env node
// Load profiler. Same browser setup as perf.mjs (headless Chrome, SwiftShader, no throttle).
// Logs in, then measures from navigation to the loading screen going away, and prints:
//   - the vo:* performance marks from boot (time since navigation start)
//   - a CPU profile of the load, top functions by self time
// node scripts/profile-load.mjs [baseUrl] [--view=desktop|phone] [--runs=3] [--profile=1] [--net=slow4g]
import { chromium } from 'playwright';
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.split('=')[1] : d; };
const base = (args.find((x) => !x.startsWith('--')) || 'http://127.0.0.1:8797').replace(/\/$/, '');
const VIEW = flag('view', 'desktop');
const RUNS = Number(flag('runs', '3'));
const PROFILE = flag('profile', '1') === '1';
const QUERY = flag('query', '');
const NET = flag('net', ''); // slow4g: 150 ms latency, 1.6 Mbps down (a phone on a weak signal)
const CORES = Number(flag('cores', '0')); // fake navigator.hardwareConcurrency to try other tiers // e.g. tier=low: log in, then time a fresh load of /?tier=low
const pw = () => readFileSync(join(root, '.dev.vars'), 'utf8').match(/^SITE_PASSWORD=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};

for (let run = 0; run < RUNS; run++) {
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'vo-prof-')), {
    executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    ...VIEWS[VIEW],
  });
  const page = ctx.pages()[0] || await ctx.newPage();
  if (CORES) await page.addInitScript((n) => Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => n }), CORES);
  // note when the loading screen goes away, in page time, for any version of the app
  await page.addInitScript(() => {
    const watch = () => { const l = document.getElementById('loading'); if (!l) return requestAnimationFrame(watch);
      const done = () => { if (l.classList.contains('done') && !window.__shownAt) window.__shownAt = performance.now(); };
      new MutationObserver(done).observe(l, { attributes: true }); done(); };
    document.addEventListener('DOMContentLoaded', watch);
  });
  await page.goto(`${base}/login`, { waitUntil: 'load' });
  await page.fill('#pw', pw());
  const cdp = await ctx.newCDPSession(page);
  if (NET === 'slow4g') { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8 }); }
  if (PROFILE && run === 0) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
  if (QUERY) await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
  const t0 = Date.now();
  if (QUERY) await page.goto(`${base}/?${QUERY}`);
  else await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
  await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('done'), null, { timeout: 180000 });
  const loadMs = Date.now() - t0;
  const marks = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const out = { shownAt: Math.round(window.__shownAt ?? -1), loadEventEnd: Math.round(nav?.loadEventEnd ?? -1), domContentLoaded: Math.round(nav?.domContentLoadedEventEnd ?? -1), responseEnd: Math.round(nav?.responseEnd ?? -1) };
    for (const m of performance.getEntriesByType('mark')) if (m.name.startsWith('vo:')) out[m.name.slice(3)] = Math.round(m.startTime);
    return out;
  });
  console.log(JSON.stringify({ view: VIEW, run, loadMs, shownAfterLoadEvent: marks.shownAt - marks.loadEventEnd, marks }));
  if (PROFILE && run === 0) {
    const { profile } = await cdp.send('Profiler.stop');
    writeFileSync(`/tmp/vo-load-${VIEW}.cpuprofile`, JSON.stringify(profile));
    const dt = new Map();
    for (let i = 0; i < profile.samples.length; i++) dt.set(profile.samples[i], (dt.get(profile.samples[i]) || 0) + (profile.timeDeltas[i] || 0));
    const self = new Map();
    for (const n of profile.nodes) {
      const cf = n.callFrame;
      const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber}`;
      self.set(k, (self.get(k) || 0) + (dt.get(n.id) || 0) / 1000);
    }
    // total (inclusive) time per node path, top-level by function
    const byId = new Map(profile.nodes.map((n) => [n.id, n]));
    const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
    const incl = new Map();
    for (const n of profile.nodes) {
      const t = (dt.get(n.id) || 0) / 1000; if (!t) continue;
      const seen = new Set();
      for (let id = n.id; id != null; id = parent.get(id)) {
        const cf = byId.get(id).callFrame; const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop()}:${cf.lineNumber}`;
        if (seen.has(k)) continue; seen.add(k); incl.set(k, (incl.get(k) || 0) + t);
      }
    }
    const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${v.toFixed(1).padStart(8)} ms  ${k}`).join('\n');
    console.log('--- self time ---\n' + top(self));
    console.log('--- inclusive time ---\n' + top(incl));
  }
  await ctx.close();
}
