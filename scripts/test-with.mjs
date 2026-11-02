// Unit tests for the 1.5.0 `with` field: parsing, validation and who sits or stands where.
// Run: node scripts/test-with.mjs
import assert from 'node:assert/strict';
import { TEAM, ROSTER, byKey, directReports } from '../src/team.ts';
import { parseWith, formatWith, chainOf, planGatherings, WITH_MAX_LEN } from '../src/with.ts';

const id = (k) => byKey(k).botId;
let fails = 0, n = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const okv = (r) => { assert.equal(r.ok, true, r.error); return r.value; };
const bad = (r) => assert.equal(r.ok, false);

// ---- parsing ----
t('missing, null and empty mean nobody', () => {
  assert.equal(okv(parseWith(undefined, id('denji'), ROSTER)), null);
  assert.equal(okv(parseWith(null, id('denji'), ROSTER)), null);
  assert.equal(okv(parseWith('   ', id('denji'), ROSTER)), null);
});
t('bare ids default to a meeting', () => {
  assert.deepEqual(okv(parseWith(`${id('momo')},${id('nobara')}`, id('denji'), ROSTER)), { mode: 'meeting', ids: [id('momo'), id('nobara')] });
});
t('meeting prefix, spaces and case are tolerated', () => {
  assert.deepEqual(okv(parseWith(` Meeting: ${id('momo').toUpperCase()} , ${id('nobara')} `, id('denji'), ROSTER)), { mode: 'meeting', ids: [id('momo'), id('nobara')] });
});
t('self and duplicates are dropped', () => {
  assert.deepEqual(okv(parseWith(`meeting:${id('denji')},${id('momo')},${id('momo')}`, id('denji'), ROSTER)).ids, [id('momo')]);
});
t('only self is an error', () => bad(parseWith(`meeting:${id('denji')}`, id('denji'), ROSTER)));
t('unknown id is rejected', () => bad(parseWith('meeting:not-a-bot', id('denji'), ROSTER)));
t('free text is rejected', () => {
  bad(parseWith('lunch with the team', id('denji'), ROSTER));
  bad(parseWith(`meeting:${id('momo')} about pricing`, id('denji'), ROSTER));
  bad(parseWith('<script>', id('denji'), ROSTER));
});
t('unknown mode is rejected', () => bad(parseWith(`party:${id('momo')}`, id('denji'), ROSTER)));
t('non-string is rejected', () => { bad(parseWith(42, id('denji'), ROSTER)); bad(parseWith([id('momo')], id('denji'), ROSTER)); });
t('length is capped', () => bad(parseWith('a'.repeat(WITH_MAX_LEN + 1), id('denji'), ROSTER)));
t('a meeting names at most 5 others', () => {
  const six = ['momo', 'nobara', 'mitsuri', 'hange', 'lelouch', 'senku'].map(id).join(',');
  bad(parseWith(`meeting:${six}`, id('denji'), ROSTER));
  okv(parseWith(`meeting:${six.split(',').slice(0, 5).join(',')}`, id('denji'), ROSTER));
});
t('empty ids after the prefix are rejected', () => { bad(parseWith('meeting:', id('denji'), ROSTER)); bad(parseWith('handoff:,', id('denji'), ROSTER)); });

// ---- handoffs follow reportsTo ----
t('handoff to direct manager', () => assert.deepEqual(okv(parseWith(`handoff:${id('denji')}`, id('momo'), ROSTER)), { mode: 'handoff', ids: [id('denji')] }));
t('handoff up the chain (Momo to Lelouch to Marco)', () => {
  okv(parseWith(`handoff:${id('lelouch')}`, id('momo'), ROSTER));
  okv(parseWith('handoff:marco', id('momo'), ROSTER));
});
t('handoff outside the chain is rejected', () => bad(parseWith(`handoff:${id('frieren')}`, id('momo'), ROSTER)));
t('handoff down the chain is rejected', () => bad(parseWith(`handoff:${id('momo')}`, id('denji'), ROSTER)));
t('handoff names exactly one bot', () => bad(parseWith(`handoff:${id('denji')},${id('lelouch')}`, id('momo'), ROSTER)));
t('Kafka reports to Chrome (1.5.1): handoff to Chrome is accepted', () => {
  const kafka = byKey('kafka');
  assert.equal(kafka.reportsTo, 'chrome');
  assert.equal(ROSTER.managerOf.get(kafka.botId), 'f8886aaf-d993-4821-b114-f287cc7b7dea');
  assert.deepEqual(okv(parseWith(`handoff:${id('chrome')}`, kafka.botId, ROSTER)), { mode: 'handoff', ids: [id('chrome')] });
  assert.deepEqual(chainOf(kafka.botId, ROSTER), [id('chrome'), id('lelouch'), 'marco']);
  okv(parseWith(`handoff:${id('lelouch')}`, kafka.botId, ROSTER));
  bad(parseWith(`handoff:${id('denji')}`, kafka.botId, ROSTER));
  assert.ok(directReports(byKey('chrome')).some((m) => m.key === 'kafka'));
});
t('no manager on record: any manager is fine', () => {
  // Only Marco has no manager now, so test the rule on a roster where Kafka has none.
  const kafka = byKey('kafka');
  const loose = { ids: ROSTER.ids, managerOf: new Map([...ROSTER.managerOf, [kafka.botId, null]]) };
  okv(parseWith(`handoff:${id('denji')}`, kafka.botId, loose));
  bad(parseWith(`handoff:${id('momo')}`, kafka.botId, loose));
});
t('chainOf walks reportsTo', () => assert.deepEqual(chainOf(id('will'), ROSTER), [id('frieren'), id('lelouch'), 'marco']));
t('formatWith round trips', () => {
  const v = okv(parseWith(`handoff:${id('denji')}`, id('momo'), ROSTER));
  assert.equal(formatWith(v), `handoff:${id('denji')}`);
  assert.deepEqual(okv(parseWith(formatWith(v), id('momo'), ROSTER)), v);
  assert.equal(formatWith(null), '');
});

// ---- planGatherings ----
const order = TEAM.filter((m) => !m.lead).map((m) => m.botId);
const P = (state, w = null, stale = false) => ({ state, stale, with: w });
const meet = (...ks) => ({ mode: 'meeting', ids: ks.map(id) });
t('two bots naming each other meet', () => {
  const g = planGatherings(new Map([[id('denji'), P('working', meet('momo'))], [id('momo'), P('working', meet('denji'))]]), order);
  assert.equal(g.get(id('denji')).kind, 'meeting');
  assert.equal(g.get(id('momo')).kind, 'meeting');
  assert.notEqual(g.get(id('denji')).seat, g.get(id('momo')).seat);
});
t('a one-sided invite is not a meeting', () => {
  const g = planGatherings(new Map([[id('denji'), P('working', meet('momo'))], [id('momo'), P('working')]]), order);
  assert.equal(g.size, 0);
});
t('only working, fresh bots meet', () => {
  for (const other of [P('waiting', meet('denji')), P('done', meet('denji')), P('idle', meet('denji')), P('working', meet('denji'), true)]) {
    const g = planGatherings(new Map([[id('denji'), P('working', meet('momo'))], [id('momo'), other]]), order);
    assert.equal(g.size, 0);
  }
});
t('mutual links chain into one group', () => {
  const g = planGatherings(new Map([
    [id('denji'), P('working', meet('momo', 'nobara'))],
    [id('momo'), P('working', meet('denji'))],
    [id('nobara'), P('working', meet('denji'))],
  ]), order);
  assert.equal([...g.values()].filter((x) => x.kind === 'meeting').length, 3);
});
t('the table seats six; a group that does not fit stays at its desks', () => {
  const a = ['denji', 'momo', 'nobara', 'mitsuri'], b = ['senku', 'nami', 'kurapika'];
  const m = new Map();
  for (const k of a) m.set(id(k), P('working', meet(...a.filter((x) => x !== k))));
  for (const k of b) m.set(id(k), P('working', meet(...b.filter((x) => x !== k))));
  const g = planGatherings(m, order);
  assert.equal(g.size, 4);
  for (const k of a) assert.equal(g.get(id(k)).kind, 'meeting');
  const seats = [...g.values()].map((x) => x.seat);
  assert.equal(new Set(seats).size, seats.length);
});
t('a handoff while working or waiting is a visit to that desk', () => {
  for (const s of ['working', 'waiting']) {
    const g = planGatherings(new Map([[id('momo'), P(s, { mode: 'handoff', ids: [id('denji')] })]]), order);
    assert.deepEqual(g.get(id('momo')), { kind: 'visit', host: id('denji'), slot: 0 });
  }
});
t('a handoff expires when the state changes', () => {
  for (const s of ['done', 'idle', 'error']) {
    const g = planGatherings(new Map([[id('momo'), P(s, { mode: 'handoff', ids: [id('denji')] })]]), order);
    assert.equal(g.has(id('momo')), false);
  }
  const g = planGatherings(new Map([[id('momo'), P('working', { mode: 'handoff', ids: [id('denji')] }, true)]]), order);
  assert.equal(g.size, 0, 'stale');
});
t('visitors get separate slots, max three per desk', () => {
  const h = { mode: 'handoff', ids: [id('denji')] };
  const g = planGatherings(new Map(['momo', 'nobara', 'mitsuri', 'hange'].map((k) => [id(k), P('working', h)])), order);
  assert.deepEqual([...g.values()].map((x) => x.slot).sort(), [0, 1, 2]);
});
t('no visit to a host who is at the meeting table', () => {
  const g = planGatherings(new Map([
    [id('denji'), P('working', meet('lelouch'))],
    [id('lelouch'), P('working', meet('denji'))],
    [id('momo'), P('working', { mode: 'handoff', ids: [id('denji')] })],
  ]), order);
  assert.equal(g.has(id('momo')), false);
});
t('deterministic', () => {
  const m = new Map([[id('denji'), P('working', meet('momo'))], [id('momo'), P('working', meet('denji'))]]);
  assert.deepEqual([...planGatherings(m, order)], [...planGatherings(new Map([...m].reverse()), order)]);
});

// ---- the shell and node helpers pass the 5th argument through ----
const fs = await import('node:fs/promises');
const sh = await fs.readFile(new URL('./status.sh', import.meta.url), 'utf8');
const mjs = await fs.readFile(new URL('./status.mjs', import.meta.url), 'utf8');
t('status.sh takes an optional with argument', () => { assert.match(sh, /with="\$\{4:-\}"/); assert.match(sh, /"with":"%s"/); });
t('status.mjs takes an optional with argument', () => assert.match(mjs, /with: withField/));

console.log(fails ? `${fails} of ${n} failed` : `with field: all ${n} passed`);
process.exit(fails ? 1 : 0);
