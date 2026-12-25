// Phase 1 unit tests: freshness thresholds (with an injected clock), the waiting queue,
// rate limits, the blocked state and blockedOn, the marco push rule and Clip Bot's chain,
// midnight ET across DST, and the worker's since and Live badge rules.
// Run: node scripts/test-freshness.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  classify, waitingQueue, urgencyCompare, ageLabel, agoLabel, waitingLevel,
  STALE_WORKING_MS, DEMOTE_WORKING_MS, WAITING_FLAG_MS, WAITING_RED_MS, NO_RECENT_MS,
} from '../src/freshness.ts';
import { take, statusRules, usageRules, LIMITS, WINDOW_MS, BOT_COUNT } from '../worker/rate-limit.ts';
import { TEAM, ROSTER, LEAD_IDS, BOT_STATES, byKey } from '../src/team.ts';
import { parseWith, formatWith, withStateError, canHandOff, chainOf } from '../src/with.ts';
import { etMidnight, etOffsetAt } from '../src/time.ts';
import { nextSince, rowSince, feedHealth, feedOf } from '../worker/feed.ts';

let fails = 0, n = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
// A fixed clock: Mon 2 Nov 2026, 3:00 pm ET (20:00 UTC). Midnight ET comes from the real
// etMidnight (05:00 UTC that day, checked below), so the tests run the same code as the app.
const NOW = Date.UTC(2026, 10, 2, 20, 0, 0);
const MIDNIGHT = etMidnight(NOW);
const at = (ago) => NOW - ago;
const k = (s) => classify(s, NOW, MIDNIGHT).kind;
const id = (key) => byKey(key).botId;

// ---- thresholds ----
t('the thresholds are the Phase 1 numbers', () => {
  assert.equal(STALE_WORKING_MS, 2 * HOUR);
  assert.equal(DEMOTE_WORKING_MS, 24 * HOUR);
  assert.equal(WAITING_FLAG_MS, 4 * HOUR);
  assert.equal(WAITING_RED_MS, 24 * HOUR);
  assert.equal(NO_RECENT_MS, 7 * DAY);
});
t('never pushed is "none", not idle', () => {
  assert.equal(k({ state: 'idle', updatedAt: null }), 'none');
  assert.equal(k({ state: 'working', updatedAt: null }), 'none');
});
t('working goes stale after 2h, not before', () => {
  assert.equal(k({ state: 'working', updatedAt: at(10 * MIN + 1) }), 'working');
  assert.equal(k({ state: 'working', updatedAt: at(2 * HOUR) }), 'working');
  assert.equal(k({ state: 'working', updatedAt: at(2 * HOUR + 1) }), 'stale');
});
t('a keepalive resets stale, since stays at the start of the task', () => {
  const f = classify({ state: 'working', updatedAt: at(5 * MIN), since: at(5 * HOUR) }, NOW, MIDNIGHT);
  assert.equal(f.kind, 'working');
});
t('waiting is flagged past 4h and red past 24h, by time in state', () => {
  const lvl = (ago) => classify({ state: 'waiting', updatedAt: at(MIN), since: at(ago) }, NOW, MIDNIGHT).level;
  assert.equal(lvl(4 * HOUR - 1), 0);
  assert.equal(lvl(4 * HOUR), 0); // exactly 4h is not flagged yet, same as the 2h and 7 day rules
  assert.equal(lvl(4 * HOUR + 1), 1);
  assert.equal(lvl(24 * HOUR), 1);
  assert.equal(lvl(24 * HOUR + 1), 2);
  assert.equal(waitingLevel(0), 0);
});
t('exactly 24h waiting with since set: level comes from since, not the last push', () => {
  const f = classify({ state: 'waiting', updatedAt: at(10 * MIN), since: at(24 * HOUR) }, NOW, MIDNIGHT);
  assert.equal(f.kind, 'waiting');
  assert.equal(f.ageMs, 24 * HOUR);
  assert.equal(f.level, 1);
  assert.equal(classify({ state: 'waiting', updatedAt: at(10 * MIN), since: at(24 * HOUR + 1) }, NOW, MIDNIGHT).level, 2);
  // without since it falls back to updatedAt
  assert.equal(classify({ state: 'waiting', updatedAt: at(24 * HOUR + 1), since: null }, NOW, MIDNIGHT).level, 2);
});
t('future timestamps (clock skew) count as 0 age, never negative', () => {
  const f = classify({ state: 'waiting', updatedAt: NOW + 5 * MIN, since: NOW + 5 * MIN }, NOW, MIDNIGHT);
  assert.equal(f.ageMs, 0);
  assert.equal(f.level, 0);
  assert.equal(k({ state: 'working', updatedAt: NOW + HOUR }), 'working');
  assert.equal(classify({ state: 'error', updatedAt: NOW + MIN }, NOW, MIDNIGHT).ageMs, 0);
  assert.equal(classify({ state: 'done', updatedAt: NOW + MIN }, NOW, MIDNIGHT).kind, 'done');
  const q = waitingQueue([{ botId: 'a', state: 'waiting', updatedAt: NOW + MIN }], NOW);
  assert.equal(q[0].ageMs, 0);
  assert.equal(ageLabel(0), 'just now');
});
t('error never fades to "no recent update", waiting does after 7 days (Marco, Nov 2)', () => {
  assert.equal(k({ state: 'waiting', updatedAt: at(9 * DAY) }), 'quiet');
  assert.equal(k({ state: 'error', updatedAt: at(9 * DAY) }), 'error');
});
t('error stays error however old', () => {
  const f = classify({ state: 'error', updatedAt: at(3 * DAY) }, NOW, MIDNIGHT);
  assert.equal(f.kind, 'error');
  assert.equal(f.ageMs, 3 * DAY);
});
t('done is "just finished" only since midnight ET', () => {
  assert.equal(k({ state: 'done', updatedAt: at(14 * HOUR) }), 'done'); // 1:00 am ET today
  assert.equal(k({ state: 'done', updatedAt: MIDNIGHT }), 'done');
  assert.equal(k({ state: 'done', updatedAt: MIDNIGHT - 1 }), 'history'); // 11:59 pm ET yesterday
});
t('done across midnight: done today at 11:59 pm turns to history at 12:00 am ET', () => {
  const s = { state: 'done', updatedAt: MIDNIGHT - MIN, since: MIDNIGHT - MIN }; // 11:59 pm Nov 1 ET
  const before = MIDNIGHT - 1, after = MIDNIGHT + MIN;
  assert.equal(classify(s, before, etMidnight(before)).kind, 'done');
  assert.equal(classify(s, after, etMidnight(after)).kind, 'history');
  // the day starts again for a done sent after midnight
  assert.equal(classify({ state: 'done', updatedAt: after, since: after }, after + HOUR, etMidnight(after + HOUR)).kind, 'done');
});

// ---- midnight ET and DST ----
t('etMidnight on a normal day (Mon 2 Nov 2026, EST) is 05:00 UTC', () => {
  assert.equal(MIDNIGHT, Date.UTC(2026, 10, 2, 5, 0, 0));
  assert.equal(etMidnight(Date.UTC(2026, 10, 3, 4, 59, 59)), MIDNIGHT); // 11:59:59 pm ET
  assert.equal(etMidnight(Date.UTC(2026, 10, 3, 5, 0, 0)), Date.UTC(2026, 10, 3, 5, 0, 0));
  assert.equal(etMidnight(Date.UTC(2026, 6, 15, 16)), Date.UTC(2026, 6, 15, 4)); // a July day, EDT
});
t('etMidnight on fall back (Sun 1 Nov 2026) is 12:00 am EDT, 04:00 UTC, all day', () => {
  const mid = Date.UTC(2026, 10, 1, 4, 0, 0);
  for (const at of [Date.UTC(2026, 10, 1, 4, 0, 0), Date.UTC(2026, 10, 1, 5, 30), Date.UTC(2026, 10, 1, 6, 30), Date.UTC(2026, 10, 1, 17), Date.UTC(2026, 10, 2, 4, 59, 59)]) {
    assert.equal(etMidnight(at), mid, new Date(at).toISOString());
  }
  assert.equal(etOffsetAt(Date.UTC(2026, 10, 1, 17)), -5 * HOUR); // the afternoon is EST already
});
t('etMidnight on spring forward (Sun 8 Mar 2026) is 12:00 am EST, 05:00 UTC, all day', () => {
  const mid = Date.UTC(2026, 2, 8, 5, 0, 0);
  for (const at of [mid, Date.UTC(2026, 2, 8, 6, 59), Date.UTC(2026, 2, 8, 7, 0), Date.UTC(2026, 2, 8, 16), Date.UTC(2026, 2, 9, 3, 59, 59)]) {
    assert.equal(etMidnight(at), mid, new Date(at).toISOString());
  }
  assert.equal(etMidnight(Date.UTC(2026, 2, 9, 4, 0, 0)), Date.UTC(2026, 2, 9, 4, 0, 0)); // Monday, EDT
  assert.equal(etOffsetAt(Date.UTC(2026, 2, 8, 16)), -4 * HOUR);
});
t('a done from 12:30 am on fall-back Sunday counts as today all day', () => {
  const d = Date.UTC(2026, 10, 1, 4, 30); // 12:30 am EDT
  const at5pm = Date.UTC(2026, 10, 1, 22);
  assert.equal(classify({ state: 'done', updatedAt: d, since: d }, at5pm, etMidnight(at5pm)).kind, 'done');
});
t('a done from 11:30 pm the night before spring forward is not today', () => {
  const d = Date.UTC(2026, 2, 8, 4, 30); // 11:30 pm EST Sat 7 Mar
  const noon = Date.UTC(2026, 2, 8, 16);
  assert.equal(classify({ state: 'done', updatedAt: d, since: d }, noon, etMidnight(noon)).kind, 'history');
});
t('working demotes past 24h from stale to quiet (No update) with last-seen age', () => {
  assert.equal(k({ state: 'working', updatedAt: at(24 * HOUR) }), 'stale');
  const demoted = classify({ state: 'working', updatedAt: at(24 * HOUR + 1) }, NOW, MIDNIGHT);
  assert.equal(demoted.kind, 'quiet');
  assert.equal(demoted.ageMs, 24 * HOUR + 1);
  assert.equal(agoLabel(demoted.ageMs), '24 hr ago');
});
t('no recent update after 7 days for waiting, done, idle and blocked (working demotes at 24h)', () => {
  for (const state of ['working', 'waiting', 'done', 'idle', 'blocked']) {
    assert.equal(k({ state, updatedAt: at(7 * DAY) }), state === 'working' ? 'quiet' : state === 'done' ? 'history' : state, state + ' at 7d');
    assert.equal(k({ state, updatedAt: at(7 * DAY + 1) }), 'quiet', state + ' past 7d');
  }
});
t('error is still exempt from the 7 day rule', () => {
  assert.equal(k({ state: 'error', updatedAt: at(30 * DAY) }), 'error');
});
t('a waiting bot quiet past 7 days leaves the waiting queue, at exactly 7 days it stays', () => {
  const q = waitingQueue([
    { botId: 'old', state: 'waiting', updatedAt: at(7 * DAY + 1) },
    { botId: 'edge', state: 'waiting', updatedAt: at(7 * DAY) },
    { botId: 'kept', state: 'waiting', updatedAt: at(HOUR), since: at(9 * DAY) }, // keepalive within 7d, started 9d ago
  ], NOW);
  assert.deepEqual(q.map((x) => x.botId), ['kept', 'edge']);
  assert.equal(k({ state: 'waiting', updatedAt: at(HOUR), since: at(9 * DAY) }), 'waiting');
});
t('a done re-sent today after a done yesterday keeps yesterday as its start (Marco, Nov 2)', () => {
  const noon = Date.UTC(2026, 10, 2, 17); // 12 pm EST
  const y = Date.UTC(2026, 10, 1, 22); // yesterday 5 pm EST
  assert.equal(classify({ state: 'done', updatedAt: noon - MIN, since: y }, noon, etMidnight(noon)).kind, 'history');
});
t('blocked is its own kind', () => assert.equal(k({ state: 'blocked', updatedAt: at(MIN) }), 'blocked'));
t('age labels floor and read plainly', () => {
  assert.equal(ageLabel(30 * 1000), 'just now');
  assert.equal(ageLabel(12 * MIN + 59000), '12 min');
  assert.equal(ageLabel(4 * HOUR - 1), '3 hr');
  assert.equal(ageLabel(26 * HOUR), '26 hr');
  assert.equal(ageLabel(3 * DAY), '3 days');
  assert.equal(agoLabel(5 * MIN), '5 min ago');
  assert.equal(agoLabel(10), 'just now');
  assert.equal(ageLabel(null), '');
});
t('waiting queue is oldest first, with levels', () => {
  const q = waitingQueue([
    { botId: 'b', state: 'waiting', updatedAt: at(MIN), since: at(5 * HOUR) },
    { botId: 'a', state: 'waiting', updatedAt: at(26 * HOUR) },
    { botId: 'c', state: 'working', updatedAt: at(MIN) },
    { botId: 'd', state: 'waiting', updatedAt: at(10 * MIN) },
    { botId: 'e', state: 'waiting', updatedAt: null },
  ], NOW);
  assert.deepEqual(q.map((x) => x.botId), ['a', 'b', 'd']);
  assert.deepEqual(q.map((x) => x.level), [2, 1, 0]);
});
t('urgency: error on top, then waiting oldest first, then blocked, quiet and none last', () => {
  const rows = [
    ['idle', { state: 'idle', updatedAt: at(HOUR) }],
    ['none', { state: 'idle', updatedAt: null }],
    ['w-new', { state: 'waiting', updatedAt: at(MIN) }],
    ['err', { state: 'error', updatedAt: at(2 * DAY) }],
    ['w-old', { state: 'waiting', updatedAt: at(5 * HOUR) }],
    ['blk', { state: 'blocked', updatedAt: at(MIN) }],
    ['quiet', { state: 'idle', updatedAt: at(8 * DAY) }],
    ['work', { state: 'working', updatedAt: at(MIN) }],
  ].map(([name, s]) => ({ name, f: classify(s, NOW, MIDNIGHT), since: s.since ?? s.updatedAt ?? 0 }));
  rows.sort(urgencyCompare);
  assert.deepEqual(rows.map((r) => r.name), ['err', 'w-old', 'w-new', 'blk', 'work', 'idle', 'quiet', 'none']);
});
t('urgency ties: several errors newest first, same second by botId', () => {
  const e = (botId, ago) => ({ botId, f: classify({ state: 'error', updatedAt: at(ago) }, NOW, MIDNIGHT), since: at(ago) });
  const rows = [e('c', HOUR), e('b', 5 * MIN), e('a', HOUR), e('d', 3 * DAY)];
  rows.sort(urgencyCompare);
  assert.deepEqual(rows.map((r) => r.botId), ['b', 'a', 'c', 'd']);
});
t('urgency ties: waiting oldest first, same second by botId, in the list and the queue', () => {
  const w = (botId, ago) => ({ botId, state: 'waiting', updatedAt: at(MIN), since: at(ago) });
  const bots = [w('z', 5 * HOUR), w('m', 5 * HOUR), w('a', HOUR), w('q', 30 * HOUR)];
  const rows = bots.map((b) => ({ botId: b.botId, f: classify(b, NOW, MIDNIGHT), since: b.since }));
  rows.sort(urgencyCompare);
  assert.deepEqual(rows.map((r) => r.botId), ['q', 'm', 'z', 'a']);
  assert.deepEqual(waitingQueue(bots, NOW).map((x) => x.botId), ['q', 'm', 'z', 'a']);
  assert.deepEqual(waitingQueue(bots.slice().reverse(), NOW).map((x) => x.botId), ['q', 'm', 'z', 'a']);
});

// ---- worker: since and the Live badge (worker/feed.ts) ----
t('since: same state keeps the start, a new state resets it to now', () => {
  const prev = { state: 'waiting', since_: at(5 * HOUR), updated_at: at(MIN) };
  assert.equal(nextSince(prev, 'waiting', NOW), at(5 * HOUR));
  assert.equal(nextSince(prev, 'working', NOW), NOW);
  assert.equal(nextSince({ ...prev, state: 'blocked' }, 'waiting', NOW), NOW);
  assert.equal(nextSince(undefined, 'waiting', NOW), NOW);
});
t('since: rows from before since_ existed fall back to updated_at', () => {
  const old = { state: 'waiting', since_: null, updated_at: at(3 * HOUR) };
  assert.equal(nextSince(old, 'waiting', NOW), at(3 * HOUR));
  assert.equal(nextSince(old, 'done', NOW), NOW);
  assert.equal(rowSince(old), at(3 * HOUR));
  assert.equal(rowSince({ since_: at(9 * HOUR), updated_at: at(MIN) }), at(9 * HOUR));
});
t('Live badge: healthy up to and including 2h since the last bot push', () => {
  const h = (ago) => feedHealth([{ updatedAt: at(ago) }, { updatedAt: null }], at(DAY), NOW);
  assert.equal(h(2 * HOUR - 1).healthy, true);
  assert.equal(h(2 * HOUR).healthy, true); // agrees with the stale rule: exactly 2h is not stale
  assert.equal(h(2 * HOUR + 1).healthy, false);
  assert.equal(h(2 * HOUR).silentForMs, 2 * HOUR);
  assert.equal(h(2 * HOUR).lastPush, at(2 * HOUR));
});
t('Live badge: newest bot push wins; no push means quiet, silence counted from watchingSince', () => {
  const f = feedHealth([{ updatedAt: at(5 * HOUR) }, { updatedAt: at(10 * MIN) }, { updatedAt: null }], at(DAY), NOW);
  assert.equal(f.lastPush, at(10 * MIN));
  assert.equal(f.healthy, true);
  const none = feedHealth([{ updatedAt: null }, { updatedAt: null }], at(30 * MIN), NOW);
  assert.equal(none.lastPush, null);
  assert.equal(none.healthy, false); // a brand new office is quiet, not live
  assert.equal(none.silentForMs, 30 * MIN);
  assert.equal(feedHealth([], NOW + MIN, NOW).silentForMs, 0); // never negative
});
t('Live badge: a fresh usage reading and heartbeat do not make an old bot push live', () => {
  // Phase 1.1: behavior, not source text. Usage and heartbeat are real inputs here.
  const f = feedOf({ bots: [{ updatedAt: at(5 * HOUR) }, { updatedAt: null }], watchingSince: at(DAY), lastUsagePush: at(MIN), lastHeartbeat: at(MIN) }, NOW);
  assert.equal(f.lastPush, at(5 * HOUR));
  assert.equal(f.healthy, false);
  assert.equal(f.silentForMs, 5 * HOUR);
  assert.equal(f.lastUsagePush, at(MIN));
  assert.equal(f.lastHeartbeat, at(MIN));
});

// ---- rate limits ----
function memCounter() {
  const m = new Map();
  return { m, get: (key, w) => m.get(key + '@' + w) ?? 0, bump: (key, w) => m.set(key + '@' + w, (m.get(key + '@' + w) ?? 0) + 1) };
}
t('the limits are 30/min per bot and 10/min usage, with no office-wide cap', () => {
  assert.equal(LIMITS.statusPerBot, 30);
  assert.equal(BOT_COUNT, TEAM.filter((m) => !m.lead && !m.scenery).length);
  assert.equal(BOT_COUNT, 12); // Iggy joined the active roster in 3.5.1
  assert.equal('statusAll' in LIMITS, false);
  assert.deepEqual(statusRules('x').map((r) => r.key), ['status:x']);
  assert.equal(LIMITS.usage, 10);
  assert.equal(WINDOW_MS, 60000);
});
t('a bot gets 30 in a minute, the 31st is refused with Retry-After', () => {
  const c = memCounter();
  const t0 = Date.UTC(2026, 10, 2, 20, 0, 0);
  for (let i = 0; i < 30; i++) assert.equal(take(c, statusRules('x'), t0 + i).ok, true);
  const r = take(c, statusRules('x'), t0 + 15000);
  assert.equal(r.ok, false);
  assert.equal(r.key, 'status:x');
  assert.equal(r.retryAfterS, 45);
  // another bot is not affected
  assert.equal(take(c, statusRules('y'), t0 + 15000).ok, true);
});
t('a refused hit does not count, and the next window starts fresh', () => {
  const c = memCounter();
  const t0 = Date.UTC(2026, 10, 2, 20, 0, 0);
  for (let i = 0; i < 35; i++) take(c, statusRules('x'), t0);
  assert.equal(c.get('status:x', t0), 30);
  assert.equal(take(c, statusRules('x'), t0 + WINDOW_MS).ok, true);
});
t('no office-wide key is counted, even with 40 made-up bot keys at their full 30', () => {
  const c = memCounter();
  const t0 = Date.UTC(2026, 10, 2, 20, 0, 0);
  for (let i = 0; i < 40 * 30; i++) assert.equal(take(c, statusRules('bot' + (i % 40)), t0).ok, true);
  assert.equal(c.get('status:*', t0), 0);
  assert.equal(take(c, statusRules('fresh-bot'), t0).ok, true);
});
t('9 active bots at their full 30 in one minute: a quiet bot still gets in, a noisy one is cut at 31', () => {
  const c = memCounter();
  const t0 = Date.UTC(2026, 10, 2, 20, 0, 0);
  const bots = TEAM.filter((x) => !x.lead && !x.scenery);
  const busy = bots.filter((m) => m.key !== 'lelouch').slice(0, 9);
  assert.equal(busy.length, 9);
  for (const m of busy) for (let i = 0; i < 30; i++) assert.equal(take(c, statusRules(m.botId), t0 + i).ok, true, m.key + ' #' + (i + 1));
  const quiet = take(c, statusRules(id('lelouch')), t0 + 100);
  assert.equal(quiet.ok, true); // the Lelouch 429 Chrome saw on the old flat 300
  const noisy = busy[0].botId;
  const r = take(c, statusRules(noisy), t0 + 200);
  assert.equal(r.ok, false);
  assert.equal(r.key, 'status:' + noisy);
  assert.ok(r.retryAfterS >= 1);
});
t('every bot on the roster can use its full 30 in the same minute (no Lelouch 429)', () => {
  const c = memCounter();
  const t0 = Date.UTC(2026, 10, 2, 20, 0, 0);
  for (const m of TEAM.filter((x) => !x.lead && !x.scenery)) {
    for (let i = 0; i < 30; i++) assert.equal(take(c, statusRules(m.botId), t0 + i).ok, true, m.key + ' #' + (i + 1));
  }
  assert.equal(take(c, statusRules(id('lelouch')), t0).ok, false); // its 31st is its own limit
  assert.equal(take(c, statusRules(id('lelouch')), t0).key, 'status:' + id('lelouch'));
});
t('usage is capped at 10 a minute', () => {
  const c = memCounter();
  const t0 = Date.UTC(2026, 10, 2, 20, 0, 0);
  for (let i = 0; i < 10; i++) assert.equal(take(c, usageRules, t0).ok, true);
  assert.equal(take(c, usageRules, t0).ok, false);
});

// ---- blocked and blockedOn ----
t('blocked is a real state', () => assert.ok(BOT_STATES.includes('blocked')));
t('blockedOn parses to mode blocked and round-trips', () => {
  const r = parseWith(`blockedOn:${id('gojo')}`, id('levi'), ROSTER);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.value, { mode: 'blocked', ids: [id('gojo')] });
  assert.equal(formatWith(r.value), `blockedOn:${id('gojo')}`);
  assert.deepEqual(parseWith(formatWith(r.value), id('levi'), ROSTER).value, r.value);
});
t('blockedOn names exactly one known bot, never self, never Marco', () => {
  assert.equal(parseWith(`blockedOn:${id('gojo')},${id('frieren')}`, id('levi'), ROSTER).ok, false);
  assert.equal(parseWith('blockedOn:not-a-bot', id('levi'), ROSTER).ok, false);
  assert.equal(parseWith(`blockedOn:${id('levi')}`, id('levi'), ROSTER).ok, false);
  const m = parseWith(`blockedOn:${id('marco')}`, id('levi'), ROSTER);
  assert.equal(m.ok, false);
  assert.match(m.error, /waiting/);
});
t('blockedOn only goes with state blocked, and blocked needs blockedOn', () => {
  const w = { mode: 'blocked', ids: [id('gojo')] };
  assert.equal(withStateError('blocked', w), null);
  assert.match(withStateError('blocked', null), /state blocked needs with "blockedOn:<botId>"/);
  assert.match(withStateError('blocked', { mode: 'meeting', ids: [id('gojo')] }), /needs/);
  assert.match(withStateError('working', w), /blockedOn only goes with state blocked/);
  assert.equal(withStateError('working', { mode: 'meeting', ids: [id('gojo')] }), null);
});
t('status.sh and status.mjs accept blocked and blockedOn', () => {
  const sh = readFileSync(new URL('./status.sh', import.meta.url), 'utf8');
  assert.match(sh, /working\|waiting\|blocked\|error\|done\|idle\) ;;/);
  assert.match(sh, /blockedOn/);
  assert.match(sh, /state blocked needs a 4th argument blockedOn/);
  const mjs = readFileSync(new URL('./status.mjs', import.meta.url), 'utf8');
  assert.match(mjs, /'blocked'/);
  assert.match(mjs, /state blocked needs blockedOn/);
});

// ---- marco is not a bot ----
t('old marco rows stay stored but are filtered out of status reads, the history feed and today', () => {
  const src = readFileSync(new URL('../worker/office-state.ts', import.meta.url), 'utf8');
  assert.match(src, /const ACTIVE_IDS = \[\.\.\.ACTIVE_BOT_IDS\]/);
  const hist = src.match(/SELECT bot_id, state, from_state, line, at FROM history[^`]*`/)[0];
  assert.match(hist, /\$\{OPERATIONAL\}/);
  const today = src.match(/SELECT bot_id, state FROM history WHERE at >= \?[^`]*`/)[0];
  assert.match(today, /\$\{OPERATIONAL\}/);
  assert.doesNotMatch(src, /DELETE FROM (status|history) WHERE bot_id/); // nothing purged
  assert.match(src, /ACTIVE_TEAM\.map/); // status rows: bots only
  assert.match(src, /FROM status WHERE \$\{OPERATIONAL\}/); // old marco status row skipped, so never in lastPush
});
t('since_ is added after a PRAGMA table_info check and backfilled from the start of the current run in history', () => {
  const src = readFileSync(new URL('../worker/office-state.ts', import.meta.url), 'utf8');
  assert.match(src, /PRAGMA table_info/);
  assert.doesNotMatch(src, /catch \{ \/\* column already there \*\/ \}/);
  const up = src.match(/UPDATE status SET since_ = COALESCE\(\([\s\S]*?\), updated_at\)\s*WHERE since_ IS NULL/);
  assert.ok(up, 'since_ backfill from history, falling back to updated_at');
  assert.match(up[0], /h\.state = status\.state/);
  assert.match(up[0], /NOT EXISTS \(SELECT 1 FROM history h2 WHERE h2\.bot_id = h\.bot_id AND h2\.id > h\.id\)/); // newest row only
  assert.match(up[0], /h\.at <= status\.updated_at/);
  // history only logs a change of state, so a keepalive can never be the row picked
  assert.match(src, /if \(!prev \|\| prev\.state !== state\) \{\s*this\.sql\.exec\(`INSERT INTO history/);
});
t('marco is the only lead, and the worker refuses his pushes with 403', () => {
  assert.deepEqual([...LEAD_IDS], [id('marco')]);
  const src = readFileSync(new URL('../worker/index.ts', import.meta.url), 'utf8');
  assert.match(src, /LEAD_IDS\.has\(/);
  assert.match(src, /403/);
  assert.match(src, /Only bots push a status/);
});

// ---- Clip Bot ----
t('Clip Bot reports to Gojo without a redundant dotted line, desk in Design', () => {
  const c = byKey('clipbot');
  assert.equal(c.botId, 'd950075f-4c90-4536-9dca-b4f8f7652817');
  assert.equal(c.reportsTo, 'gojo');
  assert.equal(c.dottedTo, undefined);
  assert.equal(c.desk, 'Design');
  assert.equal(TEAM.filter((m) => m.dottedTo).length, 0);
});
t('Clip Bot can hand off to Gojo, and its chain goes through Gojo', () => {
  const chain = chainOf(c(), ROSTER);
  assert.equal(chain[0], id('gojo'));
  assert.equal(canHandOff(c(), id('gojo'), ROSTER), true);
  const r = parseWith(`handoff:${id('gojo')}`, c(), ROSTER);
  assert.equal(r.ok, true, r.error);
  // The superseded Will relationship is archival, not in the active chain.
  assert.ok(!chain.includes(id('will')));
  function c() { return id('clipbot'); }
});
t('Izuku sits in Operations now', () => assert.equal(byKey('izuku').desk, 'Operations'));
t('Yuta drafts profiles, Marco owns the roster', () => {
  const y = byKey('yuta');
  assert.match(y.role, /Marco, who owns the roster/);
  assert.ok(y.responsibilities.some((r) => /Marco owns the roster, Killua maintains it/.test(r)));
});

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
