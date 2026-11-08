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
  assert.equal(okv(parseWith(undefined, id('lelouch'), ROSTER)), null);
  assert.equal(okv(parseWith(null, id('lelouch'), ROSTER)), null);
  assert.equal(okv(parseWith('   ', id('lelouch'), ROSTER)), null);
});
t('bare ids default to a meeting', () => {
  assert.deepEqual(okv(parseWith(`${id('levi')},${id('gojo')}`, id('lelouch'), ROSTER)), { mode: 'meeting', ids: [id('levi'), id('gojo')] });
});
t('meeting prefix, spaces and case are tolerated', () => {
  assert.deepEqual(okv(parseWith(` Meeting: ${id('levi').toUpperCase()} , ${id('gojo')} `, id('lelouch'), ROSTER)), { mode: 'meeting', ids: [id('levi'), id('gojo')] });
});
t('self and duplicates are dropped', () => {
  assert.deepEqual(okv(parseWith(`meeting:${id('lelouch')},${id('levi')},${id('levi')}`, id('lelouch'), ROSTER)).ids, [id('levi')]);
});
t('only self is an error', () => bad(parseWith(`meeting:${id('lelouch')}`, id('lelouch'), ROSTER)));
t('unknown id is rejected', () => bad(parseWith('meeting:not-a-bot', id('lelouch'), ROSTER)));
t('free text is rejected', () => {
  bad(parseWith('lunch with the team', id('lelouch'), ROSTER));
  bad(parseWith(`meeting:${id('levi')} about pricing`, id('lelouch'), ROSTER));
  bad(parseWith('<script>', id('lelouch'), ROSTER));
});
t('unknown mode is rejected', () => bad(parseWith(`party:${id('levi')}`, id('lelouch'), ROSTER)));
t('non-string is rejected', () => { bad(parseWith(42, id('lelouch'), ROSTER)); bad(parseWith([id('levi')], id('lelouch'), ROSTER)); });
t('length is capped', () => bad(parseWith('a'.repeat(WITH_MAX_LEN + 1), id('lelouch'), ROSTER)));
t('a meeting names at most 5 others', () => {
  const six = ['levi', 'gojo', 'frieren', 'yor', 'killua', 'senku'].map(id).join(',');
  bad(parseWith(`meeting:${six}`, id('lelouch'), ROSTER));
  okv(parseWith(`meeting:${six.split(',').slice(0, 5).join(',')}`, id('lelouch'), ROSTER));
});
t('empty ids after the prefix are rejected', () => { bad(parseWith('meeting:', id('lelouch'), ROSTER)); bad(parseWith('handoff:,', id('lelouch'), ROSTER)); });

// ---- handoffs follow reportsTo ----
t('handoff to direct manager', () => assert.deepEqual(okv(parseWith(`handoff:${id('lelouch')}`, id('levi'), ROSTER)), { mode: 'handoff', ids: [id('lelouch')] }));
t('handoff up the chain (Momo to Lelouch to Marco)', () => {
  okv(parseWith(`handoff:${id('lelouch')}`, id('levi'), ROSTER));
  okv(parseWith('handoff:marco', id('levi'), ROSTER));
});
t('handoff outside the chain is rejected', () => bad(parseWith(`handoff:${id('frieren')}`, id('levi'), ROSTER)));
t('handoff down the chain is rejected', () => bad(parseWith(`handoff:${id('levi')}`, id('lelouch'), ROSTER)));
t('handoff names exactly one bot', () => bad(parseWith(`handoff:${id('lelouch')},${id('marco')}`, id('levi'), ROSTER)));
t('Kafka archival Chrome relationship retained but excluded from operational routing', () => {
  const k=byKey('kafka');assert.equal(k.reportsTo,'chrome');assert.equal(k.scenery,true);
  assert.equal(ROSTER.managerOf.has(k.botId),false);
  bad(parseWith(`handoff:${id('chrome')}`,id('levi'),ROSTER));
  assert.ok(!directReports(byKey('chrome')).includes(k));
});
t('no manager on record: any manager is fine', () => {
  // Only Marco has no manager now, so test the rule on a roster where Kafka has none.
  const kafka = byKey('levi');
  const loose = { ids: ROSTER.ids, managerOf: new Map([...ROSTER.managerOf, [kafka.botId, null]]) };
  okv(parseWith(`handoff:${id('lelouch')}`, kafka.botId, loose));
  bad(parseWith(`handoff:${id('levi')}`, kafka.botId, loose));
});
t('chainOf walks reportsTo', () => assert.deepEqual(chainOf(id('gojo'), ROSTER), [id('frieren'), id('lelouch'), 'marco']));
t('formatWith round trips', () => {
  const v = okv(parseWith(`handoff:${id('lelouch')}`, id('levi'), ROSTER));
  assert.equal(formatWith(v), `handoff:${id('lelouch')}`);
  assert.deepEqual(okv(parseWith(formatWith(v), id('levi'), ROSTER)), v);
  assert.equal(formatWith(null), '');
});

// ---- planGatherings ----
const order = TEAM.filter((m) => !m.lead && !m.scenery).map((m) => m.botId);
const P = (state, w = null, stale = false) => ({ state, stale, with: w });
const meet = (...ks) => ({ mode: 'meeting', ids: ks.map(id) });
t('two bots naming each other meet', () => {
  const g = planGatherings(new Map([[id('lelouch'), P('working', meet('levi'))], [id('levi'), P('working', meet('lelouch'))]]), order);
  assert.equal(g.get(id('lelouch')).kind, 'meeting');
  assert.equal(g.get(id('levi')).kind, 'meeting');
  assert.notEqual(g.get(id('lelouch')).seat, g.get(id('levi')).seat);
});
t('a one-sided invite is not a meeting', () => {
  const g = planGatherings(new Map([[id('lelouch'), P('working', meet('levi'))], [id('levi'), P('working')]]), order);
  assert.equal(g.size, 0);
});
t('only working, fresh bots meet', () => {
  for (const other of [P('waiting', meet('lelouch')), P('done', meet('lelouch')), P('idle', meet('lelouch')), P('working', meet('lelouch'), true)]) {
    const g = planGatherings(new Map([[id('lelouch'), P('working', meet('levi'))], [id('levi'), other]]), order);
    assert.equal(g.size, 0);
  }
});
t('mutual links chain into one group', () => {
  const g = planGatherings(new Map([
    [id('lelouch'), P('working', meet('levi', 'gojo'))],
    [id('levi'), P('working', meet('lelouch'))],
    [id('gojo'), P('working', meet('lelouch'))],
  ]), order);
  assert.equal([...g.values()].filter((x) => x.kind === 'meeting').length, 3);
});
t('the table seats six; a group that does not fit stays at its desks', () => {
  const a = ['lelouch', 'levi', 'gojo', 'frieren'], b = ['senku', 'jinwoo', 'kurapika'];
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
    const g = planGatherings(new Map([[id('levi'), P(s, { mode: 'handoff', ids: [id('lelouch')] })]]), order);
    assert.deepEqual(g.get(id('levi')), { kind: 'visit', host: id('lelouch'), slot: 0 });
  }
});
t('a handoff expires when the state changes', () => {
  for (const s of ['done', 'idle', 'error']) {
    const g = planGatherings(new Map([[id('levi'), P(s, { mode: 'handoff', ids: [id('lelouch')] })]]), order);
    assert.equal(g.has(id('levi')), false);
  }
  const g = planGatherings(new Map([[id('levi'), P('working', { mode: 'handoff', ids: [id('lelouch')] }, true)]]), order);
  assert.equal(g.size, 0, 'stale');
});
t('visitors get separate slots, max three per desk', () => {
  const h = { mode: 'handoff', ids: [id('lelouch')] };
  const g = planGatherings(new Map(['levi', 'gojo', 'frieren', 'yor'].map((k) => [id(k), P('working', h)])), order);
  assert.deepEqual([...g.values()].map((x) => x.slot).sort(), [0, 1, 2]);
});
t('no visit to a host who is at the meeting table', () => {
  const g = planGatherings(new Map([
    [id('lelouch'), P('working', meet('senku'))],
    [id('senku'), P('working', meet('lelouch'))],
    [id('levi'), P('working', { mode: 'handoff', ids: [id('lelouch')] })],
  ]), order);
  assert.equal(g.has(id('levi')), false);
});
t('deterministic', () => {
  const m = new Map([[id('lelouch'), P('working', meet('levi'))], [id('levi'), P('working', meet('lelouch'))]]);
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
