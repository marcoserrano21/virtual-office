// Phase 1.1 behavior tests: what the office shows when usage and cron run, when the first
// poll fails and then recovers, when an error is replaced, when a time is malformed, and
// what a bot that never pushed says. Calls the real functions; no source-text matching.
// Run: node scripts/test-status-edge-cases.mjs
import assert from 'node:assert/strict';
import { classify, waitingQueue, ageLabel, agoLabel, validTs } from '../src/freshness.ts';
import { etMidnight, etHour, etOffsetAt, formatET } from '../src/time.ts';
import {
  FETCH_START, onFetch, feedKnown, feedWords, pillView, cardText, summaryLine, needsOf,
  filterOfKind, filterCounts, relTime, ageOf,
} from '../src/status-view.ts';
import { feedOf, feedHealth } from '../worker/feed.ts';

let fails = 0, n = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 10, 2, 20, 0, 0); // Mon 2 Nov 2026, 3:00 pm ET
const at = (ago) => NOW - ago;
const DAY0 = etMidnight(NOW);
const kind = (s, now = NOW) => classify(s, now, etMidnight(now)).kind;

// ---------- usage and cron never make a bot or the feed fresh ----------
t('a usage push and a heartbeat after an old bot push: feed stays quiet, lastPush unchanged', () => {
  const bots = [{ updatedAt: at(5 * HOUR) }, { updatedAt: null }];
  const before = feedOf({ bots, watchingSince: at(DAY), lastUsagePush: null, lastHeartbeat: null }, NOW);
  const after = feedOf({ bots, watchingSince: at(DAY), lastUsagePush: at(10 * 1000), lastHeartbeat: at(5 * 1000) }, NOW);
  assert.equal(after.lastPush, before.lastPush);
  assert.equal(after.healthy, false);
  assert.equal(after.silentForMs, before.silentForMs);
  assert.equal(after.lastUsagePush, at(10 * 1000)); // kept, under its own name
  assert.equal(after.lastHeartbeat, at(5 * 1000));
  const p = pillView(after, { feed: 'ok', lastOkAt: NOW, lastFailAt: null }, NOW);
  assert.equal(p.cls, 'quiet');
  assert.doesNotMatch(p.msg, /Live/);
});
t('only usage and heartbeat, no bot ever pushed: "nothing heard yet", not live', () => {
  const f = feedOf({ bots: [{ updatedAt: null }], watchingSince: null, lastUsagePush: at(MIN), lastHeartbeat: at(MIN) }, NOW);
  assert.equal(f.lastPush, null);
  assert.equal(f.healthy, false);
  const p = pillView(f, { feed: 'ok', lastOkAt: NOW, lastFailAt: null }, NOW);
  assert.equal(p.cls, 'quiet');
  assert.match(p.msg, /^Feed quiet, nothing heard yet\. Last fetched /);
});
t('a real bot push is what turns the feed live, and the pill also says when it fetched', () => {
  const f = feedOf({ bots: [{ updatedAt: at(3 * MIN) }], watchingSince: at(DAY), lastUsagePush: null, lastHeartbeat: null }, NOW);
  assert.equal(f.healthy, true);
  const p = pillView(f, { feed: 'ok', lastOkAt: at(10 * 1000), lastFailAt: null }, NOW);
  assert.equal(p.cls, 'live');
  assert.equal(p.msg, `Live, last update 3m ago. Last fetched ${formatET(at(10 * 1000), false)}.`);
});
t('a fresh fetch does not make an old bot fresh: the bot card goes by its own push time', () => {
  const row = { state: 'working', updatedAt: at(3 * HOUR) };
  assert.equal(kind(row), 'stale');
  const ok = onFetch(FETCH_START, true, NOW); // fetched this second
  assert.equal(ok.lastOkAt, NOW);
  assert.match(cardText({ feed: ok.feed, demo: false, updatedAt: row.updatedAt, line: '', now: NOW }).updated, /^Last update 3 hr ago, /);
});

// ---------- failed first poll, then recovery ----------
t('first poll fails: error, nothing known, no "last known state" anywhere', () => {
  const s = onFetch(FETCH_START, false, NOW);
  assert.deepEqual(s, { feed: 'error', lastOkAt: null, lastFailAt: NOW });
  assert.equal(feedKnown(s.feed, false), false);
  assert.equal(feedWords(s.feed, false), 'Not loaded yet');
  const p = pillView(null, s, NOW);
  assert.equal(p.cls, 'off');
  assert.equal(p.msg, "Can't reach the feed. Nothing has loaded yet. Retrying.");
  assert.doesNotMatch(p.msg, /last known/i);
  assert.equal(summaryLine(10, [], s.feed, false, s.lastOkAt), "10 bots · Can't reach the office feed. Nothing has loaded yet. Retrying.");
  assert.deepEqual(cardText({ feed: s.feed, demo: false, updatedAt: null, line: '', now: NOW }),
    { updated: "Can't reach the office feed. Nothing has loaded yet.", note: 'Not loaded yet.' });
  assert.equal(filterCounts(['idle'], feedKnown(s.feed, false)), null); // no "0 idle" either
});
t('before any answer: unknown, says it is checking', () => {
  assert.equal(FETCH_START.feed, 'unknown');
  assert.equal(feedKnown('unknown', false), false);
  assert.equal(pillView(null, FETCH_START, NOW).msg, 'Checking the feed…');
  assert.equal(pillView(null, FETCH_START, NOW).cls, 'unknown');
  assert.equal(cardText({ feed: 'unknown', demo: false, updatedAt: at(MIN), line: 'x', now: NOW }).note, 'Loading.');
});
t('two failures in a row still have nothing to show', () => {
  const s = onFetch(onFetch(FETCH_START, false, at(MIN)), false, NOW);
  assert.equal(s.feed, 'error');
  assert.equal(s.lastOkAt, null);
});
t('recovery: ok with its fetch time, then a later failure shows the last known state and when', () => {
  const failed = onFetch(FETCH_START, false, at(2 * MIN));
  const ok = onFetch(failed, true, at(MIN));
  assert.equal(ok.feed, 'ok');
  assert.equal(ok.lastOkAt, at(MIN));
  assert.equal(feedKnown(ok.feed, false), true);
  const live = feedOf({ bots: [{ updatedAt: at(2 * MIN) }], watchingSince: at(DAY), lastUsagePush: null, lastHeartbeat: null }, NOW);
  assert.match(pillView(live, ok, NOW).msg, /^Live, last update 2m ago\. Last fetched /);
  const lost = onFetch(ok, false, NOW);
  assert.deepEqual(lost, { feed: 'stale', lastOkAt: at(MIN), lastFailAt: NOW });
  assert.equal(feedKnown(lost.feed, false), true); // the last known state stays on screen
  assert.equal(pillView(live, lost, NOW).msg, `Can't reach the feed. Showing last known state from ${formatET(at(MIN), false)}.`);
  assert.match(summaryLine(2, ['working', 'none'], lost.feed, false, lost.lastOkAt), /^2 bots · Can't reach the office feed\. Last known state from .* · 1 working · 1 no update yet$/);
  const back = onFetch(lost, true, NOW + MIN);
  assert.equal(back.feed, 'ok');
  assert.equal(back.lastOkAt, NOW + MIN);
});

// ---------- an error is replaced by a newer status ----------
t('an error stays until a newer push, then the newer status wins everywhere', () => {
  const err = { botId: 'b1', state: 'error', updatedAt: at(3 * HOUR), since: at(3 * HOUR) };
  assert.equal(kind(err), 'error');
  assert.deepEqual(needsOf([err], NOW, true).errors.map((e) => e.botId), ['b1']);
  // the error does not fade on its own, even after the stale and waiting lines
  assert.equal(kind({ ...err, updatedAt: at(30 * HOUR), since: at(30 * HOUR) }), 'error');
  const working = { botId: 'b1', state: 'working', updatedAt: at(MIN), since: at(MIN) };
  assert.equal(kind(working), 'working');
  const nd = needsOf([working], NOW, true);
  assert.deepEqual(nd.errors, []);
  assert.equal(nd.label, '');
  const done = { botId: 'b1', state: 'done', updatedAt: at(MIN), since: at(MIN) };
  assert.equal(kind(done), 'done');
  assert.equal(summaryLine(1, [kind(done)], 'ok', false), '1 bots · 1 just finished');
});

// ---------- malformed timestamps ----------
const BAD = [NaN, Infinity, -Infinity, -5, 0, '1793660400000', '', undefined, {}, [], true, 1e20];
t('validTs takes only real epoch ms', () => {
  for (const v of BAD) assert.equal(validTs(v), false, String(v));
  for (const v of [1, NOW, at(DAY)]) assert.equal(validTs(v), true, String(v));
});
t('a malformed updatedAt is unknown for every state, never working or fresh', () => {
  for (const v of BAD) {
    for (const state of ['working', 'waiting', 'blocked', 'error', 'done', 'idle']) {
      const f = classify({ state, updatedAt: v }, NOW, DAY0);
      assert.equal(f.kind, 'unknown', `${state} ${String(v)}`);
      assert.equal(f.ageMs, null);
      assert.equal(f.level, 0);
    }
  }
  assert.equal(filterOfKind('unknown'), 'none');
  assert.equal(classify({ state: 'idle', updatedAt: null }, NOW, DAY0).kind, 'none'); // null: never pushed
});
t('a malformed since falls back to updatedAt', () => {
  for (const v of [NaN, 'x', -1, Infinity]) {
    const f = classify({ state: 'waiting', updatedAt: at(5 * HOUR), since: v }, NOW, DAY0);
    assert.equal(f.kind, 'waiting', String(v));
    assert.equal(f.ageMs, 5 * HOUR);
  }
});
t('a malformed now or day start never gives a fresh answer', () => {
  assert.equal(classify({ state: 'working', updatedAt: at(MIN) }, NaN, DAY0).kind, 'unknown');
  assert.equal(classify({ state: 'done', updatedAt: at(MIN) }, NOW, NaN).kind, 'unknown');
});
t('malformed rows are left out of the waiting queue and the stuck list', () => {
  const rows = BAD.flatMap((v, i) => [
    { botId: `w${i}`, state: 'waiting', updatedAt: v, since: v },
    { botId: `e${i}`, state: 'error', updatedAt: v, since: v },
  ]);
  assert.deepEqual(waitingQueue(rows, NOW), []);
  assert.deepEqual(needsOf(rows, NOW, true), { errors: [], queue: [], label: '' });
  const good = [...rows, { botId: 'ok', state: 'waiting', updatedAt: at(HOUR), since: 'nope' }];
  assert.deepEqual(waitingQueue(good, NOW).map((q) => [q.botId, q.since]), [['ok', at(HOUR)]]);
});
t('a malformed time never becomes lastPush or a live feed', () => {
  for (const v of BAD) {
    const h = feedHealth([{ updatedAt: v }], at(DAY), NOW);
    assert.equal(h.lastPush, null, String(v));
    assert.equal(h.healthy, false, String(v));
  }
  assert.equal(feedHealth([{ updatedAt: 1e20 }, { updatedAt: at(MIN) }], at(DAY), NOW).lastPush, at(MIN));
  const p = pillView({ lastPush: NaN, healthy: true, watchingSince: 'x' }, { feed: 'ok', lastOkAt: NOW, lastFailAt: null }, NOW);
  assert.equal(p.cls, 'quiet');
  assert.match(p.msg, /^Feed quiet, nothing heard yet/);
});
t('time helpers do not throw on bad input', () => {
  for (const v of [NaN, Infinity, -Infinity, 'x', null, 1e20, {}]) {
    assert.doesNotThrow(() => etMidnight(v), String(v));
    assert.ok(Number.isNaN(etMidnight(v)), String(v));
    assert.ok(Number.isNaN(etHour(v)), String(v));
    assert.ok(Number.isNaN(etOffsetAt(v)), String(v));
    assert.equal(formatET(v), 'time unknown');
  }
  assert.equal(etMidnight(NOW), DAY0); // a real time still works
});
t('labels for malformed times say unknown, not an age', () => {
  for (const v of [NaN, Infinity, -5, '123']) {
    assert.equal(ageLabel(v), '', String(v));
    assert.equal(agoLabel(v), '', String(v));
    assert.equal(relTime(v, NOW), 'time unknown', String(v));
    assert.equal(ageOf(NOW, v), 0, String(v));
    assert.deepEqual(cardText({ feed: 'ok', demo: false, updatedAt: v, line: 'Real line', now: NOW }), { updated: 'Last update time unknown', note: 'Real line' });
  }
  assert.equal(summaryLine(2, [kind({ state: 'working', updatedAt: NaN }), 'working'], 'ok', false), '2 bots · 1 working · 1 update time unknown');
});

// ---------- a bot that never pushed ----------
t('card for a bot that never pushed: says so, no invented activity', () => {
  for (const feed of ['ok', 'stale']) {
    const c = cardText({ feed, demo: false, updatedAt: null, line: '', now: NOW });
    assert.deepEqual(c, { updated: 'This bot has never sent a status', note: 'No update yet.' }, feed);
  }
  assert.equal(kind({ state: 'idle', updatedAt: null }), 'none');
  assert.equal(relTime(null, NOW), 'No update yet');
  assert.equal(summaryLine(1, ['none'], 'ok', false), '1 bots · 1 no update yet');
});
// ---------- 1.7.0: scenery card wording ----------
t('scenery card says "No operational status (scenery)"; active bots keep the never-pushed wording', () => {
  for (const feed of ['ok', 'stale']) {
    assert.deepEqual(cardText({ feed, demo: false, updatedAt: null, line: '', now: NOW, scenery: true }), { updated: 'No operational status (scenery)', note: 'No operational status.' }, feed);
    assert.deepEqual(cardText({ feed, demo: false, updatedAt: null, line: '', now: NOW, scenery: false }), { updated: 'This bot has never sent a status', note: 'No update yet.' }, feed);
  }
  // A stray archived row can't make a scenery card look live.
  assert.equal(cardText({ feed: 'ok', demo: false, updatedAt: NOW - 1000, line: 'Old line', now: NOW, scenery: true }).updated, 'No operational status (scenery)');
  // Feed failures still win, so the card never hides a broken feed.
  assert.equal(cardText({ feed: 'error', demo: false, updatedAt: null, line: '', now: NOW, scenery: true }).updated, "Can't reach the office feed. Nothing has loaded yet.");
});
t('an idle bot with no line says "No note.", never a break or a place', () => {
  const c = cardText({ feed: 'ok', demo: false, updatedAt: at(HOUR), line: '', now: NOW });
  assert.equal(c.note, 'No note.');
  assert.doesNotMatch(c.note + c.updated, /break|lounge|cafe|library|heading out/i);
  assert.equal(cardText({ feed: 'ok', demo: false, updatedAt: at(HOUR), line: 'Reviewing the PR', now: NOW }).note, 'Reviewing the PR');
});

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
