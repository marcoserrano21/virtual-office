// 3.10.0 trust fix guard: Today Iggy queue deduplication, Atelier Hair Salon
// inclusion (In review + send gated + Dec 28 nextStepDue), Scorecards single-source
// truth vs Today/Work/Messages/Invoicing, and runner/record health honesty.
import assert from 'node:assert/strict';
import {
  buildIggyQueue, collectedRevenueDollars, dashboardCounts, iggyQueueHtml,
  runnerCard, runnerStatusLine, scorecards, scorecardTruth, today,
} from '../src/dashboard/view.ts';
import { buildMessageRecords } from '../src/messages-model.ts';
import { autoScorecards, paidTotalCents } from '../src/ops.ts';
import { computeInsights } from '../src/insights.ts';
import { foundingState } from '../src/founding.ts';

const NOW = Date.parse('2026-12-27T18:00:00Z'); // 1:00 PM ET Sun Dec 27, 2026
const TODAY = '2026-12-27';
const GOAL = { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true };

const mkProspect = (overrides) => ({
  id: 'p1', name: 'Prospect One', area: 'Orlando', status: 'Contacted',
  found: '2026-12-21', by: 'Iggy', note: null, confidence: 'high',
  nextStep: null, nextStepDue: null, test: false, source: 'brief', hasBody: false,
  ...overrides,
});
const mkSend = (overrides) => ({
  id: 1, key: 'prospect:p1', channel: 'Email', sentDate: '2026-12-21',
  replyDue: '2026-12-24', template: 'follow-up', body: 'Hello',
  recipient: 'Prospect One', sendKind: 'actually-sent', outcome: 'Awaiting reply',
  createdAt: NOW - 6 * 86_400_000,
  ...overrides,
});
const mkRes = (snap, overrides = {}) => ({
  now: NOW, snapshot: snap, receivedAt: NOW - 2 * 3_600_000, goal: GOAL,
  proposals: [], agreements: [], jobs: [], invoices: [], approvalInvoices: [],
  activity: [], activityAudit: [], taps: [],
  ops: {
    snoozes: {}, reviewed: {}, notifRead: {}, sends: [], syncRequestedAt: null,
    runner: null,
    botTokens: { sharedTokenSet: true, perBotConfigured: 0, perBotTotal: 12, requireBotTokens: false },
    automation: {
      lastTickAt: null, nextTickAt: null, leaseUntil: null, skippedDuplicates: 0,
      alerts: [], backupAt: null, backupSource: null, quotaState: 'ok', killSwitch: false,
    },
  },
  ...overrides,
});
const mkSt = (res, overrides = {}) => ({
  tab: 'today', query: '', prospectStatus: '', commStatus: '', showTest: false,
  week: null, now: NOW, goal: GOAL, tz: 'America/New_York', due: [], taps: [], res,
  ...overrides,
});

const queueCounts = (html) => [...html.matchAll(/class="queue-count[^"]*"[^>]*>(\d+)</g)].map((m) => Number(m[1]));

let n = 0; let fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.error('FAIL', name, '—', e.message); }
}

t('1. Today Iggy queue dedupes across and within groups, preserves priority, counts = rows', () => {
  const snap = {
    version: 2, generatedAt: NOW, example: false, scorecards: [], projects: [], shelf: [],
    prospects: [
      mkProspect({ id: 'leal', name: 'Leal Marston Salon', nextStep: 'Bump email', nextStepDue: '2026-12-29' }),
      mkProspect({ id: 'ub', name: 'UB Hair Salon', status: 'Replied', nextStep: 'Follow up with manager', nextStepDue: TODAY }),
      mkProspect({ id: 'callco', name: 'Call Co', status: 'Replied', nextStep: 'Consultation call', nextStepDue: TODAY }),
      mkProspect({ id: 'futurecall', name: 'Future Call Co', status: 'Replied', nextStep: 'Kickoff call', nextStepDue: '2026-12-28' }),
      mkProspect({ id: 'drafted', name: 'Drafted Co', status: 'Outreach drafted', nextStep: 'First send Dec 28', nextStepDue: '2026-12-28' }),
      mkProspect({ id: 'sample-x', name: 'Sample X', status: 'Contacted', test: true, nextStep: 'Sample follow-up', nextStepDue: '2026-12-28' }),
    ],
    communications: [
      { id: 'ub-1', title: 'UB follow-up', who: 'UB Hair Salon', channel: 'Email', status: 'Follow-up required', updated: TODAY, by: 'Yor', test: false, source: 'brief', hasBody: false },
      { id: 'draft-1', title: 'Drafted Co intro', who: 'Drafted Co', channel: 'Email', status: 'Draft prepared', updated: TODAY, by: 'Yor', test: false, source: 'brief', hasBody: false },
    ],
  };
  const res = mkRes(snap, {
    ops: {
      ...mkRes(snap).ops,
      sends: [
        mkSend({ id: 1, key: 'prospect:leal', recipient: 'Leal Marston Salon', sentDate: '2026-12-22', replyDue: '2026-12-29' }),
        mkSend({ id: 2, key: 'prospect:sample-x', recipient: 'Sample X', sentDate: '2026-12-22', replyDue: '2026-12-29' }),
        mkSend({ id: 3, key: 'comm:ub-1', recipient: 'UB Hair Salon', sentDate: '2026-12-21', replyDue: '2026-12-29' }),
      ],
    },
    activity: [
      { id: 10, date: TODAY, time: '14:00', type: 'business-event', status: 'scheduled', channel: 'Call', title: 'Consultation call', relatedKey: 'prospect:callco', relatedLabel: 'Call Co', test: false, createdAt: NOW, updatedAt: NOW, deletedAt: null },
      { id: 11, date: '2026-12-28', time: '10:00', type: 'business-event', status: 'scheduled', channel: 'Call', title: 'Kickoff call', relatedKey: 'prospect:futurecall', relatedLabel: 'Future Call Co', test: false, createdAt: NOW, updatedAt: NOW, deletedAt: null },
    ],
  });
  const st = mkSt(res, {
    due: [
      { key: 'comm:ub-1', kind: 'comm', title: 'UB follow-up', who: 'UB Hair Salon', reason: 'marked', sentDay: '2026-12-21', dueDay: TODAY, daysOverdue: 0, test: false },
      { key: 'prospect:ub', kind: 'prospect', title: 'UB Hair Salon', who: 'UB Hair Salon', reason: 'no_reply', sentDay: '2026-12-21', dueDay: TODAY, daysOverdue: 0, test: false },
    ],
  });

  const q = buildIggyQueue(snap, st, NOW);
  const all = [...q.due, ...q.calls, ...q.outgoing, ...q.upcoming];
  const ids = all.map((x) => x.identity);
  assert.equal(new Set(ids).size, ids.length, `duplicate queue identities found: ${ids.join(', ')}`);

  // UB appears once (in Due now), not duplicated by prospect.nextStepDue or outgoing Follow-up required
  assert.equal(all.filter((x) => x.subjectKey === 'prospect:ub').length, 1);
  assert.equal(q.due.filter((x) => x.subjectKey === 'prospect:ub').length, 1);

  // Call Co appears once (Due now wins over Consultations for same subject+date)
  assert.equal(all.filter((x) => x.subjectKey === 'prospect:callco').length, 1);
  assert.equal(q.due.some((x) => x.subjectKey === 'prospect:callco'), true);
  assert.equal(q.calls.some((x) => x.subjectKey === 'prospect:callco'), false);

  // Future Call Co dedupes prospect nextStep + scheduled activity on same date
  assert.equal(q.calls.filter((x) => x.subjectKey === 'prospect:futurecall').length, 1);

  // Leal appears once in Coming up (not duplicated between prospect.nextStepDue and message send)
  assert.equal(q.upcoming.filter((x) => x.subjectKey === 'prospect:leal').length, 1);

  // Drafted Co draft stays in Messages to go out; planned Dec 28 send stays in Coming up with honest badge
  assert.equal(q.outgoing.length, 1);
  assert.equal(q.outgoing[0].subjectKey, 'prospect:drafted');
  assert.equal(q.upcoming.filter((x) => x.subjectKey === 'prospect:drafted').length, 1);

  // Sample X never leaks when showTest=false
  assert.equal(all.some((x) => x.subjectKey === 'prospect:sample-x'), false);

  // Exact counts rendered in HTML match deduped group lengths
  const html = iggyQueueHtml(snap, st, NOW);
  assert.deepEqual(queueCounts(html), [q.due.length, q.calls.length, q.outgoing.length, q.upcoming.length]);
  assert.match(html, new RegExp(`tab-n">${q.total}<`));
  assert.equal((html.match(/class="item queue-item"/g) ?? []).length, q.total);
  console.log(`     fixture dedupe: due=${q.due.length}, calls=${q.calls.length}, outgoing=${q.outgoing.length}, upcoming=${q.upcoming.length}, total=${q.total}`);
});

t('2. Atelier Hair Salon (In review, send gated, due Dec 28) appears once in Coming up without truncation or sent mislabel', () => {
  const contacted = [
    ['ub', 'UB Hair Salon', '2026-12-28', 'Replied'],
    ['maid', 'Maid To Clean', '2026-12-28', 'Contacted'],
    ['lams', "Lam's Detailing", '2026-12-28', 'Contacted'],
    ['ad', 'AD Cleaning Orlando', '2026-12-28', 'Contacted'],
    ['trio', 'Trio Salon and Boutique', '2026-12-28', 'Contacted'],
    ['leal', 'Leal Marston Salon', '2026-12-29', 'Contacted'],
    ['frbjj', 'FRBJJ Lake Nona', '2026-12-29', 'Contacted'],
  ];
  const snap = {
    version: 2, generatedAt: NOW, example: false, scorecards: [], projects: [], shelf: [],
    prospects: [
      ...contacted.map(([id, name, due, status]) =>
        mkProspect({ id, name, status, nextStep: 'Dec bump follow-up', nextStepDue: due })),
      mkProspect({
        id: 'atelier-hair-salon',
        name: 'Atelier Hair Salon',
        status: 'In review',
        nextStep: 'First send Dec 28 — founding offer, build approved, send gated on 24h copy + premise re-check',
        nextStepDue: '2026-12-28',
        note: 'Build approved; send gated.',
      }),
      mkProspect({
        id: 'walkthrough-co',
        name: 'Walkthrough Co',
        status: 'In review',
        nextStep: 'Send recorded walkthrough (async, send gated)',
        nextStepDue: '2026-12-28',
      }),
      // Extra future prospects to prove Coming up is NOT truncated at 10
      ...Array.from({ length: 4 }, (_, i) =>
        mkProspect({ id: `extra-${i}`, name: `Extra ${i + 1}`, status: 'In review', nextStep: 'Planned check-in', nextStepDue: '2026-12-30' })),
    ],
    communications: [],
  };
  const sends = contacted.map(([id, name], i) =>
    mkSend({ id: i + 1, key: `prospect:${id}`, recipient: name, sentDate: '2026-12-21', replyDue: '2026-12-24' }));
  const res = mkRes(snap, { ops: { ...mkRes(snap).ops, sends } });
  const st = mkSt(res);

  const q = buildIggyQueue(snap, st, NOW);
  assert.equal(q.due.length, 0);
  assert.equal(q.calls.length, 0, 'recorded walkthrough must not be routed to Consultations and calls');
  assert.equal(q.upcoming.length, 13, 'all 13 future obligations appear (no silent slice(0,10))');

  const atelierRows = q.upcoming.filter((x) => x.subjectKey === 'prospect:atelier-hair-salon');
  assert.equal(atelierRows.length, 1);
  assert.equal(atelierRows[0].dueDay, '2026-12-28');
  assert.equal(atelierRows[0].badgeText, 'Send gated · not sent');
  assert.match(atelierRows[0].sub, /In review/);
  assert.doesNotMatch(atelierRows[0].badgeText, /^Sent$/i);

  // Date order: Dec 28 items precede Dec 29 and Dec 30 items
  const dec28Idx = q.upcoming.findIndex((x) => x.subjectKey === 'prospect:atelier-hair-salon');
  const dec29Idx = q.upcoming.findIndex((x) => x.dueDay === '2026-12-29');
  assert.ok(dec28Idx >= 0 && dec28Idx < dec29Idx, 'Atelier (Dec 28) sorts ahead of Dec 29 items');

  // Recorded walkthrough stays in Coming up with honest gate label
  assert.equal(q.upcoming.filter((x) => x.subjectKey === 'prospect:walkthrough-co').length, 1);

  const html = iggyQueueHtml(snap, st, NOW);
  assert.match(html, /Atelier Hair Salon/);
  assert.match(html, /Send gated · not sent/);
  assert.deepEqual(queueCounts(html), [0, 0, 0, 13]);
});

t('3. Scorecards truth matches Today/Work/Messages/Invoicing (7 sends, 1 reply, 0 due, 3 open / 0 claimed, $0)', () => {
  const contacted = [
    ['ub', 'UB Hair Salon', '2026-12-28', 'Replied'],
    ['maid', 'Maid To Clean', '2026-12-28', 'Contacted'],
    ['lams', "Lam's Detailing", '2026-12-28', 'Contacted'],
    ['ad', 'AD Cleaning Orlando', '2026-12-28', 'Contacted'],
    ['trio', 'Trio Salon and Boutique', '2026-12-28', 'Contacted'],
    ['leal', 'Leal Marston Salon', '2026-12-29', 'Contacted'],
    ['frbjj', 'FRBJJ Lake Nona', '2026-12-29', 'Contacted'],
  ];
  const legacySc = {
    week: '2026-12-14',
    funnel: {
      prospects: { week: 7, total: 7 }, qualified: { week: 7, total: 7 }, approved: { week: 7, total: 7 },
      sent: { week: 8, total: 8 }, discovery: { week: 0, total: 0 }, proposals: { week: 0, total: 0 },
      clients: { week: 0, total: 0 }, delivered: { week: 0, total: 0 }, revenue: { week: 1500, total: 1500 },
    },
    hours: { used: null, planned: null, max: null }, blocker: null, next: null, source: 'legacy', hasBody: false,
  };
  const snap = {
    version: 2, generatedAt: NOW, example: false, scorecards: [legacySc], projects: [], shelf: [],
    prospects: [
      ...contacted.map(([id, name, due, status]) =>
        mkProspect({ id, name, status, found: '2026-12-21', nextStep: 'Bump follow-up', nextStepDue: due })),
      mkProspect({
        id: 'atelier-hair-salon', name: 'Atelier Hair Salon', status: 'In review',
        found: '2026-12-26', nextStep: 'First send Dec 28 (send gated)', nextStepDue: '2026-12-28',
      }),
      mkProspect({ id: 'sample-co', name: 'Sample Co', status: 'Contacted', test: true, found: '2026-12-21' }),
    ],
    communications: [],
  };
  const sends = [
    ...contacted.map(([id, name], i) =>
      mkSend({ id: i + 1, key: `prospect:${id}`, recipient: name, sentDate: '2026-12-21', replyDue: '2026-12-24', sendKind: 'actually-sent' })),
    // Reply MUST count as reply, NOT as an 8th send
    mkSend({ id: 99, key: 'prospect:ub', recipient: 'UB Hair Salon', sentDate: '2026-12-22', replyDue: '2026-12-25', sendKind: 'reply', outcome: 'Replied' }),
    // Sample send excluded from real counts
    mkSend({ id: 100, key: 'prospect:sample-co', recipient: 'Sample Co', sentDate: '2026-12-22', replyDue: '2026-12-24', sendKind: 'log-as-sent' }),
  ];
  const invoices = [
    { id: 1, number: 'INV-2026-0001', client: 'Void Co', amountCents: 40000, status: 'void', issuedDate: '2026-12-10', dueDate: '2026-12-20', paidDate: null, createdAt: NOW },
    { id: 2, number: 'INV-2026-0002', client: 'Sample Co', amountCents: 40000, status: 'paid', issuedDate: '2026-12-10', dueDate: '2026-12-20', paidDate: '2026-12-12', test: true, createdAt: NOW },
    { id: 3, number: 'INV-2026-0003', client: 'Deleted Co', amountCents: 60000, status: 'paid', issuedDate: '2026-12-10', dueDate: '2026-12-20', paidDate: '2026-12-12', deletedAt: NOW, createdAt: NOW },
  ];
  const res = mkRes(snap, { invoices, ops: { ...mkRes(snap).ops, sends } });
  const st = mkSt(res, { tab: 'scorecards' });

  const truth = scorecardTruth(snap, st, NOW);
  const counts = dashboardCounts(snap, false, st);
  const queue = buildIggyQueue(snap, st, NOW);
  const auto = autoScorecards({
    prospects: snap.prospects, communications: snap.communications, proposals: [], agreements: [],
    jobs: [], invoices, taps: [], sends,
  }, NOW);
  const insights = computeInsights({
    snapshot: snap, receivedAt: res.receivedAt, goal: GOAL,
    proposals: [], agreements: [], jobs: [], invoices, taps: [], due: [], sends, now: NOW,
  });

  assert.equal(truth.prospectsInPlay, 8);
  assert.equal(truth.prospectsInPlay, counts.prospectsInPlay);
  assert.equal(truth.sends, 7, 'reply sendKind must not inflate outreach sends to 8');
  assert.equal(truth.replies, 1, 'UB reply status + reply record dedupes to 1');
  assert.equal(truth.followupsDue, 0, 'prospect nextStepDue Dec 28/29 prevents false due-today count');
  assert.equal(truth.followupsDue, queue.due.length);
  assert.equal(truth.founding.open, 3);
  assert.equal(truth.founding.claimed, 0);
  assert.equal(truth.collectedDollars, 0);
  assert.equal(collectedRevenueDollars(snap, invoices), 0);
  assert.equal(paidTotalCents(invoices), 0);
  assert.equal(auto[0].sent, 7);
  assert.equal(auto[0].replies, 1);
  assert.equal(auto[0].paidCents, 0);
  assert.equal(insights.followups.overdueCount, 0, 'Insights respects prospect nextStepDue Dec 28/29');
  assert.equal(insights.followups.dueTodayCount, 0);
  assert.equal(insights.messaging.loggedSends, 7);
  assert.equal(insights.revenue.collectedCents, 0);

  // Also ensure empty invoices array [] returns $0, NOT legacy $1,500 or Unknown
  assert.equal(collectedRevenueDollars(snap, []), 0);
  // Real founding ignores sample paid invoice
  assert.equal(foundingState({ proposals: [], agreements: [], jobs: [], invoices }).open, 3);

  // Rendered Scorecards HTML checks
  const html = scorecards(snap, st);
  assert.match(html, /<p class="big">\$0 /);
  assert.match(html, /Recorded payments only/);
  assert.match(html, /3 founding spots open/);
  assert.match(html, /0 of 3 claimed/);
  assert.match(html, /Outreach sent<\/span><span class="stat-value">7<\/span><span class="stat-note">1 reply logged/);
  assert.match(html, /Follow-ups due<\/span><span class="stat-value">0<\/span>/);
  assert.match(html, /Record health archive: legacy manual scorecards \(1\), read-only/);
  assert.match(html, /Legacy, read-only/);
  assert.doesNotMatch(html, /<p class="big">\$1,500/);
  assert.doesNotMatch(html, /<p class="big unk">Unknown/);
});

t('4. Runner and record health truth strings (never fake automation; real heartbeat when set)', () => {
  const snap = { version: 2, generatedAt: NOW, example: false, scorecards: [], prospects: [], communications: [], projects: [], shelf: [] };
  const unscheduledRes = mkRes(snap, {
    sync: { postAt: null, checkAt: null, todayAt: null, externalAt: null, open: [] },
    receivedAt: null,
  });
  const unscheduledSt = mkSt(unscheduledRes);

  const rc = runnerCard(unscheduledSt);
  assert.match(rc, /Never \(not scheduled\)/);
  assert.match(rc, /Unknown until heartbeat/);
  assert.match(rc, /Never ran \(not scheduled\)/);
  assert.match(rc, /Not recorded \(unknown\)/);
  assert.match(rc, /No backup recorded/);
  assert.match(rc, /0 of 12 configured/);
  assert.match(rc, /Activation blocker \(Marco gate\)/);
  assert.match(rc, /docs\/ACTIVATION\.md/);
  assert.doesNotMatch(rc, /Scheduled every 5m/);

  const line = runnerStatusLine(unscheduledSt);
  assert.match(line, /Sync never · Runner not scheduled/);

  const todayHtml = today(snap, unscheduledSt);
  assert.match(todayHtml, /Unknown until heartbeat/);
  assert.match(todayHtml, /Never ran \(not scheduled\)/);

  const scHtml = scorecards(snap, { ...unscheduledSt, tab: 'scorecards' });
  assert.match(scHtml, /Not synced · freshness unknown/);
  assert.match(scHtml, /Never ran \(not scheduled\)/);

  // Now with real heartbeat, external import, and KV backup
  const liveRes = mkRes(snap, {
    sync: { postAt: NOW - 30 * 60_000, checkAt: null, todayAt: NOW - 30 * 60_000, externalAt: Date.parse('2026-12-21T15:00:00Z'), open: [] },
    receivedAt: NOW - 30 * 60_000,
    ops: {
      ...mkRes(snap).ops,
      runner: { lastRunAt: NOW - 5 * 60_000, queueDepth: 3, researchPending: 1, agentTasks: 2, note: null },
      automation: {
        lastTickAt: NOW - 4 * 60_000, nextTickAt: NOW + 60_000, leaseUntil: null, skippedDuplicates: 0,
        alerts: [], backupAt: NOW - 20 * 60_000, backupSource: 'kv', quotaState: 'ok', killSwitch: false,
      },
    },
  });
  const liveCard = runnerCard(mkSt(liveRes));
  assert.match(liveCard, /3 \(1 research, 2 agent tasks\)/);
  assert.match(liveCard, /Briefs last imported/);
  assert.match(liveCard, /kv/);
  assert.doesNotMatch(liveCard, /Unknown until heartbeat/);
  assert.doesNotMatch(liveCard, /Never \(not scheduled\)/);
});

t('5. Message records count agrees with Scorecards outreach sends', () => {
  const snap = {
    version: 2, generatedAt: NOW, example: false, scorecards: [], projects: [], shelf: [],
    prospects: [
      mkProspect({ id: 'a', name: 'Alpha' }),
      mkProspect({ id: 'b', name: 'Beta' }),
    ],
    communications: [],
  };
  const sends = [
    mkSend({ id: 1, key: 'prospect:a', recipient: 'Alpha', sendKind: 'actually-sent' }),
    mkSend({ id: 2, key: 'prospect:b', recipient: 'Beta', sendKind: 'log-as-sent' }),
    mkSend({ id: 3, key: 'prospect:a', recipient: 'Alpha', sendKind: 'reply' }),
  ];
  const res = mkRes(snap, { ops: { ...mkRes(snap).ops, sends } });
  const built = buildMessageRecords(snap, res, false);
  const truth = scorecardTruth(snap, mkSt(res), NOW);
  assert.equal(built.records.filter((r) => r.statusKind === 'log-as-sent' || r.statusKind === 'actually-sent').length, truth.sends);
  assert.equal(truth.sends, 2);
  assert.equal(truth.replies, 1);
});

console.log(`\ntrust-queue: ${n - fails}/${n} passed`);
if (fails) process.exit(1);
