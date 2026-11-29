#!/usr/bin/env node
// 2.2: check a prospect's site in a real browser before a brief says anything on it is broken.
// Runs on the box (local Chrome through Playwright), never from the Worker.
//
//   node scripts/verify-links.mjs https://example.com [more urls] [--out /tmp/verify-links/<name>]
//
// Rules (the Nov 25 miss: a plain fetch counted hidden phone/desktop links that a person never sees):
// - Only controls a person can see and tap count: visible, on screen after a scroll, not aria-hidden.
//   Each one is clicked like a person, at 390 px (phone, touch) and 1280 px (laptop).
// - Read only: every request that is not GET or HEAD is aborted, so no form is ever submitted and
//   nothing is booked, bought or sent. No field is ever typed into.
// - A bot wall, a captcha, a login wall, a robots.txt "Disallow: /" or a timeout reads
//   "could not check", never "broken". "broken" needs a visible control whose click lands on an
//   HTTP error, with a screenshot at that width.
// Output: a JSON report and screenshots under --out (default /tmp/verify-links/<host>), and the one
// line the brief must quote: "Checked in a browser: yes, Nov 28, 2026, 390 and 1280 px, 14 visible CTAs, 0 broken".
import { chromium } from 'playwright';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const WIDTHS = [
  { name: '390', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: '1280', viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
];
const UA_TAG = 'SerranoSignalLinkCheck/2.2 (automated read-only check for one person)';
const WALL = /captcha|are you a robot|verify you are human|access denied|attention required|unusual traffic|cf-chl|just a moment\.\.\./i;
const BLOCKED_STATUS = new Set([401, 403, 407, 429, 451, 503]);
const MAX_CTAS = 15;
const CTA_SEL = 'a[href], button, [role="button"], input[type="submit"], input[type="button"]';

const dayLabel = (d) => d.toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' });

/** Visible controls only: rendered, not aria-hidden or inert, inside the viewport once scrolled to. */
async function visibleCtas(page) {
  const all = page.locator(CTA_SEL);
  const n = Math.min(await all.count(), 200);
  const out = [];
  for (let i = 0; i < n && out.length < MAX_CTAS; i++) {
    const el = all.nth(i);
    if (!(await el.isVisible().catch(() => false))) continue;
    const hidden = await el.evaluate((e) => !!e.closest('[aria-hidden="true"], [inert], [hidden]') || getComputedStyle(e).visibility !== 'visible' || Number(getComputedStyle(e).opacity) === 0).catch(() => true);
    if (hidden) continue;
    await el.scrollIntoViewIfNeeded({ timeout: 2000 }).catch(() => {});
    const box = await el.boundingBox().catch(() => null);
    const vp = page.viewportSize();
    if (!box || box.width < 1 || box.height < 1 || box.x + box.width <= 0 || box.x >= vp.width || box.y + box.height <= 0 || box.y >= vp.height) continue;
    const info = await el.evaluate((e) => ({ text: (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().slice(0, 80), href: e.getAttribute('href'), tag: e.tagName.toLowerCase(), type: e.getAttribute('type') }));
    if (info.href && /^(mailto:|tel:|sms:|javascript:|#)/i.test(info.href)) continue;
    out.push({ index: i, ...info });
  }
  return out;
}

async function openPage(ctx, url, blocked) {
  const page = await ctx.newPage();
  let doc = null;
  page.on('response', (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) doc = r; });
  const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch((e) => ({ error: String(e.message).split('\n')[0] }));
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  return { page, resp, last: () => doc, blocked };
}

const wallReason = async (page, status) => {
  if (BLOCKED_STATUS.has(status)) return `HTTP ${status}`;
  const text = await page.evaluate(() => `${document.title} ${document.body?.innerText?.slice(0, 2000) ?? ''}`).catch(() => '');
  return WALL.test(text) ? 'bot or captcha wall' : null;
};

async function robotsBlocked(url) {
  try {
    const r = await fetch(new URL('/robots.txt', url), { headers: { 'user-agent': UA_TAG }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return false;
    const txt = await r.text();
    const groups = txt.split(/\n(?=\s*user-agent)/i);
    return groups.some((g) => /user-agent:\s*\*/i.test(g) && /^\s*disallow:\s*\/\s*$/im.test(g));
  } catch { return false; }
}

/** One site at one width: every visible control clicked once, on a fresh load. */
async function checkWidth(browser, url, w, out, host) {
  const ctx = await browser.newContext({ viewport: w.viewport, isMobile: w.isMobile, hasTouch: w.hasTouch, deviceScaleFactor: w.deviceScaleFactor, userAgent: undefined });
  const ua = await (await ctx.newPage()).evaluate(() => navigator.userAgent);
  await ctx.close();
  const c = await browser.newContext({ viewport: w.viewport, isMobile: w.isMobile, hasTouch: w.hasTouch, deviceScaleFactor: w.deviceScaleFactor, userAgent: `${ua} ${UA_TAG}` });
  const blocked = [];
  // read only: anything but GET or HEAD is aborted before it leaves the browser
  await c.route('**/*', (route) => { const m = route.request().method(); if (m === 'GET' || m === 'HEAD') return route.continue(); blocked.push({ method: m, url: route.request().url() }); return route.abort('blockedbyclient'); });
  const res = { width: w.name, status: null, verdict: 'works', reason: null, ctas: [], blockedRequests: blocked };
  try {
    const first = await openPage(c, url, blocked);
    const status = first.resp?.status?.() ?? null;
    res.status = status;
    const wall = first.resp?.error ? `could not load (${first.resp.error})` : await wallReason(first.page, status);
    if (wall) { res.verdict = 'could not check'; res.reason = wall; return res; }
    if (status >= 400) {
      const shot = join(out, `${host}-${w.name}-entry.png`);
      await first.page.screenshot({ path: shot }).catch(() => {});
      res.verdict = 'broken'; res.reason = `the page itself answers HTTP ${status}`; res.screenshot = shot; return res;
    }
    const ctas = await visibleCtas(first.page);
    await first.page.close();
    for (const cta of ctas) {
      const p = await openPage(c, url, blocked);
      const before = blocked.length;
      const el = p.page.locator(CTA_SEL).nth(cta.index);
      const popup = p.page.waitForEvent('popup', { timeout: 6000 }).catch(() => null);
      const nav = p.page.waitForNavigation({ timeout: 6000, waitUntil: 'domcontentloaded' }).catch(() => null);
      const clicked = await el.click({ timeout: 4000, noWaitAfter: true }).then(() => true).catch(() => false);
      const [pop, navResp] = await Promise.all([popup, nav]);
      let target = p.page, resp = navResp;
      if (pop) { target = pop; resp = await pop.waitForLoadState('domcontentloaded', { timeout: 8000 }).then(() => null).catch(() => null); }
      const doc = target === p.page ? p.last() : null;
      const st = resp?.status?.() ?? doc?.status?.() ?? null;
      const r = { text: cta.text, href: cta.href, finalUrl: target.url(), status: st };
      if (!clicked) r.result = 'could not click';
      else if (blocked.length > before && !resp) r.result = 'not followed: it would send data (blocked)';
      else if (!resp && !pop && target.url() === url) r.result = 'no navigation';
      else if (st !== null && BLOCKED_STATUS.has(st)) r.result = 'could not check';
      else if (st !== null && st >= 400) {
        r.result = 'broken';
        r.screenshot = join(out, `${host}-${w.name}-cta${cta.index}.png`);
        await target.screenshot({ path: r.screenshot }).catch(() => {});
      } else r.result = 'works';
      res.ctas.push(r);
      await p.page.close().catch(() => {});
      if (pop) await pop.close().catch(() => {});
    }
    if (res.ctas.some((x) => x.result === 'broken')) res.verdict = 'broken';
  } finally { await c.close(); }
  return res;
}

export async function verify(urls, { out = null, now = new Date(), executablePath } = {}) {
  const exe = executablePath ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
  const browser = await chromium.launch({ headless: true, executablePath: exe });
  const report = { at: now.toISOString(), widths: WIDTHS.map((w) => w.name), sites: [] };
  try {
    for (const url of urls) {
      const host = new URL(url).host.replace(/[^a-z0-9.-]/gi, '_');
      const dir = out ?? join('/tmp/verify-links', host);
      mkdirSync(dir, { recursive: true });
      const site = { url, robotsBlocked: await robotsBlocked(url), widths: [] };
      if (site.robotsBlocked) site.widths = WIDTHS.map((w) => ({ width: w.name, verdict: 'could not check', reason: 'robots.txt disallows automated visits', ctas: [] }));
      else for (const w of WIDTHS) site.widths.push(await checkWidth(browser, url, w, dir, host));
      const v = site.widths.map((x) => x.verdict);
      site.verdict = v.includes('broken') ? 'broken' : v.every((x) => x === 'could not check') ? 'could not check' : v.includes('could not check') ? 'partly checked' : 'works';
      report.sites.push(site);
    }
  } finally { await browser.close(); }
  report.summary = summaryLine(report, now);
  return report;
}

/** The line a brief must quote. */
export function summaryLine(report, now = new Date()) {
  const widths = report.sites.flatMap((s) => s.widths);
  const checked = widths.filter((w) => w.verdict !== 'could not check');
  if (!checked.length) return `Checked in a browser: could not check, ${dayLabel(now)} (${[...new Set(widths.map((w) => w.reason).filter(Boolean))].join('; ') || 'blocked'})`;
  const ctas = checked.reduce((a, w) => a + w.ctas.length, 0);
  const broken = checked.reduce((a, w) => a + w.ctas.filter((c) => c.result === 'broken').length + (w.verdict === 'broken' && !w.ctas.length ? 1 : 0), 0);
  const px = [...new Set(checked.map((w) => w.width))].join(' and ');
  return `Checked in a browser: yes, ${dayLabel(now)}, ${px} px, ${ctas} visible CTAs, ${broken} broken${checked.length < widths.length ? ' (some widths could not be checked)' : ''}`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--out');
  const out = oi >= 0 ? args[oi + 1] : null;
  const urls = args.filter((a, i) => /^https?:\/\//.test(a) && i !== oi + 1);
  if (!urls.length) { console.error('usage: node scripts/verify-links.mjs <url> [url...] [--out dir]'); process.exit(2); }
  const report = await verify(urls, { out });
  const dir = out ?? join('/tmp/verify-links', new URL(urls[0]).host.replace(/[^a-z0-9.-]/gi, '_'));
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 1));
  for (const s of report.sites) console.log(`${s.verdict.padEnd(15)} ${s.url}  ${s.widths.map((w) => `${w.width}px ${w.verdict}${w.reason ? ` (${w.reason})` : ''}`).join(', ')}`);
  console.log(report.summary);
  console.log(`report: ${join(dir, 'report.json')}`);
}
