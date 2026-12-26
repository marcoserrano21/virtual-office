// 3.4.6 regression tests: History / Calendar model & renderer across Work, Messages, and Invoices.
import assert from 'node:assert/strict';
import {
  buildCalendarEvents, CALENDAR_PRESET_GROUPS, CALENDAR_PRESETS,
  filterCalendarEvents, monthGrid, monthRowCount, rangeAgenda,
  resolvePresetRange, shiftAnchor, todayInTz, upcomingSchedule, weekGrid,
} from '../src/calendar-model.ts';
import {
  applyCalendarDay, applyCalendarNav, applyCalendarPreset,
  defaultCalendarState, renderCalendarHtml,
} from '../src/calendar-ui.ts';
import { work, messages } from '../src/dashboard/view.ts';
import { summarize } from '../src/invoicing-model.ts';

let n = 0, fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}

const NOW = Date.parse('2026-12-20T03:00:00Z'); // Dec 19 10pm ET, Dec 20 3am UTC
const TODAY = '2026-12-19';

const snap = {
  version: 2, generatedAt: NOW, example: false, scorecards: [],
  prospects: [
    { id: 'pl', name: 'Porchlight', area: 'Orlando', status: 'Contacted', found: '2026-12-01', by: 'Marco', note: null, confidence: 'high', nextStep: 'Send follow-up', nextStepDue: '2026-12-22', test: false, source: 'Added', hasBody: false },
    { id: 'smp', name: 'Sample Biz', area: 'Orlando', status: 'New', found: '2026-12-01', by: 'Marco', note: null, confidence: 'low', nextStep: 'Ignore', nextStepDue: '2026-12-21', test: true, source: 'Sample', hasBody: false },
  ],
  communications: [], projects: [], shelf: [],
};

const res = {
  now: NOW, snapshot: snap, receivedAt: NOW, goal: { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true },
  proposals: [
    { id: 1, prospectKey: 'prospect:pl', clientName: 'Porchlight', company: 'Porchlight', projectName: 'Porchlight Discovery', coreProblem: 'x', problemDetail: 'y', sprint: 'discovery', founding: false, successOutcome: 'a', primaryOutcome: 'b', operationalOutcome: 'c', measurementOutcome: 'd', metrics: [], status: 'sent', priceCents: 60000, date: '2026-12-10', validUntil: '2026-12-30', createdAt: NOW, updatedAt: NOW },
  ],
  jobs: [
    {
      job: { id: 7, client: 'Porchlight', prospectKey: 'prospect:pl', proposalId: 1, sprint: 'discovery', phase: 'Audit', status: 'Active', priceCents: 60000, startDate: '2026-12-10', dueDate: '2026-12-24', test: false, createdAt: NOW, updatedAt: NOW, ga4: { measurementId: null, connected: false, events: [] } },
      tasks: [
        { id: 1, jobId: 7, title: 'Teardown doc', owner: 'Marco', status: 'todo', due: '2026-12-18', note: null, sort: 0, createdAt: NOW, updatedAt: NOW, completedAt: null },
      ],
      deliverables: [], handoffs: [], events: [], invoices: [], agreement: null,
    },
  ],
  invoices: [
    { id: 3, number: 'INV-2026-0003', client: 'Porchlight', amountCents: 30000, status: 'sent', issuedDate: '2026-12-01', dueDate: '2026-12-15', paidDate: null, createdAt: NOW, test: false },
    { id: 4, number: 'INV-2026-0004', client: 'Acme', amountCents: 30000, status: 'paid', issuedDate: '2026-11-01', dueDate: '2026-11-15', paidDate: '2026-11-12', createdAt: NOW, test: false },
    { id: 5, number: 'INV-2026-0005', client: 'Void Co', amountCents: 10000, status: 'void', issuedDate: '2026-12-01', dueDate: '2026-12-25', paidDate: null, createdAt: NOW, test: false },
  ],
  ops: {
    snoozes: {}, reviewed: {}, notifRead: {}, runner: null, botTokens: null, syncRequestedAt: null,
    sends: [
      { id: 1, key: 'prospect:pl', channel: 'Email', sentDate: '2026-12-19', replyDue: '2026-12-22', template: 'follow-up', body: 'Hi!', recipient: 'Porchlight', sendKind: 'log-as-sent', outcome: 'Awaiting reply', createdAt: NOW },
    ],
  },
};

t('todayInTz respects timezone boundaries and falls back safely', () => {
  assert.equal(todayInTz(NOW, 'America/New_York'), '2026-12-19');
  assert.equal(todayInTz(NOW, 'Europe/Berlin'), '2026-12-20');
  assert.equal(todayInTz(NOW, 'Invalid/Zone'), '2026-12-19');
});

t('extracts real events from all 5+ record sources, real message timeLabel, excludes samples/void', () => {
  const workEv = buildCalendarEvents({ snapshot: snap, res }, { scope: 'work', showTest: false, today: TODAY, tz: 'America/New_York' });
  const workKinds = new Set(workEv.map((e) => e.kind));
  assert.deepEqual([...workKinds].sort(), ['job-due', 'job-task', 'proposal-valid', 'prospect-step']);
  assert.ok(!workEv.some((e) => e.title.includes('Sample Biz')));
  assert.equal(workEv.find((e) => e.kind === 'job-task').isOverdue, true);

  const msgEv = buildCalendarEvents({ snapshot: snap, res }, { scope: 'messages', showTest: false, today: TODAY, tz: 'America/New_York' });
  const sent = msgEv.find((e) => e.kind === 'message-sent' && e.day === '2026-12-19');
  assert.ok(sent);
  assert.equal(sent.timeLabel, '10:00 PM');
  assert.ok(msgEv.some((e) => e.kind === 'prospect-step' && e.day === '2026-12-22')); assert.ok(!msgEv.some((e) => e.kind === 'message-followup'));

  // Different timezone where createdAt falls on Dec 20 != sentDate Dec 19 -> no fake timeLabel
  const msgEvUtc = buildCalendarEvents({ snapshot: snap, res }, { scope: 'messages', showTest: false, today: '2026-12-20', tz: 'Europe/Berlin' });
  assert.equal(msgEvUtc.find((e) => e.kind === 'message-sent').timeLabel, undefined);

  const invEv = buildCalendarEvents({ invoices: res.invoices }, { scope: 'invoices', showTest: false, today: TODAY });
  assert.ok(invEv.some((e) => e.kind === 'invoice-due' && e.isOverdue));
  assert.ok(invEv.some((e) => e.kind === 'invoice-paid' && e.day === '2026-11-12'));
  assert.ok(!invEv.some((e) => e.title.includes('Void Co')));
});

t('all 9 range presets across Days/Weeks/Months resolve exact dates incl. year & leap boundaries', () => {
  assert.deepEqual(CALENDAR_PRESET_GROUPS, ['Days', 'Weeks', 'Months']);
  assert.deepEqual(CALENDAR_PRESETS.map((p) => p.id), [
    'today', 'yesterday', 'tomorrow', 'last7', 'next7', 'last30', 'monthToDate', 'lastMonth', 'nextMonth',
  ]);
  assert.deepEqual(resolvePresetRange('today', TODAY), { start: '2026-12-19', end: '2026-12-19' });
  assert.deepEqual(resolvePresetRange('yesterday', TODAY), { start: '2026-12-18', end: '2026-12-18' });
  assert.deepEqual(resolvePresetRange('tomorrow', TODAY), { start: '2026-12-20', end: '2026-12-20' });
  assert.deepEqual(resolvePresetRange('last7', TODAY), { start: '2026-12-13', end: '2026-12-19' });
  assert.deepEqual(resolvePresetRange('next7', TODAY), { start: '2026-12-19', end: '2026-12-25' });
  assert.deepEqual(resolvePresetRange('last30', TODAY), { start: '2026-11-20', end: '2026-12-19' });
  assert.deepEqual(resolvePresetRange('monthToDate', TODAY), { start: '2026-12-01', end: '2026-12-19' });
  assert.deepEqual(resolvePresetRange('lastMonth', TODAY), { start: '2026-11-01', end: '2026-11-30' });
  assert.deepEqual(resolvePresetRange('nextMonth', TODAY), { start: '2027-01-01', end: '2027-01-31' });

  // Year boundary: Jan 1
  assert.deepEqual(resolvePresetRange('yesterday', '2026-01-01'), { start: '2025-12-31', end: '2025-12-31' });
  assert.deepEqual(resolvePresetRange('lastMonth', '2026-01-01'), { start: '2025-12-01', end: '2025-12-31' });
  // Year boundary: Dec 31
  assert.deepEqual(resolvePresetRange('tomorrow', '2026-12-31'), { start: '2027-01-01', end: '2027-01-01' });
  assert.deepEqual(resolvePresetRange('nextMonth', '2026-12-31'), { start: '2027-01-01', end: '2027-01-31' });
  // Leap vs non-leap February
  assert.deepEqual(resolvePresetRange('lastMonth', '2024-03-15'), { start: '2024-02-01', end: '2024-02-29' });
  assert.deepEqual(resolvePresetRange('lastMonth', '2026-03-15'), { start: '2026-02-01', end: '2026-02-28' });
});

t('dynamic month rows (4, 5, 6 rows) prevent clipping six-row months', () => {
  const evs = buildCalendarEvents({ snapshot: snap, res }, { scope: 'all', showTest: false, today: TODAY });
  // Feb 2026 starts on Sunday with 28 days -> 4 rows (28 cells)
  assert.equal(monthRowCount(2026, 1), 4);
  assert.equal(monthGrid(2026, 1, evs, TODAY, '2026-02-10').length, 28);
  // Dec 2026 -> 5 rows (35 cells)
  assert.equal(monthRowCount(2026, 11), 5);
  const decGrid = monthGrid(2026, 11, evs, TODAY, '2026-12-22');
  assert.equal(decGrid.length, 35);
  assert.equal(decGrid.find((c) => c.day === '2026-12-22').isSelected, true);
  assert.ok(decGrid.find((c) => c.day === '2026-12-22').tones.length >= 1);
  // May 2026 (Fri start, 31 days) & Aug 2026 (Sat start, 31 days) -> 6 rows (42 cells)
  assert.equal(monthRowCount(2026, 4), 6);
  const mayGrid = monthGrid(2026, 4, evs, TODAY, '2026-05-31');
  assert.equal(mayGrid.length, 42);
  const may31 = mayGrid.find((c) => c.day === '2026-05-31');
  assert.equal(may31.rowIndex, 5);
  assert.equal(may31.colIndex, 0);
  assert.equal(may31.isRowStart, true);

  assert.equal(monthRowCount(2026, 7), 6);
  const augGrid = monthGrid(2026, 7, evs, TODAY, '2026-08-31');
  assert.equal(augGrid.length, 42);
  const aug31 = augGrid.find((c) => c.day === '2026-08-31');
  assert.equal(aug31.rowIndex, 5);
  assert.equal(aug31.colIndex, 1);
});

t('multi-day range wraps across week rows and filters rangeAgenda', () => {
  const evs = buildCalendarEvents({ snapshot: snap, res }, { scope: 'all', showTest: false, today: TODAY });
  const last7 = resolvePresetRange('last7', TODAY); // 2026-12-13 (Sun) .. 2026-12-19 (Sat)
  const next7 = resolvePresetRange('next7', TODAY); // 2026-12-19 (Sat) .. 2026-12-25 (Fri) -> wraps rows!
  const decNext7 = monthGrid(2026, 11, evs, TODAY, TODAY, next7);
  const startCell = decNext7.find((c) => c.day === '2026-12-19');
  const wrapCell = decNext7.find((c) => c.day === '2026-12-20');
  const endCell = decNext7.find((c) => c.day === '2026-12-25');
  assert.equal(startCell.inRange, true);
  assert.equal(startCell.isRangeStart, true);
  assert.equal(startCell.isRowEnd, true);
  assert.equal(wrapCell.inRange, true);
  assert.equal(wrapCell.isRowStart, true);
  assert.equal(endCell.inRange, true);
  assert.equal(endCell.isRangeEnd, true);

  const l7Agenda = rangeAgenda(last7, evs);
  assert.ok(l7Agenda.some((e) => e.day === '2026-12-15'));
  assert.ok(l7Agenda.some((e) => e.day === '2026-12-18'));
  assert.ok(!l7Agenda.some((e) => e.day === '2026-12-22'));

  assert.equal(weekGrid('2026-12-22', evs, TODAY, '2026-12-22', next7).length, 7);
  assert.equal(shiftAnchor('2026-12-15', 'month', 1), '2027-01-01');
  assert.equal(shiftAnchor('2026-12-15', 'week', 1), '2026-12-22');
  assert.equal(shiftAnchor('2026-12-15', 'day', -1), '2026-12-14');
  assert.equal(filterCalendarEvents(evs, { kind: 'invoice-due' }).length, 1);
  const sched = upcomingSchedule(evs, TODAY);
  assert.ok(sched.overdue.length >= 2);
  assert.ok(sched.upcoming.length >= 3);
  assert.ok(sched.recentHistory.length >= 1);
});

t('state transitions and rendered HTML (presets, range morph, chevrons, add btn, pastel rows, zero inline style)', () => {
  const workEv = buildCalendarEvents({ snapshot: snap, res }, { scope: 'work', showTest: false, today: TODAY, tz: 'America/New_York' });
  const emptyHtml = renderCalendarHtml([], defaultCalendarState(TODAY), { scope: 'work', today: TODAY, tz: 'America/New_York' });
  assert.match(emptyHtml, /No dated work items yet/);
  assert.match(emptyHtml, /class="cal-shell"/);
  assert.match(emptyHtml, /data-cal-preset="work:nextMonth"/);
  assert.match(emptyHtml, /data-cal-add="work:2026-12-19"/);
  assert.match(emptyHtml, /data-rows="5"/);
  assert.doesNotMatch(emptyHtml, /style="/);

  // Preset selection updates range & heading
  let st = defaultCalendarState(TODAY);
  st = applyCalendarPreset(st, 'next7', TODAY);
  assert.equal(st.activePreset, 'next7');
  assert.deepEqual(st.range, { start: '2026-12-19', end: '2026-12-25' });
  const rangeHtml = renderCalendarHtml(workEv, st, { scope: 'work', today: TODAY, tz: 'America/New_York' });
  assert.match(rangeHtml, /Next 7 days · Dec 19 – Dec 25/);
  assert.match(rangeHtml, /is-in-range/);
  assert.match(rangeHtml, /is-range-start/);
  assert.match(rangeHtml, /is-range-end/);
  assert.match(rangeHtml, /is-row-start/);
  assert.match(rangeHtml, /is-row-end/);
  assert.match(rangeHtml, /cal-ev-row tone-/);
  assert.match(rangeHtml, /cal-chev/);
  assert.match(rangeHtml, /data-job-open="7"/);
  assert.doesNotMatch(rangeHtml, /style="/);

  // Nav preserves active multi-day range
  st = applyCalendarNav(st, 'prev', TODAY);
  assert.equal(st.activePreset, 'next7');
  assert.equal(st.anchorDay, '2026-11-01');

  // Clicking adjacent-month day shifts anchor & updates heading
  st = applyCalendarDay(st, '2026-05-31', TODAY);
  assert.equal(st.activePreset, null);
  assert.equal(st.selectedDay, '2026-05-31');
  assert.equal(st.anchorDay, '2026-05-31');
  const mayHtml = renderCalendarHtml(workEv, st, { scope: 'work', today: TODAY, tz: 'Europe/Berlin' });
  assert.doesNotMatch(mayHtml, /Times in /, "timezone pill removed, lives in Settings (Marco Dec 24)");
  assert.match(mayHtml, /data-rows="6"/);
  assert.match(mayHtml, /May 31/);
  assert.match(mayHtml, /data-cal-add="work:2026-05-31"/);
  assert.doesNotMatch(mayHtml, /style="/);
});

t('3.4.6 pass 4: Work, Messages, and Invoices calendars include sample events labeled Sample with honest counts and $0 money', () => {
  const sampleOnlySnap = {
    version: 2, generatedAt: NOW, example: false, scorecards: [],
    prospects: [
      { id: 'pp', name: 'Porchlight Paws', area: 'Orlando', status: 'Won', found: '2026-12-19', by: 'Marco', note: null, confidence: 'high', nextStep: 'Kickoff', nextStepDue: '2026-12-22', test: true, source: 'Added', hasBody: false },
    ],
    communications: [], projects: [], shelf: [],
  };
  const sampleOnlyRes = {
    now: NOW, snapshot: sampleOnlySnap, receivedAt: NOW, goal: { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true },
    proposals: [],
    jobs: [
      {
        job: { id: 9, client: 'Porchlight Paws', prospectKey: 'prospect:pp', proposalId: null, sprint: 'discovery', phase: 'Kickoff', status: 'Active', priceCents: 40000, startDate: '2026-12-20', dueDate: '2026-12-30', test: true, createdAt: NOW, updatedAt: NOW, ga4: { measurementId: null, connected: false, events: [] } },
        tasks: [
          { id: 1, jobId: 9, title: 'Kickoff audit', owner: 'Marco', status: 'todo', due: '2026-12-23', note: null, sort: 0, createdAt: NOW, updatedAt: NOW, completedAt: null },
        ],
        deliverables: [], handoffs: [], events: [], invoices: [], agreement: null,
      },
    ],
    invoices: [
      { id: 10, number: 'INV-2026-0010', client: 'Porchlight Paws', amountCents: 20000, status: 'draft', issuedDate: '2026-12-20', dueDate: '2026-12-27', paidDate: null, createdAt: NOW, test: true },
    ],
    ops: {
      snoozes: {}, reviewed: {}, notifRead: {}, runner: null, botTokens: null, syncRequestedAt: null,
      sends: [
        { id: 2, key: 'prospect:pp', channel: 'Email', sentDate: '2026-12-19', replyDue: '2026-12-23', template: 'follow-up', body: 'Sample msg', recipient: 'Porchlight Paws', sendKind: 'log-as-sent', outcome: 'Awaiting reply', createdAt: NOW },
      ],
    },
  };
  const workHtml = work(sampleOnlySnap, {
    tab: 'work', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null, now: NOW,
    workView: 'calendar', res: sampleOnlyRes, tz: 'America/New_York',
  });
  assert.match(workHtml, /data-spiral-filter="all" aria-pressed="true">All <span class="sp-filter-n">5</);
  assert.match(workHtml, /0 real · 5 sample dates</);
  assert.match(workHtml, /sp-tile sp-tile-(cell|row) cat-[a-z]+ is-sample/);
  assert.match(workHtml, /Next 3 days/);
  assert.doesNotMatch(workHtml, /style="/);

  const msgCalHtml = messages(sampleOnlySnap, {
    tab: 'messages', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null, now: NOW,
    msgView: 'calendar', res: sampleOnlyRes, tz: 'America/New_York',
  });
  assert.match(msgCalHtml, /All <span class="n">2</);
  assert.match(msgCalHtml, /Next 3 days/);
  assert.match(msgCalHtml, /0 real · 2 sample events</);

  const invEv = buildCalendarEvents({ invoices: sampleOnlyRes.invoices }, { scope: 'invoices', showTest: true, today: TODAY });
  const invCalHtml = renderCalendarHtml(invEv, defaultCalendarState(TODAY), { scope: 'invoices', today: TODAY, tz: 'America/New_York' });
  assert.match(invCalHtml, /All <span class="n">1</);
  assert.match(invCalHtml, /Next 3 days/);
  assert.equal(summarize(sampleOnlyRes.invoices, TODAY).draftCents, 0);
  assert.equal(summarize(sampleOnlyRes.invoices, TODAY).collectedCents, 0);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
