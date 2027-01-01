// 3.0.2: Marco's item notes + the research queue. Pure validation/transitions
// (src/item-note.ts, src/research.ts) and both stores' SQL against node:sqlite,
// the same statements the Durable Object runs (worker/note-store.ts,
// worker/research-store.ts). Wiring (routes, drawer, dashboard maps) is separate.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { NOTE_KEY, NOTE_TEXT_MAX, NOTE_RAW_MAX, NOTE_BODY_MAX_BYTES, isNoteKey, parseNoteKey, parseNoteInput } from '../src/item-note.ts';
import { RESEARCH_STATUSES, canTransition, transition, parseResearchEnqueue, parseResearchComplete, parseResearchFail, cleanResearchError } from '../src/research.ts';
import { ensureNoteSchema, getNote, upsertNote, deleteNote, listNotes, notesMap } from '../worker/note-store.ts';
import { PROSPECT_NOTE_SECTIONS, parseProspectNote, serializeProspectNote, extractSendScript, hasProspectNoteContent, prospectNoteFormatWarnings, prospectNoteTemplate } from '../src/prospect-note.ts';
import { paginateHistory, prospectHistoryHtml, prospectNoteHtml, renderNoteText } from '../src/dashboard/detail.ts';
import { ensureResearchSchema, enqueueResearch, getResearchJob, readResearchQueue, claimResearch, claimNextResearch, completeResearch, failResearch, latestResearch, latestResearchByKeys, deleteResearchForItem } from '../worker/research-store.ts';

let n = 0, fails = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }
const open = () => { const db = new DatabaseSync(':memory:'); return { db, q: (s, ...a) => db.prepare(s).all(...a) }; };
const NOW = Date.parse('2026-12-17T15:00:00Z');

// ---------- item-note: pure validation ----------

t('note keys: prospect/project/comm plus a slug id, nothing else', () => {
  for (const ok of ['prospect:lake-nona-clean-co', 'project:p1', 'comm:msg-2']) assert.equal(isNoteKey(ok), true, ok);
  for (const bad of ['scorecard:2026-12-14', 'file:brief', 'prospect:', 'prospect:Lake', 'prospect:-x', 'note:x', `prospect:${'a'.repeat(81)}`, '', null, 7]) {
    assert.equal(isNoteKey(bad), false, String(bad));
  }
  assert.deepEqual(parseNoteKey('comm:msg-2'), { kind: 'comm', id: 'msg-2' });
  assert.equal(parseNoteKey('file:brief'), null);
  assert.equal(NOTE_KEY.test('project:realcost'), true);
});

t('parseNoteInput: sanitizes like a detail body (email, link, secret line, controls)', () => {
  const r = parseNoteInput({ key: 'prospect:acme', text: 'Call Sam at sam@acme.com\nSite https://acme.example.com/pricing\nthe api token is abc\nMet\x07 at the gym' }, NOW);
  assert.equal(r.ok, true);
  assert.match(r.value.text, /\[email\]/);
  assert.match(r.value.text, /\[link: acme\.example\.com\]/);
  assert.match(r.value.text, /\[line removed: private detail\]/);
  assert.doesNotMatch(r.value.text, /sam@|abc|\x07/);
  assert.match(r.value.text, /Met {2}at the gym|Met at the gym/);
});

t('parseNoteInput: empty text clears, stored text is 1..16000, over-long is an error not a cut', () => {
  assert.equal(NOTE_TEXT_MAX, 16_000);
  assert.ok(NOTE_RAW_MAX > NOTE_TEXT_MAX, 'raw cap stays above text cap to avoid silent truncation');
  for (const clear of [{ key: 'prospect:acme' }, { key: 'prospect:acme', text: null }, { key: 'prospect:acme', text: '  \n ' }]) {
    assert.deepEqual(parseNoteInput(clear).value, { key: 'prospect:acme', text: null });
  }
  const exact = parseNoteInput({ key: 'prospect:acme', text: 'x'.repeat(NOTE_TEXT_MAX) });
  assert.equal(exact.ok, true, 'exactly 16000');
  assert.equal(exact.value.text.length, 16_000);
  const over = parseNoteInput({ key: 'prospect:acme', text: 'x'.repeat(NOTE_TEXT_MAX + 1) });
  assert.equal(over.ok, false, '16001');
  assert.match(over.error, /16000/);
  const overRaw = parseNoteInput({ key: 'prospect:acme', text: 'x'.repeat(NOTE_RAW_MAX + 1) });
  assert.equal(overRaw.ok, false, 'raw cap');
  assert.match(overRaw.error, /16000/);
  const expanded = parseNoteInput({ key: 'prospect:acme', text: `${'x'.repeat(NOTE_TEXT_MAX - 10)}\nsecret` });
  assert.equal(expanded.ok, false, 'sanitizer expansion past 16000 refused, not truncated');
  assert.match(expanded.error, /16000/);
  for (const bad of [null, [], 'x', { text: 'hi' }, { key: 'file:x', text: 'hi' }, { key: 'prospect:acme', text: 42 }]) {
    assert.equal(parseNoteInput(bad).ok, false, JSON.stringify(bad));
  }
});

// ---------- note-store ----------

t('note store: additive schema, upsert overwrites one row, get/delete/list/map', () => {
  const { q } = open();
  q(`CREATE TABLE dashboard_body (key TEXT PRIMARY KEY, title TEXT NOT NULL, source TEXT, text TEXT NOT NULL, links TEXT NOT NULL)`);
  q(`INSERT INTO dashboard_body VALUES ('prospect:acme', 'Acme', NULL, 'brief', '[]')`);
  ensureNoteSchema(q); ensureNoteSchema(q);
  assert.deepEqual(q(`PRAGMA table_info(item_note)`).map((c) => c.name), ['key', 'text', 'updated_at']);
  assert.equal(q(`SELECT COUNT(*) AS n FROM dashboard_body`)[0].n, 1, 'existing tables untouched');

  assert.equal(getNote(q, 'prospect:acme'), null);
  assert.deepEqual(upsertNote(q, 'prospect:acme', 'first', NOW), { key: 'prospect:acme', text: 'first', updatedAt: NOW });
  upsertNote(q, 'project:realcost', 'ship it', NOW + 1);
  const again = upsertNote(q, 'prospect:acme', 'second', NOW + 2);
  assert.deepEqual([again.text, again.updatedAt], ['second', NOW + 2]);
  assert.equal(listNotes(q).length, 2, 'overwrite, not a second row');
  assert.deepEqual(getNote(q, 'prospect:acme'), again);

  assert.deepEqual(listNotes(q, ['project:realcost', 'prospect:missing', 'project:realcost']).map((x) => x.key), ['project:realcost']);
  assert.deepEqual(listNotes(q, []), []);
  assert.deepEqual(Object.keys(notesMap(q, ['prospect:acme', 'comm:none'])), ['prospect:acme']);
  assert.deepEqual(Object.keys(notesMap(q)).sort(), ['project:realcost', 'prospect:acme']);

  assert.equal(deleteNote(q, 'prospect:acme'), true);
  assert.equal(deleteNote(q, 'prospect:acme'), false, 'already gone');
  assert.equal(getNote(q, 'prospect:acme'), null);
});

// ---------- research: pure transitions + bodies ----------

t('research transitions: only pending->researching->done/failed', () => {
  const allowed = new Set(['pending>researching', 'researching>done', 'researching>failed']);
  for (const from of RESEARCH_STATUSES) for (const to of RESEARCH_STATUSES) {
    assert.equal(canTransition(from, to), allowed.has(`${from}>${to}`), `${from} -> ${to}`);
  }
  const job = { id: 1, itemKey: 'prospect:acme', name: 'Acme', status: 'pending', error: null, createdAt: NOW, claimedAt: null, completedAt: null };
  const claimed = transition(job, 'researching', NOW + 10).value;
  assert.deepEqual([claimed.status, claimed.claimedAt, claimed.completedAt], ['researching', NOW + 10, null]);
  const done = transition(claimed, 'done', NOW + 20).value;
  assert.deepEqual([done.status, done.completedAt, done.error], ['done', NOW + 20, null]);
  const failed = transition(claimed, 'failed', NOW + 30, 'site down, mail sam@acme.com').value;
  assert.deepEqual([failed.status, failed.completedAt], ['failed', NOW + 30]);
  assert.match(failed.error, /\[email\]/);
  assert.equal(transition(job, 'done', NOW).ok, false);
  assert.equal(transition(done, 'researching', NOW).ok, false);
  assert.equal(job.status, 'pending', 'pure: input untouched');
});

t('parseResearchComplete: sanitized body, allowed links only, title/source fallbacks', () => {
  const r = parseResearchComplete({
    text: 'Acme cleans homes. Contact sam@acme.com or https://acme.example.com/about\nAlso https://other.example.net/x',
    links: ['https://acme.example.com', 'http://insecure.example.com', 'https://user:pw@evil.example.com'],
  }, 'Acme Clean Co');
  assert.equal(r.ok, true);
  assert.deepEqual([r.value.title, r.value.source], ['Acme Clean Co', 'Agent research']);
  assert.deepEqual(r.value.links, ['https://acme.example.com']);
  assert.match(r.value.text, /\[email\]/);
  assert.match(r.value.text, /https:\/\/acme\.example\.com\/about/, 'allowed link kept');
  assert.match(r.value.text, /\[link: other\.example\.net\]/, 'other link reduced to host');
  const named = parseResearchComplete({ title: 'Brief', source: 'Web research', text: 'body' }, 'Acme').value;
  assert.deepEqual([named.title, named.source], ['Brief', 'Web research']);
  for (const bad of [null, [], {}, { text: '' }, { text: '  ' }, { text: 9 }, { text: 'x'.repeat(96_001) }]) {
    assert.equal(parseResearchComplete(bad, 'Acme').ok, false, JSON.stringify(bad)?.slice(0, 40));
  }
});

t('parseResearchEnqueue / parseResearchFail / cleanResearchError', () => {
  assert.deepEqual(parseResearchEnqueue({ itemKey: 'prospect:acme', name: ' Acme  Clean ' }).value, { itemKey: 'prospect:acme', name: 'Acme Clean' });
  for (const bad of [{}, { itemKey: 'file:x', name: 'Acme' }, { itemKey: 'prospect:acme' }, { itemKey: 'prospect:acme', name: ' ' }]) {
    assert.equal(parseResearchEnqueue(bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(parseResearchFail(undefined).value.error, 'Research failed');
  assert.equal(parseResearchFail({}).value.error, 'Research failed');
  assert.match(parseResearchFail({ error: 'call 555-010-0199' }).value.error, /\[phone\]/);
  assert.equal(parseResearchFail({ error: 5 }).ok, false);
  assert.ok(cleanResearchError('x'.repeat(500)).length <= 300);
});

// ---------- research-store ----------

t('research store: enqueue dedupes open jobs, re-enqueue after done/failed is a new job', () => {
  const { q } = open();
  ensureResearchSchema(q); ensureResearchSchema(q);
  assert.deepEqual(q(`PRAGMA table_info(research_job)`).map((c) => c.name),
    ['id', 'item_key', 'name', 'status', 'error', 'created_at', 'claimed_at', 'completed_at']);

  const a = enqueueResearch(q, 'prospect:acme', 'Acme Clean Co', NOW);
  assert.deepEqual([a.created, a.job.status, a.job.claimedAt, a.job.completedAt], [true, 'pending', null, null]);
  const retry = enqueueResearch(q, 'prospect:acme', 'Acme Clean Co', NOW + 1);
  assert.deepEqual([retry.created, retry.job.id], [false, a.job.id], 'open job returned, no duplicate');
  claimResearch(q, a.job.id, NOW + 2);
  assert.equal(enqueueResearch(q, 'prospect:acme', 'Acme Clean Co', NOW + 3).created, false, 'researching still dedupes');
  completeResearch(q, a.job.id, NOW + 4);
  const fresh = enqueueResearch(q, 'prospect:acme', 'Acme Clean Co', NOW + 5);
  assert.deepEqual([fresh.created, fresh.job.id === a.job.id], [true, false], 'done does not block re-research');
  claimResearch(q, fresh.job.id, NOW + 6);
  failResearch(q, fresh.job.id, 'no site found', NOW + 7);
  assert.equal(enqueueResearch(q, 'prospect:acme', 'Acme Clean Co', NOW + 8).created, true, 'failed does not block either');
});

t('research store: queue lists pending+researching oldest first, claim/complete/fail are guarded', () => {
  const { q } = open();
  ensureResearchSchema(q);
  const a = enqueueResearch(q, 'prospect:acme', 'Acme', NOW).job;
  const b = enqueueResearch(q, 'prospect:beta', 'Beta', NOW + 1).job;
  const c = enqueueResearch(q, 'prospect:gamma', 'Gamma', NOW + 2).job;

  assert.deepEqual(readResearchQueue(q).map((j) => j.id), [a.id, b.id, c.id]);
  assert.equal(completeResearch(q, a.id, NOW + 3), null, 'pending cannot complete');
  assert.equal(failResearch(q, a.id, 'x', NOW + 3), null, 'pending cannot fail (claim first)');
  assert.equal(claimResearch(q, 999, NOW + 3), null, 'missing job');

  const claimed = claimNextResearch(q, NOW + 4);
  assert.deepEqual([claimed.id, claimed.status, claimed.claimedAt], [a.id, 'researching', NOW + 4], 'oldest pending first');
  assert.equal(claimResearch(q, a.id, NOW + 5), null, 'already claimed: second agent loses');
  assert.deepEqual(readResearchQueue(q).map((j) => [j.id, j.status]), [[a.id, 'researching'], [b.id, 'pending'], [c.id, 'pending']]);

  const done = completeResearch(q, a.id, NOW + 6);
  assert.deepEqual([done.status, done.completedAt, done.error], ['done', NOW + 6, null]);
  assert.equal(completeResearch(q, a.id, NOW + 7), null, 'done is final');
  assert.deepEqual(readResearchQueue(q).map((j) => j.id), [b.id, c.id], 'done leaves the queue');

  claimResearch(q, b.id, NOW + 8);
  const failed = failResearch(q, b.id, 'site blocked, mail sam@beta.example.com', NOW + 9);
  assert.deepEqual([failed.status, failed.completedAt], ['failed', NOW + 9]);
  assert.match(failed.error, /\[email\]/, 'stored error is cleaned');
  assert.deepEqual(readResearchQueue(q).map((j) => j.id), [c.id]);
  assert.equal(getResearchJob(q, b.id).status, 'failed');
  assert.equal(getResearchJob(q, 999), null);

  claimNextResearch(q, NOW + 10);
  assert.equal(claimNextResearch(q, NOW + 11), null, 'queue drained');
  assert.equal(readResearchQueue(q, 0).length, 1, 'limit clamps to at least 1');
});

t('research store: latest by item keys picks the newest job per item', () => {
  const { q } = open();
  ensureResearchSchema(q); ensureNoteSchema(q);
  const a1 = enqueueResearch(q, 'prospect:acme', 'Acme', NOW).job;
  claimResearch(q, a1.id, NOW + 1); completeResearch(q, a1.id, NOW + 2);
  const a2 = enqueueResearch(q, 'prospect:acme', 'Acme', NOW + 3).job;
  enqueueResearch(q, 'prospect:beta', 'Beta', NOW + 4);
  upsertNote(q, 'prospect:acme', 'Marco note', NOW + 5); // notes and jobs share a key, neither clobbers

  const map = latestResearchByKeys(q, ['prospect:acme', 'prospect:beta', 'prospect:missing', 'prospect:acme']);
  assert.deepEqual(Object.keys(map).sort(), ['prospect:acme', 'prospect:beta']);
  assert.deepEqual([map['prospect:acme'].id, map['prospect:acme'].status], [a2.id, 'pending']);
  assert.equal(latestResearch(q, 'prospect:acme').id, a2.id);
  assert.equal(latestResearch(q, 'prospect:missing'), null);
  assert.deepEqual(latestResearchByKeys(q, []), {});
  assert.equal(getNote(q, 'prospect:acme').text, 'Marco note');
  assert.equal(deleteResearchForItem(q, 'prospect:acme'), 2, 'permanent delete removes every job for the item');
  assert.equal(latestResearch(q, 'prospect:acme'), null);
  assert.equal(deleteResearchForItem(q, 'prospect:acme'), 0);
});

// ---------- 3.4.3: structured prospect notes ----------

t('prospect notes: professional sections, empty yields null, placeholders never saved', () => {
  assert.deepEqual(
    PROSPECT_NOTE_SECTIONS.map((s) => s.label),
    ['Summary', 'Context', 'Evidence', 'Offer', 'Next step', 'Dates', 'Source', 'Exact send script', 'Follow-up', 'Objections', 'Success check'],
  );
  for (const empty of [null, undefined, '', '   \n\n ']) {
    const parsed = parseProspectNote(empty);
    assert.equal(hasProspectNoteContent(parsed), false);
    assert.equal(serializeProspectNote(parsed), null);
    assert.equal(extractSendScript(empty), '');
  }
});

t('3.4.3 prospect notes: full 7-section serialize -> sanitize -> SQLite -> parse round-trip', () => {
  const { q } = open();
  ensureNoteSchema(q);
  const input = {
    context: 'Local florist in Lake Nona found on search.',
    evidence: 'Site shows phone-only orders; email sam@florist.example.com and token abc should strip.',
    offer: 'Discovery Sprint ($600, 7 to 10 days; $400 founding rate for first 3).',
    script: 'Hi Alex,\n\nI saw orders are phone-only on your site.\nWould a quick 15-minute call next week help?',
    followup: 'Check back in 3 business days.',
    objections: 'Already busy -> focus on reducing missed calls.',
    success: 'Booked 15-minute call or clear yes/no.',
  };
  const serialized = serializeProspectNote(input);
  assert.ok(serialized);
  const validated = parseNoteInput({ key: 'prospect:florist', text: serialized });
  assert.equal(validated.ok, true, validated.error);
  upsertNote(q, 'prospect:florist', validated.value.text, NOW);
  const stored = getNote(q, 'prospect:florist');
  const parsed = parseProspectNote(stored.text);
  assert.equal(parsed.legacy, '');
  assert.equal(parsed.context, input.context);
  assert.match(parsed.evidence, /\[line removed: private detail\]/);
  assert.doesNotMatch(parsed.evidence, /sam@|token abc/);
  assert.equal(parsed.offer, input.offer);
  assert.equal(parsed.script, input.script);
  assert.equal(extractSendScript(stored.text), input.script);
  assert.equal(parsed.followup, input.followup);
  assert.equal(parsed.objections, input.objections);
  assert.equal(parsed.success, input.success);
});

t('3.4.3 prospect notes: legacy unstructured text is preserved when adding structured sections', () => {
  const legacyOnly = 'Met owner at Orlando meetup.\nSeemed interested in a landing page.';
  const parsedLegacy = parseProspectNote(legacyOnly);
  assert.equal(parsedLegacy.legacy, legacyOnly);
  assert.equal(parsedLegacy.script, '');
  assert.equal(serializeProspectNote(parsedLegacy), legacyOnly);

  const combined = serializeProspectNote({ ...parsedLegacy, script: 'Hi there,\nFollowing up from the meetup.' });
  const reparsed = parseProspectNote(combined);
  assert.equal(reparsed.legacy, legacyOnly);
  assert.equal(reparsed.script, 'Hi there,\nFollowing up from the meetup.');
  assert.equal(extractSendScript(combined), 'Hi there,\nFollowing up from the meetup.');
});

t('prospectNoteHtml: empty is one guidance line, filled sections only, XSS escaped, no inline style', () => {
  const emptyHtml = prospectNoteHtml('prospect:sample-co', null, false);
  assert.match(emptyHtml, /No notes yet/);
  assert.match(emptyHtml, /Summary first/);
  assert.doesNotMatch(emptyHtml, /pnote-sect/, 'no empty section boxes');
  assert.doesNotMatch(emptyHtml, /data-copy-script/, 'no copy button without a script');
  assert.doesNotMatch(emptyHtml, /style="/);
  assert.doesNotMatch(emptyHtml, /Existing note/);

  const filledNote = {
    key: 'prospect:sample-co',
    text: 'Earlier unstructured note.\n\n## Exact send script\nHi <script>alert(1)</script>\nSecond line.',
    updatedAt: NOW,
  };
  const readHtml = prospectNoteHtml('prospect:sample-co', filledNote, false);
  assert.match(readHtml, /Earlier note/);
  assert.match(readHtml, /Earlier unstructured note\./);
  assert.match(readHtml, /data-copy-script="prospect:sample-co"/);
  assert.doesNotMatch(readHtml, /data-copy-script="prospect:sample-co"[^>]* disabled/);
  assert.doesNotMatch(readHtml, /<script>/);
  assert.match(readHtml, /&lt;script&gt;/);
  assert.doesNotMatch(readHtml, /style="/);

  const editHtml = prospectNoteHtml('prospect:sample-co', filledNote, true);
  assert.match(editHtml, /<textarea name="legacy"/);
  for (const s of PROSPECT_NOTE_SECTIONS) {
    assert.match(editHtml, new RegExp(`<textarea name="${s.key}"[^>]*placeholder="`), s.key);
  }
  assert.doesNotMatch(editHtml, /style="/);
});

// ---------- 3.4.4: 16000-char limit and request body cap ----------

t('3.4.4 prospect notes: detailed 7-section note (>4000 and <=16000) round-trips intact', () => {
  const { q } = open();
  ensureNoteSchema(q);
  const input = {
    context: 'Context detail. '.repeat(60).trim(),
    evidence: 'Observed site finding. '.repeat(60).trim(),
    offer: 'Discovery Sprint ($600, 7 to 10 days). '.repeat(35).trim(),
    script: 'Hi Alex,\n\nSharing observed findings from your public site. '.repeat(30).trim(),
    followup: 'Follow up in 3 business days with one concrete question. '.repeat(25).trim(),
    objections: 'Timing concern -> propose a short 15-minute review call. '.repeat(25).trim(),
    success: 'Booked intro call or clear yes/no decision. '.repeat(20).trim(),
  };
  const serialized = serializeProspectNote(input);
  assert.ok(serialized);
  assert.ok(serialized.length > 4000 && serialized.length <= NOTE_TEXT_MAX, `length=${serialized.length}`);
  const validated = parseNoteInput({ key: 'prospect:detailed-prospect', text: serialized });
  assert.equal(validated.ok, true, validated.error);
  upsertNote(q, 'prospect:detailed-prospect', validated.value.text, NOW);
  const stored = getNote(q, 'prospect:detailed-prospect');
  const parsed = parseProspectNote(stored.text);
  assert.equal(parsed.legacy, '');
  for (const k of Object.keys(input)) assert.equal(parsed[k], input[k], k);
  assert.equal(extractSendScript(stored.text), input.script);
});

t('3.4.4 note body byte cap: worst-case-ish 16000-char multibyte JSON payload fits under NOTE_BODY_MAX_BYTES', () => {
  assert.equal(NOTE_BODY_MAX_BYTES, 128 * 1024);
  const chunk = '日—"a\n😀'; // 7 UTF-16 code units; mixes 3-byte UTF-8, JSON escapes, and 4-byte emoji
  const raw = chunk.repeat(Math.floor(NOTE_TEXT_MAX / chunk.length)) + '日'.repeat(NOTE_TEXT_MAX % chunk.length);
  assert.equal(raw.length, NOTE_TEXT_MAX);
  const validated = parseNoteInput({ key: `prospect:${'a'.repeat(80)}`, text: raw });
  assert.equal(validated.ok, true, validated.error);
  assert.equal(validated.value.text.length, NOTE_TEXT_MAX);
  const payload = JSON.stringify({ key: `prospect:${'a'.repeat(80)}`, text: validated.value.text });
  assert.ok(Buffer.byteLength(payload, 'utf8') < NOTE_BODY_MAX_BYTES, `bytes=${Buffer.byteLength(payload, 'utf8')}`);
});

t('3.4.4 note compatibility: existing short and legacy unstructured notes remain preserved', () => {
  const { q } = open();
  ensureNoteSchema(q);
  const shortText = 'Call next Tuesday morning.';
  const legacyText = 'Met owner at Orlando meetup.\nSeemed interested in a landing page.';
  for (const [key, text] of [['prospect:short-note', shortText], ['prospect:legacy-note', legacyText]]) {
    const validated = parseNoteInput({ key, text });
    assert.equal(validated.ok, true, validated.error);
    upsertNote(q, key, validated.value.text, NOW);
    const stored = getNote(q, key);
    assert.equal(stored.text, text);
    const parsed = parseProspectNote(stored.text);
    assert.equal(parsed.legacy, text);
    assert.equal(serializeProspectNote(parsed), text);
  }
});

t('prospect history pagination: 5 per page, newest first, count and prev/next states', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ label: `Change ${i}`, at: NOW + i * 1000 }));
  const p0 = paginateHistory(rows, 0);
  assert.deepEqual([p0.rows.length, p0.page, p0.pages, p0.from, p0.to], [5, 0, 3, 1, 5]);
  assert.equal(p0.rows[0].label, 'Change 11');
  const p2 = paginateHistory(rows, 99);
  assert.deepEqual([p2.rows.length, p2.page, p2.from, p2.to], [2, 2, 11, 12]);
  const html = prospectHistoryHtml('prospect:sample-co', rows, 0);
  assert.match(html, /1\u20135 of 12 \u00b7 Page 1 of 3/);
  assert.match(html, /data-history-page="-1"[^>]* disabled/);
  assert.match(html, /data-history-page="1"/);
  assert.equal((html.match(/tap-row/g) ?? []).length, 5);
  assert.equal(prospectHistoryHtml('prospect:sample-co', [], 0), '');
});

t('note format warnings + template + wall-of-text rendering, no data loss', () => {
  const wall = 'One long sentence about the prospect and their site and their reviews and their booking flow and their follow-up process that keeps going without any structure at all. '.repeat(4).trim();
  const warnings = prospectNoteFormatWarnings({ legacy: wall });
  assert.ok(warnings.some((w) => w.includes('Summary')));
  assert.ok(warnings.some((w) => w.includes('Next step')));
  assert.ok(warnings.some((w) => w.includes('Source')));
  assert.ok(warnings.some((w) => w.includes('wall of text')));
  assert.deepEqual(prospectNoteFormatWarnings({ summary: 'Bakery. Phone-only orders.', nextstep: 'Marco emails Jan 2, 2027.', source: 'Site, Dec 30, 2026.' }), []);
  assert.match(prospectNoteTemplate(), /## Summary/);
  assert.match(prospectNoteTemplate(), /## Source/);
  const rendered = renderNoteText(wall);
  assert.match(rendered, /note-lines/);
  assert.ok(rendered.includes('booking flow'), 'text preserved in bullet rendering');
  const parsed = parseProspectNote('## Summary\nBakery.\n\n## Next step\nMarco emails Jan 2, 2027.\n\n## Source\nSite, Dec 30, 2026.');
  assert.equal(parsed.summary, 'Bakery.');
  assert.equal(parsed.nextstep, 'Marco emails Jan 2, 2027.');
  assert.equal(parsed.source, 'Site, Dec 30, 2026.');
});

t('CEO-scannable renderer: bold, bullets, numbers, nesting, labels, safety', () => {
  const html = renderNoteText('## Summary\n- **Leak:** phone-only ordering.\n  - Menu has no order button.\n- __Proof:__ 4.8 stars.\n\n## Next step\n3. Iggy drafts.\n4. Marco sends.\n\n- [x] Site checked\n- [ ] Email sent');
  assert.match(html, /<strong>Leak:<\/strong>/);
  assert.match(html, /<strong>Proof:<\/strong>/);
  assert.match(html, /md-nest-1/);
  assert.match(html, /<ol class="md-list" start="3">/);
  assert.match(html, /type="checkbox" disabled checked/);
  const labels = renderNoteText('Owner: Alex\nLeak: phone-only ordering\nNext: intro email Jan 2');
  assert.match(labels, /<strong>Owner:<\/strong> Alex/);
  assert.match(labels, /note-lines/);
  const cont = renderNoteText('- First fact\n  continues here\n- Second fact');
  assert.match(cont, /First fact continues here/);
  const xss = renderNoteText('- <script>alert(1)</script> **bold**');
  assert.ok(!xss.includes('<script>'), 'html escaped');
  assert.match(xss, /<strong>bold<\/strong>/);
  const w = prospectNoteFormatWarnings({ summary: 'S.', nextstep: 'N.', source: 'Src.', evidence: 'Line one here.\nLine two here.\nLine three here.' });
  assert.ok(w.some((x) => x.includes('bullets')), 'unbulleted warning');
});

console.log(`\nnote+research: ${n - fails}/${n} passed`);
if (fails) process.exit(1);
