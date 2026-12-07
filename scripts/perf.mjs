#!/usr/bin/env node
// Performance probe. Headless Chrome (SwiftShader, so the "GPU" work runs on the CPU too),
// 4x CPU throttling through CDP. Measures, per scenario:
//   - rendered frames per second (frames where WebGL actually drew something)
//   - draw calls and triangles per rendered frame (counted by wrapping the WebGL draw calls)
//   - frame time between rendered frames (p50 / p95)
//   - CPU used by the whole browser process tree (main + renderer + GPU), in cores
//   node scripts/perf.mjs [baseUrl] [label] [--throttle=4] [--seconds=10]
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdtempSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.split('=')[1] : d; };
const pos = args.filter((x) => !x.startsWith('--'));
const base = (pos[0] || 'http://127.0.0.1:8797').replace(/\/$/, '');
const label = pos[1] || 'run';
const THROTTLE = Number(flag('throttle', '4'));
const SECONDS = Number(flag('seconds', '10'));
const ONLY = flag('only', '');
const SCEN = flag('scenario', ''); // 'hidden' = only the hidden-tab scenario, 'idle' = only idle
const SETTLE = Number(flag('settle', '4000')); // ms to wait after load before measuring
const CLK = 100; // USER_HZ

function password() {
  const f = join(root, '.dev.vars');
  const m = readFileSync(f, 'utf8').match(/^SITE_PASSWORD=(.*)$/m);
  if (!m) throw new Error('no SITE_PASSWORD in .dev.vars');
  return m[1].trim().replace(/^"|"$/g, '');
}

function procTable() {
  const t = new Map();
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const s = readFileSync(`/proc/${d}/stat`, 'utf8');
      const rest = s.slice(s.lastIndexOf(')') + 2).split(' ');
      t.set(Number(d), { ppid: Number(rest[1]), cpu: Number(rest[11]) + Number(rest[12]) });
    } catch { /* gone */ }
  }
  return t;
}
function treeCpu(rootPid) {
  const t = procTable();
  let sum = 0;
  const kids = new Map();
  for (const [pid, p] of t) { if (!kids.has(p.ppid)) kids.set(p.ppid, []); kids.get(p.ppid).push(pid); }
  const stack = [rootPid];
  while (stack.length) { const p = stack.pop(); if (t.has(p)) sum += t.get(p).cpu; for (const k of kids.get(p) || []) stack.push(k); }
  return sum / CLK;
}
function findPid(dir) {
  for (const d of readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try { const c = readFileSync(`/proc/${d}/cmdline`, 'utf8'); if (c.includes(dir) && !c.includes('--type=')) return Number(d); } catch { /* */ }
  }
  return null;
}

const INIT = () => {
  const c = { calls: 0, tris: 0 };
  window.__perf = c;
  const wrap = (proto) => {
    const de = proto.drawElements, da = proto.drawArrays;
    proto.drawElements = function (m, n, ...r) { c.calls++; if (m === 4) c.tris += n / 3; return de.call(this, m, n, ...r); };
    proto.drawArrays = function (m, f, n) { c.calls++; if (m === 4) c.tris += n / 3; return da.call(this, m, f, n); };
    if (proto.drawElementsInstanced) {
      const dei = proto.drawElementsInstanced, dai = proto.drawArraysInstanced;
      proto.drawElementsInstanced = function (m, n, t, o, k) { c.calls++; if (m === 4) c.tris += (n / 3) * k; return dei.call(this, m, n, t, o, k); };
      proto.drawArraysInstanced = function (m, f, n, k) { c.calls++; if (m === 4) c.tris += (n / 3) * k; return dai.call(this, m, f, n, k); };
    }
  };
  wrap(WebGLRenderingContext.prototype);
  if (window.WebGL2RenderingContext) wrap(WebGL2RenderingContext.prototype);
  // Sample once per animation frame. A "rendered frame" is a tick where draw calls happened.
  const s = { on: false, frames: 0, calls: 0, tris: 0, gaps: [], lastT: 0, lastCalls: 0, lastTris: 0, ticks: 0 };
  window.__sample = s;
  const tick = (t) => {
    if (s.on) {
      s.ticks++;
      const dc = c.calls - s.lastCalls, dt = c.tris - s.lastTris;
      if (dc > 0) {
        s.frames++; s.calls += dc; s.tris += dt;
        if (s.lastT) s.gaps.push(t - s.lastT);
        s.lastT = t;
      }
    }
    s.lastCalls = c.calls; s.lastTris = c.tris;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

const VIEWS = [
  { name: 'desktop', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
];

const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

async function measure(page, cdp, pid, name) {
  await page.evaluate(() => { const s = window.__sample; Object.assign(s, { on: true, frames: 0, calls: 0, tris: 0, gaps: [], lastT: 0, ticks: 0 }); });
  const m0 = await cdp.send('Performance.getMetrics');
  const c0 = treeCpu(pid), t0 = Date.now();
  await page.waitForTimeout(SECONDS * 1000);
  const c1 = treeCpu(pid), t1 = Date.now();
  const m1 = await cdp.send('Performance.getMetrics');
  const s = await page.evaluate(() => { const s = window.__sample; s.on = false; return { frames: s.frames, calls: s.calls, tris: s.tris, gaps: s.gaps, ticks: s.ticks }; });
  const get = (m, k) => m.metrics.find((x) => x.name === k)?.value ?? 0;
  const secs = (t1 - t0) / 1000;
  const out = {
    scenario: name,
    seconds: r1(secs),
    renderedFps: r1(s.frames / secs),
    drawCallsPerFrame: s.frames ? Math.round(s.calls / s.frames) : 0,
    trianglesPerFrame: s.frames ? Math.round(s.tris / s.frames) : 0,
    frameMsP50: r1(pct(s.gaps, 0.5)),
    frameMsP95: r1(pct(s.gaps, 0.95)),
    browserCpuCores: Math.round(((c1 - c0) / secs) * 100) / 100,
    mainThreadBusyPct: Math.round(((get(m1, 'TaskDuration') - get(m0, 'TaskDuration')) / secs) * 1000) / 10,
  };
  console.log(JSON.stringify(out));
  return out;
}

const results = { label, base, throttle: THROTTLE, seconds: SECONDS, when: new Date().toISOString(), views: {} };
for (const v of VIEWS) {
  if (ONLY && ONLY !== v.name) continue;
  const dir = mkdtempSync(join(tmpdir(), 'vo-perf-'));
  const ctx = await chromium.launchPersistentContext(dir, {
    executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    viewport: v.viewport, deviceScaleFactor: v.deviceScaleFactor, isMobile: v.isMobile, hasTouch: v.hasTouch,
  });
  const pid = findPid(dir);
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${v.name} pageerror]`, e.message));
  await page.addInitScript(INIT);
  await page.goto(`${base}/login`, { waitUntil: 'load' });
  await page.fill('#pw', password());
  // loadMsFromClick is the honest number: login click until the office is on screen.
  // loadMsUnthrottled keeps the old method (timer starts once Playwright sees the load
  // event) so it stays comparable with earlier runs, but it can miss a slow first frame.
  const tc0 = Date.now();
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  const tl0 = Date.now();
  await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('done'), null, { timeout: 180000 });
  const loadMs = Date.now() - tl0;
  const loadMsFromClick = Date.now() - tc0;
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await page.waitForTimeout(SETTLE); // settle (tier probe etc.)
  const tier = await page.evaluate(() => document.documentElement.dataset.tier || null);
  const out = { loadMsUnthrottled: loadMs, loadMsFromClick, tier, scenarios: [] };
  if (!SCEN || SCEN === 'idle') out.scenarios.push(await measure(page, cdp, pid, 'idle (real state, nothing moving)'));
  if (!SCEN) {
  // camera orbit drag across the canvas for the whole window
  {
    const { width, height } = v.viewport;
    const p = (async () => {
      const end = Date.now() + SECONDS * 1000;
      if (v.hasTouch) {
        while (Date.now() < end) {
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: width * 0.3, y: height * 0.5 }] });
          for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: width * (0.3 + i * 0.04), y: height * 0.5 }] });
          await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        }
      } else {
        while (Date.now() < end) {
          await page.mouse.move(width * 0.4, height * 0.5);
          await page.mouse.down();
          for (let i = 1; i <= 10; i++) await page.mouse.move(width * (0.4 + i * 0.015), height * 0.5);
          await page.mouse.up();
        }
      }
    })();
    out.scenarios.push(await measure(page, cdp, pid, 'camera drag'));
    await p;
  }
  await page.waitForTimeout(3000);
  await page.$eval('#sim-btn', (b) => b.click()); // 2.3: hidden on the private office (spec 1.11), still wired
  await page.waitForTimeout(1500);
  out.scenarios.push(await measure(page, cdp, pid, 'simulation running (bots walking)'));
  await page.$eval('#sim-btn', (b) => b.click()); // 2.3: hidden on the private office (spec 1.11), still wired
  await page.waitForTimeout(8000);
  }
  // Hidden tab. Headless Chrome keeps every tab "visible", so we fake what the browser does when
  // you switch tabs: flip document.hidden / visibilityState and fire visibilitychange.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(1500);
  out.scenarios.push(await measure(page, cdp, pid, 'hidden tab (visibilitychange fired, simulated)'));
  results.views[v.name] = out;
  await ctx.close();
}
const perfDir = process.env.SHOTS_DIR || '/tmp/office-shots/perf'; // never in the repo
mkdirSync(perfDir, { recursive: true });
const f = join(perfDir, `perf-${label}.json`);
writeFileSync(f, JSON.stringify(results, null, 2));
console.log('saved', f);
