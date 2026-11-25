#!/usr/bin/env node
// Phase 1 HTTP checks against the LOCAL dev office (wrangler dev) only: the marco 403,
// blocked with blockedOn (required), the blockedOn/state rule, GET /api/waiting and its
// cache headers, 405s on the read endpoints, since keep and reset, the 429 limits, and
// 9 active bots at 30 a minute leaving room for a quiet bot while a noisy one is cut at 31
// (waits for a fresh minute). Phase 1.1: a never-pushed bot, usage and cron not moving
// freshness, and an error replaced by a newer push, read back from /api/state.
// Refuses any URL that is not localhost. Reads the throwaway STATUS_TOKEN from .dev.vars
// and never prints it. Lines say "Local test". Run against a fresh local state, since
// the rate limit part spends a bot's whole minute.
//   BASE=http://127.0.0.1:8797 node scripts/test-local-api.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8797';
if (!['127.0.0.1', 'localhost'].includes(new URL(BASE).hostname)) { console.error('test-local-api only talks to localhost'); process.exit(1); }
const token = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^STATUS_TOKEN\s*=\s*"?([^"\n]+)"?/m)?.[1];
if (!token) { console.error('no STATUS_TOKEN in .dev.vars'); process.exit(1); }

const MARCO = '00000000-0000-0000-0000-000000000000';
const ids = {};
for (const m of readFileSync(new URL('../src/team.ts', import.meta.url), 'utf8').matchAll(/botId: '([^']+)', key: '([^']+)'/g)) ids[m[2]] = m[1];
const post = (path, body, auth = true) => fetch(new URL(path, BASE), {
  method: 'POST', headers: { ...(auth ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' }, body: JSON.stringify(body),
});
const getWaiting = (auth = true) => fetch(new URL('/api/waiting', BASE), { headers: auth ? { authorization: `Bearer ${token}` } : {} });

let fails = 0, n = 0;
async function t(name, fn) {
  n++;
  try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}

const marcoId = ids.marco ?? MARCO;
await t('a marco push is refused with 403 and says why', async () => {
  const r = await post('/api/status', { botId: marcoId, state: 'working', line: 'Local test' });
  assert.equal(r.status, 403);
  assert.match((await r.json()).error, /Only bots push a status/);
});
await t('scenery status pushes are rejected with a clear code', async () => {
  for (const k of ['erwin','izuku','denji','armin','chrome','fern','kafka','nanami','will','nami','tenya','nobara','mitsuri','momo','yuta','hange']) {
    const r=await post('/api/status',{botId:ids[k],state:'waiting',line:'Local test'});
    assert.equal(r.status,403);assert.equal((await r.json()).code,'SCENERY_BOT');
  }
});
await t('an Ayanokoji status push is accepted', async () => {
  const r = await post('/api/status', { botId: ids.ayanokoji, state: 'working', line: 'Local test: source check' });
  assert.equal(r.status, 200, await r.clone().text());
  assert.equal((await r.json()).botId, ids.ayanokoji);
});
await t('scenery blocked, meeting and handoff targets are rejected',async()=>{
  for(const mode of ['blockedOn','meeting','handoff']) {
    const r=await post('/api/status',{botId:ids.levi,state:mode==='blockedOn'?'blocked':'working',line:'Local test',with:`${mode}:${ids.chrome}`});
    assert.equal(r.status,400);
  }
});
await t('blocked with blockedOn is accepted', async () => {
  const r = await post('/api/status', { botId: ids.levi, state: 'blocked', line: 'Local test: needs the motion spec', with: `blockedOn:${ids.gojo}` });
  assert.equal(r.status, 200, await r.text());
});
await t('blockedOn with state working is a 400', async () => {
  const r = await post('/api/status', { botId: ids.levi, state: 'working', line: 'Local test', with: `blockedOn:${ids.gojo}` });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /blockedOn only goes with state blocked/);
});
await t('blockedOn Marco is a 400 that points to waiting', async () => {
  const r = await post('/api/status', { botId: ids.levi, state: 'blocked', line: 'Local test', with: `blockedOn:${marcoId}` });
  assert.equal(r.status, 400);
});
await t('blocked without blockedOn is a 400', async () => {
  const r = await post('/api/status', { botId: ids.levi, state: 'blocked', line: 'Local test' });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /state blocked needs/);
  const m = await post('/api/status', { botId: ids.levi, state: 'blocked', line: 'Local test', with: `meeting:${ids.gojo}` });
  assert.equal(m.status, 400);
});
await t('GET /api/waiting needs auth', async () => {
  const r = await getWaiting(false);
  assert.ok(r.status === 401 || r.status === 302 || r.status === 403, String(r.status));
});
await t('GET /api/waiting with the bearer lists waiting bots oldest first', async () => {
  assert.equal((await post('/api/status', { botId: ids.yor, state: 'waiting', line: 'Local test: ready for review' })).status, 200);
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal((await post('/api/status', { botId: ids.kurapika, state: 'waiting', line: 'Local test: spec needs a yes' })).status, 200);
  const r = await getWaiting();
  assert.equal(r.status, 200);
  const j = await r.json();
  const order = j.waiting.map((w) => w.botId);
  assert.ok(order.indexOf(ids.yor) < order.indexOf(ids.kurapika), 'yor waited first');
  for (const w of j.waiting) for (const k of ['botId', 'name', 'line', 'since', 'ageMs', 'level']) assert.ok(k in w, k);
});
await t('a waiting keepalive keeps its start time', async () => {
  const before = (await (await getWaiting()).json()).waiting.find((w) => w.botId === ids.yor).since;
  assert.equal((await post('/api/status', { botId: ids.yor, state: 'waiting', line: 'Local test: still ready for review' })).status, 200);
  const after = (await (await getWaiting()).json()).waiting.find((w) => w.botId === ids.yor).since;
  assert.equal(after, before);
});
await t('a new state resets since: waiting, then working, then waiting again starts over', async () => {
  const before = (await (await getWaiting()).json()).waiting.find((w) => w.botId === ids.yor).since;
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal((await post('/api/status', { botId: ids.yor, state: 'working', line: 'Local test: back on it' })).status, 200);
  assert.equal((await (await getWaiting()).json()).waiting.find((w) => w.botId === ids.yor), undefined);
  assert.equal((await post('/api/status', { botId: ids.yor, state: 'waiting', line: 'Local test: ready again' })).status, 200);
  const after = (await (await getWaiting()).json()).waiting.find((w) => w.botId === ids.yor).since;
  assert.ok(after > before, `since ${after} should be after ${before}`);
});
await t('GET /api/waiting is private, no-store and varies on Cookie and Authorization', async () => {
  const r = await getWaiting();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.headers.get('vary'), 'Cookie, Authorization');
});
await t('non-GET on the read endpoints is a 405 with Allow: GET', async () => {
  for (const path of ['/api/waiting', '/api/state']) {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const r = await fetch(new URL(path, BASE), { method, headers: { authorization: `Bearer ${token}` } });
      assert.equal(r.status, 405, `${method} ${path}`);
      assert.equal(r.headers.get('allow'), 'GET', `${method} ${path}`);
    }
  }
});
// Phase 1.1: read /api/state the way the page does, with a session cookie. Logs in with the
// throwaway local SITE_PASSWORD from .dev.vars and never prints it or the cookie.
const sitePw = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^SITE_PASSWORD\s*=\s*"?([^"\n]+)"?/m)?.[1];
let cookie = '';
async function getState() {
  if (!cookie) {
    const r = await fetch(new URL('/login', BASE), { method: 'POST', redirect: 'manual', body: new URLSearchParams({ password: sitePw ?? '', next: '/' }) });
    assert.equal(r.status, 303, 'local login');
    cookie = (r.headers.get('set-cookie') ?? '').split(';')[0];
  }
  const r = await fetch(new URL('/api/state', BASE), { headers: { cookie } });
  assert.equal(r.status, 200, '/api/state');
  return r.json();
}
const botOf = (snap, id) => snap.bots.find((b) => b.botId === id);
await t('a bot that never pushed comes back with updatedAt null, idle, not stale', async () => {
  const snap = await getState();
  assert.equal(snap.bots.length, 11);
  assert.ok(snap.bots.some(b => b.botId === ids.ayanokoji));
  assert.ok(!snap.bots.some(b => [ids.chrome,ids.denji,ids.izuku].includes(b.botId)));
  assert.ok(!snap.history.some(b => [ids.chrome,ids.denji,ids.izuku].includes(b.botId)));
  const b = botOf(snap, ids.lelouch);
  assert.deepEqual([b.state, b.updatedAt, b.stale, b.line], ['idle', null, false, '']);
});
await t('a usage push and a cron heartbeat do not move lastPush or any bot update time', async () => {
  const s0 = await getState();
  const t0 = Date.now();
  assert.equal((await post('/api/usage', { percentLeft: 50, resetsAt: Date.now() + 86400000 })).status, 200);
  const cron = await fetch(new URL('/__scheduled?cron=*/5+*+*+*+*', BASE));
  assert.equal(cron.status, 200, 'local /__scheduled (wrangler dev --test-scheduled)');
  const s1 = await getState();
  assert.equal(s1.feed.lastPush, s0.feed.lastPush);
  assert.ok(s1.feed.lastUsagePush >= t0, 'usage push recorded under its own name');
  assert.ok(s1.feed.lastHeartbeat >= t0, 'heartbeat recorded under its own name');
  for (const b of s1.bots) assert.equal(b.updatedAt, botOf(s0, b.botId).updatedAt, b.botId);
});
await t('an error is replaced by a newer status', async () => {
  assert.equal((await post('/api/status', { botId: ids.senku, state: 'error', line: 'Local test: build failed' })).status, 200);
  const e = botOf(await getState(), ids.senku);
  assert.equal(e.state, 'error');
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal((await post('/api/status', { botId: ids.senku, state: 'working', line: 'Local test: fixed, rerunning' })).status, 200);
  const w = botOf(await getState(), ids.senku);
  assert.equal(w.state, 'working');
  assert.equal(w.line, 'Local test: fixed, rerunning');
  assert.ok(w.updatedAt > e.updatedAt);
  assert.ok(w.since > e.since, 'since starts over on the new state');
});
/**
 * The limiter counts in fixed windows aligned to the clock minute (worker/rate-limit.ts). A burst
 * that straddles a minute boundary is split across two windows and never reaches the limit, so
 * the 429 tests were flaky (Levi P3). Start a burst only with room left in the current minute.
 * The limiter itself is unchanged.
 */
const roomInMinute = async (needMs = 20000) => { const left = 60000 - (Date.now() % 60000); if (left < needMs) await new Promise((r) => setTimeout(r, left + 300)); };
await t('the 31st status from one bot in a minute is a 429 with Retry-After', async () => {
  const bot = ids.jinwoo;
  await roomInMinute();
  let got429 = null, okCount = 0;
  for (let i = 0; i < 31; i++) {
    const r = await post('/api/status', { botId: bot, state: 'working', line: `Local test: rate ${i}` });
    if (r.status === 429) { got429 = r; break; }
    assert.equal(r.status, 200);
    okCount++;
  }
  assert.ok(got429, 'expected a 429');
  assert.ok(okCount <= 30);
  assert.ok(Number(got429.headers.get('retry-after')) >= 1);
});
await t('usage pushes are capped too', async () => {
  let saw = false;
  await roomInMinute();
  for (let i = 0; i < 11; i++) {
    const r = await post('/api/usage', { percentLeft: 50, resetsAt: Date.now() + 86400000 });
    if (r.status === 429) { saw = true; break; }
  }
  assert.ok(saw, 'expected a 429 on usage');
});
await t('9 active bots at their full 30 in one minute: a quiet bot still gets a 200, a noisy one a 429 on push 31', async () => {
  const quiet = ids.lelouch;
  const bots = ['killua','levi','frieren','gojo','senku','yor','jinwoo','kurapika','clipbot'].map(k=>ids[k]);
  assert.equal(bots.length, 9);
  // start at the top of a fresh minute so the earlier tests' pushes are in another window
  await new Promise((r) => setTimeout(r, 60000 - (Date.now() % 60000) + 300));
  const statuses = await Promise.all(bots.map(async (botId) => {
    const got = [];
    for (let i = 0; i < 30; i++) got.push((await post('/api/status', { botId, state: 'working', line: `Local test: cap ${i}` })).status);
    return got;
  }));
  const all = statuses.flat();
  assert.equal(all.length, 270);
  assert.equal(all.filter((x) => x !== 200).length, 0, `non-200s: ${[...new Set(all.filter((x) => x !== 200))]}`);
  const q = await post('/api/status', { botId: quiet, state: 'working', line: 'Local test: quiet bot' });
  assert.equal(q.status, 200, 'the quiet bot got in');
  const noisy = await post('/api/status', { botId: bots[0], state: 'working', line: 'Local test: push 31' });
  assert.equal(noisy.status, 429);
  assert.ok(Number(noisy.headers.get('retry-after')) >= 1);
});
console.log(`\n${n - fails}/${n} passed (local, ${BASE})`);
if (fails) process.exit(1);
