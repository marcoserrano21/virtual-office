#!/usr/bin/env node
// 2.2: offline tests for scripts/verify-links.mjs. A tiny local server on a random free port
// (never 8787) serves fixture pages only; no real prospect site is ever touched.
// Shots and reports go to /tmp/verify-links-test.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { rmSync } from 'node:fs';
import { verify, summaryLine } from './verify-links.mjs';

const CSS = '<style>body{font:16px sans-serif;margin:0;padding:20px} a,button{display:inline-block;padding:12px;margin:8px} .mob{display:none} @media (max-width:600px){.mob{display:inline-block}.desk{display:none}}</style>';
const page = (body, title = 'Fixture') => `<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>${title}</title>${CSS}</head><body>${body}</body></html>`;
const PAGES = {
  // (a) a Duda-like page: dead links that a person never sees, plus visible buttons that work
  '/a/': page(`<h1>Example Studio</h1><a href="/ok">Book a Trial Session</a><a class="mob" href="/ok">Call us</a><a class="desk" href="/ok">Contact</a>
    <a href="/missing-1" style="display:none">Old booking</a><div aria-hidden="true"><a href="/missing-2">Old menu</a></div>
    <a href="/missing-3" style="position:absolute;left:-9999px">Offscreen</a><a href="/missing-4" style="visibility:hidden">Invisible</a>`),
  // (b) a visible button to a 404, at both widths
  '/b/': page('<h1>Broken Bakery</h1><a href="/missing">Order now</a>'),
  // (c) a phone-only button to a 404; the desktop one works
  '/c/': page('<h1>Phone Only</h1><a class="mob" href="/missing">Book on your phone</a><a class="desk" href="/ok">Book</a>'),
  // (e) a booking form: the click must never submit it
  '/e/': page('<h1>Form Cafe</h1><form method="post" action="/submit"><button type="submit">Book a session</button></form><a href="/ok">Menu</a>'),
  '/ok': page('<h1>Thanks</h1>', 'OK'),
};
let posts = 0;
const server = createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { posts++; res.writeHead(200); return res.end('submitted'); }
  if (req.url === '/robots.txt') { res.writeHead(404); return res.end(); }
  // (d) a bot wall
  if (req.url.startsWith('/d/')) { res.writeHead(403, { 'content-type': 'text/html' }); return res.end(page('<h1>Access denied</h1><p>Are you a robot?</p>', 'Attention Required')); }
  const body = PAGES[req.url];
  res.writeHead(body ? 200 : 404, { 'content-type': 'text/html' });
  res.end(body ?? page('<h1>Not found</h1>', '404'));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
if (port === 8787) { console.error('refusing port 8787'); process.exit(1); }
const base = `http://127.0.0.1:${port}`;
const out = '/tmp/verify-links-test';
rmSync(out, { recursive: true, force: true });

let fails = 0, n = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } };
const now = new Date('2026-11-28T15:00:00Z');
const report = await verify(['/a/', '/b/', '/c/', '/d/', '/e/'].map((p) => base + p), { out, now });
const site = (p) => report.sites.find((s) => s.url === base + p);
const w = (p, px) => site(p).widths.find((x) => x.width === px);

await t('(a) hidden dead links never count: the Duda-like page works at 390 and 1280', () => {
  assert.equal(site('/a/').verdict, 'works');
  for (const px of ['390', '1280']) {
    const ctas = w('/a/', px).ctas;
    assert.ok(ctas.length >= 2, `${px}: ${ctas.length} ctas`);
    assert.ok(ctas.every((c) => !/missing/.test(c.href ?? '')), `${px} clicked a hidden link`);
    assert.ok(ctas.every((c) => c.result === 'works'), JSON.stringify(ctas));
  }
});
await t('(b) a visible button to a 404 is broken at both widths, with a screenshot', () => {
  assert.equal(site('/b/').verdict, 'broken');
  for (const px of ['390', '1280']) { const c = w('/b/', px).ctas.find((x) => x.result === 'broken'); assert.ok(c, px); assert.ok(c.screenshot.startsWith(out)); }
});
await t('(c) a phone-only broken button is broken at 390 only', () => {
  assert.equal(w('/c/', '390').verdict, 'broken');
  assert.equal(w('/c/', '1280').verdict, 'works');
});
await t('(d) a 403 bot wall reads "could not check", never broken', () => {
  assert.equal(site('/d/').verdict, 'could not check');
  assert.ok(site('/d/').widths.every((x) => x.verdict === 'could not check' && x.ctas.length === 0));
});
await t('(e) a form button is never submitted: the server got no POST, and it is not called broken', () => {
  assert.equal(posts, 0);
  assert.notEqual(site('/e/').verdict, 'broken');
  const sub = w('/e/', '1280').ctas.find((c) => /Book a session/.test(c.text));
  assert.ok(sub, 'the visible form button was tried');
  assert.match(sub.result, /would send data|no navigation/);
  assert.ok(w('/e/', '1280').blockedRequests.some((r) => r.method === 'POST'), 'the POST was aborted in the browser');
});
await t('the summary line names the date, both widths, the visible CTA count and the broken count', () => {
  assert.match(report.summary, /^Checked in a browser: yes, Nov 28, 2026, 390 and 1280 px, \d+ visible CTAs, \d+ broken/);
  const wall = summaryLine({ sites: [site('/d/')] }, now);
  assert.match(wall, /^Checked in a browser: could not check, Nov 28, 2026 \(/);
});
await t('the line round-trips through the brief parser into the dashboard flag', async () => {
  const { briefCheckOf } = await import('./lib/dashboard-parse.mjs');
  const ok = briefCheckOf(`The trial button looked broken in a fetch.\n${summaryLine({ sites: [site('/a/')] }, now)}`);
  assert.equal(ok.state, 'checked');
  assert.equal(ok.on, '2026-11-28');
  assert.equal(briefCheckOf('Two links are broken on the menu page.').state, 'unverified');
  assert.equal(briefCheckOf(summaryLine({ sites: [site('/d/')] }, now) + '\nThe booking link is broken').state, 'unverified');
});
server.close();
console.log(`\n${n - fails}/${n} verify-links checks passed`);
process.exit(fails ? 1 : 0);
