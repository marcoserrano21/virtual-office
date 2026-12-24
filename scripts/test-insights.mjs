// Feature B unit tests: pure Insights & Strategy engine (src/insights.ts)
// and HTML view renderer (src/dashboard/insights-view.ts).
import assert from 'node:assert/strict';
import { avg, computeInsights, median, ratePct } from '../src/insights.ts';
import { insightsSectionHtml } from '../src/dashboard/insights-view.ts';

let n = 0;
let fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}

const NOW = Date.parse('2026-12-18T16:00:00Z'); // 11 AM ET Dec 18 2026
const DAY = 86_400_000;

const emptySnap = { version: 2, generatedAt: NOW, example: false, scorecards: [], prospects: [], communications: [], projects: [], shelf: [] };

t('math helpers: avg, median, ratePct handle empty and small samples safely', () => {
  assert.equal(avg([]), null);
  assert.equal(avg([1, 2, 3]), 2);
  assert.equal(median([]), null);
  assert.equal(median([10, 2, 4]), 4);
  assert.equal(median([1, 2, 3, 4]), 2.5);
  assert.deepEqual(ratePct(1, 0), { rate: null, smallSample: false, status: 'insufficient' });
  assert.deepEqual(ratePct(1, 2), { rate: 50, smallSample: true, status: 'small' });
  assert.deepEqual(ratePct(1, 4), { rate: 25, smallSample: false, status: 'ok' });
});

t('empty dataset yields explicit insufficient data and no NaN/fake percentages', () => {
  const r = computeInsights({ snapshot: emptySnap, receivedAt: NOW, now: NOW });
  assert.equal(r.hiddenTestCount, 0);
  assert.equal(r.stageAging.overallAvgDays, null);
  assert.equal(r.stageAging.overallMedianDays, null);
  assert.equal(r.proposals.winRate, null);
  assert.equal(r.proposals.winRateStatus, 'insufficient');
  assert.equal(r.messaging.responseRate, null);
  assert.equal(r.messaging.status, 'insufficient');
  assert.match(r.messaging.note, /Insufficient data/);
  for (const step of r.funnel) {
    if (step.prevCount !== null) {
      assert.equal(step.conversionPct, null);
      assert.equal(step.status, 'insufficient');
    }
  }
  assert.equal(r.recommendations[0].id, 'add-first-records');
  assert.equal(r.recommendations[0].confidence, 'low');
});

const richSnap = {
  version: 2,
  generatedAt: NOW - 60 * 3_600_000,
  example: false,
  scorecards: [],
  shelf: [],
  prospects: [
    { id: 'p1', name: 'Acme Florist', area: 'Lake Nona', status: 'Won', found: '2026-12-01', by: 'Marco', note: null, confidence: 'high', website: 'https://acme.test', contact: 'Alex', nextStep: 'Check in', nextStepDue: '2026-12-16', test: false, source: 'Added in dashboard', hasBody: false },
    { id: 'p2', name: 'acme florist!', area: 'Lake Nona', status: 'Contacted', found: '2026-12-08', by: 'Yor', note: null, confidence: 'high', website: null, contact: null, nextStep: null, nextStepDue: null, test: false, source: 'Added in dashboard', hasBody: false },
    { id: 'p3', name: 'Beta Dental', area: 'Orlando', status: 'Replied', found: '2026-12-10', by: 'Yor', note: null, confidence: 'high', website: 'https://beta.test', contact: 'Sam', nextStep: 'Send scope', nextStepDue: '2026-12-22', logged: 'replied', test: false, source: 'Added in dashboard', hasBody: false },
    { id: 'mock-p', name: 'MOCK Gym', area: 'Test', status: 'Won', found: '2026-11-01', by: 'Yor', note: null, confidence: 'low', test: true, source: 'sim', hasBody: false },
  ],
  communications: [
    { id: 'm1', title: 'Draft for [CLIENT NAME] TBD', who: 'Beta Dental', channel: 'Email', status: "Awaiting Marco's approval", updated: '2026-12-12', by: 'Yor', test: false, source: 'brief', hasBody: false },
    { id: 'm2', title: 'Intro sent', who: 'Acme Florist', channel: 'Email', status: 'Sent', updated: '2026-12-10', by: 'Yor', test: false, source: 'brief', hasBody: false },
  ],
  projects: [
    { id: 'pr1', title: 'Old Site', client: 'No Invoice Co', stage: 'Delivered', updated: '2026-12-10', value: 900, test: false, source: 'brief', hasBody: false },
  ],
};

const richProposals = [
  { id: 1, prospectKey: 'prospect:p1', clientName: 'Alex', company: 'Acme Florist', projectName: 'Discovery Audit', coreProblem: 'Slow', problemDetail: 'Detail', sprint: 'discovery', founding: false, foundingConfirmed: false, successOutcome: 'a', primaryOutcome: 'b', operationalOutcome: 'c', measurementOutcome: 'd', metrics: [], date: '2026-12-05', validUntil: '2027-01-04', priceCents: 60000, status: 'approved', createdAt: NOW - 10 * DAY, updatedAt: NOW - 9 * DAY, clientId: null },
  { id: 2, prospectKey: 'prospect:p3', clientName: 'Sam', company: 'Beta Dental', projectName: '[TBD] Redesign', coreProblem: 'Broken', problemDetail: 'Detail', sprint: 'design', founding: false, foundingConfirmed: false, successOutcome: 'a', primaryOutcome: 'b', operationalOutcome: 'c', measurementOutcome: 'd', metrics: [], date: '2026-12-12', validUntil: '2027-01-11', priceCents: 150000, status: 'draft', createdAt: NOW - 4 * DAY, updatedAt: NOW - 4 * DAY, clientId: null },
];

const richAgreements = [
  { id: 1, proposalId: 1, prospectKey: 'prospect:p1', client: 'Acme Florist', sprint: 'discovery', priceCents: 60000, status: 'accepted', terms: { scope: '', timeline: '', revision: '', payment: '', ip: '', support: '' }, sentAt: NOW - 9 * DAY, acceptedDate: '2026-12-08', acceptedMethod: 'email', createdAt: NOW - 9 * DAY, updatedAt: NOW - 9 * DAY },
];

const richJobs = [
  {
    job: { id: 10, client: 'Acme Florist', prospectKey: 'prospect:p1', proposalId: 1, sprint: 'discovery', phase: 'Delivery', status: 'Delivered', priceCents: 60000, startDate: '2026-12-08', dueDate: '2026-12-18', createdAt: NOW - 10 * DAY, updatedAt: NOW - 1 * DAY, ga4: { measurementId: null, connected: false, events: [] } },
    tasks: [], deliverables: [], handoffs: [],
    events: [{ id: 1, jobId: 10, prospectKey: 'prospect:p1', kind: 'job.status', label: 'Job status: QA to Delivered', actor: 'Marco', at: NOW - 2 * DAY }],
    invoices: [{ id: 1, number: 'INV-1', kind: 'deposit', status: 'void', amountCents: 30000 }],
    agreement: richAgreements[0],
  },
  {
    job: { id: 11, client: 'Beta Dental', prospectKey: 'prospect:p3', proposalId: null, sprint: 'launch', phase: 'Copy', status: 'Blocked', priceCents: 90000, startDate: '2026-12-01', dueDate: '2026-12-15', createdAt: NOW - 17 * DAY, updatedAt: NOW - 5 * DAY, ga4: { measurementId: null, connected: false, events: [] } },
    tasks: [{ id: 1, jobId: 11, title: 'Waiting on logo', owner: 'Marco', status: 'blocked', due: null, note: null, sort: 0, createdAt: NOW - 5 * DAY, updatedAt: NOW - 5 * DAY, completedAt: null }],
    deliverables: [{ id: 1, jobId: 11, type: 'Documentation', title: 'Draft TODO doc', url: null, content: null, version: 1, addedBy: 'Agent', status: 'Draft', createdAt: NOW - 3 * DAY, updatedAt: NOW - 3 * DAY }],
    handoffs: [],
    events: [],
    invoices: [],
    agreement: null,
  },
];

const richInvoices = [
  { id: 5, number: 'INV-2026-0005', client: 'Beta Dental', amountCents: 45000, status: 'sent', issuedDate: '2026-12-01', dueDate: '2026-12-10', paidDate: null, createdAt: NOW - 17 * DAY },
  { id: 6, number: 'INV-2026-0006', client: 'Acme Florist', amountCents: 30000, status: 'paid', issuedDate: '2026-12-08', dueDate: '2026-12-15', paidDate: '2026-12-09', createdAt: NOW - 10 * DAY },
];

t('mock/test exclusion works and tracks hiddenTestCount', () => {
  const excl = computeInsights({ snapshot: richSnap, receivedAt: NOW - 60 * 3_600_000, proposals: richProposals, agreements: richAgreements, jobs: richJobs, invoices: richInvoices, now: NOW, includeTest: false });
  const incl = computeInsights({ snapshot: richSnap, receivedAt: NOW - 60 * 3_600_000, proposals: richProposals, agreements: richAgreements, jobs: richJobs, invoices: richInvoices, now: NOW, includeTest: true });
  assert.equal(excl.hiddenTestCount, 1);
  assert.equal(excl.funnel[0].count, 3);
  assert.equal(incl.funnel[0].count, 4);
});

t('cycle times, breakdowns, proposals, revenue and goal pace compute accurately', () => {
  const r = computeInsights({
    snapshot: richSnap,
    receivedAt: NOW - 60 * 3_600_000,
    goal: { amount: 2000, date: '2027-06-30', updatedAt: null, isDefault: true },
    proposals: richProposals,
    agreements: richAgreements,
    jobs: richJobs,
    invoices: richInvoices,
    now: NOW,
  });
  const f2p = r.cycles.find((c) => c.key === 'found_to_proposal');
  const p2a = r.cycles.find((c) => c.key === 'proposal_to_agreement');
  const j2d = r.cycles.find((c) => c.key === 'job_start_to_delivered');
  assert.equal(f2p.sampleSize, 2); // p1: 4d, p3: 2d -> avg 3d
  assert.equal(f2p.avgDays, 3);
  assert.equal(p2a.avgDays, 3); // 2026-12-05 -> 2026-12-08
  assert.equal(j2d.avgDays, 8); // 2026-12-08 -> 2026-12-16
  assert.equal(r.proposals.winRate, 100);
  assert.equal(r.proposals.winRateSmallSample, true);
  assert.equal(r.proposals.avgValueCents, 105000);
  assert.equal(r.revenue.collectedCents, 30000);
  assert.equal(r.revenue.overdueCents, 45000);
  assert.equal(r.revenue.goal.remainingCents, 170000);
  assert.equal(r.revenue.goal.paceStatus, 'tracked');
  assert.equal(r.breakdowns.source[0].label, 'Manual (Marco)');
  assert.equal(r.breakdowns.source[0].count, 3);
  assert.equal(r.breakdowns.source[0].smallSample, false);
  assert.equal(r.breakdowns.area.find((a) => a.label === 'Lake Nona').smallSample, true);
});

t('all 8 audit checks detect real issues accurately', () => {
  const r = computeInsights({
    snapshot: richSnap,
    receivedAt: NOW - 60 * 3_600_000,
    proposals: richProposals,
    agreements: richAgreements,
    jobs: richJobs,
    invoices: richInvoices,
    now: NOW,
  });
  const byId = Object.fromEntries(r.audits.map((a) => [a.id, a]));
  assert.equal(byId['stale-sync'].status, 'warn');
  assert.equal(byId['duplicate-prospects'].count, 1);
  assert.equal(byId['placeholder-text'].status, 'alert');
  assert.equal(byId['placeholder-text'].count, 3); // msg + proposal + deliverable
  assert.equal(byId['missing-contact-website'].count, 1); // p2
  assert.equal(byId['no-next-step'].count, 1); // p2
  assert.equal(byId['overdue-approvals'].count, 3); // proposal #2, comm m1, deliverable #1
  assert.equal(byId['void-invoice-trap'].count, 1); // job 10 deposit voided
  assert.equal(byId['missing-invoice-delivered'].count, 2); // job 10 + project pr1
});

t('recommendations order strictly Money -> Time -> Energy with deep links', () => {
  const r = computeInsights({
    snapshot: richSnap,
    receivedAt: NOW - 60 * 3_600_000,
    proposals: richProposals,
    agreements: richAgreements,
    jobs: richJobs,
    invoices: richInvoices,
    now: NOW,
  });
  assert.ok(r.recommendations.length >= 6);
  const rank = { money: 0, time: 1, energy: 2 };
  for (let i = 1; i < r.recommendations.length; i++) {
    assert.ok(rank[r.recommendations[i - 1].category] <= rank[r.recommendations[i].category],
      `${r.recommendations[i - 1].category} should come before ${r.recommendations[i].category}`);
    assert.ok(r.recommendations[i - 1].priority >= r.recommendations[i].priority);
  }
  assert.equal(r.recommendations[0].id, 'collect-overdue-invoices');
  assert.equal(r.recommendations[0].href, '/invoicing');
});

t('insightsSectionHtml renders accessible bars, tables, no inline style=, and escapes XSS', () => {
  const xssSnap = {
    ...richSnap,
    prospects: [{ ...richSnap.prospects[0], name: '<img src=x onerror=alert(1)>' }],
  };
  const html = insightsSectionHtml(xssSnap, {
    tab: 'scorecards', query: '', prospectStatus: '', commStatus: '', showTest: false, insightsIncludeTest: false, week: null, now: NOW,
    res: { now: NOW, snapshot: xssSnap, receivedAt: NOW, goal: { amount: 2000, date: '2027-06-30', updatedAt: null, isDefault: true }, proposals: richProposals, agreements: richAgreements, jobs: richJobs, invoices: richInvoices },
  });
  assert.match(html, /Details, only if you want them/);
  assert.match(html, /id="insights-show-test"/);
  assert.match(html, /role="img" aria-label="/);
  assert.match(html, /<table class="ins-table"/);
  assert.match(html, /data-w="/);
  assert.doesNotMatch(html, /style="/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /\bminor\b/i, 'byCurrency formats money instead of printing raw minor units');
});

t('3.4.6 seam 3: job.test and inv.test contribute $0 even without MOCK name prefix', () => {
  const sampleJob = { ...richJobs[0], job: { ...richJobs[0].job, id: 77, client: 'Porchlight Studio', prospectKey: null, test: true } };
  const sampleInv = { id: 77, number: 'INV-2026-0077', client: 'Porchlight Studio', amountCents: 40000, status: 'paid', issuedDate: '2026-12-10', dueDate: '2026-12-17', paidDate: '2026-12-11', test: true, createdAt: NOW };
  const r = computeInsights({
    snapshot: emptySnap, receivedAt: NOW, jobs: [sampleJob], invoices: [sampleInv], now: NOW, includeTest: false,
  });
  assert.equal(r.jobs.total, 0);
  assert.equal(r.revenue.collectedCents, 0);
  assert.equal(r.hiddenTestCount, 2);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
