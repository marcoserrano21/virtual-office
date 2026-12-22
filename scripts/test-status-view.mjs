// Phase 1 unit tests for the HUD's pure helpers (src/status-view.ts): filter chips and
// counts, the summary line, the "Needs you" list and the server clock offset. No DOM.
// Run: node scripts/test-status-view.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify } from '../src/freshness.ts';
import { etMidnight } from '../src/time.ts';
import {
  FILTERS, filterOfKind, filterCounts, summaryLine, needsOf, feedKnown,
  skewOf, setServerClock, officeNow, clockSkew, ageOf, withoutLeads,
} from '../src/status-view.ts';
import { LEAD_IDS } from '../src/team.ts';

let fails = 0, n = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 10, 2, 20, 0, 0); // Mon 2 Nov 2026, 3:00 pm ET
const at = (ago) => NOW - ago;
const kind = (s) => classify(s, NOW, etMidnight(NOW)).kind;

// One bot of every kind, by its raw state.
const OFFICE = [
  { botId: 'work', state: 'working', updatedAt: at(10 * MIN) },
  { botId: 'stale', state: 'working', updatedAt: at(3 * HOUR) },
  { botId: 'wait', state: 'waiting', updatedAt: at(MIN), since: at(5 * HOUR) },
  { botId: 'blk', state: 'blocked', updatedAt: at(MIN) },
  { botId: 'err', state: 'error', updatedAt: at(2 * HOUR) },
  { botId: 'done', state: 'done', updatedAt: at(HOUR) },
  { botId: 'hist', state: 'done', updatedAt: at(DAY) },
  { botId: 'idle', state: 'idle', updatedAt: at(HOUR) },
  { botId: 'quiet', state: 'working', updatedAt: at(8 * DAY) },
  { botId: 'none', state: 'idle', updatedAt: null },
];
const kinds = OFFICE.map(kind);

// ---- filters ----
t('chips go by what the status means, not the raw state', () => {
  assert.deepEqual(kinds, ['working', 'stale', 'waiting', 'blocked', 'error', 'done', 'history', 'idle', 'quiet', 'none']);
  assert.deepEqual(kinds.map(filterOfKind), ['working', 'working', 'waiting', 'blocked', 'error', 'idle', 'idle', 'idle', 'none', 'none']);
});
t('a working bot stale past 24h demotes out of Working into No update in chips and summary', () => {
  const demotedKind = kind({ state: 'working', updatedAt: at(25 * HOUR) });
  assert.equal(demotedKind, 'quiet');
  assert.equal(filterOfKind(demotedKind), 'none');
  const freshKind = kind({ state: 'working', updatedAt: at(10 * MIN) });
  const staleKind = kind({ state: 'working', updatedAt: at(3 * HOUR) });
  const list = [freshKind, staleKind, demotedKind];
  assert.deepEqual(filterCounts(list, true), { working: 2, waiting: 0, blocked: 0, error: 0, idle: 0, none: 1 });
  assert.equal(summaryLine(3, list, 'ok', false), '3 bots · 2 working · 1 no recent update');
});
t('a working bot quiet for 7+ days is under No update, not Working', () => {
  assert.equal(filterOfKind(kind({ state: 'working', updatedAt: at(8 * DAY) })), 'none');
  assert.equal(filterOfKind(kind({ state: 'blocked', updatedAt: at(8 * DAY) })), 'none');
});
t('counts add up per chip, with a separate No update count', () => {
  assert.deepEqual(filterCounts(kinds, true), { working: 2, waiting: 1, blocked: 1, error: 1, idle: 3, none: 2 });
  assert.equal(Object.values(filterCounts(kinds, true)).reduce((a, b) => a + b, 0), OFFICE.length);
  assert.deepEqual(filterCounts([], true), { working: 0, waiting: 0, blocked: 0, error: 0, idle: 0, none: 0 });
});
t('no counts at all when nothing has loaded (error) or is still loading (unknown)', () => {
  assert.equal(filterCounts(kinds, feedKnown('error', false)), null);
  assert.equal(filterCounts(kinds, feedKnown('unknown', false)), null);
  assert.notEqual(filterCounts(kinds, feedKnown('unknown', true)), null); // the demo always knows
  assert.notEqual(filterCounts(kinds, feedKnown('ok', false)), null);
  assert.notEqual(filterCounts(kinds, feedKnown('stale', false)), null); // last known state
});
t('index.html has one chip per filter, No update included', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const chips = [...html.matchAll(/class="fchip" data-filter="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(chips.slice().sort(), FILTERS.slice().sort());
  assert.match(html, /data-filter="none"[^>]*>.*No update/);
});

// ---- summary line ----
t('summary counts by meaning, error and waiting first, quiet and never apart', () => {
  assert.equal(summaryLine(10, kinds, 'ok', false),
    '10 bots · 1 stuck · 1 waiting on you · 1 blocked · 2 working · 1 just finished · 2 idle · 1 no recent update · 1 no update yet');
  assert.equal(summaryLine(3, ['idle', 'idle', 'history'], 'ok', false), '3 bots · 3 idle');
});
t('summary says when nothing loaded or it is still loading, never "idle"', () => {
  assert.equal(summaryLine(10, kinds, 'error', false), "10 bots · Can't reach the office feed. Nothing has loaded yet. Retrying.");
  assert.equal(summaryLine(10, kinds, 'unknown', false), '10 bots · Connecting to the office feed…');
  assert.match(summaryLine(10, kinds, 'unknown', true), /stuck/);
});

// ---- needs you ----
t('needs: errors newest first, then waiting oldest first, with ages', () => {
  const rows = [
    { botId: 'w1', state: 'waiting', updatedAt: at(MIN), since: at(2 * HOUR) },
    { botId: 'e1', state: 'error', updatedAt: at(3 * HOUR) },
    { botId: 'w2', state: 'waiting', updatedAt: at(MIN), since: at(26 * HOUR) },
    { botId: 'e2', state: 'error', updatedAt: at(10 * MIN), since: at(10 * MIN) },
    { botId: 'x', state: 'working', updatedAt: at(MIN) },
  ];
  const nd = needsOf(rows, NOW, true);
  assert.deepEqual(nd.errors.map((e) => e.botId), ['e2', 'e1']);
  assert.deepEqual(nd.errors.map((e) => e.ageMs), [10 * MIN, 3 * HOUR]);
  assert.deepEqual(nd.queue.map((q) => q.botId), ['w2', 'w1']);
  assert.deepEqual(nd.queue.map((q) => q.level), [2, 0]);
  assert.equal(nd.label, 'Needs you:');
});
t('needs: ties go by botId, in any input order', () => {
  const rows = [
    { botId: 'c', state: 'error', updatedAt: at(HOUR) },
    { botId: 'a', state: 'error', updatedAt: at(HOUR) },
    { botId: 'z', state: 'waiting', updatedAt: at(HOUR) },
    { botId: 'b', state: 'waiting', updatedAt: at(HOUR) },
  ];
  for (const r of [rows, rows.slice().reverse()]) {
    const nd = needsOf(r, NOW, true);
    assert.deepEqual(nd.errors.map((e) => e.botId), ['a', 'c']);
    assert.deepEqual(nd.queue.map((q) => q.botId), ['b', 'z']);
  }
});
t('needs: labels for only waiting, only errors, and nobody', () => {
  const w = [{ botId: 'a', state: 'waiting', updatedAt: at(HOUR) }, { botId: 'b', state: 'waiting', updatedAt: at(2 * HOUR) }];
  assert.equal(needsOf(w, NOW, true).label, 'Waiting on you (2), oldest first:');
  assert.equal(needsOf([{ botId: 'a', state: 'error', updatedAt: at(HOUR) }], NOW, true).label, 'Stuck:');
  assert.equal(needsOf([{ botId: 'a', state: 'working', updatedAt: at(HOUR) }], NOW, true).label, '');
  // a bot that never pushed is not stuck, even if its row says error
  assert.equal(needsOf([{ botId: 'a', state: 'error', updatedAt: null }], NOW, true).label, '');
});
t('needs: empty when the feed never loaded', () => {
  const nd = needsOf([{ botId: 'a', state: 'error', updatedAt: at(HOUR) }], NOW, false);
  assert.deepEqual(nd, { errors: [], queue: [], label: '' });
});
t('needs: a future timestamp is 0 age, not negative', () => {
  const nd = needsOf([{ botId: 'a', state: 'error', updatedAt: NOW + 5 * MIN }, { botId: 'b', state: 'waiting', updatedAt: NOW + MIN }], NOW, true);
  assert.equal(nd.errors[0].ageMs, 0);
  assert.equal(nd.queue[0].ageMs, 0);
});

// ---- clock ----
t('skew is server now minus browser now, 0 when the server sent nothing usable', () => {
  assert.equal(skewOf(NOW, NOW - 3 * MIN), 3 * MIN); // browser 3 min slow
  assert.equal(skewOf(NOW, NOW + 90 * 1000), -90 * 1000); // browser 90 s fast
  assert.equal(skewOf(undefined, NOW), 0);
  assert.equal(skewOf(NaN, NOW), 0);
  assert.equal(skewOf('123', NOW), 0);
});
t('officeNow applies the last skew to the browser clock', () => {
  setServerClock(NOW, NOW - 3 * MIN);
  assert.equal(clockSkew(), 3 * MIN);
  assert.equal(officeNow(NOW - 3 * MIN), NOW);
  assert.equal(officeNow(NOW), NOW + 3 * MIN);
  // a browser 10 min fast would see a 5 min old push as 15 min old; with the skew it is 5
  setServerClock(NOW, NOW + 10 * MIN);
  assert.equal(ageOf(officeNow(NOW + 10 * MIN), at(5 * MIN)), 5 * MIN);
  setServerClock(undefined);
  assert.equal(clockSkew(), 0);
});
t('ageOf clamps a timestamp in the future to 0', () => {
  assert.equal(ageOf(NOW, NOW + MIN), 0);
  assert.equal(ageOf(NOW, at(MIN)), MIN);
});
t('the browser code reads ages from officeNow, not Date.now', () => {
  for (const f of ['../src/ui.ts', '../src/ui/hud.ts']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /Date\.now\(\)/, f);
  }
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(main, /setServerClock\(s\.now\)/);
});
t('no "a teammate" placeholder for blocked bots', () => {
  const ui = readFileSync(new URL('../src/ui.ts', import.meta.url), 'utf8');
  const hud = readFileSync(new URL('../src/ui/hud.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /[Bb]locked on \$\{[^}]*'a teammate'/);
  assert.doesNotMatch(ui, /blockedOnName\(a\) \?\? 'a teammate'/);
  assert.doesNotMatch(hud, /blocked on a teammate/);
});

t('an old marco row never reaches the bots, history or today lists, and nothing else is lost', () => {
  const snap = {
    now: NOW,
    bots: [{ botId: 'marco', state: 'waiting', updatedAt: at(MIN), since: at(MIN) }, { botId: 'wait', state: 'waiting', updatedAt: at(MIN), since: at(5 * HOUR) }],
    history: [{ botId: 'marco', state: 'done', at: at(MIN) }, { botId: 'done', state: 'done', at: at(HOUR) }],
    today: { since: etMidnight(NOW), done: ['marco', 'done'], waiting: ['marco', 'wait'], error: ['marco'] },
    feed: { lastPush: at(MIN) },
  };
  const out = withoutLeads(snap, LEAD_IDS);
  assert.deepEqual(out.bots.map((b) => b.botId), ['wait']);
  assert.deepEqual(out.history.map((h) => h.botId), ['done']);
  assert.deepEqual(out.today, { since: etMidnight(NOW), done: ['done'], waiting: ['wait'], error: [] });
  assert.equal(out.now, NOW);
  assert.equal(snap.bots.length, 2); // the input is not changed
  const q = needsOf(out.bots, NOW, true);
  assert.deepEqual(q.queue.map((x) => x.botId), ['wait']);
  assert.deepEqual(filterCounts(out.bots.map((b) => kind(b)), true).waiting, 1);
});
t('main.ts runs every snapshot through withoutLeads', () => {
  const src = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(src, /withoutLeads\(DEMO \? .*(?:fetchState|takeFirstState)\(\), NON_OPERATIONAL_IDS\)/);
  // 1.8.0: the first poll reuses boot.ts's early request, then falls back to fetchState
  assert.match(src, /return p \?\? fetchState\(\);/);
  const boot = readFileSync(new URL('../src/boot.ts', import.meta.url), 'utf8');
  assert.match(boot, /else if \(leader\) window\.__voFirstState = fetchState\(\)/, 'boot starts the first request early only for the leader tab, unless the quota circuit is open');
  assert.match(boot, /claimLeadership/, 'boot claims office poll leadership before prefetching');
  assert.match(boot, /readQuotaCircuit/, 'boot respects the quota circuit');
  assert.doesNotMatch(boot, /getElementById\('summary'\)/, '2.3 (spec 1.12): no summary line');
  assert.match(boot, /void import\('\.\/main'\)/, 'boot lazy-loads the scene');
});
console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
