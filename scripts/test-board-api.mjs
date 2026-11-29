#!/usr/bin/env node
// 2.2: HTTP checks for every new route, against the LOCAL dev office only (wrangler dev, never port
// 8787). Board moves, edits, undo, resolve and permanent delete (with the tap cascade); the
// board-changes bearer read (shared, Yor, Kurapika; 403 for any other bot); the speed beacon; the
// sync check, the asks and the drop guard. Auth, Origin, content type, size, 400, 404, 409 and 429.
// Reads SITE_PASSWORD, STATUS_TOKEN (and TOTP_SECRET if set) from .dev.vars and throwaway bot
// tokens from TEST_BOT_TOKENS (botId=token,...). Prints no secret. Posts only the example fixture.
//   TEST_BOT_TOKENS=... BASE=http://127.0.0.1:8821 node scripts/test-board-api.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';

const BASE = process.env.BASE || 'http://127.0.0.1:8821';
const U = new URL(BASE);
if (!['127.0.0.1', 'localhost'].includes(U.hostname) || U.port === '8787') { console.error('local only, and not port 8787'); process.exit(1); }
const vars = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8');
const v = (k) => vars.match(new RegExp(`^${k}\\s*=\\s*"?([^"\\n]+)"?`, 'm'))?.[1];
const token = v('STATUS_TOKEN'), password = v('SITE_PASSWORD'), totpSecret = v('TOTP_SECRET');
const bots = Object.fromEntries((process.env.TEST_BOT_TOKENS || '').split(',').filter(Boolean).map((p) => p.split('=')));
const YOR = 'b4a94468-c129-4fe9-9058-188a8dc095ed';
const team = readFileSync(new URL('../src/team.ts', import.meta.url), 'utf8');
const idOf = (key) => new RegExp(`botId: '([0-9a-f-]{36})', key: '${key}'`).exec(team)?.[1];
const KURAPIKA = idOf('kurapika'), OTHER = Object.keys(bots).find((id) => id !== YOR && id !== KURAPIKA);
if (!token || !password) { console.error('.dev.vars needs STATUS_TOKEN and SITE_PASSWORD'); process.exit(1); }
if (!bots[YOR] || !bots[KURAPIKA] || !OTHER) { console.error('TEST_BOT_TOKENS needs throwaway tokens for Yor, Kurapika and one other bot'); process.exit(1); }
const fixture = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));

let fails = 0, n = 0;
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null;
async function t(name, fn) { if (ONLY && !ONLY.test(name)) return; n++; try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n').slice(0, 6).join(' ')); } }
const url = (p) => new URL(p, BASE);
const ORIGIN = U.origin;
const cid = () => randomBytes(12).toString('hex');
const json = async (r) => r.json().catch(() => ({}));
// fixed one-minute windows: wait for a fresh one before a step that needs room
const freshMinute = async () => { const left = 60000 - (Date.now() % 60000); await new Promise((ok) => setTimeout(ok, left + 300)); };
let pushes = 0;
const push = async (body, headers = {}) => { if (++pushes % 6 === 0) await freshMinute(); return fetch(url('/api/dashboard'), { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify({ ...body, generatedAt: Date.now() }) }); };

async function siteLogin() {
  const r = await fetch(url('/login'), { method: 'POST', body: new URLSearchParams({ password, next: '/' }), redirect: 'manual' });
  assert.equal(r.status, 303, 'login');
  return (r.headers.get('set-cookie') ?? '').split(';')[0];
}
let lastStep = 0;
function hotp(step) {
  const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, val = 0; const key = [];
  for (const c of totpSecret.toUpperCase().replace(/[^A-Z2-7]/g, '')) { val = (val << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { key.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', Buffer.from(key)).update(msg).digest(); const o = mac[19] & 15;
  return String((mac.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
async function login() {
  const site = await siteLogin();
  const body = { password };
  if (totpSecret) { let s = Math.floor(Date.now() / 30000); while (s <= lastStep) { await new Promise((ok) => setTimeout(ok, 1000)); s = Math.floor(Date.now() / 30000); } lastStep = s; body.code = hotp(s); }
  const r = await fetch(url('/dashboard/unlock'), { method: 'POST', headers: { cookie: site }, body: new URLSearchParams(body), redirect: 'manual' });
  assert.equal(r.status, 303, `unlock ${r.status}`);
  return { site, both: `${site}; ${r.headers.getSetCookie().find((c) => c.startsWith('vo_dash='))?.split(';')[0]}` };
}
const pagePost = (cookie, path, body, headers = {}) => fetch(url(path), { method: 'POST', headers: { cookie, origin: ORIGIN, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const bearerGet = (path, tok) => fetch(url(path), { headers: tok ? { authorization: `Bearer ${tok}` } : {} });
const dash = async (cookie) => json(await fetch(url('/api/dashboard'), { headers: { cookie } }));

// ---------- setup ----------
const seed = await push(fixture);
if (seed.status !== 200) { console.error('could not post the example fixture', seed.status); process.exit(1); }
const { site, both } = await login();
const card = (body, h) => pagePost(both, '/api/dashboard/card', body, h);
const P1 = 'prospect:mock-bike-repair', P2 = 'prospect:sample-street-bakery', J1 = 'project:example-river-florist-orders';

// ---------- the board ----------
await t('card writes need the session and the dashboard step-up (no token can write)', async () => {
  assert.equal((await fetch(url('/api/dashboard/card'), { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: '{}' })).status, 401);
  const r = await pagePost(site, '/api/dashboard/card', { key: P1, op: 'move', status: 'Recommended' });
  assert.equal(r.status, 401); assert.equal((await json(r)).error, 'step_up');
  assert.equal((await fetch(url('/api/dashboard/card'), { method: 'POST', headers: { authorization: `Bearer ${token}`, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ key: P1, op: 'move', status: 'Recommended' }) })).status, 401);
  assert.equal((await fetch(url('/api/dashboard/card/delete'), { method: 'POST', headers: { authorization: `Bearer ${bots[YOR]}`, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ key: P1, name: 'x' }) })).status, 401);
});
await t('card writes: Origin required and same-origin, JSON only, small bodies, valid input; GET is 405', async () => {
  const body = JSON.stringify({ key: P1, op: 'move', status: 'Recommended' });
  assert.equal((await fetch(url('/api/dashboard/card'), { method: 'POST', headers: { cookie: both, 'content-type': 'application/json' }, body })).status, 403, 'no Origin');
  assert.equal((await card(body, { origin: 'https://evil.example' })).status, 403, 'other origin');
  assert.equal((await card(body, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await card(JSON.stringify({ key: P1, op: 'edit', fields: { note: 'x'.repeat(3000) } }))).status, 413);
  assert.equal((await card('{not json')).status, 400);
  assert.equal((await card({ key: P1, op: 'move', status: 'Active' })).status, 400);
  assert.equal((await card({ key: 'comm:x', op: 'move', status: 'Sent' })).status, 400);
  assert.equal((await card({ key: P1, op: 'edit', fields: { status: 'New' } })).status, 400);
  assert.equal((await fetch(url('/api/dashboard/card'), { headers: { cookie: both } })).status, 405);
  assert.equal((await card({ key: 'prospect:not-in-the-sync', op: 'move', status: 'Recommended' })).status, 404);
});
let moveId = 0;
await t('move: saved with the file value as its base; a retry with the same client id returns the same op; a reuse is 409', async () => {
  const id = cid();
  const r = await card({ key: P1, op: 'move', status: 'Recommended', clientId: id });
  assert.equal(r.status, 200);
  const { op } = await json(r);
  moveId = op.id;
  assert.deepEqual([op.key, op.value.status, op.base.status, op.undoneAt], [P1, 'Recommended', 'In review', null]);
  const again = await json(await card({ key: P1, op: 'move', status: 'Recommended', clientId: id }));
  assert.equal(again.op.id, op.id); assert.equal(again.duplicate, true);
  assert.equal((await card({ key: P1, op: 'move', status: 'Contacted', clientId: id })).status, 409);
  const d = await dash(both);
  assert.ok(d.cards.some((c) => c.id === op.id), 'GET /api/dashboard lists the op');
});
await t('edit and undo; undo of an unknown id is 404; resolve with nothing to settle is 409', async () => {
  const e = await json(await card({ key: J1, op: 'edit', fields: { value: '1,500', client: 'River <b>Florist</b>' } }));
  assert.deepEqual([e.op.value.value, typeof e.op.value.client], [1500, 'string']);
  const u = await pagePost(both, `/api/dashboard/card/${e.op.id}/undo`, {});
  assert.equal(u.status, 200); assert.ok((await json(u)).op.undoneAt);
  assert.equal((await pagePost(both, '/api/dashboard/card/999999/undo', {})).status, 404);
  assert.equal((await pagePost(both, `/api/dashboard/card/${e.op.id}/undo`, {}, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await card({ key: P2, op: 'resolve', pick: 'mine' })).status, 409);
});
await t('a sync that changes a moved card makes a conflict; bots see it; "Use the brief" settles it', async () => {
  const changed = { ...fixture, prospects: fixture.prospects.map((p) => (p.id === 'mock-bike-repair' ? { ...p, status: 'Not a fit' } : p)) };
  assert.equal((await push(changed)).status, 200);
  const bc = await json(await bearerGet('/api/board-changes', bots[KURAPIKA]));
  assert.deepEqual(bc.conflicts.map((c) => c.key), [P1]);
  assert.deepEqual(bc.conflicts[0].fields[0], { field: 'status', mine: 'Recommended', file: 'Not a fit' });
  assert.ok(bc.ops.some((o) => o.id === moveId && o.fileBefore.status === 'In review'));
  const r = await card({ key: P1, op: 'resolve', pick: 'file' });
  assert.equal(r.status, 200);
  const bc2 = await json(await bearerGet('/api/board-changes', bots[YOR]));
  assert.equal(bc2.conflicts.length, 0);
  assert.equal((await push(fixture)).status, 200);
});
await t('permanent delete: the name must match; it removes the item\'s taps (Paid and Hours) and the totals drop; a retry is the same; then 404', async () => {
  const tap = (body) => pagePost(both, '/api/dashboard/tap', body);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(Date.now());
  assert.equal((await tap({ key: J1, kind: 'paid', amount: '400', date: today })).status, 200);
  const w = new Date(`${today}T00:00:00Z`); w.setUTCDate(w.getUTCDate() - ((w.getUTCDay() + 6) % 7));
  assert.equal((await tap({ key: J1, kind: 'hours', hours: '2', week: w.toISOString().slice(0, 10) })).status, 200);
  const before = await dash(both);
  assert.equal(before.taps.filter((x) => x.key === J1 && !x.undoneAt).length, 2);
  assert.equal((await pagePost(both, '/api/dashboard/card/delete', { key: J1, name: 'Not the name', clientId: cid() })).status, 409);
  assert.equal((await pagePost(both, '/api/dashboard/card/delete', { key: J1, name: 'Order form' }, { origin: 'https://evil.example' })).status, 403);
  const id = cid();
  const r = await pagePost(both, '/api/dashboard/card/delete', { key: J1, name: 'Order form', clientId: id });
  assert.equal(r.status, 200);
  const { deleted } = await json(r);
  assert.deepEqual([deleted.key, deleted.tapsRemoved], [J1, 2]);
  const again = await json(await pagePost(both, '/api/dashboard/card/delete', { key: J1, name: 'Order form', clientId: id }));
  assert.equal(again.duplicate, true);
  const after = await dash(both);
  assert.equal(after.taps.filter((x) => x.key === J1).length, 0, 'every tap on the item is gone');
  assert.ok(!after.snapshot.projects.some((p) => p.id === 'example-river-florist-orders'), 'the card is gone');
  assert.ok(after.deleted.some((d) => d.key === J1), 'still in the files, so listed as deleted here');
  assert.equal((await fetch(url(`/api/dashboard/item/${J1}`), { headers: { cookie: both } })).status, 404);
  assert.equal((await pagePost(both, '/api/dashboard/card/delete', { key: J1, name: 'Order form', clientId: cid() })).status, 404);
  assert.equal((await card({ key: J1, op: 'move', status: 'Active' })).status, 404);
  assert.equal((await tap({ key: J1, kind: 'sent' })).status, 404, 'no new taps on a deleted item');
  assert.equal((await push(fixture)).status, 200);
  assert.ok(!(await dash(both)).snapshot.projects.some((p) => p.id === 'example-river-florist-orders'), 'a later sync does not bring it back');
  const bc = await json(await bearerGet('/api/board-changes', token));
  assert.ok(bc.deleted.some((d) => d.key === J1), 'bots are told to remove it from the files');
});

// ---------- board-changes ----------
await t('board-changes: no token 401; another bot 403 NOT_BOARD_READER; Yor, Kurapika and the shared token 200; POST 405; no-store', async () => {
  await freshMinute();
  assert.equal((await bearerGet('/api/board-changes')).status, 401);
  assert.equal((await bearerGet('/api/board-changes', 'not-a-token')).status, 401);
  const o = await bearerGet('/api/board-changes', bots[OTHER]);
  assert.equal(o.status, 403); assert.equal((await json(o)).code, 'NOT_BOARD_READER');
  for (const tok of [bots[YOR], bots[KURAPIKA], token]) {
    const r = await bearerGet('/api/board-changes', tok);
    assert.equal(r.status, 200); assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  }
  assert.equal((await fetch(url('/api/board-changes'), { method: 'POST', headers: { authorization: `Bearer ${token}` } })).status, 405);
  assert.equal((await fetch(url('/api/board-changes'), { headers: { cookie: both } })).status, 401, 'a page session cannot read it');
});
await t('board-changes is rate limited (6 a minute, then 429 with Retry-After)', async () => {
  let last;
  for (let i = 0; i < 6; i++) last = await bearerGet('/api/board-changes', bots[YOR]);
  assert.equal(last.status, 429); assert.ok(Number(last.headers.get('retry-after')) > 0);
});

// ---------- speed beacon ----------
await t('vitals: a session is required (no step-up needed), same-origin JSON under 1 KB, numbers only; 405 for GET', async () => {
  const b = { page: 'office', load: 1200, lcp: 900, inp: 40, cls: 0.01, draws: 61, vw: 1280 };
  assert.equal((await fetch(url('/api/vitals'), { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(b) })).status, 401);
  assert.equal((await fetch(url('/api/vitals'), { method: 'POST', headers: { authorization: `Bearer ${token}`, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(b) })).status, 401, 'a token is not a session');
  assert.equal((await pagePost(site, '/api/vitals', b, { origin: '' })).status, 403);
  assert.equal((await pagePost(site, '/api/vitals', b, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await pagePost(site, '/api/vitals', b, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await pagePost(site, '/api/vitals', { ...b, pad: 'x'.repeat(1100) })).status, 413);
  assert.equal((await pagePost(site, '/api/vitals', { ...b, page: 'demo' })).status, 400);
  assert.equal((await pagePost(site, '/api/vitals', { page: 'office', load: '<script>' })).status, 400);
  assert.equal((await fetch(url('/api/vitals'), { headers: { cookie: site } })).status, 405);
  assert.equal((await pagePost(site, '/api/vitals', b)).status, 200);
  const d = await dash(both);
  assert.equal(d.vitals.office[0].draws, 61);
});
await t('vitals are rate limited (10 a minute)', async () => {
  await freshMinute();
  const b = { page: 'dashboard', load: 500 };
  let last;
  for (let i = 0; i < 11; i++) last = await pagePost(site, '/api/vitals', b);
  assert.equal(last.status, 429);
});
await t('/demo never reaches the beacon: the demo build has no /api/vitals and no web-vitals code', async () => {
  const dir = new URL('../dist/demo/assets/', import.meta.url);
  const js = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  assert.ok(js.length > 1000, 'demo build present');
  assert.ok(!js.includes('/api/vitals'), 'no beacon route in the demo');
  assert.ok(!/onINP|largest-contentful-paint/.test(js), 'no web-vitals in the demo');
  assert.equal((await fetch(url('/demo/'), { redirect: 'manual' })).status, 200);
});

// ---------- sync check, asks and the drop guard ----------
const counts = (s) => ({ prospects: s.prospects.length, communications: s.communications.length, projects: s.projects.length, scorecards: s.scorecards.length });
const check = (body, tok = token) => fetch(url('/api/dashboard/check'), { method: 'POST', headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
await t('sync check: the shared token only; hash and counts required; a new hash makes one "OK to sync?" ask; Marco answers in the page', async () => {
  await freshMinute();
  assert.equal((await check({ hash: 'a'.repeat(64), counts: counts(fixture) }, bots[YOR])).status, 401);
  assert.equal((await check({ hash: 'nope', counts: counts(fixture) })).status, 400);
  const r = await json(await check({ hash: 'b'.repeat(64), counts: { ...counts(fixture), prospects: 8 } }));
  assert.equal(r.changed, true); assert.ok(r.ask.id); assert.equal(r.ask.decision, null);
  const same = await json(await check({ hash: 'b'.repeat(64), counts: { ...counts(fixture), prospects: 8 } }));
  assert.equal(same.ask.id, r.ask.id, 'the same change is one ask');
  const d = await dash(both);
  assert.ok(d.sync.open.some((x) => x.id === r.ask.id && x.kind === 'ask'));
  assert.ok(d.sync.checkAt > 0);
  assert.equal((await pagePost(both, `/api/dashboard/sync/${r.ask.id}`, { decision: 'maybe' })).status, 400);
  assert.equal((await pagePost(site, `/api/dashboard/sync/${r.ask.id}`, { decision: 'ok' })).status, 401, 'step-up needed');
  assert.equal((await pagePost(both, `/api/dashboard/sync/${r.ask.id}`, { decision: 'ok' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await pagePost(both, '/api/dashboard/sync/999999', { decision: 'ok' })).status, 404);
  assert.equal((await json(await pagePost(both, `/api/dashboard/sync/${r.ask.id}`, { decision: 'ok' }))).item.decision, 'ok');
  assert.equal((await json(await check({ hash: 'b'.repeat(64), counts: { ...counts(fixture), prospects: 8 } }))).ask.decision, 'ok');
});
await t('the same data as the last post is "unchanged"', async () => {
  const r = await push(fixture);
  const { hash } = await json(r);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal((await json(await check({ hash, counts: counts(fixture) }))).changed, false);
});
await t('drop guard: a post that drops prospects 7 to 1 is 409 and lands in Needs you; a confirm header alone is not enough', async () => {
  await freshMinute(); pushes = 0;
  const small = { ...fixture, prospects: fixture.prospects.slice(0, 1) };
  const r = await push(small);
  assert.equal(r.status, 409);
  const b = await json(r);
  assert.equal(b.error, 'shrink_guard'); assert.deepEqual(b.trips, [{ kind: 'prospects', from: 7, to: 1 }]);
  assert.equal(b.confirm, 'prospects=1,communications=5,projects=3,scorecards=3');
  assert.equal((await push(small, { 'x-sync-confirm': b.confirm })).status, 409, 'no approval yet');
  const d = await dash(both);
  const trip = d.sync.open.find((x) => x.kind === 'trip');
  assert.ok(trip && trip.id === b.trip, 'the trip shows in Needs you');
  assert.equal(d.snapshot.prospects.length, 7, 'the old data stays');
  assert.equal((await pagePost(both, `/api/dashboard/sync/${trip.id}`, { decision: 'ok' })).status, 200);
  assert.equal((await push(small)).status, 409, 'approved, but the post must name the counts');
  assert.equal((await push(small, { 'x-sync-confirm': 'prospects=2,communications=5,projects=3,scorecards=3' })).status, 409, 'a different confirm');
  const ok = await push(small, { 'x-sync-confirm': b.confirm });
  assert.equal(ok.status, 200);
  const after = await dash(both);
  assert.equal(after.snapshot.prospects.length, 1);
  assert.equal(after.sync.open.length, 0, 'a post closes the open items');
  assert.equal((await push(fixture)).status, 200, 'growth passes');
});
await t('drop guard: going to 0 from 3 projects trips; 4 to 3 (25%) does not', async () => {
  await freshMinute(); pushes = 0;
  const r = await push({ ...fixture, projects: [] });
  assert.equal(r.status, 409);
  assert.deepEqual((await json(r)).trips.map((x) => x.kind), ['projects']);
  const four = { ...fixture, communications: fixture.communications.slice(0, 4) };
  assert.equal((await push(four)).status, 200, '5 to 4 is 20%');
  assert.equal((await push({ ...four, communications: four.communications.slice(0, 3) })).status, 200, '4 to 3 is exactly 25%');
  assert.equal((await push(fixture)).status, 200);
});

// ---------- card rate limit (spends the minute, so last) ----------
await t('card writes are rate limited first: the 31st in a minute is 429, before any validation', async () => {
  await freshMinute();
  let last;
  for (let i = 0; i < 30; i++) last = await card({ key: P2, op: 'edit', fields: { note: `n${i}` } });
  assert.equal(last.status, 200);
  const r = await card({ key: P2, op: 'edit', fields: { note: 'one more' } });
  assert.equal(r.status, 429); assert.ok(Number(r.headers.get('retry-after')) > 0);
});

console.log(`\n${n - fails}/${n} passed (board API, ${BASE})`);
if (fails) process.exit(1);
