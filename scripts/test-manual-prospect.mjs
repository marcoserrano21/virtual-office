// 3.0.2: Marco adds prospects himself. Parse/validation, slug + duplicate names,
// the additive store, clientId retry, and delete. Sync preservation is structural:
// manual rows live outside the synced snapshot (office-state mergedSnapshot).
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { parseProspectInput, slugOf, normalizeName, prospectSig, manualToProspect, etToday } from '../src/manual-prospect.ts';
import { ensureManualSchema, readManual, manualByClientId, insertManual, deleteManual } from '../worker/manual-store.ts';

let n = 0, fails = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }
const NOW = Date.parse('2026-12-17T15:00:00Z'); // 10 AM ET

t('parse: defaults New stage, ET today found, cleans fields', () => {
  const r = parseProspectInput({ name: '  Lake Nona  Clean Co ', area: 'Lake Nona', note: 'Met at gym' }, NOW);
  assert.equal(r.ok, true);
  assert.deepEqual([r.value.name, r.value.status, r.value.found, r.value.confidence], ['Lake Nona Clean Co', 'New', '2026-12-17', null]);
  assert.equal(etToday(NOW), '2026-12-17');
});

t('parse: rejects missing name, bad status/confidence, future found, bad clientId', () => {
  for (const bad of [{}, { name: 'x', status: 'Hot' }, { name: 'x', confidence: 'sure' }, { name: 'x', found: '2027-01-01' }, { name: 'x', found: '17-12-2026' }, { name: 'x', clientId: 'short' }]) {
    assert.equal(parseProspectInput(bad, NOW).ok, false, JSON.stringify(bad));
  }
});

t('slug and duplicate normalization', () => {
  assert.equal(slugOf('Lake Nona Clean Co.'), 'lake-nona-clean-co');
  assert.equal(slugOf('Café 24/7!'), 'cafe-24-7');
  assert.equal(slugOf('!!!'), 'prospect');
  assert.equal(normalizeName('Lake-Nona  Clean Co.'), normalizeName('lake nona clean co'));
});

t('store: insert, read, clientId retry lookup, delete', () => {
  const db = new DatabaseSync(':memory:');
  const q = (s, ...a) => db.prepare(s).all(...a);
  ensureManualSchema(q); ensureManualSchema(q);
  const input = parseProspectInput({ name: 'Lake Nona Clean Co', area: 'Lake Nona', confidence: 'high', clientId: 'a'.repeat(32) }, NOW).value;
  const m = insertManual(q, { id: 'lake-nona-clean-co', name: input.name, area: input.area, status: input.status, confidence: input.confidence, note: input.note, found: input.found }, input.clientId, prospectSig(input), NOW);
  assert.equal(readManual(q).length, 1);
  const prev = manualByClientId(q, input.clientId);
  assert.equal(prev.prospect.id, m.id);
  assert.equal(prev.input, prospectSig(input)); // same input = retry, different = conflict
  const p = manualToProspect(m);
  assert.deepEqual([p.by, p.source, p.test, p.hasBody], ['Marco', 'Added in dashboard', false, false]);
  deleteManual(q, m.id);
  assert.equal(readManual(q).length, 0);
});

t('3.4.6 seam 2: persisted test flag defaults false, ignores name prefix, rejects non-boolean', () => {
  assert.equal(parseProspectInput({ name: 'TEST Prefix Business' }, NOW).value.test, false, 'name prefix never flips test flag');
  assert.equal(parseProspectInput({ name: 'Porchlight Bakery', test: true }, NOW).value.test, true);
  assert.equal(parseProspectInput({ name: 'Bad Flag', test: 'yes' }, NOW).ok, false);
  const db = new DatabaseSync(':memory:');
  const q = (s, ...a) => db.prepare(s).all(...a);
  // Simulate pre-3.4.6 table without test column
  q(`CREATE TABLE manual_prospect (id TEXT PRIMARY KEY, name TEXT NOT NULL, area TEXT, status TEXT NOT NULL, confidence TEXT, note TEXT, found TEXT NOT NULL, created_at INTEGER NOT NULL, client_id TEXT, input TEXT)`);
  q(`INSERT INTO manual_prospect (id, name, status, found, created_at) VALUES ('old-row', 'Old Shop', 'New', '2026-12-01', 1)`);
  ensureManualSchema(q);
  assert.equal(readManual(q)[0].test, false, 'existing row migrates to test = false');
  const inp = parseProspectInput({ name: 'Porchlight Cafe', test: true }, NOW).value;
  insertManual(q, { id: 'porchlight-cafe', name: inp.name, area: inp.area, status: inp.status, confidence: inp.confidence, note: inp.note, found: inp.found, test: inp.test, website: null, contact: null, nextStep: null, nextStepDue: null, country: inp.country, timezone: inp.timezone, currency: inp.currency, language: inp.language, phoneCode: inp.phoneCode, addressCountry: inp.addressCountry, asyncNote: inp.asyncNote }, null, prospectSig(inp), NOW);
  const rows = readManual(q);
  const cafe = rows.find((r) => r.id === 'porchlight-cafe');
  assert.equal(cafe.test, true);
  assert.equal(manualToProspect(cafe).test, true);
  assert.notEqual(prospectSig({ ...inp, test: false }), prospectSig({ ...inp, test: true }));
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
