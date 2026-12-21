// 3.4.11 activity/content log: validation, store audit/tombstone, UI,
// calendar, CSV, search-relevant filtering, sample/deleted exclusion.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { parseActivityInput, filterActivity, sortActivity } from '../src/activity-log.ts';
import { ensureActivitySchema, readActivity, createActivity, updateActivity, deleteActivity } from '../worker/activity-store.ts';
import { buildCalendarEvents } from '../src/calendar-model.ts';
import { buildActivityCsv, buildAllCsvs } from '../src/csv-export.ts';
import { messages } from '../src/dashboard/view.ts';

let n = 0, fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const NOW = Date.parse('2026-12-21T22:00:00Z');
const snap = { version: 2, generatedAt: NOW, example: false, scorecards: [], prospects: [], communications: [], projects: [], shelf: [] };
const input = {
  date: '2026-12-21', time: '10:35', type: 'post', title: 'First X thread published',
  channel: 'X', relatedKey: null, relatedLabel: 'Serrano Signal', link: 'https://x.com/example/status/1',
  previewUrl: 'https://example.com/preview.png', previewNote: 'Thread screenshot',
  status: 'published', response: 'No replies yet', details: 'Exact post copy', test: false,
};

t('parse accepts post/outreach/matching/business fields and rejects unsafe input', () => {
  const ok = parseActivityInput(input);
  assert.equal(ok.ok, true, ok.error);
  assert.equal(ok.value.time, '10:35');
  for (const bad of [
    { ...input, date: '2026-02-30' }, { ...input, time: '25:00' },
    { ...input, type: 'spam' }, { ...input, status: 'viral' },
    { ...input, channel: 'Carrier pigeon' }, { ...input, link: 'javascript:alert(1)' },
    { ...input, previewUrl: '/relative.png' }, { ...input, relatedKey: 'prospect:Bad Key' },
    { ...input, title: '' }, { ...input, surprise: true },
  ]) assert.equal(parseActivityInput(bad).ok, false, JSON.stringify(bad));
});

t('store create/edit/delete keeps audit and tombstone excludes reads', () => {
  const db = new DatabaseSync(':memory:');
  const q = (s, ...a) => db.prepare(s).all(...a);
  ensureActivitySchema(q); ensureActivitySchema(q);
  const created = createActivity(q, parseActivityInput(input).value, NOW);
  assert.equal(created.title, input.title);
  const edited = updateActivity(q, created.id, parseActivityInput({ ...input, status: 'replied', response: 'One reply' }).value, NOW + 1000);
  assert.equal(edited.status, 'replied');
  let read = readActivity(q);
  assert.equal(read.entries.length, 1);
  assert.equal(read.audit.length, 2);
  assert.match(read.audit[0].summary, /Edited status, response/);
  const deleted = deleteActivity(q, created.id, NOW + 2000);
  assert.ok(deleted.deletedAt);
  assert.equal(deleteActivity(q, created.id, NOW + 3000).deletedAt, deleted.deletedAt);
  read = readActivity(q);
  assert.equal(read.entries.length, 0);
  assert.equal(read.audit.length, 0); // deleted entry audit retained in DB, not dashboard payload
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM activity_audit').get().n, 3);
  assert.equal(updateActivity(q, created.id, parseActivityInput(input).value, NOW + 4000), null);
});

t('filter/sort/search covers title channel status related response details', () => {
  const entries = [
    { id: 1, ...input, createdAt: NOW, updatedAt: NOW, deletedAt: null },
    { id: 2, ...input, date: '2026-12-20', type: 'matching', title: 'Cleaner intro', channel: 'Email', status: 'sent', response: 'Awaiting reply', createdAt: NOW, updatedAt: NOW, deletedAt: null },
    { id: 3, ...input, title: 'Deleted post', deletedAt: NOW, createdAt: NOW, updatedAt: NOW },
  ];
  assert.deepEqual(sortActivity(entries).map((e) => e.id), [1, 2]);
  assert.deepEqual(filterActivity(entries, { query: 'x published serrano' }).map((e) => e.id), [1]);
  assert.deepEqual(filterActivity(entries, { type: 'matching', status: 'sent', channel: 'Email' }).map((e) => e.id), [2]);
});

t('calendar and CSV include activity, exclude deleted, sample only when asked', () => {
  const real = { id: 1, ...input, createdAt: NOW, updatedAt: NOW, deletedAt: null };
  const sample = { ...real, id: 2, title: '=Sample post', test: true };
  const deleted = { ...real, id: 3, title: 'Deleted', deletedAt: NOW };
  const res = { snapshot: snap, activity: [real, sample, deleted], ops: { sends: [] }, jobs: [], proposals: [], invoices: [] };
  const ev = buildCalendarEvents({ snapshot: snap, res }, { scope: 'messages', showTest: false, today: '2026-12-21' });
  assert.deepEqual(ev.filter((e) => e.kind === 'activity').map((e) => e.activityId), [1]);
  assert.equal(ev.find((e) => e.kind === 'activity').href, '#activity:1');
  const csv = buildActivityCsv([real, sample, deleted], { now: NOW });
  assert.equal(csv.rowCount, 1);
  assert.match(csv.csv, /First X thread published/);
  assert.doesNotMatch(csv.csv, /Sample post|Deleted/);
  const withSample = buildActivityCsv([real, sample, deleted], { now: NOW, includeTest: true });
  assert.equal(withSample.rowCount, 2);
  assert.match(withSample.csv, /'=Sample post/);
  const all = buildAllCsvs({ prospects: [], jobs: [], communications: [], sends: [], activity: [real], invoices: [], proposals: [], agreements: [], taps: [] }, { now: NOW });
  assert.deepEqual(all.map((f) => f.entity), ['prospects', 'jobs', 'messages', 'activity', 'invoices', 'scorecards']);
});

t('Messages Activity UI shows date channel link preview status response edit history', () => {
  const entry = { id: 7, ...input, createdAt: NOW, updatedAt: NOW, deletedAt: null };
  const res = {
    now: NOW, snapshot: snap, receivedAt: NOW,
    goal: { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true },
    activity: [entry],
    activityAudit: [{ id: 1, activityId: 7, action: 'created', summary: 'Created: First X thread published', at: NOW }],
    ops: { snoozes: {}, reviewed: {}, notifRead: {}, sends: [], runner: null, botTokens: null, syncRequestedAt: null },
    jobs: [], proposals: [], agreements: [], invoices: [],
  };
  const html = messages(snap, {
    tab: 'messages', query: '', prospectStatus: '', commStatus: '', showTest: false,
    week: null, now: NOW, res, msgView: 'activity',
  });
  for (const needle of ['Activity', 'Log activity', 'First X thread published', 'Dec 21, 2026', '10:35',
    'Live link', 'Preview', 'Published', 'No replies yet', 'data-activity-edit="7"',
    'data-activity-delete="7"', 'History (1)', 'id="activity-form"', 'Preview / screenshot link']) {
    assert.ok(html.includes(needle), needle);
  }
});

console.log(`\n${n - fails}/${n} activity tests passed`);
if (fails) process.exit(1);
