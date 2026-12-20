// 3.0.2: invoicing. Pure model (money, validation, transitions, overdue, summary, CSV,
// ready list) plus the additive store against node:sqlite, the same statements the
// Durable Object runs. Run like the other dashboard tests:
//   node --experimental-transform-types --no-warnings --import ./scripts/lib/ts-hooks.mjs scripts/test-invoicing.mjs
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import * as requireFs from 'node:fs';
import {
  addDays, applyStatus, canEditInvoice, canTransition, deleteNeedsTypedNumber, displayStatus, etToday, filterInvoices, filterReady,
  formatMoney, invoiceNumber, invoicesToCsv, parseInvoiceEditInput, parseInvoiceInput,
  paginateInvoices, parseInvoiceDeleteInput, parseMoneyToCents, parseStatusInput, readyFromJobs, readyFromProjects, summarize, voidedReadyFromJobs,
} from '../src/invoicing-model.ts';
import {
  changeInvoiceStatus, createInvoice, deleteInvoice, ensureInvoiceSchema, invoiceCsv, invoicingPayload,
  readAllInvoices, readDeletedInvoices, readInvoiceAudit, readInvoices, updateInvoice,
} from '../worker/invoice-store.ts';
import { createJob, createJobInvoice, ensureJobSchema, getJobFull, listApprovalInvoices } from '../worker/job-store.ts';
import { parseJobInput } from '../src/job.ts';

let n = 0, fails = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }
const NOW = Date.parse('2026-12-17T15:00:00Z'); // 10 AM ET, Dec 17 2026
const TODAY = '2026-12-17';

const base = (over = {}) => ({
  client: 'Lake Nona Clean Co', description: 'Discovery sprint', amountCents: 60000,
  issuedDate: '2026-12-01', dueDate: '2026-12-15', ...over,
});
const inv = (over = {}) => ({
  id: 1, number: 'INV-2026-0001', client: 'Acme', projectKey: null, projectTitle: null,
  description: 'Work', amountCents: 10000, issuedDate: '2026-12-01', dueDate: '2026-12-15',
  status: 'draft', paidDate: null, payMethod: null, payRef: null, notes: null,
  createdAt: NOW, updatedAt: NOW, ...over,
});

t('money: parse dollars to cents, refuse junk', () => {
  assert.equal(parseMoneyToCents('750').value, 75000);
  assert.equal(parseMoneyToCents('$1,250.50').value, 125050);
  assert.equal(parseMoneyToCents(' 1250.5 ').value, 125050);
  assert.equal(parseMoneyToCents('0.01').value, 1);
  for (const bad of ['0', '0.00', '-5', '1.234', '1e3', 'abc', '', '1,00.5.0', 750, null]) {
    assert.equal(parseMoneyToCents(bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(formatMoney(125050), '$1,250.50');
  assert.equal(formatMoney(75000), '$750.00');
  assert.equal(formatMoney(1), '$0.01');
});

t('dates: ET today and day math across DST', () => {
  assert.equal(etToday(NOW), TODAY);
  assert.equal(etToday(Date.parse('2026-12-18T04:30:00Z')), TODAY); // 11:30 PM ET Dec 17
  assert.equal(addDays('2026-12-17', 14), '2026-12-31');
  assert.equal(addDays('2026-03-07', 2), '2026-03-09'); // spring forward weekend
});

t('parse create: defaults draft, today ET, due +14, cleans text', () => {
  const r = parseInvoiceInput({ client: '  Acme   Co ', description: 'Design\n\n\nsprint', amountCents: 150000 }, NOW);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(
    [r.value.client, r.value.description, r.value.status, r.value.issuedDate, r.value.dueDate, r.value.clientId],
    ['Acme Co', 'Design\n\nsprint', 'draft', TODAY, '2026-12-31', null],
  );
});

t('parse create: strict refusals', () => {
  const bad = [
    {}, null, [],
    base({ client: '' }), base({ client: 'x'.repeat(81) }), base({ description: '' }),
    base({ amountCents: 0 }), base({ amountCents: -1 }), base({ amountCents: 10.5 }),
    base({ amountCents: '60000' }), base({ amountCents: 100_000_001 }),
    base({ issuedDate: '2026-02-30' }), base({ dueDate: '2026-11-30' }), // due before issued
    base({ status: 'paid' }), base({ status: 'overdue' }), base({ status: 'void' }),
    base({ paidDate: '2026-12-02' }), base({ payMethod: 'stripe' }),
    base({ projectKey: 'acme' }), base({ projectKey: 'project:acme' }), // title required with key
    base({ clientId: 'short' }), base({ surprise: true }), base({ number: 'INV-2026-0009' }),
  ];
  for (const b of bad) assert.equal(parseInvoiceInput(b, NOW).ok, false, JSON.stringify(b));
  assert.equal(parseInvoiceInput(base({ status: 'sent', projectKey: 'project:acme', projectTitle: 'Acme site' }), NOW).ok, true);
});

t('parse edit: full fields, no status, no defaults', () => {
  assert.equal(parseInvoiceEditInput(base(), NOW).ok, true);
  assert.equal(parseInvoiceEditInput(base({ status: 'sent' }), NOW).ok, false);
  const { issuedDate, ...noIssued } = base();
  assert.equal(parseInvoiceEditInput(noIssued, NOW).ok, false);
});

t('parse status: paid needs a method, other fields stay in their lane', () => {
  const paid = parseStatusInput({ status: 'paid', payMethod: 'stripe', payRef: ' pi_123 ' }, NOW);
  assert.equal(paid.ok, true, paid.error);
  assert.deepEqual([paid.value.paidDate, paid.value.payMethod, paid.value.payRef], [TODAY, 'stripe', 'pi_123']);
  for (const b of [
    { status: 'draft' }, { status: 'paid' }, { status: 'paid', payMethod: 'venmo' },
    { status: 'paid', payMethod: 'cash', issuedDate: '2026-12-01' },
    { status: 'sent', payMethod: 'cash' }, { status: 'void', paidDate: '2026-12-01' },
    { status: 'void', issuedDate: '2026-12-01' }, { status: 'sent', extra: 1 },
  ]) assert.equal(parseStatusInput(b, NOW).ok, false, JSON.stringify(b));
  assert.equal(parseStatusInput({ status: 'sent', issuedDate: '2026-12-10' }, NOW).value.issuedDate, '2026-12-10');
});

t('transitions: draft -> sent -> paid, void from draft/sent, paid and void terminal', () => {
  assert.equal(canTransition('draft', 'sent'), true);
  assert.equal(canTransition('draft', 'paid'), false);
  assert.equal(canTransition('sent', 'paid'), true);
  assert.equal(canTransition('sent', 'draft'), false);
  assert.equal(canTransition('paid', 'void'), false);
  assert.equal(canTransition('void', 'draft'), false);
  const sent = applyStatus(inv(), parseStatusInput({ status: 'sent' }, NOW).value, TODAY);
  assert.equal(sent.value.status, 'sent');
  const paid = applyStatus(sent.value, parseStatusInput({ status: 'paid', payMethod: 'ach', paidDate: '2026-12-16' }, NOW).value, TODAY);
  assert.deepEqual([paid.value.status, paid.value.paidDate, paid.value.payMethod], ['paid', '2026-12-16', 'ach']);
  assert.equal(applyStatus(paid.value, parseStatusInput({ status: 'void' }, NOW).value, TODAY).ok, false);
  // cross-date rules
  assert.equal(applyStatus(sent.value, parseStatusInput({ status: 'paid', payMethod: 'ach', paidDate: '2026-11-01' }, NOW).value, TODAY).ok, false);
  assert.equal(applyStatus(sent.value, parseStatusInput({ status: 'paid', payMethod: 'ach', paidDate: '2026-12-18' }, NOW).value, TODAY).ok, false);
  assert.equal(applyStatus(inv(), parseStatusInput({ status: 'sent', issuedDate: '2026-12-16' }, NOW).value, TODAY).ok, false); // due Dec 15
});

t('overdue is derived: sent + due before today ET, never stored', () => {
  assert.equal(displayStatus(inv({ status: 'sent', dueDate: '2026-12-16' }), TODAY), 'overdue');
  assert.equal(displayStatus(inv({ status: 'sent', dueDate: TODAY }), TODAY), 'sent'); // due today is not overdue
  assert.equal(displayStatus(inv({ status: 'draft', dueDate: '2026-12-01' }), TODAY), 'draft');
  assert.equal(displayStatus(inv({ status: 'paid', dueDate: '2026-12-01' }), TODAY), 'paid');
});

t('summary: outstanding includes overdue, paid by paidDate month/year, void nowhere', () => {
  const list = [
    inv({ id: 1, status: 'sent', amountCents: 10000, dueDate: '2026-12-20' }),
    inv({ id: 2, status: 'sent', amountCents: 20000, dueDate: '2026-12-01' }), // overdue
    inv({ id: 3, status: 'paid', amountCents: 30000, paidDate: '2026-12-05' }),
    inv({ id: 4, status: 'paid', amountCents: 40000, paidDate: '2026-06-05' }),
    inv({ id: 5, status: 'paid', amountCents: 50000, paidDate: '2025-12-05' }),
    inv({ id: 6, status: 'draft', amountCents: 60000 }),
    inv({ id: 7, status: 'void', amountCents: 70000 }),
  ];
  assert.deepEqual(summarize(list, TODAY), {
    outstandingCents: 30000, outstandingCount: 2, overdueCents: 20000, overdueCount: 1,
    paidMonthCents: 30000, paidMonthCount: 1, paidYearCents: 70000, paidYearCount: 2,
    draftCents: 60000, draftCount: 1, collectedCents: 120000, collectedCount: 3, byCurrency: [{currency:'USD',outstandingMinor:30000,collectedMinor:120000,draftMinor:60000,count:6}],
  });
});

t('ready: Delivered and Closed, no test rows, live invoice drops it, void frees it', () => {
  const projects = [
    { id: 'acme', title: 'Acme site', client: 'Acme', stage: 'Delivered', value: 1500, updated: '2026-12-10', test: false },
    { id: 'beta', title: 'Beta', client: null, stage: 'Active', value: null, updated: null, test: false },
    { id: 'gone', title: 'Gone', client: 'Gone Co', stage: 'Closed', value: 900, updated: null, test: false },
    { id: 'fake', title: 'Fake', client: 'Fake', stage: 'Delivered', value: 1, updated: null, test: true },
  ];
  const ready = readyFromProjects(projects);
  assert.deepEqual(ready.map((r)=>r.projectKey), ['project:acme','project:gone']);
  assert.equal(filterReady(ready, [inv({ projectKey: 'project:acme', status: 'draft' })]).length, 1);
  assert.equal(filterReady(ready, [inv({ projectKey: 'project:acme', status: 'void' })]).length, 2);
});

t('filter: search words and display status', () => {
  const list = [
    inv({ id: 1, number: 'INV-2026-0001', client: 'Acme Co', status: 'sent', dueDate: '2026-12-01' }),
    inv({ id: 2, number: 'INV-2026-0002', client: 'Beta LLC', status: 'paid', paidDate: '2026-12-02', payMethod: 'stripe', payRef: 'pi_9' }),
  ];
  assert.deepEqual(filterInvoices(list, { query: 'acme', today: TODAY }).map((i) => i.id), [1]);
  assert.deepEqual(filterInvoices(list, { query: 'INV-2026-0002 pi_9', today: TODAY }).map((i) => i.id), [2]);
  assert.deepEqual(filterInvoices(list, { status: 'overdue', today: TODAY }).map((i) => i.id), [1]);
  assert.deepEqual(filterInvoices(list, { status: 'sent', today: TODAY }).map((i) => i.id), []);
});

t('csv: header, quoting, formula guard, overdue spelled out, oldest first', () => {
  const csv = invoicesToCsv([
    inv({ id: 2, number: 'INV-2026-0002', client: '=SUM(A1)', description: 'Say "hi", then go', status: 'sent', dueDate: '2026-12-01' }),
    inv({ id: 1, number: 'INV-2026-0001', status: 'paid', paidDate: '2026-12-05', payMethod: 'stripe', payRef: 'pi_1' }),
  ], TODAY);
  const lines = csv.trimEnd().split('\r\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith('number,client,project_key,'));
  assert.ok(lines[1].startsWith('INV-2026-0001,'), lines[1]);
  assert.ok(lines[1].includes(',paid,2026-12-05,stripe,pi_1,'), lines[1]);
  assert.ok(lines[2].includes(`"'=SUM(A1)"`) || lines[2].includes(`'=SUM(A1)`), lines[2]);
  assert.ok(lines[2].includes('"Say ""hi"", then go"'), lines[2]);
  assert.ok(lines[2].includes(',overdue,'), lines[2]);
  assert.ok(csv.endsWith('\r\n'));
});

t('numbers: INV-YYYY-####, sequence grows past 9999', () => {
  assert.equal(invoiceNumber(2026, 1), 'INV-2026-0001');
  assert.equal(invoiceNumber(2026, 10000), 'INV-2026-10000');
});

// ---------- store ----------

function freshDb() {
  const db = new DatabaseSync(':memory:');
  const q = (s, ...a) => db.prepare(s).all(...a);
  ensureInvoiceSchema(q);
  ensureInvoiceSchema(q); // additive and idempotent
  return q;
}
const create = (q, over = {}, now = NOW) => createInvoice(q, parseInvoiceInput(base(over), now).value, now);

t('store: sequential numbers per issued year, void never frees a number', () => {
  const q = freshDb();
  const a = create(q).invoice;
  const b = create(q, { client: 'Beta' }).invoice;
  const c = create(q, { issuedDate: '2027-01-05', dueDate: '2027-01-19' }).invoice;
  assert.deepEqual([a.number, b.number, c.number], ['INV-2026-0001', 'INV-2026-0002', 'INV-2027-0001']);
  changeInvoiceStatus(q, b.id, parseStatusInput({ status: 'void' }, NOW).value, NOW);
  assert.equal(create(q, { client: 'Gamma' }).invoice.number, 'INV-2026-0003');
  assert.equal(readInvoices(q).length, 4);
});

t('store: clientId retry returns the first invoice, reuse with new input conflicts', () => {
  const q = freshDb();
  const input = parseInvoiceInput(base({ clientId: 'a'.repeat(32) }), NOW).value;
  const first = createInvoice(q, input, NOW);
  const retry = createInvoice(q, input, NOW + 1000);
  assert.equal(retry.duplicate, true);
  assert.equal(retry.invoice.id, first.invoice.id);
  const conflict = createInvoice(q, { ...input, amountCents: 1 }, NOW);
  assert.equal(conflict.conflict, true);
  assert.equal(readInvoices(q).length, 1);
  assert.equal(readInvoiceAudit(q).length, 1); // the retry wrote no second audit row
});

t('store: edit audits changed fields, no-op writes nothing, real paid locked', () => {
  const q = freshDb();
  const a = create(q).invoice;
  const edit = parseInvoiceEditInput(base({ amountCents: 80000 }), NOW).value;
  const updated = updateInvoice(q, a.id, edit, NOW + 1000);
  assert.equal(updated.invoice.amountCents, 80000);
  assert.equal(updated.invoice.updatedAt, NOW + 1000);
  const noop = updateInvoice(q, a.id, edit, NOW + 2000);
  assert.equal(noop.unchanged, true);
  assert.equal(noop.invoice.updatedAt, NOW + 1000);
  let audit = readInvoiceAudit(q, a.id);
  assert.deepEqual(audit.map((x) => x.action), ['created', 'updated']);
  assert.deepEqual(audit[1].detail.changed, ['amountCents']);
  assert.equal(audit[1].actor, 'Marco');
  changeInvoiceStatus(q, a.id, parseStatusInput({ status: 'sent' }, NOW).value, NOW);
  changeInvoiceStatus(q, a.id, parseStatusInput({ status: 'paid', payMethod: 'stripe' }, NOW).value, NOW);
  assert.equal(updateInvoice(q, a.id, edit, NOW).locked, 'paid');
  assert.equal(updateInvoice(q, 999, edit, NOW).missing, true);
  audit = readInvoiceAudit(q, a.id);
  assert.deepEqual(audit.map((x) => x.action), ['created', 'updated', 'status', 'status']);
  assert.deepEqual([audit[3].detail.from, audit[3].detail.to], ['sent', 'paid']);
});

t('store: illegal status moves are refused and unaudited', () => {
  const q = freshDb();
  const a = create(q).invoice;
  const jump = changeInvoiceStatus(q, a.id, parseStatusInput({ status: 'paid', payMethod: 'cash' }, NOW).value, NOW);
  assert.match(jump.error, /cannot become paid/);
  assert.equal(changeInvoiceStatus(q, 999, parseStatusInput({ status: 'void' }, NOW).value, NOW).missing, true);
  assert.equal(readInvoiceAudit(q, a.id).length, 1);
  assert.equal(readInvoices(q)[0].status, 'draft');
});

t('store: payload shape, ready filtering, summary and csv', () => {
  const q = freshDb();
  create(q, { projectKey: 'project:acme', projectTitle: 'Acme site', status: 'sent' }); // due Dec 15: overdue
  const ready = readyFromProjects([
    { id: 'acme', title: 'Acme site', client: 'Acme', stage: 'Delivered', value: 600, updated: null, test: false },
    { id: 'beta', title: 'Beta', client: 'Beta', stage: 'Delivered', value: null, updated: null, test: false },
  ]);
  const payload = invoicingPayload(q, ready, NOW);
  assert.equal(payload.now, NOW);
  assert.deepEqual(payload.ready.map((r) => r.projectKey), ['project:beta']);
  assert.deepEqual([payload.summary.outstandingCents, payload.summary.overdueCount], [60000, 1]);
  assert.deepEqual(Object.keys(payload).sort(), ['deletedCount', 'deletedInvoices', 'invoices', 'now', 'ready', 'summary']);
  const csv = invoiceCsv(q, NOW);
  assert.ok(csv.includes('INV-2026-0001') && csv.includes(',overdue,'), csv);
});

t('3.4.6 seam 3: sample invoice (test=true) contributes $0 to summarize and byCurrency', () => {
  const s = summarize([
    inv({ id: 1, status: 'paid', amountCents: 40000, paidDate: TODAY, test: true }),
    inv({ id: 2, status: 'sent', amountCents: 20000, dueDate: '2026-12-01', test: true }),
  ], TODAY);
  assert.equal(s.collectedCents, 0);
  assert.equal(s.outstandingCents, 0);
  assert.equal(s.overdueCents, 0);
  assert.deepEqual(s.byCurrency, []);
});

t('3.4.6 live leak fix: asyncNote accepted across all variants & double-parse client->server round-trip', () => {
  const variants = [
    base(),
    base({ asyncNote: null }),
    base({ asyncNote: '' }),
    base({ asyncNote: 'Async handoff by 9am Berlin.' }),
  ];
  for (const v of variants) {
    const clientParsed = parseInvoiceInput(v, NOW);
    assert.equal(clientParsed.ok, true, clientParsed.error);
    // Exact path invoicing/main.ts sends to POST /api/invoicing (server re-parses parsed.value)
    const serverParsed = parseInvoiceInput(clientParsed.value, NOW);
    assert.equal(serverParsed.ok, true, serverParsed.error);
    const editClient = parseInvoiceEditInput(v, NOW);
    assert.equal(editClient.ok, true, editClient.error);
    const editServer = parseInvoiceEditInput(editClient.value, NOW);
    assert.equal(editServer.ok, true, editServer.error);
  }

  // Persist async_note on create and edit in SQLite
  const q = freshDb();
  const created = createInvoice(q, parseInvoiceInput(base({ asyncNote: 'Reply within 24h async' }), NOW).value, NOW).invoice;
  assert.equal(created.asyncNote, 'Reply within 24h async');
  assert.equal(readInvoices(q)[0].asyncNote, 'Reply within 24h async');
  const updated = updateInvoice(q, created.id, parseInvoiceEditInput(base({ asyncNote: 'Updated async note' }), NOW).value, NOW + 1000).invoice;
  assert.equal(updated.asyncNote, 'Updated async note');
  const csv = invoiceCsv(q, NOW);
  assert.ok(csv.includes('async_note') && csv.includes('Updated async note'));
});

t('3.4.6 proof: both $200 simulation stage draft invoices save cleanly with revenue unchanged ($0)', () => {
  const q = freshDb();
  const dep = createInvoice(q, parseInvoiceInput({
    client: 'Porchlight Studio',
    description: 'Discovery Sprint deposit (50% upfront)',
    amountCents: 20000,
    issuedDate: TODAY,
    dueDate: addDays(TODAY, 7),
    status: 'draft',
    asyncNote: 'Simulation stage 1',
  }, NOW).value, NOW).invoice;
  const fin = createInvoice(q, parseInvoiceInput({
    client: 'Porchlight Studio',
    description: 'Discovery Sprint final (50% on delivery)',
    amountCents: 20000,
    issuedDate: TODAY,
    dueDate: addDays(TODAY, 7),
    status: 'draft',
    asyncNote: 'Simulation stage 2',
  }, NOW).value, NOW).invoice;
  assert.equal(dep.amountCents, 20000);
  assert.equal(fin.amountCents, 20000);
  assert.equal(readInvoices(q).length, 2);
  const sum = summarize(readInvoices(q), TODAY);
  assert.equal(sum.draftCents, 40000);
  assert.equal(sum.draftCount, 2);
  assert.equal(sum.collectedCents, 0);
  assert.equal(sum.outstandingCents, 0);
  assert.equal(sum.paidMonthCents, 0);
  assert.equal(sum.paidYearCents, 0);
});

t('3.4.6 proof: sample $400 Discovery job creates both $200 drafts with asyncNote & $0 revenue impact', () => {
  const q = freshDb();
  ensureJobSchema(q);
  const jobInput = parseJobInput({
    client: 'Porchlight Studio',
    sprint: 'discovery',
    priceCents: 40000,
    startDate: TODAY,
    test: true,
    asyncNote: 'Async handoff 9am ET',
  }, NOW);
  assert.equal(jobInput.ok, true, jobInput.error);
  const made = createJob(q, jobInput.value, NOW);
  assert.ok('job' in made, made.error);
  const jobId = made.job.job.id;

  const dep = createJobInvoice(q, jobId, 'deposit', NOW, 'Marco', false, 'Updated async note 9am ET');
  assert.ok('invoice' in dep, dep.error);
  assert.equal(dep.invoice.amountCents, 20000);
  assert.equal(dep.invoice.status, 'draft');
  assert.equal(dep.invoice.asyncNote, 'Updated async note 9am ET');
  assert.equal(dep.invoice.jobId, jobId);
  assert.equal(dep.invoice.jobKind, 'deposit');
  assert.equal(dep.invoice.test, true);

  // Second half inherits job.asyncNote updated by the first half create
  const fin = createJobInvoice(q, jobId, 'final', NOW);
  assert.ok('invoice' in fin, fin.error);
  assert.equal(fin.invoice.amountCents, 20000);
  assert.equal(fin.invoice.status, 'draft');
  assert.equal(fin.invoice.asyncNote, 'Updated async note 9am ET');
  assert.equal(fin.invoice.jobId, jobId);
  assert.equal(fin.invoice.jobKind, 'final');
  assert.equal(fin.invoice.test, true);

  const all = readInvoices(q);
  assert.equal(all.length, 2);
  const sum = summarize(all, TODAY);
  assert.equal(sum.collectedCents, 0);
  assert.equal(sum.outstandingCents, 0);
  assert.equal(sum.draftCents, 0);
  assert.deepEqual(sum.byCurrency, []);
});

t('3.4.7 pagination: 10 per page, clamp, showing range', () => {
  const items = Array.from({length: 25}, (_,i)=>i+1);
  assert.deepEqual(paginateInvoices(items,1).shown, items.slice(0,10));
  assert.deepEqual(paginateInvoices(items,3), {shown:[21,22,23,24,25],page:3,pages:3,total:25,from:21,to:25});
  assert.equal(paginateInvoices(items,99).page,3);
  assert.equal(paginateInvoices([],4).from,0);
});
t('3.4.7 clean invoicing: no location under amount, stable head, pagination controls', () => {
  const fs = requireFs;
  const src = fs.readFileSync(new URL('../src/invoicing/main.ts', import.meta.url),'utf8');
  assert.doesNotMatch(src, /inv-amount[\s\S]{0,160}inv\.country/);
  assert.match(src, /inv-head/); assert.match(src, /data-inv-page/); assert.match(src, /Oldest first/);
});

t('3.4.9 edit: void and sample paid edit, real paid locked, status/number fixed', () => {
  const q = freshDb(); ensureJobSchema(q);
  const v = create(q, { client: 'Void Co' }).invoice;
  changeInvoiceStatus(q, v.id, parseStatusInput({ status: 'void' }, NOW).value, NOW);
  assert.equal(canEditInvoice({ status: 'void', test: false }), true);
  const editedVoid = updateInvoice(q, v.id, parseInvoiceEditInput(base({ client: 'Void Co Fixed', amountCents: 12300 }), NOW).value, NOW + 1).invoice;
  assert.deepEqual([editedVoid.number, editedVoid.status, editedVoid.client, editedVoid.amountCents], [v.number, 'void', 'Void Co Fixed', 12300]);
  const job = createJob(q, parseJobInput({ client: 'Sample Co', sprint: 'discovery', priceCents: 40000, startDate: TODAY, test: true }, NOW).value, NOW).job.job;
  const sample = createJobInvoice(q, job.id, 'deposit', NOW).invoice;
  changeInvoiceStatus(q, sample.id, parseStatusInput({ status: 'sent' }, NOW).value, NOW);
  changeInvoiceStatus(q, sample.id, parseStatusInput({ status: 'paid', payMethod: 'other' }, NOW).value, NOW);
  assert.equal(sample.test, true);
  assert.equal(canEditInvoice({ status: 'paid', test: true }), true);
  assert.equal(canEditInvoice({ status: 'paid', test: false }), false);
  const editedSample = updateInvoice(q, sample.id, parseInvoiceEditInput(base({ client: 'Sample Co', description: 'Sample deposit fixed', amountCents: 20000 }), NOW).value, NOW + 2).invoice;
  assert.deepEqual([editedSample.status, editedSample.description, editedSample.test], ['paid', 'Sample deposit fixed', true]);
  assert.equal(deleteNeedsTypedNumber({ status: 'paid', test: true }), false);
  assert.equal(deleteNeedsTypedNumber({ status: 'paid', test: false }), true);
  assert.equal(deleteNeedsTypedNumber({ status: 'sent', test: false }), true);
  assert.equal(deleteNeedsTypedNumber({ status: 'void', test: false }), false);
});

t('3.4.9 delete: tombstone counts/totals/sequence/audit, exact confirm, idempotent', () => {
  const q = freshDb(); ensureJobSchema(q);
  const a = create(q, { client: 'Alpha', status: 'sent' }).invoice;
  const b = create(q, { client: 'Beta' }).invoice;
  assert.equal(parseInvoiceDeleteInput({ confirmNumber: a.number }).ok, true);
  assert.equal(parseInvoiceDeleteInput({ confirmNumber: 'nope' }).ok, false);
  assert.match(deleteInvoice(q, a.id, b.number, NOW).error, /exactly/);
  const del = deleteInvoice(q, a.id, a.number, NOW + 10);
  assert.equal(del.deleted, true);
  assert.equal(del.invoice.deletedAt, NOW + 10);
  assert.deepEqual(readInvoices(q).map((i) => i.number), [b.number]);
  assert.equal(readAllInvoices(q).length, 2);
  assert.deepEqual(readDeletedInvoices(q).map((i) => [i.number, i.client, i.status]), [[a.number, 'Alpha', 'sent']]);
  const payload = invoicingPayload(q, [], NOW);
  assert.equal(payload.deletedCount, 1);
  assert.equal(payload.summary.outstandingCents, 0);
  assert.equal(invoiceCsv(q, NOW).includes(a.number), false);
  assert.equal(create(q, { client: 'Gamma' }).invoice.number, 'INV-2026-0003', 'deleted number never reused');
  const again = deleteInvoice(q, a.id, a.number, NOW + 20);
  assert.equal(again.alreadyDeleted, true);
  assert.deepEqual(readInvoiceAudit(q, a.id).map((x) => x.action), ['created', 'deleted']);
  assert.equal(readInvoiceAudit(q, a.id)[1].detail.before.number, a.number);
  assert.equal(updateInvoice(q, a.id, parseInvoiceEditInput(base(), NOW).value, NOW).missing, true);
  assert.equal(changeInvoiceStatus(q, a.id, parseStatusInput({ status: 'void' }, NOW).value, NOW).missing, true);
});

t('3.4.9 delete job invoice: approvals/ready suppressed, re-issue keeps tombstone link', () => {
  const q = freshDb(); ensureJobSchema(q);
  const job = createJob(q, parseJobInput({ client: 'Real Co', sprint: 'discovery', priceCents: 60000, startDate: TODAY }, NOW).value, NOW).job.job;
  const dep = createJobInvoice(q, job.id, 'deposit', NOW).invoice;
  assert.equal(listApprovalInvoices(q).length, 1);
  deleteInvoice(q, dep.id, dep.number, NOW + 1);
  assert.equal(listApprovalInvoices(q).length, 0);
  let full = getJobFull(q, job.id);
  assert.equal(full.invoices[0].deletedAt, NOW + 1);
  assert.deepEqual(readyFromJobs([full]), []);
  assert.deepEqual(voidedReadyFromJobs([full]).map((r) => r.invoiceKind), ['deposit']);
  assert.match(createJobInvoice(q, job.id, 'deposit', NOW).error, /deleted deposit invoice/);
  const re = createJobInvoice(q, job.id, 'deposit', NOW + 2, 'Marco', true).invoice;
  assert.notEqual(re.number, dep.number);
  full = getJobFull(q, job.id);
  assert.equal(full.invoices.filter((i) => i.deletedAt).length, 1, 'tombstone link retained');
  assert.equal(full.invoices.filter((i) => !i.deletedAt && i.kind === 'deposit').length, 1);
  assert.equal(readDeletedInvoices(q)[0].jobId, job.id);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
