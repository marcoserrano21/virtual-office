// Feature A unit tests: pure CSV export module (src/csv-export.ts).
// Covers escaping, formula-injection guard, UTF-8 BOM, CRLF, ET filenames,
// test/MOCK filtering, secret/paymentLink omission, and all 5 entity builders.
import assert from 'node:assert/strict';
import {
  UTF8_BOM,
  buildAllCsvs,
  buildInvoicesCsv,
  buildJobsCsv,
  buildMessagesCsv,
  buildProspectsCsv,
  buildScorecardsCsv,
  csvCell,
  csvFilename,
  isMockOrTest,
  toCsv,
} from '../src/csv-export.ts';

let n = 0;
let fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}

// 2026-12-19T03:30:00Z is 2026-12-18 10:30 PM ET (verifies ET date rollover).
const NOW_ROLLOVER = Date.parse('2026-12-19T03:30:00Z');
const NOW = Date.parse('2026-12-18T16:00:00Z'); // 11 AM ET Dec 18 2026

t('csvCell handles quoting, doubled quotes, newlines, null/bool/number', () => {
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell(true), 'true');
  assert.equal(csvCell(false), 'false');
  assert.equal(csvCell(42), '42');
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(csvCell('line1\r\nline2'), '"line1\r\nline2"');
});

t('csvCell defuses formula-injection prefixes = + - @ tab CR', () => {
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell('+1234'), "'+1234");
  assert.equal(csvCell('-500'), "'-500");
  assert.equal(csvCell('@cmd'), "'@cmd");
  assert.equal(csvCell('\tlead'), "'\tlead");
  assert.equal(csvCell('\rcr'), "\"'\rcr\"");
  assert.equal(csvCell('=1,"2"'), "\"'=1,\"\"2\"\"\"");
});

t('toCsv emits UTF-8 BOM and CRLF line endings', () => {
  const out = toCsv(['a', 'b'], [['1', 'two,2'], ['=bad', 'ok']]);
  assert.ok(out.startsWith(UTF8_BOM));
  assert.ok(out.endsWith('\r\n'));
  const lines = out.slice(1).trimEnd().split('\r\n');
  assert.deepEqual(lines, ['a,b', '1,"two,2"', "'=bad,ok"]);
});

t('csvFilename uses Eastern time date across UTC midnight', () => {
  assert.equal(csvFilename('prospects', NOW_ROLLOVER), 'serrano-prospects-2026-12-18.csv');
  assert.equal(csvFilename('invoices', NOW), 'serrano-invoices-2026-12-18.csv');
});

t('isMockOrTest catches explicit test flag and MOCK/test markers', () => {
  assert.equal(isMockOrTest({ test: true, text: ['Real Name'] }), true);
  assert.equal(isMockOrTest({ test: false, text: ['MOCK Bakery'] }), true);
  assert.equal(isMockOrTest({ test: false, text: ['[TEST] Cafe'] }), true);
  assert.equal(isMockOrTest({ test: false, text: ['Test 12 Salon'] }), true);
  assert.equal(isMockOrTest({ test: false, text: ['Contest Winner Co'] }), false);
  assert.equal(isMockOrTest({ test: false, text: ['Latest Hair Studio'] }), false);
});

const prospects = [
  { id: 'acme', name: 'Acme Florist', area: 'Lake Nona', status: 'Contacted', found: '2026-12-01', by: 'Marco', note: '=note', confidence: 'high', website: 'https://acme.test', contact: 'Pat', nextStep: 'Follow up', nextStepDue: '2026-12-20', test: false, source: 'Added in dashboard', hasBody: false },
  { id: 'mock-1', name: 'MOCK Coffee', area: 'Orlando', status: 'New', found: '2026-12-02', by: 'Yor', note: null, confidence: 'low', test: false, source: 'brief', hasBody: false },
  { id: 'test-1', name: 'Real Sounding', area: 'Orlando', status: 'New', found: '2026-12-02', by: 'Yor', note: null, confidence: null, test: true, source: 'sim', hasBody: false },
];

const jobs = [
  {
    job: { id: 1, client: 'Acme Florist', prospectKey: 'prospect:acme', proposalId: 10, sprint: 'discovery', phase: 'Audit', status: 'Active', priceCents: 60000, startDate: '2026-12-10', dueDate: '2026-12-20', createdAt: NOW - 86_400_000, updatedAt: NOW, ga4: { measurementId: null, connected: false, events: [] } },
    tasks: [{ id: 1, jobId: 1, title: 'Audit', owner: 'Marco', status: 'done', due: null, note: null, sort: 0, createdAt: NOW, updatedAt: NOW, completedAt: NOW }, { id: 2, jobId: 1, title: 'Plan', owner: 'Agent', status: 'todo', due: null, note: null, sort: 1, createdAt: NOW, updatedAt: NOW, completedAt: null }],
    deliverables: [{ id: 1, jobId: 1, type: 'Documentation', title: 'Doc', url: null, content: null, version: 1, addedBy: 'Agent', status: 'Approved', createdAt: NOW, updatedAt: NOW }],
    handoffs: [],
    events: [],
    invoices: [{ id: 1, number: 'INV-2026-0001', kind: 'deposit', status: 'paid', amountCents: 30000 }],
    agreement: { id: 1, proposalId: 10, prospectKey: 'prospect:acme', client: 'Acme Florist', sprint: 'discovery', priceCents: 60000, status: 'accepted', terms: { scope: '', timeline: '', revision: '', payment: '', ip: '', support: '' }, sentAt: NOW, acceptedDate: '2026-12-09', acceptedMethod: 'email', createdAt: NOW, updatedAt: NOW },
  },
  {
    job: { id: 2, client: 'MOCK Bakery', prospectKey: 'prospect:mock-1', proposalId: null, sprint: 'launch', phase: 'Copy', status: 'Blocked', priceCents: 90000, startDate: '2026-12-05', dueDate: '2026-12-19', createdAt: NOW, updatedAt: NOW, ga4: { measurementId: null, connected: false, events: [] } },
    tasks: [], deliverables: [], handoffs: [], events: [], invoices: [], agreement: null,
  },
];

const comms = [
  { id: 'c1', title: 'Intro, "hello"', who: 'Acme Florist', channel: 'Email', status: 'Sent', updated: '2026-12-12', by: 'Yor', test: false, source: 'brief', hasBody: false },
  { id: 'c2', title: 'Test draft', who: 'Fixture Co', channel: 'DM', status: 'Draft prepared', updated: '2026-12-12', by: 'Yor', test: true, source: 'sim', hasBody: false },
];

const sends = [
  { id: 1, key: 'comm:c1', channel: 'Email', sentDate: '2026-12-12', replyDue: '2026-12-17', template: 'follow-up', createdAt: NOW },
  { id: 2, key: 'job:1', channel: 'Email', sentDate: '2026-12-14', replyDue: '2026-12-17', template: 'check-in', createdAt: NOW },
  { id: 3, key: 'job:2', channel: 'DM', sentDate: '2026-12-14', replyDue: '2026-12-17', template: null, createdAt: NOW },
];

const fullInvoices = [
  { id: 2, number: 'INV-2026-0002', client: 'Acme Florist', projectKey: null, projectTitle: 'Discovery', description: 'Final', amountCents: 30000, issuedDate: '2026-12-01', dueDate: '2026-12-10', status: 'sent', paidDate: null, payMethod: null, payRef: 'pi_secret_123', paymentLink: 'https://invoice.stripe.com/secret-link', lineItems: null, jobId: 1, notes: 'Internal', createdAt: NOW, updatedAt: NOW },
  { id: 1, number: 'INV-2026-0001', client: 'MOCK Client', projectKey: null, projectTitle: null, description: 'Deposit', amountCents: 10000, issuedDate: '2026-12-01', dueDate: '2026-12-20', status: 'paid', paidDate: '2026-12-02', payMethod: 'stripe', payRef: 'pi_mock', paymentLink: 'https://invoice.stripe.com/mock', lineItems: null, jobId: null, notes: null, createdAt: NOW, updatedAt: NOW },
];

const factInvoices = [
  { id: 3, number: 'INV-2026-0003', client: 'Acme Florist', amountCents: 40000, status: 'sent', issuedDate: '2026-12-01', dueDate: '2026-12-05', paidDate: null, createdAt: NOW },
];

t('buildProspectsCsv excludes test/MOCK by default and includes when toggled on', () => {
  const excl = buildProspectsCsv(prospects, { now: NOW, includeTest: false });
  assert.equal(excl.rowCount, 1);
  assert.ok(excl.csv.includes('Acme Florist'));
  assert.ok(excl.csv.includes("'=note"));
  assert.ok(!excl.csv.includes('MOCK Coffee'));
  assert.ok(!excl.csv.includes('Real Sounding'));
  const incl = buildProspectsCsv(prospects, { now: NOW, includeTest: true });
  assert.equal(incl.rowCount, 3);
});

t('buildJobsCsv excludes mock client/prospect jobs by default', () => {
  const excl = buildJobsCsv(jobs, { now: NOW, prospects, includeTest: false });
  assert.equal(excl.rowCount, 1);
  assert.ok(excl.csv.includes('600.00'));
  assert.ok(excl.csv.includes('accepted'));
  assert.ok(!excl.csv.includes('MOCK Bakery'));
  const incl = buildJobsCsv(jobs, { now: NOW, prospects, includeTest: true });
  assert.equal(incl.rowCount, 2);
});

t('buildMessagesCsv joins sends and appends standalone non-mock logged sends', () => {
  const excl = buildMessagesCsv(comms, sends, { now: NOW, prospects, jobs, includeTest: false });
  assert.equal(excl.rowCount, 2); // c1 (joined) + job:1 standalone
  assert.ok(excl.csv.includes('2026-12-17'));
  assert.ok(excl.csv.includes('logged_send'));
  assert.ok(!excl.csv.includes('Fixture Co'));
  assert.ok(!excl.csv.includes('job:2'));
  const incl = buildMessagesCsv(comms, sends, { now: NOW, prospects, jobs, includeTest: true });
  assert.equal(incl.rowCount, 4); // c1, c2, job:1, job:2
});

t('buildInvoicesCsv omits paymentLink and payRef, spells overdue, handles InvoiceFact', () => {
  const full = buildInvoicesCsv(fullInvoices, { now: NOW, includeTest: false });
  assert.equal(full.rowCount, 1);
  assert.ok(!full.csv.includes('payment_link'));
  assert.ok(!full.csv.includes('secret-link'));
  assert.ok(!full.csv.includes('pi_secret_123'));
  assert.ok(!full.csv.includes('pay_ref'));
  assert.ok(full.csv.includes(',overdue,'));
  assert.ok(!full.csv.includes('MOCK Client'));

  const facts = buildInvoicesCsv(factInvoices, { now: NOW, includeTest: false });
  assert.equal(facts.rowCount, 1);
  assert.ok(facts.csv.includes('INV-2026-0003'));
  assert.ok(facts.csv.includes(',overdue,'));
});

t('buildScorecardsCsv builds 12 auto weeks plus legacy rows and respects includeTest', () => {
  const legacy = [{
    week: '2026-11-02',
    funnel: {
      prospects: { week: 3, total: 3 }, qualified: { week: 2, total: 2 },
      approved: { week: 1, total: 1 }, sent: { week: 1, total: 1 },
      discovery: { week: null, total: null }, proposals: { week: 0, total: 0 },
      clients: { week: 0, total: 0 }, delivered: { week: 0, total: 0 },
      revenue: { week: 0, total: 0 },
    },
    hours: { used: 4, planned: 24, max: 30 },
    blocker: 'None', next: 'Keep going', source: 'legacy.md', hasBody: false,
  }];
  const excl = buildScorecardsCsv({ prospects, proposals: [], agreements: [], jobs, invoices: fullInvoices, taps: [], sends, legacyScorecards: legacy }, { now: NOW, includeTest: false });
  assert.equal(excl.rowCount, 13); // 12 auto + 1 legacy
  assert.ok(excl.csv.includes('legacy,2026-11-02'));
  assert.ok(excl.csv.includes('auto,'));
  const incl = buildScorecardsCsv({ prospects, proposals: [], agreements: [], jobs, invoices: fullInvoices, taps: [], sends, legacyScorecards: legacy }, { now: NOW, includeTest: true });
  assert.equal(incl.rowCount, 13);
});

t('buildAllCsvs returns 6 dated files and handles empty input cleanly', () => {
  const files = buildAllCsvs({ prospects: [], jobs: [], communications: [], sends: [], invoices: [], proposals: [], agreements: [], taps: [] }, { now: NOW });
  assert.equal(files.length, 6);
  assert.deepEqual(files.map((f) => f.entity), ['prospects', 'jobs', 'messages', 'activity', 'invoices', 'scorecards']);
  for (const f of files) {
    assert.ok(f.csv.startsWith(UTF8_BOM));
    assert.ok(f.filename.endsWith('-2026-12-18.csv'));
  }
});

t('3.4.6 seam 3: test=true jobs and invoices excluded by default even with normal names', () => {
  const sampleJob = { ...jobs[0], job: { ...jobs[0].job, id: 55, client: 'Porchlight Studio', prospectKey: null, test: true } };
  const sampleInv = { ...factInvoices[0], id: 55, client: 'Porchlight Studio', test: true };
  assert.equal(buildJobsCsv([sampleJob], { now: NOW, includeTest: false }).rowCount, 0);
  assert.equal(buildJobsCsv([sampleJob], { now: NOW, includeTest: true }).rowCount, 1);
  assert.equal(buildInvoicesCsv([sampleInv], { now: NOW, includeTest: false }).rowCount, 0);
  assert.equal(buildInvoicesCsv([sampleInv], { now: NOW, includeTest: true }).rowCount, 1);
});

t('3.4.6 pass 4: buildMessagesCsv includeSampleSends exports logged sample sends marked test=true while scorecards exclude them', () => {
  const sampleSends = [
    { id: 9, key: 'prospect:test-1', channel: 'Email', sentDate: '2026-12-18', replyDue: '2026-12-23', template: 'follow-up', body: 'Hello sample', recipient: 'Real Sounding', sendKind: 'log-as-sent', outcome: 'Awaiting reply', createdAt: NOW },
  ];
  const excl = buildMessagesCsv([], sampleSends, { now: NOW, prospects, jobs, includeTest: false });
  assert.equal(excl.rowCount, 0);
  const withSample = buildMessagesCsv([], sampleSends, { now: NOW, prospects, jobs, includeTest: false, includeSampleSends: true });
  assert.equal(withSample.rowCount, 1);
  assert.match(withSample.csv, /logged_send,9,prospect:test-1/);
  assert.match(withSample.csv, /,true,log-as-sent,Awaiting reply,Hello sample/);
  const sc = buildScorecardsCsv({ prospects, proposals: [], agreements: [], jobs, invoices: [], taps: [], sends: sampleSends }, { now: NOW, includeTest: false });
  assert.doesNotMatch(sc.csv, /auto,2026-12-14,1,1/);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
