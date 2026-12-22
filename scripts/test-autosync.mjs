import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  BACKOFF_MS, LEADER_TTL_MS, POLL_MS, STALE_MS, claimLeadership, clearQuotaCircuit, conflictAction,
  freshLabel, freshState, isQuotaBody, isQuotaErrorText, nextDelay, openQuotaCircuit,
  parseLeaderLease, parseStaleCache, quotaRetryAt, releaseLeadership,
  quotaRetryFromBody, readQuotaCircuit, readStaleCache, revisionOf, writeStaleCache,
} from '../src/autosync.ts';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ', name); };

t('poll 60s inside 90s stale budget', () => {
  assert.equal(POLL_MS, 60000);
  assert.ok(POLL_MS < STALE_MS);
  assert.equal(nextDelay(0), 60000);
  assert.equal(nextDelay(false), 60000);
});
t('backoff schedule 1m/2m/5m/10m/15m cap, never faster than normal', () => {
  assert.deepEqual([...BACKOFF_MS], [60000, 120000, 300000, 600000, 900000]);
  assert.equal(nextDelay(1), 60000);
  assert.equal(nextDelay(2), 120000);
  assert.equal(nextDelay(3), 300000);
  assert.equal(nextDelay(4), 600000);
  assert.equal(nextDelay(5), 900000);
  assert.equal(nextDelay(99), 900000);
  assert.equal(nextDelay(true), 60000);
  for (let i = 1; i <= 10; i++) assert.ok(nextDelay(i) >= POLL_MS);
});
t('jitter adds at most 20% and clamps', () => {
  assert.equal(nextDelay(2, 0), 120000);
  assert.equal(nextDelay(2, 1), 144000);
  assert.equal(nextDelay(2, 5), 144000);
  assert.equal(nextDelay(2, -1), 120000);
  assert.ok(nextDelay(3, 0.5) > 300000 && nextDelay(3, 0.5) <= 360000);
});
t('leader lease: one leader, no stealing, expiry takeover, release', () => {
  const m = new Map();
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const now = 5_000_000;
  assert.equal(claimLeadership(store, 'k', 'tab-a', now), true);
  assert.equal(claimLeadership(store, 'k', 'tab-b', now + 1000), false);
  assert.equal(claimLeadership(store, 'k', 'tab-a', now + 30000), true); // renew
  assert.equal(parseLeaderLease(m.get('k')).until, now + 30000 + LEADER_TTL_MS);
  assert.equal(claimLeadership(store, 'k', 'tab-b', now + 30000 + LEADER_TTL_MS + 1), true); // expired takeover
  releaseLeadership(store, 'k', 'tab-a'); // not owner: no-op
  assert.equal(parseLeaderLease(m.get('k')).id, 'tab-b');
  releaseLeadership(store, 'k', 'tab-b');
  assert.equal(m.has('k'), false);
  assert.equal(claimLeadership(null, 'k', 'tab-a', now), true); // no storage: never block polling
});
t('fresh states live/stale/offline/update-ready/paused', () => {
  assert.equal(freshState({ lastCheckedAt: 1000, now: 31000, online: true }), 'live');
  assert.equal(freshState({ lastCheckedAt: 1000, now: 92000, online: true }), 'stale');
  assert.equal(freshState({ lastCheckedAt: 1000, now: 2000, online: false }), 'offline');
  assert.equal(freshState({ lastCheckedAt: 1000, now: 2000, online: true, pendingUpdate: true }), 'update-ready');
  assert.equal(freshState({ lastCheckedAt: 1000, now: 2000, online: true, pausedUntil: 999999 }), 'paused');
  assert.match(freshLabel({ lastCheckedAt: 0, now: 5000, online: true }), /Live · checked 5s ago/);
  assert.match(freshLabel({ lastCheckedAt: 0, now: 5000, online: true, pausedUntil: 999999 }), /Live feed paused/);
});
t('quota error detection (read + written, body shapes)', () => {
  assert.ok(isQuotaErrorText('Error: Exceeded allowed rows read in Durable Objects free tier.'));
  assert.ok(isQuotaErrorText('Exceeded allowed rows written in Durable Objects free tier'));
  assert.ok(!isQuotaErrorText('something else broke'));
  assert.ok(!isQuotaErrorText(null));
  assert.ok(isQuotaBody({ error: 'quota_exceeded', retryAt: 123 }));
  assert.ok(isQuotaBody({ detail: 'Exceeded allowed rows read in Durable Objects free tier.' }));
  assert.ok(!isQuotaBody({ error: 'server_error' }));
  assert.ok(!isQuotaBody(null));
});
t('quota retry is next midnight UTC; body retryAt honored when sane', () => {
  const now = Date.UTC(2026, 11, 22, 1, 57);
  assert.equal(quotaRetryAt(now), Date.UTC(2026, 11, 23));
  assert.equal(quotaRetryAt(Date.UTC(2026, 11, 22, 0, 0, 1)), Date.UTC(2026, 11, 23));
  assert.equal(quotaRetryFromBody({ retryAt: now + 3600000 }, now), now + 3600000);
  assert.equal(quotaRetryFromBody({ retryAt: now - 5 }, now), Date.UTC(2026, 11, 23));
  assert.equal(quotaRetryFromBody({}, now), Date.UTC(2026, 11, 23));
});
t('quota circuit storage round-trip, expiry self-clears', () => {
  const m = new Map();
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const now = 1_000_000;
  assert.equal(readQuotaCircuit(store, now), null);
  openQuotaCircuit(store, now + 60000);
  assert.equal(readQuotaCircuit(store, now), now + 60000);
  assert.equal(readQuotaCircuit(store, now + 60001), null);
  assert.equal(m.size, 0);
  openQuotaCircuit(store, now + 60000);
  clearQuotaCircuit(store);
  assert.equal(readQuotaCircuit(store, now), null);
  assert.equal(readQuotaCircuit(null, now), null);
});
t('stale cache parse: fresh ok, old/malformed/future ignored', () => {
  const now = 10_000_000;
  const raw = JSON.stringify({ savedAt: now - 1000, data: { revision: 'r1' } });
  assert.deepEqual(parseStaleCache(raw, now), { savedAt: now - 1000, data: { revision: 'r1' } });
  assert.equal(parseStaleCache(JSON.stringify({ savedAt: now - 25 * 3600000, data: {} }), now), null);
  assert.equal(parseStaleCache(JSON.stringify({ savedAt: now + 1000, data: {} }), now), null);
  assert.equal(parseStaleCache('not json', now), null);
  assert.equal(parseStaleCache(JSON.stringify({ savedAt: now, data: null }), now), null);
  const m = new Map();
  const store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  writeStaleCache(store, 'k', { a: 1 }, now);
  assert.deepEqual(readStaleCache(store, 'k', now + 5000), { savedAt: now, data: { a: 1 } });
});
t('conflict: same revision noop, editing defers, else apply', () => {
  assert.equal(conflictAction('r1', 'r1', false), 'noop-same-revision');
  assert.equal(conflictAction('r1', 'r2', true), 'defer-editing');
  assert.equal(conflictAction('r1', 'r2', false), 'apply');
});
t('revision stable across volatile fields, changes on edit/approval', () => {
  const a = { now: 1, revision: 'x', bots: [{ lastSeen: '1m' }], approvals: [{ id: 1, status: 'draft' }] };
  const b = { now: 999, revision: 'y', bots: [{ lastSeen: '2m' }], approvals: [{ id: 1, status: 'draft' }] };
  assert.equal(revisionOf(a), revisionOf(b));
  assert.notEqual(revisionOf(a), revisionOf({ ...b, approvals: [{ id: 1, status: 'approved' }] }));
});
t('manifest is valid JSON with install fields', () => {
  const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(manifest.name, 'Virtual Office · Serrano Signal');
  assert.equal(manifest.start_url, '/dashboard');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
});
t('manifest route is public and typed; quota circuit short-circuits API', () => {
  const worker = readFileSync(new URL('../worker/index.ts', import.meta.url), 'utf8');
  const manifestAt = worker.indexOf("path === '/manifest.webmanifest'");
  const secretsAt = worker.indexOf('Fail closed if secrets are missing');
  assert.ok(manifestAt > -1 && manifestAt < secretsAt, 'manifest must be served before auth/secret checks');
  assert.match(worker, /application\/manifest\+json/);
  assert.match(worker, /error: 'quota_exceeded'/);
  assert.match(worker, /path !== '\/api\/health' && Date\.now\(\) < quotaUntil/);
  const officeState = readFileSync(new URL('../worker/office-state.ts', import.meta.url), 'utf8');
  assert.match(officeState, /isQuotaErrorText\(this\.metaError\)/);
});
console.log(`autosync: ${n} ok`);
