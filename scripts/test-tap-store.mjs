import { readFileSync } from 'node:fs';
// 2.1 (Levi): the tap log's SQL, run against node:sqlite with the same statements the Durable
// Object runs (worker/tap-store.ts). More than 2,000 taps: the list is capped, the totals are not.
// Also: the additive schema (an old tap_log gains title and client_id, rows kept), client ids.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ensureTapSchema, readListed, readOlder, insertTap, byClientId, undoTapRow, deleteTapRow, sameTap, TAP_COLUMNS } from '../worker/tap-store.ts';
import { applyTaps, TAPS_READ_MAX, weekOf, etDay, addDays } from '../src/dashboard-taps.ts';
import { parseIngest } from '../src/dashboard-model.ts';

let n = 0, fails = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }
const open = () => { const db = new DatabaseSync(':memory:'); return { db, q: (s, ...a) => db.prepare(s).all(...a) }; };

t('the schema is additive: an old tap_log keeps its rows and gains title and client_id; running it twice is fine', () => {
  const { q } = open();
  q(`CREATE TABLE tap_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_key TEXT NOT NULL, kind TEXT NOT NULL, value TEXT, at INTEGER NOT NULL, undone_at INTEGER)`);
  q(`INSERT INTO tap_log (item_key, kind, value, at) VALUES ('comm:a', 'sent', NULL, 1)`);
  ensureTapSchema(q);
  ensureTapSchema(q);
  const cols = q(`PRAGMA table_info(tap_log)`).map((c) => c.name);
  assert.deepEqual(cols, ['id', 'item_key', 'kind', 'value', 'at', 'undone_at', 'title', 'client_id']);
  const [old] = readListed(q);
  assert.deepEqual([old.key, old.kind, old.title], ['comm:a', 'sent', null]);
  // what 2.0 or the first 2.1 build would run still works on the new table
  q(`INSERT INTO tap_log (item_key, kind, value, at) VALUES ('comm:a', 'done', NULL, 2)`);
  assert.equal(readListed(q).length, 2);
});

t('migration: only missing columns are added (a table with title gets client_id only), and real errors are not swallowed', () => {
  const { q } = open();
  q(`CREATE TABLE tap_log (id INTEGER PRIMARY KEY AUTOINCREMENT, item_key TEXT NOT NULL, kind TEXT NOT NULL, value TEXT, at INTEGER NOT NULL, undone_at INTEGER, title TEXT)`);
  const ran = [];
  const spy = (s, ...a) => { ran.push(s); return q(s, ...a); };
  ensureTapSchema(spy);
  assert.deepEqual(ran.filter((s) => /ALTER/.test(s)), ['ALTER TABLE tap_log ADD COLUMN client_id TEXT']);
  ran.length = 0;
  ensureTapSchema(spy);
  assert.equal(ran.filter((s) => /ALTER/.test(s)).length, 0, 'nothing to add the second time');
  assert.deepEqual(TAP_COLUMNS.map(([c]) => c), ['title', 'client_id']);
  // a failing ALTER (disk full, locked, anything) now throws instead of being ignored
  const { q: q2 } = open();
  const broken = (s, ...a) => { if (/ALTER/.test(s)) throw new Error('SQLITE_FULL'); return q2(s, ...a); };
  assert.throws(() => ensureTapSchema(broken), /SQLITE_FULL/);
  const src = readFileSync(new URL('../worker/tap-store.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /catch \{ \/\* already there/);
});

t('client ids: one row per id (unique index), a lookup finds the first tap; no id is never a duplicate', () => {
  const { q } = open();
  ensureTapSchema(q);
  const a = insertTap(q, { key: 'comm:a', kind: 'sent', value: null, clientId: 'abcdefghijklmnop' }, 'Hello for A', 10);
  assert.throws(() => insertTap(q, { key: 'comm:a', kind: 'sent', value: null, clientId: 'abcdefghijklmnop' }, null, 11), /UNIQUE/);
  insertTap(q, { key: 'comm:a', kind: 'sent', value: null, clientId: null }, null, 12);
  insertTap(q, { key: 'comm:a', kind: 'sent', value: null, clientId: null }, null, 13);
  const prev = byClientId(q, 'abcdefghijklmnop');
  assert.equal(prev.id, a.id);
  assert.equal(prev.title, 'Hello for A');
  assert.equal(prev.clientMatch({ key: 'comm:a', kind: 'sent' }), true);
  assert.equal(prev.clientMatch({ key: 'comm:a', kind: 'replied' }), false);
  assert.equal(byClientId(q, 'zzzzzzzzzzzzzzzz'), null);
  assert.equal(undoTapRow(q, a.id, 20).undoneAt, 20);
  assert.equal(undoTapRow(q, a.id, 30).undoneAt, 20, 'undo keeps the first time');
});

t('permanent log delete removes one entry for good; undo stays for the rest', () => {
  const { q } = open();
  ensureTapSchema(q);
  const a = insertTap(q, { key: 'comm:a', kind: 'sent', value: null, clientId: null }, 'Hello for A', 10);
  const b = insertTap(q, { key: 'comm:a', kind: 'replied', value: null, clientId: null }, 'Hello for A', 11);
  assert.equal(deleteTapRow(q, a.id).id, a.id);
  assert.deepEqual(readListed(q).map((x) => x.id), [b.id]);
  assert.equal(deleteTapRow(q, a.id), null, 'already gone');
  assert.equal(deleteTapRow(q, 999), null);
  assert.equal(undoTapRow(q, b.id, 20).undoneAt, 20, 'undo still works');
});

t('a repeat must match the values too: other hours, amount, week or date is not the same tap; Snooze ignores its end', () => {
  const { q } = open();
  ensureTapSchema(q);
  insertTap(q, { key: 'project:p', kind: 'paid', value: { amount: 40, date: '2026-11-24' }, clientId: 'paid-aaaaaaaaaaaaaa' }, null, 1);
  insertTap(q, { key: 'project:p', kind: 'hours', value: { hours: 1.5, week: '2026-11-23' }, clientId: 'hours-aaaaaaaaaaaaa' }, null, 2);
  insertTap(q, { key: 'comm:c', kind: 'snooze', value: { until: '2026-11-27' }, clientId: 'snooze-aaaaaaaaaaaa' }, null, 3);
  const paid = byClientId(q, 'paid-aaaaaaaaaaaaaa'), hours = byClientId(q, 'hours-aaaaaaaaaaaaa'), snooze = byClientId(q, 'snooze-aaaaaaaaaaaa');
  assert.equal(paid.clientMatch({ key: 'project:p', kind: 'paid', value: { amount: 40, date: '2026-11-24' } }), true);
  assert.equal(paid.clientMatch({ key: 'project:p', kind: 'paid', value: { date: '2026-11-24', amount: 40 } }), true, 'key order does not matter');
  assert.equal(paid.clientMatch({ key: 'project:p', kind: 'paid', value: { amount: 41, date: '2026-11-24' } }), false, 'another amount');
  assert.equal(paid.clientMatch({ key: 'project:p', kind: 'paid', value: { amount: 40, date: '2026-11-23' } }), false, 'another date');
  assert.equal(hours.clientMatch({ key: 'project:p', kind: 'hours', value: { hours: 2, week: '2026-11-23' } }), false, 'other hours');
  assert.equal(hours.clientMatch({ key: 'project:p', kind: 'hours', value: { hours: 1.5, week: '2026-11-16' } }), false, 'another week');
  assert.equal(snooze.clientMatch({ key: 'comm:c', kind: 'snooze', value: { until: '2026-11-28' } }), true, 'Snooze: the Worker sets the end');
  assert.equal(snooze.clientMatch({ key: 'comm:d', kind: 'snooze', value: { until: '2026-11-27' } }), false, 'another item');
  assert.equal(sameTap({ key: 'comm:c', kind: 'sent', value: null }, { key: 'comm:c', kind: 'sent', value: null }), true);
});

// 2,600 taps over about a year: hours and paid on 6 projects, Sent and Replied on 30 messages,
// some undone. The newest 2,000 are listed; the rest must still count, exactly.
const NOW = Date.UTC(2026, 10, 24, 23, 0);
const DAY = 86_400_000;
const projects = Array.from({ length: 6 }, (_, i) => ({ id: `proj-${i}`, title: `Project ${i}`, client: `Client ${i % 4}`, stage: 'Active', value: null, updated: '2026-01-01', source: null }));
const comms = Array.from({ length: 30 }, (_, i) => ({ id: `msg-${i}`, title: `Note ${i}`, who: `Co ${i}`, status: 'Draft prepared', channel: 'Email', updated: '2025-01-01', by: 'Yor', source: null }));
const snapshot = parseIngest({ version: 2, generatedAt: 1, example: false, scorecards: [], prospects: [], communications: comms, projects, shelf: [], bodies: [] }).value.snapshot;
const big = open();
ensureTapSchema(big.q);
let seed = 7;
const rnd = (m) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % m; };
for (let i = 0; i < 2600; i++) {
  const when = NOW - (2600 - i) * 3 * 3600_000; // every 3 hours, oldest first (about 325 days)
  const day = etDay(when);
  const r = rnd(10);
  let tap;
  if (r < 3) tap = { key: `project:proj-${rnd(6)}`, kind: 'hours', value: { hours: (1 + rnd(8)) / 4, week: weekOf(day) }, clientId: null };
  else if (r < 5) tap = { key: `project:proj-${rnd(6)}`, kind: 'paid', value: { amount: 10 + rnd(500), date: day }, clientId: null };
  else tap = { key: `comm:msg-${rnd(30)}`, kind: ['sent', 'replied', 'followup', 'done', 'snooze'][rnd(5)], value: null, clientId: `c-${i}-padpadpadpad` };
  if (tap.kind === 'snooze') tap.value = { until: addDays(day, 3) };
  const made = insertTap(big.q, tap, null, when);
  if (rnd(9) === 0) undoTapRow(big.q, made.id, when + 60_000);
}
const all = readListed(big.q, 1_000_000);
const listed = readListed(big.q);
const older = readOlder(big.q, listed);
t('over 2,000 taps: the list holds the newest 2,000, the rest arrive summed', () => {
  assert.equal(all.length, 2600);
  assert.equal(listed.length, TAPS_READ_MAX);
  assert.equal(listed[0].id, all[600].id);
  assert.ok(older && older.before === listed[0].id);
  assert.ok(older.hours.length > 0 && older.paid.length > 0 && older.marks.length > 0 && older.status.length > 0);
  assert.equal(readOlder(big.q, listed.slice(1)), null, 'a list under the cap has everything');
});
const full = applyTaps(snapshot, all, NOW);
const capped = applyTaps(snapshot, listed, NOW, undefined, older);
const naive = applyTaps(snapshot, listed, NOW);
const sum = (a, f) => a.snapshot.scorecards.map((c) => [c.week, f(c)]).filter(([, v]) => v !== null && v !== undefined);
t('revenue, clients and hours match a run over every tap (the 2.0-style cap would lose them)', () => {
  assert.equal(capped.paidTotal, full.paidTotal);
  assert.notEqual(naive.paidTotal, full.paidTotal, 'self-check: the cap alone drops old Paid');
  assert.deepEqual(sum(capped, (c) => c.funnel.revenue.total), sum(full, (c) => c.funnel.revenue.total));
  assert.deepEqual(sum(capped, (c) => c.funnel.clients.total), sum(full, (c) => c.funnel.clients.total));
  assert.deepEqual(sum(capped, (c) => c.hours.used), sum(full, (c) => c.hours.used));
  for (const k of capped.logs.keys()) if (k.startsWith('project:')) {
    const h = (a) => Math.round(a.logs.get(k).hours.reduce((x, y) => x + y.hours, 0) * 100) / 100;
    assert.equal(h(capped), h(full), k);
  }
});
t('Sent and Replied weeks, statuses and follow-ups due also match', () => {
  assert.deepEqual(sum(capped, (c) => c.funnel.sent.total), sum(full, (c) => c.funnel.sent.total));
  assert.deepEqual(sum(capped, (c) => c.funnel.discovery.total), sum(full, (c) => c.funnel.discovery.total));
  assert.deepEqual(capped.snapshot.communications.map((c) => [c.id, c.status, c.logged]), full.snapshot.communications.map((c) => [c.id, c.status, c.logged]));
  assert.deepEqual(capped.due, full.due);
});

console.log(`\ntap store: ${n - fails}/${n} passed`);
if (fails) process.exit(1);
