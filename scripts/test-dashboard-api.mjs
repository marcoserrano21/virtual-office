#!/usr/bin/env node
// 1.8.0: HTTP checks for /api/dashboard and /dashboard against the LOCAL dev office only
// (wrangler dev on a port other than 8787). Refuses any URL that is not localhost. Reads the
// throwaway SITE_PASSWORD and STATUS_TOKEN from .dev.vars and never prints them. Posts only
// the labeled example fixture. The last check spends the dashboard rate limit for a minute.
//   BASE=http://127.0.0.1:8797 node scripts/test-dashboard-api.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8797';
if (!['127.0.0.1', 'localhost'].includes(new URL(BASE).hostname)) { console.error('test-dashboard-api only talks to localhost'); process.exit(1); }
if (new URL(BASE).port === '8787') { console.error('use a port other than 8787'); process.exit(1); }
const vars = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8');
const v = (k) => vars.match(new RegExp(`^${k}\\s*=\\s*"?([^"\\n]+)"?`, 'm'))?.[1];
const token = v('STATUS_TOKEN'), password = v('SITE_PASSWORD');
if (!token || !password) { console.error('.dev.vars needs STATUS_TOKEN and SITE_PASSWORD'); process.exit(1); }
const fixture = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));

let fails = 0, n = 0;
async function t(name, fn) {
  n++;
  try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const url = (p) => new URL(p, BASE);
const post = (body, headers = {}) => fetch(url('/api/dashboard'), { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body), redirect: 'manual' });

let posts = 0;
await t('POST without a bearer token is 401', async () => {
  const r = await fetch(url('/api/dashboard'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(fixture) });
  assert.equal(r.status, 401);
});
await t('POST with a wrong token is 401', async () => {
  const r = await post(fixture, { authorization: 'Bearer not-the-token' });
  assert.equal(r.status, 401);
});
await t('POST with a session cookie but no bearer is still 401 (the page cannot write)', async () => {
  const cookie = await login();
  const r = await fetch(url('/api/dashboard'), { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(fixture) });
  assert.equal(r.status, 401);
});
await t('POST that is not JSON is 415', async () => {
  const r = await post('hello', { 'content-type': 'text/plain' });
  assert.equal(r.status, 415);
});
await t('POST over 256 KB is 413', async () => {
  const r = await post(JSON.stringify({ ...fixture, pad: 'x'.repeat(300 * 1024) }));
  assert.equal(r.status, 413);
});
await t('POST with broken JSON is 400', async () => {
  posts++;
  const r = await post('{"version":1,');
  assert.equal(r.status, 400);
});
await t('POST that fails validation is 400 with the reason', async () => {
  posts++;
  const r = await post({ ...fixture, prospects: [{ id: 'x', name: 'X', status: 'Hot' }] });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /status must be one of/);
});
await t('PUT is 405 with an Allow header', async () => {
  const r = await fetch(url('/api/dashboard'), { method: 'PUT', headers: { authorization: `Bearer ${token}` } });
  assert.equal(r.status, 405);
  assert.equal(r.headers.get('allow'), 'GET, POST');
});
await t('GET without a session is 401, even with the bearer token', async () => {
  assert.equal((await fetch(url('/api/dashboard'))).status, 401);
  assert.equal((await fetch(url('/api/dashboard'), { headers: { authorization: `Bearer ${token}` } })).status, 401);
});
await t('/dashboard without a session redirects to the login and comes back after', async () => {
  const r = await fetch(url('/dashboard'), { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/login?next=%2Fdashboard');
});
await t('POST the example fixture is 200 and reads back with a session', async () => {
  const r = await post({ ...fixture, generatedAt: Date.now() });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.deepEqual(body.counts, { scorecards: 3, prospects: 7, communications: 5, projects: 3 });
  assert.equal(body.example, true);
  const cookie = await login();
  const g = await fetch(url('/api/dashboard'), { headers: { cookie } });
  assert.equal(g.status, 200);
  assert.match(g.headers.get('cache-control') ?? '', /no-store/);
  const d = await g.json();
  assert.equal(d.snapshot.example, true);
  assert.equal(d.snapshot.prospects.length, 7);
  assert.ok(d.receivedAt > 0);
  const page = await fetch(url('/dashboard'), { headers: { cookie } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<title>Dashboard/);
  assert.match(page.headers.get('content-security-policy') ?? '', /script-src 'self'/);
});
await t('the dashboard push is rate limited (6 a minute)', async () => {
  let last = 0;
  for (let i = 0; i < 8; i++) { last = (await post({ ...fixture, generatedAt: Date.now() })).status; if (last === 429) break; }
  assert.equal(last, 429);
});

async function login() {
  const r = await fetch(url('/login'), { method: 'POST', body: new URLSearchParams({ password, next: '/' }), redirect: 'manual' });
  assert.equal(r.status, 303, 'login');
  return (r.headers.get('set-cookie') ?? '').split(';')[0];
}

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
