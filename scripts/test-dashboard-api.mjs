#!/usr/bin/env node
// 1.8.0: HTTP checks for /api/dashboard and /dashboard against the LOCAL dev office only
// (wrangler dev on a port other than 8787). Refuses any URL that is not localhost. Reads the
// throwaway SITE_PASSWORD and STATUS_TOKEN from .dev.vars and never prints them. Posts only
// the labeled example fixture. The last check spends the dashboard rate limit for a minute.
//   BASE=http://127.0.0.1:8797 node scripts/test-dashboard-api.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac, createHash } from 'node:crypto';

const BASE = process.env.BASE || 'http://127.0.0.1:8797';
if (!['127.0.0.1', 'localhost'].includes(new URL(BASE).hostname)) { console.error('test-dashboard-api only talks to localhost'); process.exit(1); }
if (new URL(BASE).port === '8787') { console.error('use a port other than 8787'); process.exit(1); }
const vars = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8');
const v = (k) => vars.match(new RegExp(`^${k}\\s*=\\s*"?([^"\\n]+)"?`, 'm'))?.[1];
const token = v('STATUS_TOKEN'), password = v('SITE_PASSWORD'), sessionSecret = v('SESSION_SECRET');
// 2.0, optional throwaway values: TOTP on, a known recovery code, per-bot tokens.
const totpSecret = v('TOTP_SECRET'), recoveryCode = v('TEST_RECOVERY_CODE'), botTokens = process.env.TEST_BOT_TOKENS || v('BOT_TOKENS'); // throwaway values only (e.g. wrangler dev --var BOT_TOKENS:...)
let lastStep = 0; // last TOTP step this run used (the server refuses a replay)
if (!token || !password) { console.error('.dev.vars needs STATUS_TOKEN and SITE_PASSWORD'); process.exit(1); }
const fixture = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));

let fails = 0, n = 0;
async function t(name, fn) {
  n++;
  try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const url = (p) => new URL(p, BASE);
const ORIGIN = new URL(BASE).origin;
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
await t('POST over 2 MB is 413', async () => {
  const r = await post(JSON.stringify({ ...fixture, pad: 'x'.repeat(2100 * 1024) }));
  assert.equal(r.status, 413);
});
await t('POST with rows over 256 KB (bodies aside) is 413', async () => {
  const prospects = Array.from({ length: 300 }, (_, i) => ({ id: `p${i}`, name: `Example ${i}`, status: 'New', note: 'n'.repeat(300), area: 'a'.repeat(80), source: `f${i}`.padEnd(200, 'x') }));
  const communications = Array.from({ length: 300 }, (_, i) => ({ id: `c${i}`, title: 't'.repeat(200), status: 'Draft prepared', who: 'w'.repeat(120), channel: 'Email', source: `s${i}`.padEnd(200, 'x') }));
  const r = await post({ ...fixture, generatedAt: Date.now(), prospects, communications, bodies: [] });
  const body = await r.json();
  assert.equal(r.status, 413, JSON.stringify(body).slice(0, 200));
  assert.match(body.error, /rows must be under/);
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
  assert.deepEqual(body.counts, { scorecards: 3, prospects: 7, communications: 5, projects: 3, shelf: 4, bodies: fixture.bodies.length });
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
// ---------- 2.0: item text and the revenue goal ----------
await t('item text: an item with a body returns its sanitized text; others say no_body; bad keys are 400', async () => {
  const cookie = await login();
  const get = (k) => fetch(url(`/api/dashboard/item/${k}`), { headers: { cookie } });
  const ok = await get('comm:example-river-florist-outreach');
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('cache-control') ?? '', /no-store/);
  const item = await ok.json();
  assert.equal(item.key, 'comm:example-river-florist-outreach');
  assert.ok(item.text.length > 20);
  assert.doesNotMatch(item.text, /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, 'no emails');
  const d = await (await fetch(url('/api/dashboard'), { headers: { cookie } })).json();
  assert.equal(JSON.stringify(d).includes(item.text.slice(0, 40)), false, 'bodies are not in the list payload');
  const none = await get('prospect:example-not-there');
  assert.equal(none.status, 404);
  assert.equal((await none.json()).error, 'no_body');
  assert.equal((await get('..%2F..%2Fetc')).status, 400);
  assert.equal((await get('comm:%E0%A4%A')).status, 400, 'a broken escape is a 400, not a crash');
  assert.equal((await fetch(url('/api/dashboard/item/comm:example-river-florist-outreach'))).status, 401, 'signed out');
  assert.equal((await fetch(url('/api/dashboard/item/comm:x'), { method: 'POST', headers: { cookie } })).status, 405);
});
await t('goal: signed out 401, office-only session 401 step_up', async () => {
  assert.equal((await fetch(url('/api/dashboard/goal'))).status, 401);
  const site = await siteLogin();
  const r = await fetch(url('/api/dashboard/goal'), { method: 'PUT', headers: { cookie: site, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ amount: 9, date: '2027-01-01' }) });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error, 'step_up');
  assert.equal((await fetch(url('/api/dashboard/goal'), { method: 'PUT', headers: { authorization: `Bearer ${token}`, origin: ORIGIN, 'content-type': 'application/json' }, body: '{"amount":9,"date":"2027-01-01"}' })).status, 401, 'the bot token cannot set it');
});
await t('goal: no Origin or another origin is 403, not JSON is 415, bad values are 400', async () => {
  const cookie = await login();
  const put = (body, headers = {}) => fetch(url('/api/dashboard/goal'), { method: 'PUT', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const noOrigin = await fetch(url('/api/dashboard/goal'), { method: 'PUT', headers: { cookie, 'content-type': 'application/json' }, body: '{"amount":9,"date":"2027-01-01"}' });
  assert.equal(noOrigin.status, 403);
  assert.equal((await put({ amount: 9, date: '2027-01-01' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await put('amount=9', { 'content-type': 'application/x-www-form-urlencoded' })).status, 415);
  for (const bad of [{ amount: 0, date: '2027-06-30' }, { amount: -5, date: '2027-06-30' }, { amount: 12.5, date: '2027-06-30' }, { amount: 1000001, date: '2027-06-30' }, { amount: 'lots', date: '2027-06-30' }, { amount: 5000, date: '2027-02-30' }, { amount: 5000 }, '[1]', '{"amount":']) {
    const r = await put(bad);
    assert.equal(r.status, 400, JSON.stringify(bad));
  }
  assert.equal((await fetch(url('/api/dashboard/goal'), { method: 'DELETE', headers: { cookie, origin: ORIGIN } })).status, 405);
});
await t('goal: a change persists, every reader sees it, and it is logged with a time', async () => {
  const cookie = await login();
  const put = (body) => fetch(url('/api/dashboard/goal'), { method: 'PUT', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const before = Date.now();
  const r = await put({ amount: '$7,500', date: '2027-09-30' });
  const b = await r.json();
  assert.equal(r.status, 200, JSON.stringify(b));
  assert.deepEqual([b.goal.amount, b.goal.date, b.goal.isDefault], [7500, '2027-09-30', false]);
  const d = await (await fetch(url('/api/dashboard'), { headers: { cookie } })).json();
  assert.equal(d.goal.amount, 7500, 'the dashboard payload reads the setting');
  const g = await (await fetch(url('/api/dashboard/goal'), { headers: { cookie } })).json();
  assert.equal(g.goal.date, '2027-09-30');
  assert.equal(g.changes[0].amount, 7500);
  assert.ok(g.changes[0].at >= before - 1000, 'logged with a time');
  // back to the default amount and date, so local runs start the same
  assert.equal((await put({ amount: 5000, date: '2027-06-30' })).status, 200);
  const again = await (await fetch(url('/api/dashboard/goal'), { headers: { cookie } })).json();
  assert.deepEqual([again.goal.amount, again.goal.date], [5000, '2027-06-30']);
  assert.equal(again.changes[0].amount, 5000);
  assert.equal(again.changes[1].amount, 7500);
});
// ---------- 2.0: dashboard step-up ----------
await t('signed in to the office but not unlocked: /dashboard goes to the unlock page, the API says step_up', async () => {
  const site = await siteLogin();
  const r = await fetch(url('/dashboard'), { headers: { cookie: site }, redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/dashboard/unlock');
  const a = await fetch(url('/api/dashboard'), { headers: { cookie: site } });
  assert.equal(a.status, 401);
  assert.equal((await a.json()).error, 'step_up');
  const i = await fetch(url('/api/dashboard/item/comm:x'), { headers: { cookie: site } });
  assert.equal(i.status, 401);
  const page = await fetch(url('/dashboard/unlock'), { headers: { cookie: site } });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Unlock the dashboard/);
  assert.match(page.headers.get('content-security-policy') ?? '', /script-src 'nonce-/);
  assert.equal(/name="code"/.test(html), !!totpSecret, 'code field only when TOTP is on');
  // the office itself still works with the site cookie alone
  assert.equal((await fetch(url('/api/state'), { headers: { cookie: site } })).status, 200);
});
await t('the unlock page needs the site session first', async () => {
  const r = await fetch(url('/dashboard/unlock'), { redirect: 'manual' });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/login?next=%2Fdashboard');
  const p = await fetch(url('/dashboard/unlock'), { method: 'POST', body: new URLSearchParams({ password }), redirect: 'manual' });
  assert.equal(p.status, 401);
});
await t('unlock: wrong password is 401, right one sets an 8 hour dashboard cookie and keeps the #item', async () => {
  const site = await siteLogin();
  const bad = await unlock(site, { password: 'not-the-password' });
  assert.equal(bad.status, 401);
  assert.equal(dashCookie(bad), '');
  const ok = await unlock(site, { h: 'comm:sample-outreach' });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('location'), '/dashboard#comm:sample-outreach');
  const c = ok.headers.getSetCookie().find((x) => x.startsWith('vo_dash='));
  assert.match(c, /Max-Age=28800/);
  assert.match(c, /HttpOnly/);
  assert.match(c, /SameSite=Lax/);
  const weird = await unlock(site, { h: '"><script>' });
  assert.equal(weird.headers.get('location'), '/dashboard', 'a bad hash is dropped');
});
await t('unlock from another origin is 403', async () => {
  const site = await siteLogin();
  const r = await fetch(url('/dashboard/unlock'), { method: 'POST', headers: { cookie: site, origin: 'https://evil.example' }, body: new URLSearchParams({ password }), redirect: 'manual' });
  assert.equal(r.status, 403);
});
await t('step-up expiry: an expired or forged dashboard cookie is refused', async () => {
  const site = await siteLogin();
  const ver = Number(site.split('=')[1].split('.')[2]);
  const nowS = Math.floor(Date.now() / 1000);
  const expired = forge('d2', nowS - 5, ver);
  const live = forge('d2', nowS + 3600, ver);
  const wrongPrefix = forge('v2', nowS + 3600, ver);
  const get = (dash) => fetch(url('/api/dashboard'), { headers: { cookie: `${site}; vo_dash=${dash}` } });
  assert.equal((await get(expired)).status, 401, 'expired');
  assert.equal((await get(wrongPrefix)).status, 401, 'a site cookie as the dashboard cookie');
  assert.equal((await get(live.slice(0, -2) + 'xx')).status, 401, 'bad signature');
  assert.equal((await get(live)).status, 200, 'a fresh one works');
});
await t('lock the dashboard: POST clears only the dashboard cookie', async () => {
  const cookie = await login();
  const r = await fetch(url('/dashboard/lock'), { method: 'POST', headers: { cookie, origin: BASE.replace(/\/$/, '') }, redirect: 'manual' });
  assert.equal(r.status, 303);
  assert.match(r.headers.getSetCookie().join('\n'), /vo_dash=; .*Max-Age=0/);
  assert.equal((await fetch(url('/dashboard/lock'), { headers: { cookie } })).status, 405);
});
if (totpSecret) {
  await t('TOTP on: no code or a wrong code is refused, the right code works once', async () => {
    const site = await siteLogin();
    assert.equal((await unlock(site, { code: '' })).status, 401, 'no code');
    const right = await totpNow();
    const wrong = String((Number(right) + 1) % 1e6).padStart(6, '0');
    assert.equal((await unlock(site, { code: wrong })).status, 401, 'wrong code');
    assert.equal((await unlock(site, { code: right })).status, 303, 'right code');
    assert.equal((await unlock(site, { code: right })).status, 401, 'same code again (replay)');
  });
  if (recoveryCode) {
    await t('TOTP on: a recovery code works once, then never again', async () => {
      const site = await siteLogin();
      assert.equal((await unlock(site, { code: recoveryCode.toUpperCase() })).status, 303);
      assert.equal((await unlock(site, { code: recoveryCode })).status, 401);
      assert.equal((await unlock(site, { code: 'aaaa-bbbb-cccc' })).status, 401, 'an unknown recovery code');
    });
  }
}
// ---------- 2.0: per-bot tokens (only when .dev.vars has throwaway BOT_TOKENS) ----------
if (botTokens) {
  const [first] = botTokens.split(/[\n,]+/);
  const [botId, botToken] = [first.slice(0, first.indexOf('=')), first.slice(first.indexOf('=') + 1)];
  const other = '85b4a122-4d20-495d-a348-bcddaa0ac3cc' === botId ? '5c1e6083-51ca-4658-a742-e59d384ea663' : '85b4a122-4d20-495d-a348-bcddaa0ac3cc';
  const push = (id, tok) => fetch(url('/api/status'), { method: 'POST', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' }, body: JSON.stringify({ botId: id, state: 'idle', line: 'Local test' }) });
  await t('per-bot token: pushes for its own bot, never for another, never the dashboard', async () => {
    assert.equal((await push(botId, botToken)).status, 200);
    const r = await push(other, botToken);
    assert.equal(r.status, 403);
    assert.equal((await r.json()).code, 'WRONG_BOT');
    assert.equal((await post(fixture, { authorization: `Bearer ${botToken}` })).status, 401);
    assert.equal((await fetch(url('/api/waiting'), { headers: { authorization: `Bearer ${botToken}` } })).status, 200);
    assert.equal((await push(other, token)).status, 200, 'the shared token still works (backward compatible)');
  });
}
// ---------- 2.1: one-tap logging ----------
const TAP_KEY = 'comm:sample-street-bakery-outreach'; // Draft prepared in the example fixture
const YOR_ID = 'b4a94468-c129-4fe9-9058-188a8dc095ed'; // src/team.ts
const freshMinute = () => new Promise((r) => setTimeout(r, 60000 - (Date.now() % 60000) + 300));
const tapPost = (cookie, body, headers = {}, path = '/api/dashboard/tap') => fetch(url(path), { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
await t('tap: signed out 401, office-only session 401 step_up, the bot token cannot tap', async () => {
  assert.equal((await fetch(url('/api/dashboard/tap'), { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{}' })).status, 401);
  const site = await siteLogin();
  const r = await tapPost(site, { key: TAP_KEY, kind: 'sent' });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error, 'step_up');
  assert.equal((await fetch(url('/api/dashboard/tap'), { method: 'POST', headers: { authorization: `Bearer ${token}`, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ key: TAP_KEY, kind: 'sent' }) })).status, 401);
});
await t('tap: no Origin or another origin 403, not JSON 415, bad JSON or values 400, unknown item 404, GET 405', async () => {
  const cookie = await login();
  assert.equal((await fetch(url('/api/dashboard/tap'), { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ key: TAP_KEY, kind: 'sent' }) })).status, 403, 'no Origin');
  assert.equal((await tapPost(cookie, { key: TAP_KEY, kind: 'sent' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await tapPost(cookie, 'kind=sent', { 'content-type': 'application/x-www-form-urlencoded' })).status, 415);
  assert.equal((await tapPost(cookie, '{"key":')).status, 400);
  assert.equal((await tapPost(cookie, { key: TAP_KEY, kind: 'paid', amount: 5 })).status, 400, 'a message takes no Paid');
  assert.equal((await tapPost(cookie, { key: 'project:example-river-florist-orders', kind: 'hours', hours: 0.1 })).status, 400);
  assert.equal((await tapPost(cookie, { key: 'project:example-river-florist-orders', kind: 'paid', amount: 5, date: '2099-01-01' })).status, 400, 'no future Paid');
  assert.equal((await tapPost(cookie, JSON.stringify({ key: TAP_KEY, kind: 'sent', pad: 'x'.repeat(3000) }))).status, 413, 'over 2 KB');
  const stream = new ReadableStream({
    start(ctrl) {
      const enc = new TextEncoder();
      ctrl.enqueue(enc.encode('{"pad":"'));
      for (let i = 0; i < 6; i++) ctrl.enqueue(enc.encode('x'.repeat(512)));
      ctrl.enqueue(enc.encode('"}'));
      ctrl.close();
    },
  });
  const streamed = await fetch(url('/api/dashboard/tap'), {
    method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: stream, duplex: 'half',
  });
  assert.equal(streamed.status, 413, 'streamed body without Content-Length over 2 KB is 413');
  await streamed.text();
  const nf = await tapPost(cookie, { key: 'comm:not-in-the-sync', kind: 'sent' });
  assert.equal(nf.status, 404);
  assert.equal((await fetch(url('/api/dashboard/tap'), { headers: { cookie } })).status, 405);
});
let firstTap = null;
await t('tap: Sent is logged with a time, every reader sees it, and undo marks it (never deletes)', async () => {
  const cookie = await login();
  const r = await tapPost(cookie, { key: TAP_KEY, kind: 'sent' });
  const b = await r.json();
  assert.equal(r.status, 200, JSON.stringify(b));
  assert.equal(b.tap.key, TAP_KEY);
  assert.equal(b.tap.kind, 'sent');
  assert.ok(b.tap.at > 0 && b.tap.undoneAt === null);
  firstTap = b.tap;
  const d = await (await fetch(url('/api/dashboard'), { headers: { cookie: await login() } })).json();
  assert.ok(d.taps.some((x) => x.id === b.tap.id), 'another session sees the tap');
  assert.equal(d.followup.days, 5);
  const u = await tapPost(cookie, '{}', {}, `/api/dashboard/tap/${b.tap.id}/undo`);
  const ub = await u.json();
  assert.equal(u.status, 200);
  assert.ok(ub.tap.undoneAt > 0);
  const again = await tapPost(cookie, '{}', {}, `/api/dashboard/tap/${b.tap.id}/undo`);
  assert.equal((await again.json()).tap.undoneAt, ub.tap.undoneAt, 'undoing twice keeps the first time');
  const d2 = await (await fetch(url('/api/dashboard'), { headers: { cookie } })).json();
  assert.ok(d2.taps.find((x) => x.id === b.tap.id).undoneAt > 0, 'still listed, marked undone');
  assert.equal((await tapPost(cookie, '{}', {}, '/api/dashboard/tap/999999999/undo')).status, 404);
  assert.equal((await tapPost(cookie, '{}', { origin: 'https://evil.example' }, `/api/dashboard/tap/${b.tap.id}/undo`)).status, 403);
  assert.equal((await tapPost(cookie, '{}', {}, '/api/dashboard/tap/abc/undo')).status, 404, 'not a tap path');
});
await t('tap: Hours and Paid on a project store their values; Snooze sets its own end', async () => {
  const cookie = await login();
  const h = await (await tapPost(cookie, { key: 'project:example-river-florist-orders', kind: 'hours', hours: '1.5' })).json();
  assert.equal(h.tap.value.hours, 1.5);
  assert.match(h.tap.value.week, /^\d{4}-\d{2}-\d{2}$/);
  const p = await (await tapPost(cookie, { key: 'project:example-river-florist-orders', kind: 'paid', amount: '$250' })).json();
  assert.equal(p.tap.value.amount, 250);
  const s = await (await tapPost(cookie, { key: TAP_KEY, kind: 'snooze', until: '2099-01-01' })).json();
  assert.notEqual(s.tap.value.until, '2099-01-01');
  for (const x of [h, p, s]) assert.equal((await tapPost(cookie, '{}', {}, `/api/dashboard/tap/${x.tap.id}/undo`)).status, 200);
});
await t('follow-up rule: default 5, PUT changes it with a log, bad values 400, bot token 401, then back to 5', async () => {
  const cookie = await login();
  const g = await (await fetch(url('/api/dashboard/followup-rule'), { headers: { cookie } })).json();
  assert.equal(g.rule.days, 5);
  const put = (body, headers = {}) => fetch(url('/api/dashboard/followup-rule'), { method: 'PUT', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  for (const d of [0, 31, 2.5, 'x']) assert.equal((await put({ days: d })).status, 400, String(d));
  assert.equal((await put({ days: 7 }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await fetch(url('/api/dashboard/followup-rule'), { method: 'PUT', headers: { authorization: `Bearer ${token}`, origin: ORIGIN, 'content-type': 'application/json' }, body: '{"days":7}' })).status, 401);
  const r = await (await put({ days: 7 })).json();
  assert.deepEqual([r.rule.days, r.rule.isDefault], [7, false]);
  assert.equal((await (await fetch(url('/api/dashboard'), { headers: { cookie } })).json()).followup.days, 7);
  assert.equal((await (await put({ days: 5 })).json()).rule.days, 5);
  const log = await (await fetch(url('/api/dashboard/followup-rule'), { headers: { cookie } })).json();
  assert.deepEqual(log.changes.slice(0, 2).map((c) => c.days), [5, 7]);
  assert.equal((await fetch(url('/api/dashboard/followup-rule'), { method: 'DELETE', headers: { cookie, origin: ORIGIN } })).status, 405);
});
await t('GET /api/followups: bearer only, read only, no text bodies; a Follow-up needed tap shows at once', async () => {
  const cookie = await login();
  assert.equal((await fetch(url('/api/followups'))).status, 401);
  assert.equal((await fetch(url('/api/followups'), { headers: { cookie } })).status, 401, 'the page session is not enough; it is for bots');
  assert.equal((await fetch(url('/api/followups'), { method: 'POST', headers: { authorization: `Bearer ${token}` } })).status, 405);
  const f = await (await tapPost(cookie, { key: TAP_KEY, kind: 'followup' })).json();
  const r = await fetch(url('/api/followups'), { headers: { authorization: `Bearer ${token}` } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  const b = await r.json();
  assert.equal(b.owner.name, 'Yor');
  assert.equal(b.rule.businessDays, 5);
  const hit = b.due.find((d) => d.key === TAP_KEY);
  assert.ok(hit, JSON.stringify(b).slice(0, 300));
  assert.equal(hit.reason, 'marked');
  assert.deepEqual(Object.keys(hit).sort(), ['daysOverdue', 'dueDay', 'key', 'kind', 'reason', 'sentDay', 'title', 'who']);
  assert.ok(!/text|body|source/.test(JSON.stringify(b)), 'no bodies or file paths');
  if (botTokens) {
    // Levi P3: the shared token or Yor's own token; any other bot token is 403
    for (const bot of botTokens.split(/[\n,]+/).filter(Boolean)) {
      const id = bot.slice(0, bot.indexOf('=')).trim(), tok = bot.slice(bot.indexOf('=') + 1).trim();
      assert.equal((await fetch(url('/api/followups'), { headers: { authorization: `Bearer ${tok}` } })).status, id === YOR_ID ? 200 : 403, `only Yor among the bot tokens (${id === YOR_ID ? 'Yor' : 'another bot'})`);
    }
  }
  // Done clears it
  await tapPost(cookie, { key: TAP_KEY, kind: 'done' });
  const after = await (await fetch(url('/api/followups'), { headers: { authorization: `Bearer ${token}` } })).json();
  assert.equal(after.due.some((d) => d.key === TAP_KEY), false);
  void f;
});
await t('a sync never overwrites taps: post the fixture again and every tap is still there', async () => {
  const cookie = await login();
  const before = (await (await fetch(url('/api/dashboard'), { headers: { cookie } })).json()).taps;
  assert.ok(before.length >= 4);
  posts++;
  const r = await post({ ...fixture, generatedAt: Date.now() });
  assert.equal(r.status, 200);
  const after = (await (await fetch(url('/api/dashboard'), { headers: { cookie } })).json()).taps;
  assert.deepEqual(after, before);
  assert.ok(firstTap && after.some((x) => x.id === firstTap.id));
});
await t('taps are rate limited (30 a minute) with Retry-After', async () => {
  const cookie = await login();
  let last = 0, res = null;
  for (let i = 0; i < 40; i++) { res = await tapPost(cookie, { key: TAP_KEY, kind: 'replied' }); last = res.status; if (last === 429) break; }
  assert.equal(last, 429);
  assert.ok(Number(res.headers.get('retry-after')) >= 1);
  // Levi P3: the limit comes first, so an unsynced item is a 429 too (no snapshot work when limited)
  assert.equal((await tapPost(cookie, { key: 'comm:not-in-the-sync', kind: 'sent' })).status, 429);
});
await t('tap ids: a repeat with the same clientId returns the first tap, a different tap is 409, bad ids 400', async () => {
  await freshMinute(); // the limit test above used up this minute
  const cookie = await login();
  const clientId = `test-${Date.now().toString(36)}-abcdefgh`;
  const a = await tapPost(cookie, { key: 'project:example-river-florist-orders', kind: 'paid', amount: 40, clientId });
  const ab = await a.json();
  assert.equal(a.status, 200, JSON.stringify(ab));
  assert.equal(ab.duplicate, undefined);
  const b = await tapPost(cookie, { key: 'project:example-river-florist-orders', kind: 'paid', amount: 40, clientId });
  const bb = await b.json();
  assert.equal(b.status, 200);
  assert.equal(bb.duplicate, true);
  assert.deepEqual(bb.tap, ab.tap, 'the same tap, not a new one');
  const d = await (await fetch(url('/api/dashboard'), { headers: { cookie } })).json();
  assert.equal(d.taps.filter((x) => x.kind === 'paid' && x.value.amount === 40 && !x.undoneAt).length, 1, 'logged once');
  assert.equal((await tapPost(cookie, { key: TAP_KEY, kind: 'sent', clientId })).status, 409);
  // Levi recheck: the same item and kind with other values is a different tap, so 409 too
  assert.equal((await tapPost(cookie, { key: 'project:example-river-florist-orders', kind: 'paid', amount: 41, clientId })).status, 409, 'another amount');
  for (const bad of ['short', 'has space in it here', 'x'.repeat(65), 7]) assert.equal((await tapPost(cookie, { key: TAP_KEY, kind: 'sent', clientId: bad })).status, 400, String(bad));
  assert.equal((await tapPost(cookie, '{}', {}, `/api/dashboard/tap/${ab.tap.id}/undo`)).status, 200);
});
await t('Paid dates: today back to 12 months; older is 400; a tap stores the item title', async () => {
  const cookie = await login();
  const et = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(ms);
  const old = et(Date.now() - 400 * 86400000), ok = et(Date.now() - 300 * 86400000);
  const bad = await tapPost(cookie, { key: 'project:example-river-florist-orders', kind: 'paid', amount: 5, date: old });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /12 months/);
  const good = await (await tapPost(cookie, { key: 'project:example-river-florist-orders', kind: 'paid', amount: 5, date: ok })).json();
  assert.equal(good.tap.value.date, ok);
  assert.ok(typeof good.tap.title === 'string' && good.tap.title.length > 0, 'the title is stored with the tap');
  const fx = fixture.projects.find((x) => x.id === 'example-river-florist-orders');
  assert.equal(good.tap.title, fx.title);
  const c = await (await tapPost(cookie, { key: TAP_KEY, kind: 'replied' })).json();
  const fc = fixture.communications.find((x) => `comm:${x.id}` === TAP_KEY);
  assert.equal(c.tap.title, `${fc.title} for ${fc.who}`);
  for (const x of [good, c]) assert.equal((await tapPost(cookie, '{}', {}, `/api/dashboard/tap/${x.tap.id}/undo`)).status, 200);
});
await t('GET /api/followups is rate limited like the dashboard push (6 a minute)', async () => {
  let last = 0, res = null;
  for (let i = 0; i < 10; i++) { res = await fetch(url('/api/followups'), { headers: { authorization: `Bearer ${token}` } }); last = res.status; if (last === 429) break; }
  assert.equal(last, 429);
  assert.ok(Number(res.headers.get('retry-after')) >= 1);
});
await t('the dashboard push is rate limited (6 a minute)', async () => {
  let last = 0;
  for (let i = 0; i < 8; i++) { last = (await post({ ...fixture, generatedAt: Date.now() })).status; if (last === 429) break; }
  assert.equal(last, 429);
});

/** Site login only: the office cookie. */
async function siteLogin() {
  const r = await fetch(url('/login'), { method: 'POST', body: new URLSearchParams({ password, next: '/' }), redirect: 'manual' });
  assert.equal(r.status, 303, 'login');
  return (r.headers.get('set-cookie') ?? '').split(';')[0];
}
/** 2.0: site login plus the dashboard step-up, both cookies. */
async function login() {
  const site = await siteLogin();
  const r = await unlock(site);
  assert.equal(r.status, 303, `unlock ${r.status}`);
  return `${site}; ${dashCookie(r)}`;
}
function dashCookie(r) {
  return r.headers.getSetCookie().find((c) => c.startsWith('vo_dash='))?.split(';')[0] ?? '';
}
async function unlock(site, extra = {}) {
  const body = { password, ...extra };
  if (totpSecret && !('code' in extra)) body.code = await totpNow();
  return fetch(url('/dashboard/unlock'), { method: 'POST', headers: { cookie: site }, body: new URLSearchParams(body), redirect: 'manual' });
}
// RFC 6238 in the test itself (node crypto), so the server's code is checked by a second implementation.
async function totpNow() {
  let step = Math.floor(Date.now() / 30000);
  // one code per 30 s step (the server refuses a replay), so wait for the next step if needed
  while (step <= lastStep) { await new Promise((ok) => setTimeout(ok, 1000)); step = Math.floor(Date.now() / 30000); }
  lastStep = step;
  return hotpNode(step);
}
function hotpNode(step) {
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0, val = 0; const key = [];
  for (const c of totpSecret.toUpperCase().replace(/[^A-Z2-7]/g, '')) { val = (val << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { key.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', Buffer.from(key)).update(msg).digest();
  const o = mac[19] & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/** Sign a cookie with the throwaway local SESSION_SECRET, to test expiry and forgery. Never printed. */
function forge(prefix, expS, version) {
  const payload = `${prefix}.${expS}.${version}`;
  const sig = createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

// ---------- 2.3: strict CSP and POST-only same-origin /logout ----------
await t('app pages ship strict style-src self CSP (no unsafe-inline)', async () => {
  const cookie = await login();
  for (const p of ['/', '/dashboard', '/demo/']) {
    const r = await fetch(url(p), { headers: p === '/demo/' ? {} : { cookie } });
    assert.equal(r.status, 200, p);
    const csp = r.headers.get('content-security-policy') ?? '';
    assert.match(csp, /style-src 'self'(?:;|$)/, `${p}: ${csp}`);
    assert.doesNotMatch(csp, /style-src[^;]*unsafe-inline/, `${p}: ${csp}`);
  }
});
await t('logout: POST-only with same-origin check clears cookies and redirects 303', async () => {
  const cookie = await login();
  const g = await fetch(url('/logout'), { headers: { cookie }, redirect: 'manual' });
  assert.equal(g.status, 405);
  assert.equal(g.headers.get('allow'), 'POST');
  assert.equal((await fetch(url('/logout'), { method: 'POST', headers: { cookie }, redirect: 'manual' })).status, 403, 'missing Origin');
  assert.equal((await fetch(url('/logout'), { method: 'POST', headers: { cookie, origin: 'https://evil.example' }, redirect: 'manual' })).status, 403, 'cross-origin');
  const p = await fetch(url('/logout'), { method: 'POST', headers: { cookie, origin: ORIGIN }, redirect: 'manual' });
  assert.equal(p.status, 303);
  assert.equal(p.headers.get('location'), '/login');
  assert.match(p.headers.get('cache-control') ?? '', /no-store/);
  const cleared = p.headers.getSetCookie?.() ?? [p.headers.get('set-cookie') ?? ''];
  assert.ok(cleared.some((c) => /vo_session=;/.test(c) && /Max-Age=0/.test(c)), 'clears session cookie');
  assert.ok(cleared.some((c) => /vo_dash=;/.test(c) && /Max-Age=0/.test(c)), 'clears dash cookie');
});

// ---------- 2.0: log out everywhere (last, since it signs every cookie out) ----------
await t('log out everywhere: every cookie on every device stops working at once', async () => {
  const a = await login();
  const b = await login();
  assert.equal((await fetch(url('/api/state'), { headers: { cookie: b } })).status, 200);
  assert.equal((await fetch(url('/logout/everywhere'), { headers: { cookie: a } })).status, 405, 'GET is refused');
  assert.equal((await fetch(url('/logout/everywhere'), { method: 'POST', headers: { cookie: a }, redirect: 'manual' })).status, 403, 'no Origin is refused');
  const r = await fetch(url('/logout/everywhere'), { method: 'POST', headers: { cookie: a, origin: BASE.replace(/\/$/, '') }, redirect: 'manual' });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/login?out=everywhere');
  for (const c of [a, b]) {
    assert.equal((await fetch(url('/api/state'), { headers: { cookie: c } })).status, 401, 'office API');
    assert.equal((await fetch(url('/api/dashboard'), { headers: { cookie: c } })).status, 401, 'dashboard API');
    assert.equal((await fetch(url('/dashboard'), { headers: { cookie: c }, redirect: 'manual' })).status, 302, 'dashboard page');
  }
  const fresh = await login();
  assert.equal((await fetch(url('/api/dashboard'), { headers: { cookie: fresh } })).status, 200, 'signing in again works');
  assert.match(await (await fetch(url('/login?out=everywhere'))).text(), /Signed out on every device/);
});
console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
