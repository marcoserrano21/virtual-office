// 2.2 unit tests (node, no network): the board config and merge, card ops and the permanent delete
// against node:sqlite with the Durable Object's own statements, the sync drop guard and stale rule,
// the speed beacon's validation, bot read access, the brief-check parser and the sync decision.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { BOARDS, columnOf, parseCardInput, cardState, resolveFields, applyCards, fileFields, FIELDS, nextAutoStage } from '../src/board.ts';
import { PROSPECT_STATUSES, PROJECT_STAGES } from '../src/dashboard-model.ts';
import { guardTrips, countsKey, staleLimitH, isStale, snapshotHash, parseCounts, STALE_H } from '../src/sync-guard.ts';
import { parseVitals, summary, VITALS_KEEP } from '../src/vitals.ts';
import { ensureTapSchema, insertTap, readListed } from '../worker/tap-store.ts';
import { ensureBoardSchema, insertCard, readCards, undoCard, autoAdvanceProspect, cardByClientId, inputSig, deleteItem, isDeleted, readDeleted, insertVital, readVitals, upsertAsk, decideAsk, openAsks, closeAsks } from '../worker/card-store.ts';
import { canReadAs, canReadFollowups, ownerBotIdOf } from '../worker/bot-tokens.ts';
import { applyTaps } from '../src/dashboard-taps.ts';
import { briefCheckOf, parseProspectBrief } from './lib/dashboard-parse.mjs';
import { decide, unattended } from './sync-dashboard.mjs';
import { boardHtml, prospectsHtml, cardDrawer, syncItems, checkChip, byConfidence } from '../src/dashboard/board-view.ts';

let n = 0, fails = 0;
async function t(name, fn) { n++; try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }
const open = () => { const db = new DatabaseSync(':memory:'); const q = (s, ...a) => db.prepare(s).all(...a); ensureTapSchema(q); q(`CREATE TABLE IF NOT EXISTS dashboard_body (key TEXT PRIMARY KEY, title TEXT NOT NULL, source TEXT, text TEXT NOT NULL, links TEXT NOT NULL)`); ensureBoardSchema(q); return { db, q }; };
const P = (id, status, extra = {}) => ({ id, name: `Biz ${id}`, area: 'cafe', status, found: '2026-11-01', by: 'Kurapika', confidence: 'medium', note: null, test: false, logged: null, fileStatus: null, ...extra });
const J = (id, stage, extra = {}) => ({ id, title: `Proj ${id}`, client: 'Client', stage, value: 500, updated: '2026-11-01', test: false, logged: null, fileStatus: null, ...extra });
const snap = (prospects = [], projects = []) => ({ version: 1, generatedAt: 1, example: false, scorecards: [], prospects, communications: [], projects, shelf: [] });
const op = (id, key, value, base, at = id, undoneAt = null) => ({ id, key, op: 'move', value, base, at, undoneAt, title: null });

// ---------- board config ----------
await t('every prospect status and project stage sits in exactly one column; drop statuses belong to their column', () => {
  for (const [kind, all] of [['prospect', PROSPECT_STATUSES], ['project', PROJECT_STAGES]]) {
    for (const s of all) assert.equal(BOARDS[kind].filter((c) => c.statuses.includes(s)).length, 1, `${kind} ${s}`);
    for (const c of BOARDS[kind]) for (const d of c.drop) assert.ok(c.statuses.includes(d), `${c.id} drops ${d}`);
  }
  assert.deepEqual(BOARDS.prospect.map((c) => c.label), ['To review', 'Bench / parked', 'Reaching out', 'Closed']);
  assert.deepEqual(BOARDS.project.map((c) => c.label), ['Proposal', 'Active', 'Done']);
  assert.equal(columnOf('project', 'Paused').id, 'active');
  assert.equal(columnOf('prospect', 'Replied').id, 'reaching');
  assert.equal(columnOf('prospect', 'Proposal').id, 'reaching');
  assert.equal(columnOf('prospect', 'Won').id, 'closed');
  assert.equal(columnOf('prospect', 'Bogus'), null);
});
await t('3.4 stage auto-advance: forward only (Replied -> Proposal -> Won), never demotes or revives lost prospects', () => {
  assert.equal(nextAutoStage('New', 'Replied'), 'Replied');
  assert.equal(nextAutoStage('Contacted', 'Replied'), 'Replied');
  assert.equal(nextAutoStage('Replied', 'Replied'), null);
  assert.equal(nextAutoStage('Replied', 'Proposal'), 'Proposal');
  assert.equal(nextAutoStage('Proposal', 'Replied'), null, 'never demotes Proposal -> Replied');
  assert.equal(nextAutoStage('Proposal', 'Won'), 'Won');
  assert.equal(nextAutoStage('Won', 'Proposal'), null, 'never demotes Won -> Proposal');
  assert.equal(nextAutoStage('Won', 'Replied'), null, 'never demotes Won -> Replied');
  assert.equal(nextAutoStage('Not a fit', 'Replied'), null, 'never revives Not a fit');
  assert.equal(nextAutoStage('Dropped', 'Won'), null, 'never revives Dropped');
  // Against SQLite card_log
  const { q } = open();
  const s = snap([P('a', 'Contacted'), P('b', 'Dropped')]);
  assert.equal(autoAdvanceProspect(q, s, 'prospect:a', 'Replied', 100)?.value.status, 'Replied');
  assert.equal(autoAdvanceProspect(q, s, 'prospect:a', 'Replied', 101), null, 'repeat is a no-op');
  assert.equal(autoAdvanceProspect(q, s, 'prospect:a', 'Proposal', 102)?.value.status, 'Proposal');
  assert.equal(autoAdvanceProspect(q, s, 'prospect:a', 'Replied', 103), null, 'card_log state blocks demote');
  assert.equal(autoAdvanceProspect(q, s, 'prospect:a', 'Won', 104)?.value.status, 'Won');
  assert.equal(autoAdvanceProspect(q, s, 'prospect:a', 'Proposal', 105), null, 'Won never demotes');
  assert.equal(autoAdvanceProspect(q, s, 'prospect:b', 'Replied', 106), null, 'Dropped never advances');
  assert.equal(applyCards(s, readCards(q)).snapshot.prospects[0].status, 'Won');
});
await t('parseCardInput: moves need a real stage, edits only editable fields, resolves mine or file, client ids checked', () => {
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'move', status: 'Recommended' }).ok, true);
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'move', status: 'Active' }).ok, false);
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'move', status: '' }).ok, false);
  assert.equal(parseCardInput({ key: 'comm:a', op: 'move', status: 'Sent' }).ok, false);
  assert.equal(parseCardInput({ key: 'prospect:A B', op: 'move', status: 'New' }).ok, false);
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: { status: 'New' } }).ok, false, 'status is a move, not an edit');
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: { value: 5 } }).ok, false, 'value is a project field');
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: { test: true } }).ok, true, 'test flag editable on prospect');
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: { test: false } }).ok, true, 'test flag can be cleared');
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: { test: 'yes' } }).ok, false, 'test must be boolean');
  const sTest = snap([P('a', 'New', { test: false })]);
  const toggled = applyCards(sTest, [{ id: 1, key: 'prospect:a', op: 'edit', value: { test: true }, base: { test: false }, at: 1, undoneAt: null, title: 'Biz a' }]);
  assert.equal(toggled.snapshot.prospects[0].test, true);
  const cleared = applyCards(toggled.snapshot, [{ id: 2, key: 'prospect:a', op: 'edit', value: { test: false }, base: { test: true }, at: 2, undoneAt: null, title: 'Biz a' }]);
  assert.equal(cleared.snapshot.prospects[0].test, false);
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: { name: 'UB Hair Salon' } }).ok, true, 'prospect name editable');
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: { name: '' } }).ok, false, 'name required');
  const renamed = applyCards(snap([P('ub-hair-salon-sample-spec','Contacted',{name:'UB Hair Salon (sample/spec)',note:'keep'})]), [{id:9,key:'prospect:ub-hair-salon-sample-spec',op:'edit',value:{name:'UB Hair Salon'},base:{name:'UB Hair Salon (sample/spec)'},at:9,undoneAt:null,title:'UB Hair Salon (sample/spec)'}]).snapshot.prospects[0];
  assert.deepEqual([renamed.id,renamed.name,renamed.status,renamed.note],['ub-hair-salon-sample-spec','UB Hair Salon','Contacted','keep'],'rename preserves id/status/note');
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: { confidence: 'sure' } }).ok, false);
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: {} }).ok, false);
  assert.deepEqual(parseCardInput({ key: 'project:x', op: 'edit', fields: { value: '$1,200', client: '' } }).value.fields, { value: 1200, client: null });
  assert.equal(parseCardInput({ key: 'project:x', op: 'edit', fields: { value: 1_000_001 } }).ok, false);
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'edit', fields: { note: 'x'.repeat(500) } }).ok, false);
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'resolve', pick: 'mine' }).value.pick, 'mine');
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'resolve', pick: 'both' }).ok, false);
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'move', status: 'New', clientId: 'short' }).ok, false);
  assert.equal(parseCardInput({ key: 'prospect:a', op: 'delete' }).ok, false);
  assert.equal(parseCardInput([]).ok, false);
});
await t('edit text is cleaned: control characters and markup-looking text stay plain text', () => {
  const v = parseCardInput({ key: 'prospect:a', op: 'edit', fields: { note: 'a\u0000b <script>x</script>' } });
  assert.equal(v.ok, true);
  assert.ok(!v.value.fields.note.includes('\u0000'));
});

// ---------- merge ----------
await t('three-way merge: file unchanged -> mine shows; file moved to mine -> converged; file moved elsewhere -> conflict, mine still shows', () => {
  const key = 'prospect:a', file = fileFields('prospect', P('a', 'New'));
  const m = op(1, key, { status: 'Recommended' }, { status: 'New' });
  let st = cardState('prospect', key, file, [m]);
  assert.equal(st.fields.status, 'Recommended'); assert.deepEqual(st.changed, ['status']); assert.equal(st.conflicts.length, 0);
  st = cardState('prospect', key, { ...file, status: 'Recommended' }, [m]);
  assert.equal(st.fields.status, 'Recommended'); assert.deepEqual(st.changed, []); assert.equal(st.conflicts.length, 0);
  st = cardState('prospect', key, { ...file, status: 'Not a fit' }, [m]);
  assert.equal(st.fields.status, 'Recommended');
  assert.deepEqual(st.conflicts, [{ field: 'status', mine: 'Recommended', file: 'Not a fit' }]);
  // per field: an edit to the note does not conflict with a file change to the area
  const e = { ...op(2, key, { note: 'call Tue' }, { note: null }), op: 'edit' };
  st = cardState('prospect', key, { ...file, area: 'bakery' }, [e]);
  assert.equal(st.fields.note, 'call Tue'); assert.equal(st.fields.area, 'bakery'); assert.equal(st.conflicts.length, 0);
});
await t('undo removes an op from the merge; the latest live op per field wins; null follows the file', () => {
  const key = 'prospect:a', file = fileFields('prospect', P('a', 'New'));
  const a = op(1, key, { status: 'Recommended' }, { status: 'New' });
  const b = op(2, key, { status: 'Contacted' }, { status: 'New' });
  assert.equal(cardState('prospect', key, file, [a, b]).fields.status, 'Contacted');
  assert.equal(cardState('prospect', key, file, [a, { ...b, undoneAt: 9 }]).fields.status, 'Recommended');
  assert.equal(cardState('prospect', key, file, [a, op(3, key, { status: null }, { status: 'New' })]).fields.status, 'New');
});
await t('resolve: "Keep the dashboard" re-bases on the file, "Keep the brief" follows the file again', () => {
  const key = 'prospect:a', file = { ...fileFields('prospect', P('a', 'Not a fit')) };
  const m = op(1, key, { status: 'Recommended' }, { status: 'New' });
  const st = cardState('prospect', key, file, [m]);
  const mine = resolveFields(st, 'mine'), theirs = resolveFields(st, 'file');
  assert.deepEqual(mine, { status: 'Recommended' }); assert.deepEqual(theirs, { status: null });
  const keep = cardState('prospect', key, file, [m, { ...op(2, key, mine, { status: 'Not a fit' }), op: 'resolve' }]);
  assert.equal(keep.fields.status, 'Recommended'); assert.equal(keep.conflicts.length, 0);
  const brief = cardState('prospect', key, file, [m, { ...op(2, key, theirs, { status: 'Not a fit' }), op: 'resolve' }]);
  assert.equal(brief.fields.status, 'Not a fit'); assert.equal(brief.conflicts.length, 0);
});
await t('applyCards patches prospects (status) and projects (stage) and lists conflicts; taps still apply on top', () => {
  const s = snap([P('a', 'New'), P('b', 'Recommended')], [J('x', 'Scoping')]);
  const b = applyCards(s, [op(1, 'prospect:a', { status: 'Recommended' }, { status: 'New' }), op(2, 'project:x', { status: 'Active' }, { status: 'Scoping' }), op(3, 'prospect:b', { status: 'Contacted' }, { status: 'New' })]);
  assert.equal(b.snapshot.prospects[0].status, 'Recommended');
  assert.equal(b.snapshot.projects[0].stage, 'Active');
  assert.deepEqual(b.conflicts.map((c) => c.key), ['prospect:b']);
  assert.equal(s.prospects[0].status, 'New', 'the input snapshot is not mutated');
  const ap = applyTaps(b.snapshot, [], Date.now());
  assert.equal(ap.snapshot.prospects[0].status, 'Recommended');
});

// ---------- card store (the Durable Object's SQL on node:sqlite) ----------
await t('card ops: insert, read, undo; a client id is found again with the same input signature', () => {
  const { q } = open();
  const input = { key: 'prospect:a', op: 'move', fields: { status: 'Recommended' }, pick: null, clientId: 'c'.repeat(20) };
  const o = insertCard(q, input, input.fields, { status: 'New' }, 'Biz a', 100);
  assert.deepEqual(readCards(q).map((x) => [x.id, x.key, x.value.status, x.undoneAt]), [[o.id, 'prospect:a', 'Recommended', null]]);
  const again = cardByClientId(q, 'c'.repeat(20));
  assert.equal(again.kind, 'op'); assert.equal(again.input, inputSig(input));
  assert.notEqual(inputSig({ ...input, fields: { status: 'Contacted' } }), again.input, 'a reuse with other fields differs (409)');
  assert.throws(() => insertCard(q, input, input.fields, { status: 'New' }, 'Biz a', 101), /UNIQUE/);
  assert.equal(undoCard(q, o.id, 200).undoneAt, 200);
  assert.equal(undoCard(q, o.id, 300).undoneAt, 200, 'a second undo keeps the first time');
  assert.equal(undoCard(q, 999, 300), null);
});
await t('permanent delete removes every tap on the item (Paid and Hours too) and its ops and text; the totals drop', () => {
  const { q } = open();
  const now = Date.parse('2026-11-25T15:00:00Z');
  insertTap(q, { key: 'project:x', kind: 'paid', value: { amount: 400, date: '2026-11-20' }, clientId: null }, 'Proj x', now);
  insertTap(q, { key: 'project:x', kind: 'hours', value: { hours: 3, week: '2026-11-23' }, clientId: null }, 'Proj x', now);
  insertTap(q, { key: 'project:y', kind: 'paid', value: { amount: 100, date: '2026-11-20' }, clientId: null }, 'Proj y', now);
  insertCard(q, { key: 'project:x', op: 'move', fields: { status: 'Active' }, pick: null, clientId: null }, { status: 'Active' }, { status: 'Scoping' }, 'Proj x', now);
  q(`INSERT INTO dashboard_body (key, title, source, text, links) VALUES ('project:x', 'Proj x', NULL, 'text', '[]')`);
  const s = snap([], [J('x', 'Scoping'), J('y', 'Active')]);
  const before = applyTaps(s, readListed(q), now);
  const removed = deleteItem(q, 'project:x', 'Proj x', 'd'.repeat(20), now);
  assert.equal(removed, 2);
  assert.deepEqual(readListed(q).map((x) => x.key), ['project:y']);
  assert.equal(readCards(q).length, 0);
  assert.equal(q(`SELECT COUNT(*) AS n FROM dashboard_body`)[0].n, 0);
  assert.ok(isDeleted(q, 'project:x'));
  assert.deepEqual(readDeleted(q).map((d) => d.key), ['project:x']);
  assert.equal(cardByClientId(q, 'd'.repeat(20)).kind, 'delete');
  const after = applyTaps({ ...s, projects: [J('y', 'Active')] }, readListed(q), now);
  assert.equal(before.paidTotal, 500);
  assert.equal(after.paidTotal, 100, 'the Paid total drops by the deleted item\'s $400');
  const hrs = (a) => [...a.logs.values()].reduce((x, l) => x + l.hours.reduce((y, h) => y + h.hours, 0), 0);
  assert.equal(hrs(before), 3); assert.equal(hrs(after), 0, 'its Hours go too');
  assert.throws(() => deleteItem(q, 'project:x', 'Proj x', null, now), /UNIQUE|PRIMARY/, 'a second delete of the same key is refused');
});
await t('message delete: tombstone removes its taps and text, readDeleted keeps the drawer title', () => {
  const { q } = open();
  const now = Date.parse('2026-12-17T15:00:00Z');
  insertTap(q, { key: 'comm:m1', kind: 'sent', value: null, clientId: null }, 'Hello for Biz', now);
  insertTap(q, { key: 'comm:m2', kind: 'sent', value: null, clientId: null }, 'Other for Biz', now);
  q(`INSERT INTO dashboard_body (key, title, source, text, links) VALUES ('comm:m1', 'Hello', NULL, 'text', '[]')`);
  const removed = deleteItem(q, 'comm:m1', 'Biz: Hello', 'e'.repeat(20), now);
  assert.equal(removed, 1);
  assert.deepEqual(readListed(q).map((x) => x.key), ['comm:m2']);
  assert.equal(q(`SELECT COUNT(*) AS n FROM dashboard_body`)[0].n, 0);
  assert.ok(isDeleted(q, 'comm:m1'));
  assert.deepEqual(readDeleted(q).map((d) => [d.key, d.title]), [['comm:m1', 'Biz: Hello']]);
});
await t('vitals keep the newest 200 rows and show 10 per page', () => {
  const { q } = open();
  for (let i = 0; i < VITALS_KEEP + 30; i++) insertVital(q, { page: i % 2 ? 'office' : 'dashboard', load: i, lcp: null, inp: null, cls: null, draws: null, vw: null }, i);
  assert.equal(q(`SELECT COUNT(*) AS n FROM vitals`)[0].n, VITALS_KEEP);
  const v = readVitals(q);
  assert.equal(v.office.length, 10); assert.equal(v.dashboard.length, 10);
  assert.equal(v.office[0].load, VITALS_KEEP + 29, 'newest first');
});
await t('sync asks: one open ask per kind, the same change returns the same ask, a decision sticks once, a post closes all', () => {
  const { q } = open();
  const c1 = { prospects: 7, communications: 5, projects: 3, scorecards: 3 }, c2 = { ...c1, prospects: 8 };
  const a = upsertAsk(q, 'ask', 'h1', c1, null, 1);
  assert.equal(upsertAsk(q, 'ask', 'h1', c1, null, 2).id, a.id);
  const b = upsertAsk(q, 'ask', 'h2', c2, c1, 3);
  assert.notEqual(b.id, a.id);
  assert.deepEqual(openAsks(q).map((x) => x.id), [b.id]);
  upsertAsk(q, 'trip', null, { ...c1, prospects: 1 }, c1, 4);
  assert.equal(openAsks(q).length, 2);
  assert.equal(decideAsk(q, b.id, 'ok', 5).decision, 'ok');
  assert.equal(decideAsk(q, b.id, 'no', 6).decision, 'ok', 'decided once');
  closeAsks(q, 7);
  assert.equal(openAsks(q).length, 0);
  assert.equal(decideAsk(q, b.id, 'ok', 8).closedAt, 7, 'a closed ask cannot be decided');
});

// ---------- guard and stale ----------
const C = (prospects, communications = 5, projects = 3, scorecards = 3) => ({ prospects, communications, projects, scorecards });
await t('drop guard: more than 25% (from 4 up), or to 0 from 3 or more; growth and small drops pass', () => {
  assert.deepEqual(guardTrips(null, C(0)), [], 'the first post has nothing to compare');
  assert.deepEqual(guardTrips(C(2), C(0)), [], '2 to 0 is under the to-zero floor');
  assert.deepEqual(guardTrips(C(3), C(0)).map((x) => x.kind), ['prospects']);
  assert.deepEqual(guardTrips(C(4), C(3)), [], 'exactly 25% passes');
  assert.deepEqual(guardTrips(C(4), C(2)).map((x) => [x.from, x.to]), [[4, 2]]);
  assert.deepEqual(guardTrips(C(8), C(6)), []);
  assert.deepEqual(guardTrips(C(8), C(5)).length, 1);
  assert.deepEqual(guardTrips(C(3), C(2)), [], '3 to 2 is 33% but under the percentage floor of 4');
  assert.deepEqual(guardTrips(C(7, 5, 3, 3), C(7, 0, 3, 3)).map((x) => x.kind), ['communications']);
  assert.deepEqual(guardTrips(C(5), C(50)), []);
  assert.equal(countsKey(C(7)), 'prospects=7,communications=5,projects=3,scorecards=3');
  assert.equal(parseCounts({ prospects: -1, communications: 0, projects: 0, scorecards: 0 }), null);
});
await t('stale warning: 26 h on weekdays, 74 h when the gap touches a weekend (ET)', () => {
  const wed = Date.parse('2026-11-25T14:00:00Z'), thu = wed + 24 * 3600e3;
  assert.equal(staleLimitH(wed, thu), STALE_H.weekday);
  assert.equal(isStale(wed, wed + 25 * 3600e3), false);
  assert.equal(isStale(wed, wed + 27 * 3600e3), true);
  const fri = Date.parse('2026-11-27T14:00:00Z'), mon = Date.parse('2026-11-30T14:00:00Z');
  assert.equal(staleLimitH(fri, mon), STALE_H.weekend);
  assert.equal(isStale(fri, mon), false, '72 h over a weekend is fine');
  assert.equal(isStale(fri, mon + 3 * 3600e3), true);
  assert.equal(isStale(null, mon), false);
});
await t('snapshot hash ignores generatedAt and key order, and sees any real change', async () => {
  const a = await snapshotHash({ generatedAt: 1, prospects: [{ id: 'a', name: 'A' }] }, []);
  assert.equal(a, await snapshotHash({ prospects: [{ name: 'A', id: 'a' }], generatedAt: 2 }, []));
  assert.notEqual(a, await snapshotHash({ generatedAt: 1, prospects: [{ id: 'a', name: 'B' }] }, []));
  assert.match(a, /^[0-9a-f]{64}$/);
});
await t('auto-sync posts without asking by default: unchanged -> nothing; trip -> held until confirmed; ask ok -> post; a no still beats auto-sync', () => {
  assert.equal(decide({ changed: false }, true).post, false);
  const trips = [{ kind: 'prospects', from: 7, to: 1 }];
  assert.equal(decide({ changed: true, trips }, true).held, 'guard', 'unattended never skips the guard');
  assert.equal(decide({ changed: true, trips, tripConfirmed: true, confirm: 'k' }, false).confirm, 'k');
  assert.equal(decide({ changed: true, ask: { id: 1, decision: null } }, false).held, 'ask');
  assert.equal(decide({ changed: true, ask: { id: 1, decision: 'ok' } }, false).post, true);
  assert.equal(decide({ changed: true, ask: { id: 1, decision: 'no' } }, true).post, false, 'a no beats unattended');
  assert.equal(decide({ changed: true, ask: { id: 1, decision: null } }, true).post, true);
  assert.equal(unattended({}), true, 'auto-sync on by default (Marco, Dec 17, 2026)');
  assert.equal(unattended({ OFFICE_SYNC_ASK: '1' }), false, 'OFFICE_SYNC_ASK=1 restores ask-first');
  assert.equal(decide({ changed: true, ask: { id: 1, decision: null } }, unattended({})).post, true, 'changed data posts with no ask');
  assert.equal(decide({ changed: true, ask: { id: 1, decision: null } }, unattended({ OFFICE_SYNC_ASK: '1' })).held, 'ask');
});

// ---------- vitals ----------
await t('beacon validation: page required, ranges, at least one metric, rounding', () => {
  assert.equal(parseVitals({ page: 'demo', load: 1 }).ok, false);
  assert.equal(parseVitals({ page: 'office' }).ok, false);
  assert.equal(parseVitals({ page: 'office', load: -1 }).ok, false);
  assert.equal(parseVitals({ page: 'office', load: 'fast' }).ok, false);
  assert.equal(parseVitals({ page: 'office', load: 1e9 }).ok, false);
  const v = parseVitals({ page: 'dashboard', load: 812.6, cls: 0.123456, vw: 1287, draws: null });
  assert.deepEqual([v.value.load, v.value.cls, v.value.vw, v.value.draws], [813, 0.1235, 1200, null]);
  assert.deepEqual(summary([{ load: 3 }, { load: 1 }, { load: 2 }, { load: null }], 'load'), { n: 3, median: 2, worst: 3 });
  assert.equal(summary([], 'lcp'), null);
});

// ---------- bot access ----------
await t('board-change reads: the shared token, Yor and Kurapika; any other bot is 403; no token is 401; the lookup is null-safe', () => {
  const team = [{ key: 'yor', botId: 'Y' }, { key: 'kurapika', botId: 'K' }, { key: 'senku', botId: 'S' }];
  const ids = [ownerBotIdOf(team, 'yor'), ownerBotIdOf(team, 'kurapika')];
  assert.equal(canReadAs({ kind: 'shared' }, ids), 'ok');
  assert.equal(canReadAs({ kind: 'bot', botId: 'Y' }, ids), 'ok');
  assert.equal(canReadAs({ kind: 'bot', botId: 'K' }, ids), 'ok');
  assert.equal(canReadAs({ kind: 'bot', botId: 'S' }, ids), 'forbidden');
  assert.equal(canReadAs(null, ids), 'unauthorized');
  assert.equal(ownerBotIdOf(team, 'nobody'), null);
  assert.equal(canReadAs({ kind: 'bot', botId: 'S' }, [null, null]), 'forbidden', 'a missing owner never matches');
  assert.equal(canReadFollowups({ kind: 'bot', botId: 'K' }, ownerBotIdOf(team, 'yor')), 'forbidden', 'follow-ups stay Yor only');
  assert.equal(canReadFollowups({ kind: 'bot', botId: 'Y' }, null), 'forbidden');
});

// ---------- brief check ----------
await t('brief check: a browser line is read; a broken claim without one is an unverified claim; a wall reads could not check', () => {
  assert.deepEqual(briefCheckOf('Checked in a browser: yes, Nov 28, 2026, 390 and 1280 px, 14 visible CTAs, 0 broken'), { state: 'checked', on: '2026-11-28', ctas: 14, broken: 0 });
  assert.equal(briefCheckOf('The booking link is broken.').state, 'unverified');
  assert.equal(briefCheckOf('Checked in a browser: could not check, 2026-11-28 (403)').state, 'blocked');
  assert.equal(briefCheckOf('Checked in a browser: could not check. Their menu is broken.').state, 'blocked', 'a wall never becomes broken');
  assert.equal(briefCheckOf('A nice bakery.'), null);
});

// ---------- views (escaping, labels) ----------
await t('views escape every edited or synced value and use the agreed words', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const s = snap([P('a', 'New', { name: evil, area: evil, note: evil, check: { state: 'unverified', on: null, ctas: null, broken: null } })], [J('x', 'Paused', { title: evil })]);
  const b = applyCards(s, [{ ...op(1, 'prospect:a', { note: evil }, { note: null }), op: 'edit' }]);
  for (const html of [boardHtml(b, 'prospect', '', true), boardHtml(b, 'project', '', true), prospectsHtml(b.snapshot.prospects, evil, '', b), cardDrawer('prospect', b.snapshot.prospects[0], b.cards.get('prospect:a'))]) {
    assert.ok(!html.includes('<img'), 'no raw markup');
  }
  assert.match(checkChip(b.snapshot.prospects[0]), /Unverified claim/);
  assert.match(boardHtml(b, 'prospect', '', true), /Nothing here/);
  assert.match(boardHtml(b, 'project', '', true), /Paused/, 'Paused shows as a chip in Active');
  assert.match(syncItems({ postAt: null, checkAt: null, open: [{ id: 3, kind: 'trip', counts: C(1), prev: C(7), at: 1, decision: null }] }), /Confirm the drop[\s\S]*Keep the old data/);
  assert.match(syncItems({ postAt: null, checkAt: null, open: [{ id: 4, kind: 'ask', counts: C(8), prev: C(7), at: 1, decision: null }] }), /OK to sync\?[\s\S]*OK to sync<\/button>/);
  assert.equal(syncItems({ postAt: null, checkAt: null, open: [{ id: 4, kind: 'ask', counts: C(8), prev: C(7), at: 1, decision: 'no' }] }), '');
});
await t('prospects sort by confidence high to low, ties newest first', () => {
  const xs = [P('a', 'New', { confidence: 'low', found: '2026-11-05' }), P('b', 'New', { confidence: 'high', found: '2026-11-01' }), P('c', 'New', { confidence: 'high', found: '2026-11-09' }), P('d', 'New', { confidence: null })];
  assert.deepEqual(xs.sort(byConfidence).map((p) => p.id), ['c', 'b', 'a', 'd']);
});
await t('a conflict shows "Needs your call" with Dashboard says / The brief says and Keep the dashboard / Keep the brief', () => {
  const s = snap([P('a', 'Not a fit')]);
  const b = applyCards(s, [op(1, 'prospect:a', { status: 'Recommended' }, { status: 'New' })]);
  const html = cardDrawer('prospect', b.snapshot.prospects[0], b.cards.get('prospect:a'));
  assert.match(html, /Needs your call/); assert.match(html, /Your version/); assert.match(html, /The brief/);
  assert.match(html, /Keep mine/); assert.match(html, /Keep the brief/);
});

await t('3.4.3 deleted-prospects tombstone list is never rendered in Work boards', () => {
  const s = snap([P('a', 'New')], [J('x', 'Scoping')]);
  const b = applyCards(s, []);
  const deleted = [
    { key: 'prospect:old-co', title: 'Old Secret Prospect Co', at: 1 },
    { key: 'project:old-proj', title: 'Old Secret Project', at: 2 },
    { key: 'comm:old-msg', title: 'Old Secret Message', at: 3 },
  ];
  for (const kind of ['prospect', 'project']) {
    const html = boardHtml(b, kind, '', false, deleted);
    assert.doesNotMatch(html, /You deleted these here/);
    assert.doesNotMatch(html, /still in our team's files/);
    assert.doesNotMatch(html, /Old Secret Prospect Co/);
    assert.doesNotMatch(html, /Old Secret Project/);
    assert.doesNotMatch(html, /Old Secret Message/);
  }
});

await t('Marco Dec 31: prospects grid pages 10 at a time, selection survives pages, page clamps', () => {
  const many = Array.from({ length: 23 }, (_, i) => P(`p${String(i).padStart(2, '0')}`, 'Contacted'));
  const page1 = prospectsHtml(many, '', '', null, false, 0, ['prospect:p00']);
  assert.equal((page1.match(/class="grow"/g) ?? []).length, 10);
  assert.match(page1, /1–10 of 23 · Page 1 of 3/);
  assert.match(page1, /data-grid-page="-1"[^>]*disabled/);
  assert.match(page1, /data-bulk-select="prospect:p00"[^>]*checked/);
  assert.match(page1, /1 selected/);
  const page3 = prospectsHtml(many, '', '', null, false, 2, ['prospect:p00']);
  assert.equal((page3.match(/class="grow"/g) ?? []).length, 3);
  assert.match(page3, /21–23 of 23 · Page 3 of 3/);
  assert.match(page3, /data-grid-page="3"[^>]*disabled/);
  const clamped = prospectsHtml(many, '', '', null, false, 99, []);
  assert.match(clamped, /Page 3 of 3/);
  const few = prospectsHtml(many.slice(0, 8), '', '', null);
  assert.doesNotMatch(few, /grid-pager/);
});

console.log(`\n${n - fails}/${n} board, card store, guard, vitals and access checks passed`);
if (fails) process.exit(1);
