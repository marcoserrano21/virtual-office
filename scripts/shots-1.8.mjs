#!/usr/bin/env node
// 1.8.0 screenshots for the review: the arrival glide's end (bots spaced out and placed),
// Yor at the front desk, and the dashboard with the labeled example fixture. Desktop
// 1440x900 at DPR 2 and phone 390x844 at DPR 3, in light, dark and high contrast.
// LOCAL ONLY (refuses anything but localhost, and port 8787). Reads SITE_PASSWORD from
// .dev.vars without printing it. Post the fixture first:
//   node scripts/sync-dashboard.mjs --fixture --post --local-dev-vars
//   node scripts/shots-1.8.mjs http://127.0.0.1:8797 /tmp/office-shots/1.8.0-review
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const base = (process.argv[2] || 'http://127.0.0.1:8797').replace(/\/$/, '');
const out = process.argv[3] || '/tmp/office-shots/1.8.0-review';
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
