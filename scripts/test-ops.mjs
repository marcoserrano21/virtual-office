// 3.2 ops tests: money+age inbox, dedupe, snooze/review gates, Today count
// single source, templates/reply-due, notifications, auto-scorecards, payment
// links, unified Ready, ops store (node:sqlite, same SQL as the Durable Object).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { approvalInboxHtml, inboxCount, inboxItems, jobWorkspaceHtml, jobsSectionHtml, nextAction, overdueCount, prospectJobSectionHtml } from '../src/dashboard/jobs-view.ts';
import { ageLabel, autoScorecards, inboxScore, outstandingCents, paidTotalCents, parseHeartbeat, parseOpsInput, parseSendInput, renderTemplate, replyDueFor } from '../src/ops.ts';
import { collectedRevenueDollars, dashboardCounts, digestText, kpis, notifications, runnerCard, tabCounts, testBreakdownNote, testCount, testRowBreakdown, today, work, scorecards, scorecardVerdict, startGuideHtml, messages, projects, noData, composeRecipientsHtml, dashboardSkeletonHtml, rankPaletteCommands } from '../src/dashboard/view.ts';
import { dedupeSyncedText, infoHtml, itemInfo } from '../src/dashboard/detail.ts';
import { followupSection } from '../src/dashboard/taps-view.ts';
import { boardHtml, staleNote } from '../src/dashboard/board-view.ts';
import { findPlaceholders, placeholderBlock } from '../src/placeholder-lint.ts';
import { greetingName } from '../src/ops.ts';
import { invoiceLines, lineTotalCents, parseLineItems, summarize } from '../src/invoicing-model.ts';
import { filterReady, parseInvoiceInput, parsePaymentLink, readyFromJobs, unifyReady, voidedReadyFromJobs } from '../src/invoicing-model.ts';
import { ensureOpsSchema, readOps, applyOpsAction, recordSend, recordHeartbeat } from '../worker/ops-store.ts';
import { ensureInvoiceSchema, createInvoice, readInvoices } from '../worker/invoice-store.ts';

let n = 0, fails = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }

const NOW = Date.UTC(2026, 11, 17, 21, 0); // Dec 17 2026 ET afternoon
const DAY = 86_400_000;
const snap = {
  version: 2, generatedAt: NOW, example: false, scorecards: [],
  prospects: [{ id: 'acme', name: 'Acme', area: null, status: 'Recommended', found: '2026-12-15', by: null, note: null, confidence: null, test: false, source: null, hasBody: false }],
  communications: [
    { id: 'm1', title: 'Outreach', who: 'Acme', channel: 'Email', status: "Awaiting Marco's approval", updated: '2026-12-10', by: null, test: false, source: null, hasBody: false },
    { id: 'm2', title: 'Check-in', who: 'Beta', channel: 'Email', status: 'Follow-up required', updated: '2026-12-16', by: null, test: false, source: null, hasBody: false },
  ],
  projects: [], shelf: [],
};
const job = (over = {}) => ({
  job: { id: 1, client: 'Acme', prospectKey: 'prospect:acme', proposalId: 3, sprint: 'discovery', priceCents: 60000, status: 'Active', phase: 'Findings', ga4: { measurementId: null, connected: false, events: [{ name: 'a', done: false }, { name: 'b', done: false }, { name: 'c', done: false }] }, startDate: '2026-12-10', dueDate: '2026-12-20', createdAt: NOW - 7 * DAY, updatedAt: NOW - DAY, ...over },
  tasks: [
    { id: 1, jobId: 1, title: 'Kickoff', owner: 'Marco', status: 'done', due: null, note: null, sort: 0, createdAt: NOW - 7 * DAY, updatedAt: NOW - 6 * DAY, completedAt: NOW - 6 * DAY },
    { id: 2, jobId: 1, title: 'Findings report', owner: 'Agent', status: 'blocked', due: null, note: null, sort: 1, createdAt: NOW - 7 * DAY, updatedAt: NOW - 2 * DAY, completedAt: null },
  ],
  deliverables: [1, 2, 3].map((v) => ({ id: v, jobId: 1, type: 'Documentation', title: 'Findings report', url: null, content: 'x', version: v, addedBy: 'Agent', status: 'Draft', createdAt: NOW - (4 - v) * DAY, updatedAt: NOW - DAY })),
  handoffs: [{ id: 9, jobId: 1, status: 'Draft', summary: 'Wrap-up', nextSteps: '', missing: [], override: false, createdAt: NOW - DAY, updatedAt: NOW - DAY }],
  events: [], invoices: [], agreement: null,
});
const res = (over = {}) => ({
  now: NOW, snapshot: snap, receivedAt: NOW - 10 * DAY, goal: { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true },
  proposals: [{ id: 3, prospectKey: 'prospect:acme', clientName: 'Acme', company: null, projectName: 'Acme Design', coreProblem: 'x', problemDetail: 'y', sprint: 'design', founding: false, successOutcome: 'a', primaryOutcome: 'b', operationalOutcome: 'c', measurementOutcome: 'd', metrics: [], status: 'draft', priceCents: 150000, date: '2026-12-14', validUntil: '2027-01-13', createdAt: NOW - 3 * DAY, updatedAt: NOW - 3 * DAY }],
  agreements: [], jobs: [job()], approvalInvoices: [{ id: 4, number: 'INV-2026-0004', client: 'Beta', amountCents: 30000, status: 'draft', createdAt: NOW - 5 * 3_600_000, dueDate: '2026-12-31' }],
  invoices: [{ id: 5, number: 'INV-2026-0005', client: 'Gamma', amountCents: 100000, status: 'sent', issuedDate: '2026-11-20', dueDate: '2026-12-04', paidDate: null, createdAt: NOW - 27 * DAY }],
  ops: { snoozes: {}, reviewed: {}, notifRead: {}, sends: [], runner: null, botTokens: { sharedTokenSet: true, perBotConfigured: 2, perBotTotal: 9, requireBotTokens: false } },
  sync: { postAt: NOW - 10 * DAY, checkAt: null, open: [] },
  taps: [], ...over,
});
const st = { tab: 'today', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null, now: NOW, res: res(), board: null, due: [], taps: [] };

t('inbox sorts by money and age, not type', () => {
  const items = inboxItems(snap, res(), false, NOW);
  assert.equal(items[0].key, 'proposal:3', '$1,500 proposal first');
  assert.ok(inboxScore(150000, NOW - DAY, NOW) > inboxScore(40000, NOW - 7 * DAY, NOW));
  assert.ok(inboxScore(0, NOW - 101 * DAY, NOW) > inboxScore(150000, NOW, NOW), 'old $0 rows eventually surface');
  assert.equal(ageLabel(NOW - 3 * DAY, NOW), '3 days old');
});
t('deliverables dedupe to latest version with context', () => {
  const items = inboxItems(snap, res(), false, NOW);
  const d = items.filter((i) => i.kind === 'Deliverable');
  assert.equal(d.length, 1);
  assert.match(d[0].sub, /v3 latest · 2 older versions grouped/);
});
t('proposal and handoff Approve locked until opened/reviewed (Open is primary)', () => {
  const html = approvalInboxHtml(snap, res(), false, NOW);
  assert.match(html, /data-approve="proposal:3" disabled/);
  assert.match(html, /data-approve="handoff:9" disabled/);
  assert.match(html, /Open and review/);
  const reviewed = res({ ops: { ...res().ops, reviewed: { 'proposal:3': NOW, 'handoff:9': NOW } } });
  const html2 = approvalInboxHtml(snap, reviewed, false, NOW);
  assert.match(html2, /data-approve="proposal:3"/);
  assert.doesNotMatch(html2, /bulk/i.test(html2) ? /data-bulk/ : /data-bulk/);
  assert.match(html2, /No bulk approve/);
});
t('snoozed items leave the count and list under Snoozed', () => {
  const snoozed = res({ ops: { ...res().ops, snoozes: { 'proposal:3': NOW + DAY } } });
  assert.equal(inboxCount(snap, snoozed, false, NOW), inboxCount(snap, res(), false, NOW) - 1);
  const html = approvalInboxHtml(snap, snoozed, false, NOW);
  assert.match(html, /Snoozed \(1\)/);
  assert.match(html, /data-unsnooze="proposal:3"/);
  assert.match(html, /data-snooze="invoice:4:1"/);
  assert.match(html, /data-snooze="invoice:4:7"/);
});
t('inbox cards max 2 visible actions, snooze only in 3-dot menu', () => {
  const html = approvalInboxHtml(snap, res(), false, NOW);
  assert.doesNotMatch(html, /Snooze 1d|>1w</);
  assert.match(html, /role="menuitem" class="menu-act" data-snooze="invoice:4:1">Snooze 1 day</);
  assert.match(html, /role="menuitem" class="menu-act" data-snooze="invoice:4:7">Snooze 1 week</);
  assert.match(html, /aria-haspopup="menu"/);
  for (const card of html.split('<li class="item inbox-item">').slice(1)) {
    const acts = card.split('inbox-acts')[1]?.split('</li>')[0] ?? '';
    const visible = acts.split('<details class="act-menu">')[0];
    assert.ok((visible.match(/class="btn /g) ?? []).length <= 1, 'one primary button visible');
  }
});
t('Today tab count equals inbox count exactly (single source)', () => {
  const counts = tabCounts(snap, false, st);
  assert.equal(counts.today.n, inboxCount(snap, st.res, false, NOW, []));
  const html = today(snap, st);
  assert.match(html, new RegExp(`aria-label="${counts.today.n} waiting"`));
});
t('job drawer: pinned next action, phase pills only, folds', () => {
  const html = jobWorkspaceHtml(job());
  assert.match(html, /job-next-pin/);
  assert.match(html, /Next: Unblock/);
  assert.doesNotMatch(html, /data-job-phase-select|<select[^>]*phase/);
  assert.match(html, /data-job-phase="Findings"[^>]*aria-current="step"/);
  assert.match(html, /<details class="job-fold"><summary>Agreement<\/summary>/);
  assert.equal(nextAction(job({ status: 'Active' })).label, 'Unblock');
  const noBlock = job(); noBlock.tasks = noBlock.tasks.filter((x) => x.status !== 'blocked');
  assert.equal(nextAction(noBlock).label, 'Approve deliverable');
});
t('work: prospects before jobs, board/list text labels', () => {
  const html = work(snap, { ...st, tab: 'work', boardKind: 'prospect', workView: 'list', board: null });
  assert.ok(html.indexOf('data-view="board"') < html.indexOf('id="jobs-h"'), 'pipeline before jobs');
  assert.match(html, /view-lbl">Board</);
  assert.match(html, /view-lbl">List</);
});
t('templates, reply due +3 business days, send validation', () => {
  assert.match(renderTemplate('follow-up', { name: 'Alex', project: 'the site' }), /Hi Alex/);
  assert.equal(replyDueFor('2026-12-17'), '2026-12-22'); // Thu -> Fri, Mon, Tue
  assert.equal(parseSendInput({ key: 'comm:m1', channel: 'Email', sentDate: '2026-12-17', template: 'follow-up' }, NOW).ok, true);
  assert.equal(parseSendInput({ key: 'comm:m1', channel: 'Pigeon' }, NOW).ok, false);
  assert.equal(parseSendInput({ key: 'comm:m1', channel: 'Email', sentDate: '2027-01-01' }, NOW).ok, false);
  const html = messages(snap, st);
  assert.match(html, /Write message…/); assert.match(html, /Log as sent \(doesn't send\)/);
  assert.match(html, /Reply due 3 business days/);
});
t('notifications: approval, blocked 24h, follow-up, overdue; digest', () => {
  const list = notifications(snap, { ...st, due: [{ key: 'comm:m2', title: 'Check-in', who: 'Beta', sentDay: '2026-12-10', daysOverdue: 2, reason: 'rule', test: false }] });
  const kinds = new Set(list.map((x) => x.kind));
  assert.ok(kinds.has('Approval needed') && kinds.has('Blocked over 24h') && kinds.has('Follow-up due') && kinds.has('Invoice overdue'), [...kinds].join(','));
  assert.match(digestText(list, NOW), /in-app only/);
  const read = notifications(snap, { ...st, res: res({ ops: { ...res().ops, notifRead: Object.fromEntries(list.map((x) => [x.key, NOW])) } }) });
  assert.ok(read.every((x) => x.read || x.kind === 'Follow-up due'));
});
t('auto-scorecards count records; legacy stays read-only', () => {
  const weeks = autoScorecards({
    prospects: snap.prospects, proposals: res().proposals, agreements: [],
    jobs: [job()], invoices: [{ id: 1, number: 'I', client: 'A', amountCents: 30000, status: 'paid', issuedDate: '2026-12-14', dueDate: '2026-12-28', paidDate: '2026-12-16', createdAt: NOW }],
    taps: [{ id: 1, key: 'project:x', kind: 'hours', value: { hours: 4, week: '2026-12-14' }, at: NOW, undoneAt: null }],
    sends: [{ id: 1, key: 'comm:m1', channel: 'Email', sentDate: '2026-12-16', replyDue: '2026-12-21', template: null, createdAt: NOW }],
  }, NOW);
  assert.equal(weeks[0].week, '2026-12-14');
  assert.equal(weeks[0].prospects, 1);
  assert.equal(weeks[0].sent, 1);
  assert.equal(weeks[0].paidCents, 30000);
  assert.equal(weeks[0].hours, 4);
  const html = scorecards(snap, st);
  assert.match(html, /counted for you/);
  assert.match(html, /No manual scorecard entry/);
});
t('payment link https validation and invoice input', () => {
  assert.equal(parsePaymentLink('https://invoice.stripe.com/i/acct_1').ok, true);
  assert.equal(parsePaymentLink('http://invoice.stripe.com/x').ok, false);
  assert.equal(parsePaymentLink('https://user:pass@example.com/x').ok, false);
  assert.equal(parsePaymentLink('javascript:alert(1)').ok, false);
  assert.equal(parsePaymentLink('').value, null);
  const inv = parseInvoiceInput({ client: 'A', description: 'Work', amountCents: 100, paymentLink: 'https://pay.example.com/1' }, NOW);
  assert.equal(inv.ok, true, inv.error);
  assert.equal(inv.value.paymentLink, 'https://pay.example.com/1');
});
t('ready unified: job halves + projects, biggest first', () => {
  const delivered = job({ status: 'Delivered' });
  delivered.invoices = [{ kind: 'deposit', status: 'paid' }];
  const ready = unifyReady([
    ...readyFromJobs([delivered]),
    { projectKey: 'project:p1', projectTitle: 'Site', client: 'Beta', amountCents: 90000, updated: null, source: 'project' },
  ]);
  assert.equal(ready[0].source, 'project');
  assert.equal(ready[1].invoiceKind, 'final');
  assert.equal(ready[1].amountCents, 30000);
  const active = readyFromJobs([job()]);
  assert.deepEqual(active.map((r) => r.invoiceKind), ['deposit'], 'final not ready until delivered');
});
t('ops input + heartbeat validation', () => {
  assert.equal(parseOpsInput({ action: 'snooze', key: 'proposal:3', days: 7 }).ok, true);
  assert.equal(parseOpsInput({ action: 'snooze', key: 'proposal:3', days: 3 }).ok, false);
  assert.equal(parseOpsInput({ action: 'reviewed', key: 'evil' }).ok, false);
  assert.equal(parseHeartbeat({ queueDepth: 3, researchPending: 1, agentTasks: 2 }).ok, true);
  assert.equal(parseHeartbeat({ queueDepth: -1 }).ok, false);
});
t('ops store: snooze/review/read/send/heartbeat persist (additive SQL)', () => {
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...args) => db.prepare(sql).all(...args);
  ensureOpsSchema(q); ensureOpsSchema(q); // idempotent
  applyOpsAction(q, { action: 'snooze', key: 'proposal:3', days: 1 }, NOW);
  applyOpsAction(q, { action: 'reviewed', key: 'handoff:9' }, NOW);
  applyOpsAction(q, { action: 'notif-read-all', keys: ['a', 'b'] }, NOW);
  const send = recordSend(q, { key: 'comm:m1', channel: 'Email', sentDate: '2026-12-17', template: 'follow-up' }, NOW);
  assert.equal(send.replyDue, '2026-12-22');
  recordHeartbeat(q, { queueDepth: 2, researchPending: 1, agentTasks: 1, note: null }, NOW);
  const ops = readOps(q, NOW);
  assert.ok(ops.snoozes['proposal:3'] > NOW);
  assert.equal(ops.reviewed['handoff:9'], NOW);
  assert.equal(ops.sends.length, 1);
  assert.equal(ops.runner.queueDepth, 2);
  // expired snooze prunes
  assert.deepEqual(readOps(q, NOW + 2 * DAY).snoozes, {});
});
t('invoice store: payment_link additive column round-trips', () => {
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...args) => db.prepare(sql).all(...args);
  ensureInvoiceSchema(q); ensureInvoiceSchema(q);
  const made = createInvoice(q, {
    client: 'A', projectKey: null, projectTitle: null, description: 'Work', amountCents: 500,
    issuedDate: '2026-12-17', dueDate: '2026-12-31', status: 'draft', notes: null,
    paymentLink: 'https://pay.example.com/1', lineItems: null, clientId: null,
  }, NOW);
  assert.equal(made.invoice.paymentLink, 'https://pay.example.com/1');
  assert.equal(readInvoices(q)[0].paymentLink, 'https://pay.example.com/1');
});
t('runner card labels activations honestly', () => {
  const html = today(snap, st);
  assert.match(html, /stale, numbers may be old/); assert.match(html, /data-sync-now>Sync now</);
  assert.match(html, /Not scheduled yet\. Needs a production token/);
  assert.match(html, /Per-bot tokens/);
  assert.match(html, /2 of 9 configured/);
  assert.match(html, /Stripe is live/);
  assert.doesNotMatch(html, /push notification|email notification/i);
});

t('3.3 placeholder lint blocks bracket/TBD/lorem, allows markdown links', () => {
  assert.deepEqual(findPlaceholders('Hi [CLIENT NAME], due TBD. Lorem ipsum.').map((x) => x.match), ['[CLIENT NAME]', 'TBD', 'Lorem ipsum']);
  assert.match(placeholderBlock('Fix {name} first'), /placeholder text/);
  assert.equal(placeholderBlock('See [the site](https://example.com) for details.'), null);
});
t('3.3 greeting never uses a business name', () => {
  assert.equal(greetingName('Example River Florist'), 'there');
  assert.equal(greetingName('Acme LLC'), 'there');
  assert.equal(greetingName('Alex Rivera'), 'Alex');
  assert.match(renderTemplate('follow-up', { name: 'Example River Florist' }), /^Hi there,/);
});
t('3.3 approval footer on message/proposal/deliverable/handoff rows', () => {
  const html = approvalInboxHtml(snap, res(), false, NOW, []);
  assert.match(html, /data-msg-approve="comm:m1"[^>]*>Approve</);
  assert.match(html, /data-msg-changes="comm:m1"[^>]*>Request changes</);
  assert.match(html, /data-copy-draft="message:comm:m1"[^>]*>Copy draft</);
  assert.match(html, /data-copy-draft="proposal:3"/);
  assert.match(html, /data-copy-draft="deliverable:1:3"/);
  assert.match(html, /data-copy-draft="handoff:9"/);
  assert.doesNotMatch(html, />Mark sent</);
});
t('3.3 counts: one source, work includes open jobs, closed excluded from in-play', () => {
  const c = dashboardCounts(snap, false, st);
  assert.equal(c.today, tabCounts(snap, false, st).today.n);
  assert.equal(c.prospectsInPlay, 1);
  assert.equal(c.openJobs, 1);
  assert.equal(c.work, c.prospectsInPlay + c.openProjects + c.openJobs);
});

t('3.4 compose To list includes prospects + jobs + stage filter, and parseSendInput accepts job:<id>', () => {
  assert.equal(parseSendInput({ key: 'job:1', channel: 'Email', sentDate: '2026-12-17' }, NOW).ok, true);
  assert.equal(parseSendInput({ key: 'prospect:acme', channel: 'DM', sentDate: '2026-12-17' }, NOW).ok, true);
  const all = composeRecipientsHtml(snap, res(), false, '');
  assert.match(all, /value="prospect:acme"/);
  assert.match(all, /value="job:1"/);
  assert.match(all, /value="comm:m1"/);
  const filtered = composeRecipientsHtml(snap, res(), false, 'Recommended');
  assert.match(filtered, /value="prospect:acme"/);
  assert.doesNotMatch(filtered, /value="job:1"/);
  const jobFiltered = composeRecipientsHtml(snap, res(), false, 'Active');
  assert.match(jobFiltered, /value="job:1"/);
  assert.doesNotMatch(jobFiltered, /value="prospect:acme"/);
});

t('3.4 dedupe synced text avoids repeating prospect note/why verbatim twice', () => {
  const body = '# Brief\n\n## Why them\n\n- Orders come in by phone only and customers drop off.\n\n## Details\n\n- Busy around holidays.\n- Busy around holidays.';
  const cleaned = dedupeSyncedText(body, 'Orders come in by phone only and customers drop off.');
  assert.doesNotMatch(cleaned, /Orders come in by phone only/);
  assert.doesNotMatch(cleaned, /## Why them/, 'orphaned Why heading removed');
  assert.equal((cleaned.match(/Busy around holidays/g) ?? []).length, 1, 'duplicate line deduped');
  assert.equal(dedupeSyncedText('Orders come in by phone only and customers drop off.', 'Orders come in by phone only and customers drop off.'), '');
});

t('3.4 dashboard loading skeleton renders structured placeholder instead of blank text', () => {
  const sk = dashboardSkeletonHtml();
  assert.match(sk, /role="status"/);
  assert.match(sk, /aria-busy="true"/);
  assert.match(sk, /class="skeleton"/);
  for (const tab of ['today', 'work', 'messages', 'scorecards']) {
    const tsk = dashboardSkeletonHtml(tab);
    assert.match(tsk, /aria-busy="true"/, tab);
    assert.match(tsk, /class="skeleton\b/, tab);
  }
  assert.match(dashboardSkeletonHtml('work'), /class="board"/);
  assert.match(dashboardSkeletonHtml('messages'), /class="list"/);
  assert.match(dashboardSkeletonHtml('scorecards'), /class="stats kpis"/);
});

t('3.4 polish: Today start guide teaches next step + single-column glossary without Marco or extra h2', () => {
  const emptySnap = { ...snap, prospects: [], communications: [], projects: [] };
  const emptyRes = res({ proposals: [], agreements: [], jobs: [], approvalInvoices: [], invoices: [] });
  const guideEmpty = startGuideHtml(emptySnap, { ...st, res: emptyRes, due: [] }, NOW);
  assert.match(guideEmpty, /Add your first prospect/);
  assert.match(guideEmpty, /data-add-prospect/);
  for (const term of ['Stage', 'Confidence', 'Founding slot', 'Step-up unlock', 'Sync', 'Runner']) {
    assert.match(guideEmpty, new RegExp(`<dt>${term}</dt>`), term);
  }
  assert.doesNotMatch(guideEmpty, /<h2\b/);
  assert.doesNotMatch(guideEmpty.replace(/<[^>]+>/g, ' '), /Marco/);
  const guideInbox = startGuideHtml(snap, st, NOW);
  assert.match(guideInbox, /Review inbox/);
  const fuOnly = startGuideHtml(emptySnap, { ...st, res: emptyRes, due: [{ key: 'comm:m1', title: 'Hi', who: 'Beta', sentDay: '2026-12-10', dueDay: '2026-12-15', daysOverdue: 1, reason: 'rule', test: false }] }, NOW);
  assert.match(fuOnly, /Open follow-ups/);
  const caughtUp = startGuideHtml({ ...snap, communications: [] }, { ...st, res: emptyRes, due: [] }, NOW);
  assert.match(caughtUp, /caught up for today/i);
  const overdueJob = job({ dueDate: '2026-12-01', status: 'Active' });
  const guideOverdue = startGuideHtml(snap, { ...st, res: res({ jobs: [overdueJob] }), due: [] }, NOW);
  assert.match(guideOverdue, /Jump to overdue/);
});

t('3.4 polish: every empty state teaches and offers one clear CTA', () => {
  const emptySnap = { ...snap, prospects: [], communications: [], projects: [] };
  const emptyRes = res({ proposals: [], agreements: [], jobs: [], approvalInvoices: [], invoices: [] });
  assert.match(noData(), /Add your first prospect/);
  assert.match(approvalInboxHtml(emptySnap, emptyRes, false, NOW), /Go to Work/);
  assert.match(followupSection([], { days: 5 }, false, NOW), /Log a message/);
  assert.match(jobsSectionHtml(emptyRes), /Start a job/);
  assert.match(boardHtml({ snapshot: emptySnap, cards: new Map(), conflicts: [] }, 'prospect', '', false), /Add prospect/);
  assert.match(boardHtml({ snapshot: emptySnap, cards: new Map(), conflicts: [] }, 'project', '', false), /New job/);
  assert.match(messages(emptySnap, { ...st, res: emptyRes }), /Write or log a message/);
  assert.match(messages(snap, { ...st, commStatus: 'Approved' }), /Show all messages/);
  assert.match(projects(emptySnap, { ...st, res: emptyRes }), /New job/);
});

t('3.4 polish: prospect drawer hides repeated Stage & unrecorded wall behind More details, dedupes array of notes', () => {
  const p = { id: 'p1', name: 'Harbor Co', area: 'Orlando', status: 'Recommended', found: '2026-12-10', by: 'Kurapika', confidence: 'high', note: 'Slow booking page.', website: null, contact: null, nextStep: null, nextStepDue: null, test: false, source: 'brief.md', hasBody: true };
  const info = itemInfo({ ...snap, prospects: [p] }, 'prospect:p1');
  assert.ok(!info.facts.some(([k]) => k === 'Stage'), 'Stage badge already shown in header');
  assert.ok(info.facts.some(([k]) => k === 'Area'));
  assert.ok(info.extraFacts.some(([k]) => k === 'Website'));
  const html = infoHtml(info);
  assert.match(html, /More details/);
  assert.match(html, /title="How strong a fit/);
  const cleaned = dedupeSyncedText('Slow booking page.\nExtra custom note line.\nReal unique insight.', ['Slow booking page.', 'Extra custom note line.']);
  assert.equal(cleaned, 'Real unique insight.');
});

t('3.4 polish: scorecards verdict + single CTA, hides zero walls on quiet weeks', () => {
  const emptySnap = { ...snap, prospects: [], communications: [], projects: [] };
  const emptyRes = res({ proposals: [], agreements: [], jobs: [], approvalInvoices: [], invoices: [] });
  const v = scorecardVerdict({ week: '2026-12-14', prospects: 0, sent: 0, proposals: 0, proposalsApproved: 0, agreementsAccepted: 0, jobsStarted: 0, deliverablesApproved: 0, paidCents: 0, hours: 0 }, [], 0);
  assert.match(v.verdict, /Quiet week/);
  assert.equal(v.actionLabel, 'Add your first prospect');
  const html = scorecards(emptySnap, { ...st, res: emptyRes, taps: [] });
  assert.match(html, /verdict-line/);
  assert.match(html, /Nothing logged for the week of/);
  assert.match(html, /No recorded activity in the last 8 weeks/);
  assert.doesNotMatch(html, /class="stat-label">Hours logged</);
});

t('3.4 polish: keyboard-first command palette ranking and quick commands wiring', () => {
  const list = [
    { id: 'prospect:a', label: 'Acme', hint: 'Prospect', hay: 'Acme Prospect', live: 1 },
    { id: 'cmd:add-prospect', label: 'Add prospect…', hint: 'Command', hay: 'Add prospect command', live: 0, quick: true },
    { id: 'cmd:new-invoice', label: 'New invoice…', hint: 'Command', hay: 'New invoice command', live: 0, quick: true },
    { id: 'cmd:today', label: 'Go to Today', hint: 'Command', hay: 'Go to Today command', live: 0 },
  ];
  assert.equal(rankPaletteCommands(list, '')[0].id, 'cmd:add-prospect');
  assert.ok(rankPaletteCommands(list, '>').every((x) => x.id.startsWith('cmd:')));
  assert.equal(rankPaletteCommands(list, '>inv')[0].id, 'cmd:new-invoice');
  const mainSrc = readFileSync(new URL('../src/dashboard/main.ts', import.meta.url), 'utf8');
  for (const id of ['add-prospect', 'generate-proposal', 'new-invoice', 'log-message']) {
    assert.match(mainSrc, new RegExp(`cmd\\('${id}'`), id);
  }
});

t('3.4 polish: copy and markup guards across demo-ops, invoicing, office and login', () => {
  const demoOps = readFileSync(new URL('../demo-ops.html', import.meta.url), 'utf8');
  assert.doesNotMatch(demoOps, />Mark sent</);
  assert.match(demoOps, /Log as sent \(doesn't send\)/);
  for (const okPrice of ['$1,500', '$600', '$300', '$750.00']) assert.ok(demoOps.includes(okPrice), `demo-ops missing ${okPrice}`);
  assert.doesNotMatch(demoOps, /\$2,500|\$375|\$1,250\.00/);
  const dashHtml = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
  for (const okPrice of ['$600', '$400', '$1,500', '$900']) assert.ok(dashHtml.includes(okPrice), `dashboard.html missing ${okPrice}`);
  assert.doesNotMatch(dashHtml, /\$750|\$2,500|\$500|\$2,000/);
  const copySrc = readFileSync(new URL('../src/dashboard/copy.ts', import.meta.url), 'utf8');
  assert.match(copySrc, /\$400 Founding Client Discovery Sprint instead of \$600/);
  const invHtml = readFileSync(new URL('../invoicing.html', import.meta.url), 'utf8');
  assert.match(invHtml, /id="inv-bbar"/);
  assert.match(invHtml, /id="inv-jump-preview"/);
  const officeHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(officeHtml, /class="status-guide"/);
  assert.match(officeHtml, /id="sim-desc"/);
  const loginSrc = readFileSync(new URL('../worker/login-page.ts', import.meta.url), 'utf8');
  assert.match(loginSrc, /prefers-reduced-motion:reduce/);
  assert.match(loginSrc, /\.pw-toggle\{[^}]*min-height:44px/);
});
t('3.3 messages list first with compose dialog', () => {
  const html = messages(snap, st);
  assert.ok(html.indexOf('Write message…') < html.indexOf('id="compose"'));
  assert.match(html, /<dialog id="compose"/);
  assert.doesNotMatch(html, /Hi Acme/);
});
t('3.3 notifications deep-link to item, job and invoice', () => {
  const list = notifications(snap, { ...st, res: res({ invoices: [{ id: 8, number: 'INV-1', client: 'Beta', amountCents: 100, status: 'sent', issuedDate: '2026-12-01', dueDate: '2026-12-02', paidDate: null, createdAt: NOW }] }) });
  assert.ok(list.some((x) => x.href === '#comm:m1'));
  assert.ok(list.some((x) => x.jobId === 1));
  assert.ok(list.some((x) => x.href === '/invoicing#inv-8'));
});
t('3.3 sync-request ops action persists and heartbeat hands it off once', () => {
  assert.equal(parseOpsInput({ action: 'sync-request' }).ok, true);
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...args) => db.prepare(sql).all(...args);
  ensureOpsSchema(q);
  applyOpsAction(q, { action: 'sync-request' }, NOW);
  assert.equal(readOps(q, NOW).syncRequestedAt, NOW);
  const beat = recordHeartbeat(q, { queueDepth: 0, researchPending: 0, agentTasks: 0, note: null }, NOW + 1000);
  assert.equal(beat.syncRequestedAt, NOW);
  assert.equal(readOps(q, NOW + 1000).syncRequestedAt, null);
});
t('3.3 line items validate, total, and collected summary', () => {
  const lines = parseLineItems([{ description: 'Discovery', qty: 1, rateCents: 30000 }, { description: 'Hours', qty: 2.5, rateCents: 10000 }]);
  assert.equal(lines.ok, true);
  assert.equal(lineTotalCents(lines.value), 55000);
  assert.equal(parseLineItems([{ description: 'x', qty: 0, rateCents: 1 }]).ok, false);
  assert.deepEqual(invoiceLines({ description: 'Old', amountCents: 500, lineItems: null }), [{ description: 'Old', qty: 1, rateCents: 500 }]);
  const sum = summarize([{ status: 'paid', amountCents: 700, paidDate: '2025-01-01', dueDate: '2025-01-02' }], '2026-12-17');
  assert.equal(sum.collectedCents, 700);
  assert.equal(sum.collectedCount, 1);
});
t('3.3 invoice store round-trips line items and job link', () => {
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...args) => db.prepare(sql).all(...args);
  ensureInvoiceSchema(q);
  const made = createInvoice(q, {
    client: 'A', projectKey: null, projectTitle: null, description: 'Work', amountCents: 55000,
    issuedDate: '2026-12-17', dueDate: '2026-12-31', status: 'draft', notes: null, paymentLink: null,
    lineItems: [{ description: 'Discovery', qty: 1, rateCents: 30000 }, { description: 'Hours', qty: 2.5, rateCents: 10000 }],
    clientId: null,
  }, NOW);
  assert.equal(readInvoices(q)[0].lineItems.length, 2);
  assert.equal(readInvoices(q)[0].jobId, null);
  q('INSERT INTO job_invoice (job_id, invoice_id, kind) VALUES (?, ?, ?)', 7, made.invoice.id, `linked:${made.invoice.id}`);
  assert.equal(readInvoices(q)[0].jobId, 7);
});

t('3.4.1 testCount excludes void invoices and legacy read-only scorecards', () => {
  const sampleProspects = Array.from({ length: 5 }, (_, i) => ({
    id: `sample-${i + 1}`, name: `Sample ${i + 1}`, area: null, status: 'New', found: '2026-12-15',
    by: null, note: null, confidence: null, test: true, source: null, hasBody: false,
  }));
  const legacyScorecard = {
    week: '2026-12-07',
    funnel: {
      prospects: { week: 1, total: 1 }, qualified: { week: 0, total: 0 }, approved: { week: 0, total: 0 },
      sent: { week: 0, total: 0 }, discovery: { week: 0, total: 0 }, proposals: { week: 0, total: 0 },
      clients: { week: 0, total: 0 }, delivered: { week: 0, total: 0 }, revenue: { week: 1200, total: 1200 },
    },
    hours: { used: null, planned: null, max: null }, blocker: null, next: null, source: null, hasBody: false, test: true,
  };
  const s = {
    ...snap,
    prospects: [...snap.prospects, ...sampleProspects],
    scorecards: [legacyScorecard],
    invoices: [{ id: 99, number: 'INV-VOID-1', client: 'Void Co', amountCents: 60000, status: 'void' }],
  };
  const b = testRowBreakdown(s);
  assert.deepEqual(b, { prospects: 5, messages: 0, projects: 0, files: 0, total: 5 });
  assert.equal(testCount(s), 5);
  const note5 = testBreakdownNote(s);
  assert.match(note5, /Covers 5 sample\/test prospects \(/);
  assert.match(note5, /Void invoices stay in Invoicing/);
  assert.match(note5, /legacy scorecards stay read-only in Scorecards/);

  const mixed = {
    ...s,
    communications: [{ ...snap.communications[0], id: 't-msg', test: true }],
    projects: [{ id: 't-proj', title: 'Test proj', client: 'X', stage: 'Scoping', value: null, updated: null, test: true, source: null, hasBody: false }],
    shelf: [{ id: 't-file', title: 'Test file', group: 'Pitch and pricing', updated: null, test: true, source: null, hasBody: false }],
  };
  assert.deepEqual(testRowBreakdown(mixed), { prospects: 5, messages: 1, projects: 1, files: 1, total: 8 });
  assert.equal(testCount(mixed), 8);
  assert.match(testBreakdownNote(mixed), /5 sample\/test prospects, 1 message, 1 project, 1 reference file/);
});

t('3.4.1 Today and Scorecards revenue reads $0 when invoices exist but are only void/draft', () => {
  const voidOnly = [
    { id: 1, number: 'INV-2026-0001', client: 'Alpha', amountCents: 60000, status: 'void', issuedDate: '2026-12-10', dueDate: '2026-12-24', paidDate: null, createdAt: NOW - DAY },
  ];
  const voidAndDraft = [
    ...voidOnly,
    { id: 2, number: 'INV-2026-0002', client: 'Beta', amountCents: 40000, status: 'draft', issuedDate: '2026-12-11', dueDate: '2026-12-25', paidDate: null, createdAt: NOW - DAY },
  ];
  const legacySc = {
    week: '2026-12-07',
    funnel: {
      prospects: { week: 1, total: 1 }, qualified: { week: 0, total: 0 }, approved: { week: 0, total: 0 },
      sent: { week: 0, total: 0 }, discovery: { week: 0, total: 0 }, proposals: { week: 0, total: 0 },
      clients: { week: 0, total: 0 }, delivered: { week: 0, total: 0 }, revenue: { week: 1500, total: 1500 },
    },
    hours: { used: null, planned: null, max: null }, blocker: null, next: null, source: null, hasBody: false,
  };
  for (const invoices of [voidOnly, voidAndDraft]) {
    for (const scs of [[], [legacySc]]) {
      const s = { ...snap, scorecards: scs };
      assert.equal(collectedRevenueDollars(s, invoices), 0);
      const r = res({ invoices, approvalInvoices: [], proposals: [] });
      const viewSt = { ...st, res: r };
      const kpiHtml = kpis(s, viewSt);
      assert.match(kpiHtml, /stat-value">\$0</);
      assert.match(kpiHtml, /paid invoices only \(void excluded\)/);
      assert.doesNotMatch(kpiHtml, /Unknown|\$600|\$400|\$1,500/);
      const todayHtml = today(s, viewSt);
      assert.match(todayHtml, /paid invoices only \(void excluded\)/);
      assert.doesNotMatch(todayHtml, /\$1,500/);
      const scHtml = scorecards(s, viewSt);
      assert.match(scHtml, /<p class="big">\$0 /);
      assert.match(scHtml, /Collected total \$0\.00 from paid invoices \(void and draft excluded\)/);
      assert.doesNotMatch(scHtml, /<p class="big">\$1,500/);
    }
  }
  const auto = autoScorecards({
    prospects: [], proposals: [], agreements: [], jobs: [],
    invoices: voidAndDraft, taps: [], sends: [],
  }, NOW);
  assert.ok(auto.every((w) => w.paidCents === 0));
});

t('3.4.1 Ready to invoice stays empty for void deposit and void final job halves', () => {
  const voidDepositJob = job({ status: 'Active' });
  voidDepositJob.invoices = [{ kind: 'deposit', status: 'void' }];
  assert.deepEqual(readyFromJobs([voidDepositJob]), []);
  assert.deepEqual(unifyReady(filterReady(readyFromJobs([voidDepositJob]), [{ projectKey: 'job:1:deposit', status: 'void' }])), []);
  assert.deepEqual(voidedReadyFromJobs([voidDepositJob]).map((r) => r.invoiceKind), ['deposit']);

  const voidBothDelivered = job({ status: 'Delivered' });
  voidBothDelivered.invoices = [{ kind: 'deposit', status: 'void' }, { kind: 'final', status: 'void' }];
  assert.deepEqual(readyFromJobs([voidBothDelivered]), []);
  assert.deepEqual(unifyReady(filterReady(readyFromJobs([voidBothDelivered]), [])), []);
  assert.deepEqual(voidedReadyFromJobs([voidBothDelivered]).map((r) => r.invoiceKind), ['deposit', 'final']);
});

t('3.4.1 stale sync UI plainly states agent box source/token missing and Marco action needed', () => {
  const staleHtml = runnerCard(st);
  assert.match(staleHtml, /sync source\/token missing on agent box/i);
  assert.match(staleHtml, /Marco action needed/);
  assert.match(staleHtml, /Numbers as of last sync/);
  assert.match(staleHtml, /Stale · numbers as of last sync/);

  const staleLine = staleNote(res());
  assert.match(staleLine, /sync source\/token missing on agent box/i);
  assert.match(staleLine, /Marco action needed/);
  assert.match(staleLine, /numbers as of last sync/i);
  assert.match(staleLine, /Data is stale\. Last sync was .*Run the dashboard sync/);

  const freshRes = res({ receivedAt: NOW - 3_600_000, sync: { postAt: NOW - 3_600_000, checkAt: NOW - 3_600_000, open: [] } });
  const freshHtml = runnerCard({ ...st, res: freshRes });
  assert.doesNotMatch(freshHtml, /stale|Marco action needed|missing on agent box/i);
  assert.equal(staleNote(freshRes), '');
});

t('3.4.3 Work and Messages never render deleted-item tombstone lists or names', () => {
  const withDeleted = res({
    deleted: [
      { key: 'prospect:ghost-biz', title: 'Ghost Biz LLC', at: NOW },
      { key: 'project:ghost-proj', title: 'Ghost Redesign', at: NOW },
      { key: 'comm:ghost-msg', title: 'Ghost Outreach', at: NOW },
    ],
  });
  const workBoard = work(snap, { ...st, tab: 'work', workView: 'board', boardKind: 'prospect', res: withDeleted, board: { snapshot: snap, cards: new Map(), conflicts: [] } });
  const workList = work(snap, { ...st, tab: 'work', workView: 'list', boardKind: 'prospect', res: withDeleted, board: { snapshot: snap, cards: new Map(), conflicts: [] } });
  const msgHtml = messages(snap, { ...st, tab: 'messages', res: withDeleted });
  for (const html of [workBoard, workList, msgHtml]) {
    assert.doesNotMatch(html, /You deleted these here/);
    assert.doesNotMatch(html, /still in our team's files/);
    assert.doesNotMatch(html, /Ghost Biz LLC|Ghost Redesign|Ghost Outreach/);
  }
});

t('3.4.3 helper text one-sentence audit preserves safety, approval and legal meanings', () => {
  const sentenceCount = (raw) => {
    const clean = raw
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
      .replace(/\$?\d+\.\d+/g, (m) => m.replace('.', '_'))
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[.!?]+$/g, '')
      .trim();
    if (!clean) return 0;
    return clean.split(/[.!?]+(?:\s+|$)/).filter(Boolean).length;
  };
  const extractHelperTexts = (html) => {
    const out = [];
    for (const m of html.matchAll(/<(?:p|span)[^>]*class="[^"]*\b(?:note|aside|menu-note|foot)\b[^"]*"[^>]*>([\s\S]*?)<\/(?:p|span)>/g)) {
      const txt = m[1].replace(/<button\b[^>]*>[\s\S]*?<\/button>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (txt) out.push(txt);
    }
    return out;
  };
  const dashHtml = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
  const invHtml = readFileSync(new URL('../invoicing.html', import.meta.url), 'utf8');
  const officeHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const surfaces = [
    ['dashboard.html', dashHtml],
    ['invoicing.html', invHtml],
    ['index.html', officeHtml],
    ['today', today(snap, st)],
    ['work', work(snap, { ...st, tab: 'work', workView: 'board', boardKind: 'prospect', board: { snapshot: snap, cards: new Map(), conflicts: [] } })],
    ['messages', messages(snap, st)],
    ['scorecards', scorecards(snap, st)],
    ['jobWorkspace', jobWorkspaceHtml(job())],
  ];
  for (const [label, html] of surfaces) {
    for (const txt of extractHelperTexts(html)) {
      assert.ok(sentenceCount(txt) <= 1, `${label} has multi-sentence helper (${sentenceCount(txt)}): "${txt}"`);
    }
  }
  assert.match(dashHtml, /nothing here ever sends a message/i);
  assert.match(dashHtml, /nothing is pushed or emailed/i);
  assert.match(invHtml, /void-only/i);
  assert.match(officeHtml, /real bot status is never changed/i);
  assert.match(approvalInboxHtml(snap, res(), false, NOW), /No bulk approve/i);
  assert.match(messages({ ...snap, communications: [] }, st), /nothing ever sends automatically/i);
});

t('3.4.6 seam 1+2+3 UI: drawer job link/open/create states, sample job badge/$400 sample and $0 exclusions', () => {
  const linkedJob = job({ id: 10, client: 'Porchlight', prospectKey: 'prospect:pl', status: 'Active', test: true, priceCents: 40000 });
  const standaloneJob = job({ id: 11, client: 'Solo Shop', prospectKey: null, status: 'Active', test: false, priceCents: 60000 });
  // Linked prospect shows Open job + status, not Create job
  const linkedHtml = prospectJobSectionHtml('prospect:pl', 'prospect', { name: 'Porchlight', status: 'Won' }, [linkedJob], []);
  assert.match(linkedHtml, /Open job/);
  assert.match(linkedHtml, /Active/);
  assert.match(linkedHtml, /Sample/);
  assert.doesNotMatch(linkedHtml, /Create job/);
  // Unlinked same-name standalone job offers Link existing job
  const linkHtml = prospectJobSectionHtml('prospect:solo', 'prospect', { name: 'Solo Shop', status: 'Recommended' }, [standaloneJob], []);
  assert.match(linkHtml, /Link existing job/);
  assert.match(linkHtml, /data-job-link="11:prospect:solo"/);
  assert.doesNotMatch(linkHtml, /Create job/);
  // Not a fit / Dropped never offer Create job
  assert.equal(prospectJobSectionHtml('prospect:nf', 'prospect', { name: 'No Fit', status: 'Not a fit' }, [], []), '');
  assert.equal(prospectJobSectionHtml('prospect:dr', 'prospect', { name: 'Dropped Co', status: 'Dropped' }, [], []), '');
  assert.match(prospectJobSectionHtml('prospect:won', 'prospect', { name: 'Won Co', status: 'Won' }, [], []), /Create job…/);

  // Sample job hidden by default, shows Sample + $400 sample when showTest is on
  const sampleRes = res({
    jobs: [linkedJob],
    proposals: [{ ...res().proposals[0], prospectKey: 'prospect:pl', priceCents: 40000 }],
    approvalInvoices: [{ id: 99, number: 'INV-S', client: 'Porchlight', amountCents: 20000, status: 'draft', test: true, createdAt: NOW, dueDate: '2026-12-31' }],
    invoices: [{ id: 99, number: 'INV-S', client: 'Porchlight', amountCents: 20000, status: 'paid', issuedDate: '2026-12-10', dueDate: '2026-12-24', paidDate: '2026-12-12', test: true, createdAt: NOW }],
  });
  const sampleSnap = { ...snap, prospects: [...snap.prospects, { ...snap.prospects[0], id: 'pl', name: 'Porchlight', test: true }] };
  assert.doesNotMatch(jobsSectionHtml(sampleRes, false), /Porchlight/);
  const shownJobs = jobsSectionHtml(sampleRes, true);
  assert.match(shownJobs, /Sample/);
  assert.match(shownJobs, /\$400 sample/);
  assert.equal(testCount(sampleSnap, [linkedJob]), 2);
  assert.match(testBreakdownNote(sampleSnap, [linkedJob]), /1 sample job/);
  // $0 money contribution everywhere
  assert.equal(paidTotalCents(sampleRes.invoices), 0);
  assert.equal(outstandingCents(sampleRes.invoices), 0);
  assert.equal(collectedRevenueDollars(sampleSnap, sampleRes.invoices), 0);
  assert.equal(overdueCount(res({ jobs: [job({ dueDate: '2026-12-01', test: true })] }), NOW, false), 0);
  assert.equal(inboxItems(sampleSnap, sampleRes, false, NOW).some((x) => x.key === 'invoice:99' || x.key === 'proposal:3'), false);
  assert.equal(inboxItems(sampleSnap, sampleRes, true, NOW).find((x) => x.key === 'invoice:99').valueCents, 0);
  const auto = autoScorecards({
    prospects: sampleSnap.prospects, proposals: sampleRes.proposals, agreements: [], jobs: [linkedJob],
    invoices: sampleRes.invoices, taps: [], sends: [],
  }, NOW);
  assert.equal(auto[0].jobsStarted, 0);
  assert.equal(auto[0].paidCents, 0);
  assert.equal(auto[0].proposals, 0);
  assert.match(composeRecipientsHtml(sampleSnap, sampleRes, false, ''), /value="job:10"[^>]*>Porchlight · Discovery Sprint \(Sample\)/);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
