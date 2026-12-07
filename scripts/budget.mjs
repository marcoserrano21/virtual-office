#!/usr/bin/env node
// Perf budget check. FAILS (exit 1) when the phone breaks either rule in docs/CURRENT-STATE.md (Perf budget):
//   - draw calls per phone frame must stay under 100 (max over several views and the simulation)
//   - phone load with the CPU slowed 4x must finish within 3,000 ms (every run, not just the median)
// This is a proxy, not a real device: headless Chrome with SwiftShader, a 390x844 phone viewport
// at dpr 3, and CDP CPU throttling at 4x. Load is timed from navigation to the loading screen
// going away. Network is unthrottled (local for localhost, the real network for a live URL).
//   node scripts/budget.mjs [baseUrl] [--runs=3]
//   npm run test:budget -- https://virtual-office.marcoserrano.workers.dev   (needs OFFICE_SITE_PASSWORD in env)
import { chromium } from 'playwright';
import { readFileSync, existsSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const MAX_DRAWS = 100; // must be strictly under
const MAX_LOAD_MS = 3000;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const base = (args.find((x) => !x.startsWith('--')) || 'http://127.0.0.1:8797').replace(/\/$/, '');
const RUNS = Number(args.find((x) => x.startsWith('--runs='))?.split('=')[1] ?? 3);
const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(base);
// Password: SITE_PASSWORD from .dev.vars for localhost, OFFICE_SITE_PASSWORD from env for the
// live site (same as scripts/screenshots.mjs). Typed into the field, never logged.
const pw = () => {
  if (!isLocal && process.env.OFFICE_SITE_PASSWORD) return process.env.OFFICE_SITE_PASSWORD;
  return readFileSync(join(root, '.dev.vars'), 'utf8').match(/^SITE_PASSWORD=(.*)$/m)[1].trim().replace(/^"|"$/g, '');
};
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };

async function context() {
  return chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'vo-budget-')), {
    executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    ...PHONE,
  });
}
const done = (page) => page.waitForFunction(() => document.getElementById('loading')?.classList.contains('done'), null, { timeout: 120000 });

const out = { base, proxy: `headless Chrome + SwiftShader, 390x844 @3x, CPU 4x via CDP, ${isLocal ? 'local network' : 'real network to the live site'}`, office: [], demo: [], draws: {} };
for (let run = 0; run < RUNS; run++) {
  // office: from the login submit to the office on screen
  {
    const ctx = await context();
    const page = ctx.pages()[0] || await ctx.newPage();
    await page.goto(`${base}/login`, { waitUntil: 'load' });
    await page.fill('#pw', pw());
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t0 = Date.now();
    await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('button[type=submit]')]);
    await done(page);
    out.office.push(Date.now() - t0);
    await ctx.close();
  }
  // public demo: a cold load of /demo/
  {
    const ctx = await context();
    const page = ctx.pages()[0] || await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const t0 = Date.now();
    await page.goto(`${base}/demo/?perf=fixed`);
    await done(page);
    out.demo.push(Date.now() - t0);
    if (run === 0) {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await page.waitForFunction(() => window.__office?.ready?.());
      const sample = async () => { await page.waitForTimeout(900); return page.evaluate(() => window.__office.drawCalls()); };
      out.draws.overview = await sample();
      await page.evaluate(() => window.__office.focus(0, -2.5, 0.25)); out.draws.openFloor = await sample();
      await page.evaluate(() => window.__office.focus(-6, -9.2, 0.05)); out.draws.csuite = await sample();
      await page.evaluate(() => window.__office.focus(-12.4, 6.4, 0.08)); out.draws.lounge = await sample();
      // 1.4.0 rooms: Killua's office, the meeting room (Yor spot) and the library nook
      await page.evaluate(() => window.__office.focus(16, -9.4, 0.02)); out.draws.killuaOffice = await sample();
      await page.evaluate(() => window.__office.focus(10.1, 6.4, 0.02)); out.draws.meeting = await sample();
      await page.evaluate(() => window.__office.focus(15.4, 6.4, 0.02)); out.draws.library = await sample();
      await page.evaluate(() => window.__office.orbit(180)); out.draws.orbit180 = await sample();
      await page.evaluate(() => window.__office.orbit(0));
      await page.evaluate(() => window.__office.focus(0, 0, 1));
      await page.$eval('#sim-btn', (b) => b.click()); // 2.3: hidden on the private office (spec 1.11), still wired
      let simMax = 0;
      for (let i = 0; i < 8; i++) simMax = Math.max(simMax, await sample());
      out.draws.simulationMax = simMax;
    }
    await ctx.close();
  }
}
const maxDraws = Math.max(...Object.values(out.draws));
const worst = Math.max(...out.office, ...out.demo);
out.result = {
  maxDraws, drawsPass: maxDraws < MAX_DRAWS,
  worstLoadMs: worst, loadPass: worst <= MAX_LOAD_MS,
};
out.pass = out.result.drawsPass && out.result.loadPass;
console.log(JSON.stringify(out, null, 1));
console.log(out.pass ? `BUDGET OK: ${maxDraws} draws (< ${MAX_DRAWS}), worst 4x-CPU phone load ${worst} ms (<= ${MAX_LOAD_MS})` : `BUDGET FAILED: ${maxDraws} draws (limit < ${MAX_DRAWS}), worst 4x-CPU phone load ${worst} ms (limit ${MAX_LOAD_MS})`);
if (!out.pass) process.exitCode = 1;
