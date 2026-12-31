import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { parseLaneFeed, cleanLaneHref, LANE_IDS } from '../src/lane-feed.ts';
import { ensureLaneSchema, readLaneFeed, upsertLane } from '../worker/lane-store.ts';
import { lanesFromFeed, feedState, laneStatus } from '../src/dashboard/live-ops.ts';

const now = Date.UTC(2026, 11, 30, 20, 0, 0);
const good = {
  id: 'lane1', status: 'working', task: 'Auditing five prospects',
  nextGate: 'Defendable five', checklist: 'Lane 1 slice',
  skills: ['serrano-prospect-research'], rules: ['Competitor audit'],
  receipt: { label: 'Audit pack', href: 'https://example.com/pack', at: now - 60000 },
  preview: { label: 'Demo', href: '/demo/' },
};
const ok = parseLaneFeed(good, now);
assert.equal(ok.ok, true, JSON.stringify(ok));
assert.equal(ok.value.receipt.at, now - 60000);

// Rejections: bad lane, bad status, missing task/gate/checklist, oversize,
// unsafe links, future receipt, oversize lists.
for (const [name, body] of [
  ['bad lane', { ...good, id: 'lane9' }],
  ['bad status', { ...good, status: 'busy' }],
  ['no task', { ...good, task: '  ' }],
  ['long task', { ...good, task: 'x'.repeat(161) }],
  ['no gate', { ...good, nextGate: '' }],
  ['js link', { ...good, preview: { label: 'x', href: 'javascript:alert(1)' } }],
  ['http link', { ...good, preview: { label: 'x', href: 'http://example.com' } }],
  ['cred link', { ...good, preview: { label: 'x', href: 'https://user:pass@example.com' } }],
  ['future receipt', { ...good, receipt: { label: 'x', at: now + 3600000 } }],
  ['many skills', { ...good, skills: Array(9).fill('s') }],
]) assert.equal(parseLaneFeed(body, now).ok, false, name);
assert.equal(cleanLaneHref('//evil.example.com'), null);
assert.equal(cleanLaneHref('/dashboard#today'), '/dashboard#today');
// Client-sent updatedAt is ignored by the schema (server stamps it).
assert.equal('updatedAt' in parseLaneFeed({ ...good, updatedAt: now + 99999999 }, now).value, false);

// Storage: one row per lane, canonical order, server timestamp wins.
const db = new DatabaseSync(':memory:');
const q = (sql, ...params) => db.prepare(sql).all(...params);
ensureLaneSchema(q);
const e1 = upsertLane(q, ok.value, now);
assert.equal(e1.updatedAt, now);
upsertLane(q, { ...ok.value, id: 'iggy', task: 'Reviewing receipts' }, now + 1000);
upsertLane(q, { ...ok.value, task: 'Second report' }, now + 2000);
const feed = readLaneFeed(q);
assert.deepEqual(feed.map((e) => e.id), ['iggy', 'lane1'], 'canonical order, iggy first');
assert.equal(feed[1].task, 'Second report', 'upsert replaces');
assert.equal(feed[1].updatedAt, now + 2000);

// Wall mapping: unreported lanes are honest no-feed, reported keep fields.
const lanes = lanesFromFeed(feed);
assert.equal(lanes.length, 8);
assert.equal(lanes[0].task, 'Reviewing receipts');
assert.equal(lanes[2].task, 'No lane feed yet');
assert.equal(lanes[2].updatedAt, null);
assert.equal(laneStatus(lanes[2], now), 'none');
assert.equal(feedState(lanes, false, now + 3000).state, 'live');
assert.equal(feedState(lanes, false, now + 3 * 3600000).state, 'stale', 'old feed never reads live');
assert.deepEqual([...LANE_IDS], ['iggy', 'lane1', 'lane2', 'lane3', 'lane4', 'lane5', 'lane6', 'lane7']);
console.log('lane-feed ok');
