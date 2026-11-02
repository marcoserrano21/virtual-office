#!/usr/bin/env node
// Phase 1 HTTP checks against the LOCAL dev office (wrangler dev) only: the marco 403,
// blocked with blockedOn, the blockedOn/state rule, GET /api/waiting, and the 429 limits.
// Refuses any URL that is not localhost. Reads the throwaway STATUS_TOKEN from .dev.vars
// and never prints it. Lines say "Local test". Run against a fresh local state, since
// the rate limit part spends a bot's whole minute.
//   BASE=http://127.0.0.1:8797 node scripts/test-local-api.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8787';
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
await t('blocked with blockedOn is accepted', async () => {
  const r = await post('/api/status', { botId: ids.fern, state: 'blocked', line: 'Local test: needs the motion spec', with: `blockedOn:${ids.gojo}` });
  assert.equal(r.status, 200, await r.text());
});
await t('blockedOn with state working is a 400', async () => {
  const r = await post('/api/status', { botId: ids.fern, state: 'working', line: 'Local test', with: `blockedOn:${ids.gojo}` });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /blockedOn only goes with state blocked/);
});
await t('blockedOn Marco is a 400 that points to waiting', async () => {
  const r = await post('/api/status', { botId: ids.fern, state: 'blocked', line: 'Local test', with: `blockedOn:${marcoId}` });
  assert.equal(r.status, 400);
});
await t('GET /api/waiting needs auth', async () => {
  const r = await getWaiting(false);
  assert.ok(r.status === 401 || r.status === 302 || r.status === 403, String(r.status));
});
await t('GET /api/waiting with the bearer lists waiting bots oldest first', async () => {
  assert.equal((await post('/api/status', { botId: ids.denji, state: 'waiting', line: 'Local test: ready for review' })).status, 200);
  await new Promise((r) => setTimeout(r, 1100));
  assert.equal((await post('/api/status', { botId: ids.kurapika, state: 'waiting', line: 'Local test: spec needs a yes' })).status, 200);
  const r = await getWaiting();
  assert.equal(r.status, 200);
  const j = await r.json();
  const order = j.waiting.map((w) => w.botId);
  assert.ok(order.indexOf(ids.denji) < order.indexOf(ids.kurapika), 'denji waited first');
  for (const w of j.waiting) for (const k of ['botId', 'name', 'line', 'since', 'ageMs', 'level']) assert.ok(k in w, k);
});
await t('a waiting keepalive keeps its start time', async () => {
  const before = (await (await getWaiting()).json()).waiting.find((w) => w.botId === ids.denji).since;
  assert.equal((await post('/api/status', { botId: ids.denji, state: 'waiting', line: 'Local test: still ready for review' })).status, 200);
  const after = (await (await getWaiting()).json()).waiting.find((w) => w.botId === ids.denji).since;
  assert.equal(after, before);
});
await t('the 31st status from one bot in a minute is a 429 with Retry-After', async () => {
  const bot = ids.armin;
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
  for (let i = 0; i < 11; i++) {
    const r = await post('/api/usage', { percentLeft: 50, resetsAt: Date.now() + 86400000 });
    if (r.status === 429) { saw = true; break; }
  }
  assert.ok(saw, 'expected a 429 on usage');
});
console.log(`\n${n - fails}/${n} passed (local, ${BASE})`);
if (fails) process.exit(1);
