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

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
