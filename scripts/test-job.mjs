// 3.1 preview: Serrano Signal jobs. Pure model (seed scope per sprint, progress,
// 50/50 split with the odd cent on final, required/missing deliverables, transitions,
// validation, handoff rendering) plus the additive store against node:sqlite, the
// same statements the Durable Object runs: proposal gate, agent Draft deliverables,
// invoice duplicate guard, handoff missing/override, delivered follow-up task.
//   node --experimental-transform-types --no-warnings --import ./scripts/lib/ts-hooks.mjs scripts/test-job.mjs
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  canTransitionDeliverable, canTransitionHandoff, canTransitionJob, finalPhase, jobProgress,
  missingDeliverables, openTasksForCompletion, parseDeliverableInput, parseHandoffInput, parseJobInput,
  defaultGa4Events, parseJobProspectLink, parseGa4Input, parseTaskInput, phasesFor, renderHandoffHtml, requiredDeliverables, seedTasks, splitCents, timelineExpectation,
} from '../src/job.ts';
import {
  addDeliverable, agentTaskAction, createHandoff, createJob, createJobInvoice,
  deleteJobCascade, deleteProspectCascade, ensureJobSchema, getJobFull, linkJobProspect, listApprovalInvoices, listJobs,
  setDeliverableStatus, setHandoffStatus, setJobGa4, setJobPhase, setJobStatus,
} from '../worker/job-store.ts';
import { createProposalDraft, deleteProposalDraft, listAllProposals, setProposalStatus } from '../worker/proposal-store.ts';
import { createAgreementForProposal, listAgreements, setAgreementStatus } from '../worker/agreement-store.ts';
import { jobWorkspaceHtml } from '../src/dashboard/jobs-view.ts';
import { changeInvoiceStatus, readInvoices } from '../worker/invoice-store.ts';
import { parseStatusInput, readyFromJobs, voidedReadyFromJobs } from '../src/invoicing-model.ts';
import { parseAgreementStatusInput } from '../src/agreement.ts';
import { parseProposalInput } from '../src/proposal.ts';

let n = 0, fails = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }
const NOW = Date.parse('2026-12-17T15:00:00Z'); // 10 AM ET, Dec 17 2026

function freshDb() {
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...args) => db.prepare(sql).all(...args);
  ensureJobSchema(q);
  ensureJobSchema(q); // additive schema is idempotent
  return q;
}
const jobInput = (over = {}) => parseJobInput(
  { client: 'Sample Studio', sprint: 'discovery', startDate: '2026-12-17', ...over }, NOW).value;

t('seed: each sprint seeds its exact v5.4 scope, offsets inside the timeline', () => {
  const titles = (s) => seedTasks(s, '2026-12-17').map((x) => x.title.toLowerCase()).join(' | ');
  const discovery = titles('discovery');
  for (const k of ['kickoff', 'research', 'audit', 'findings', 'recommendations', 'roadmap', 'readout']) {
    assert.ok(discovery.includes(k), `discovery seed misses ${k}`);
  }
  const design = titles('design');
  for (const k of ['brand', 'ux flow', 'screens', 'landing', 'prototype', 'qa']) {
    assert.ok(design.includes(k), `design seed misses ${k}`);
  }
  const launch = titles('launch');
  for (const k of ['positioning', 'content calendar', '10 launch posts', 'ga4', '3 core conversion events', 'production build', 'client-owned hosting', 'mx/txt', 'source handoff', 'stripe subscription', 'self-managed', 'close call with marco', 'publish checklist']) {
    assert.ok(launch.includes(k), `launch seed misses ${k}`);
  }
  for (const [sprint, max] of [['discovery', 10], ['design', 21], ['launch', 14]]) {
    const seeds = seedTasks(sprint, '2026-12-17');
    assert.ok(seeds.length >= 5);
    assert.ok(seeds.every((x) => x.dueOffsetDays >= 0 && x.dueOffsetDays <= max), sprint);
    assert.ok(seeds.every((x) => x.owner === 'Marco' || x.owner === 'Agent'), sprint);
    assert.deepEqual(seeds.map((x) => x.dueOffsetDays), [...seeds.map((x) => x.dueOffsetDays)].sort((a, b) => a - b));
  }
  assert.throws(() => seedTasks('discovery', '12/17/2026'), /startDate/);
});

t('progress: done/total/percent, next open task, blocked list', () => {
  const task = (id, status, sort) => ({
    id, jobId: 1, title: `t${id}`, owner: 'Marco', status, due: null, note: null,
    sort, createdAt: NOW, updatedAt: NOW, completedAt: status === 'done' ? NOW : null,
  });
  assert.deepEqual(jobProgress([]), { done: 0, total: 0, percent: 0, next: null, blocked: [] });
  const p = jobProgress([task(3, 'blocked', 2), task(1, 'done', 0), task(2, 'doing', 1), task(4, 'todo', 3)]);
  assert.equal(p.done, 1); assert.equal(p.total, 4); assert.equal(p.percent, 25);
  assert.equal(p.next.id, 2);
  assert.deepEqual(p.blocked.map((x) => x.id), [3]);
  const all = jobProgress([task(1, 'done', 0), task(2, 'done', 1)]);
  assert.equal(all.percent, 100); assert.equal(all.next, null);
});

t('split: 50/50, odd cent lands on the final half', () => {
  assert.deepEqual(splitCents(60000), { deposit: 30000, final: 30000 });
  assert.deepEqual(splitCents(40000), { deposit: 20000, final: 20000 });
  assert.deepEqual(splitCents(150000), { deposit: 75000, final: 75000 });
  assert.deepEqual(splitCents(90000), { deposit: 45000, final: 45000 });
  assert.deepEqual(splitCents(60001), { deposit: 30000, final: 30001 });
  assert.deepEqual(splitCents(1), { deposit: 0, final: 1 });
  assert.throws(() => splitCents(-5), /priceCents/);
  assert.throws(() => splitCents(10.5), /priceCents/);
});

t('missing deliverables: required per sprint, Drafts never count', () => {
  assert.deepEqual(requiredDeliverables('discovery'), ['Documentation', 'Screenshots']);
  assert.deepEqual(requiredDeliverables('design'), ['Figma', 'Screenshots', 'Documentation']);
  assert.deepEqual(requiredDeliverables('launch'), ['Documentation', 'Content calendar']);
  assert.deepEqual(requiredDeliverables('marketing'), ['Strategy doc', 'Audience research', 'Content calendar', 'Campaign plan', 'Analytics report']);
  assert.ok(seedTasks('marketing','2026-12-17').some(t=>/persona/.test(t.title)));
  assert.ok(seedTasks('launch','2026-12-17').some(t=>/Landing page copy/.test(t.title)));
  const d = (type, status) => ({ type, status });
  assert.deepEqual(missingDeliverables('design', []), ['Figma', 'Screenshots', 'Documentation']);
  assert.deepEqual(
    missingDeliverables('design', [d('Figma', 'Draft'), d('Screenshots', 'Approved'), d('Documentation', 'Delivered')]),
    ['Figma']);
  assert.deepEqual(missingDeliverables('launch', [d('Documentation', 'Approved'), d('Content calendar', 'Approved')]), []);
});

t('transitions: job, handoff and deliverable move only along their tables', () => {
  assert.equal(canTransitionJob('Active', 'Blocked'), true);
  assert.equal(canTransitionJob('Active', 'QA'), true);
  assert.equal(canTransitionJob('QA', 'Delivered'), true);
  assert.equal(canTransitionJob('QA', 'Closed'), true);
  assert.equal(canTransitionJob('Delivered', 'Closed'), true);
  assert.equal(canTransitionJob('Closed', 'Active'), true);
  assert.equal(canTransitionJob('Active', 'Active'), false);
  assert.equal(canTransitionJob('Closed', 'Delivered'), false);
  assert.equal(canTransitionHandoff('Draft', 'Approved'), true);
  assert.equal(canTransitionHandoff('Approved', 'Sent'), true);
  assert.equal(canTransitionHandoff('Approved', 'Draft'), true);
  assert.equal(canTransitionHandoff('Draft', 'Sent'), false);
  assert.equal(canTransitionHandoff('Sent', 'Draft'), false);
  assert.equal(canTransitionDeliverable('Draft', 'Approved'), true);
  assert.equal(canTransitionDeliverable('Approved', 'Delivered'), true);
  assert.equal(canTransitionDeliverable('Approved', 'Draft'), true);
  assert.equal(canTransitionDeliverable('Draft', 'Delivered'), false);
  assert.equal(canTransitionDeliverable('Delivered', 'Draft'), false);
});

t('validation: job/task/deliverable/handoff inputs are strict', () => {
  assert.equal(parseJobInput({ sprint: 'discovery' }, NOW).ok, false); // no client, no proposal
  assert.equal(parseJobInput({ client: 'X' }, NOW).ok, false); // no sprint, no proposal
  assert.equal(parseJobInput({ client: 'X', sprint: 'audit' }, NOW).ok, false);
  assert.equal(parseJobInput({ client: 'X', sprint: 'design', founding: true }, NOW).ok, false);
  assert.equal(parseJobInput({ client: 'X', sprint: 'discovery', priceCents: 1.5 }, NOW).ok, false);
  assert.equal(parseJobInput({ client: 'X', sprint: 'discovery', startDate: '2026-12-17', dueDate: '2026-12-01' }, NOW).ok, false);
  assert.equal(parseJobInput({ client: 'X', sprint: 'discovery', status: 'Active' }, NOW).ok, false);
  const manual = parseJobInput({ client: 'X', sprint: 'launch' }, NOW);
  assert.equal(manual.ok, true, manual.error);
  assert.deepEqual([manual.value.startDate, manual.value.dueDate, manual.value.priceCents],
    ['2026-12-17', '2026-12-31', null]);
  const fromProposal = parseJobInput({ proposalId: 7 }, NOW);
  assert.equal(fromProposal.ok, true, fromProposal.error);
  assert.equal(fromProposal.value.sprint, null);

  assert.equal(parseTaskInput({}).ok, false);
  assert.equal(parseTaskInput({ title: 'x', owner: 'Bot' }).ok, false);
  assert.equal(parseTaskInput({ title: 'x', status: 'wip' }).ok, false);
  assert.equal(parseTaskInput({ title: 'x', due: 'tomorrow' }).ok, false);
  assert.deepEqual(parseTaskInput({ title: ' Ship it ' }).value,
    { title: 'Ship it', owner: 'Marco', status: 'todo', due: null, note: null, sort: null });

  assert.equal(parseDeliverableInput({ type: 'Figma', title: 'x' }).ok, false); // url or content required
  assert.equal(parseDeliverableInput({ type: 'Figma', title: 'x', url: 'http://figma.com/f' }).ok, false);
  assert.equal(parseDeliverableInput({ type: 'Figma', title: 'x', url: 'javascript:alert(1)' }).ok, false);
  assert.equal(parseDeliverableInput({ type: 'Figma', title: 'x', url: 'https://user:pw@figma.com/f' }).ok, false);
  assert.equal(parseDeliverableInput({ type: 'Video', title: 'x', content: 'y' }).ok, false);
  assert.equal(parseDeliverableInput({ type: 'Figma', title: 'x', content: 'y', status: 'Approved' }).ok, false);
  assert.equal(parseDeliverableInput({ type: 'Colors', title: 'Palette', content: 'x'.repeat(10001) }).ok, false);
  const ok = parseDeliverableInput({ type: 'Figma', title: 'Flow', url: 'https://www.figma.com/file/abc' });
  assert.equal(ok.ok, true, ok.error);
  assert.equal(ok.value.version, null);

  assert.deepEqual(parseHandoffInput({}).value, { summary: '', nextSteps: '', override: false });
  assert.equal(parseHandoffInput({ override: 'yes' }).ok, false);
  assert.equal(parseHandoffInput({ summary: 'Done [CLIENT NAME]' }).ok, false);
});

t('store: manual create seeds tasks, defaults price and due date, logs the event', () => {
  const q = freshDb();
  const r = createJob(q, jobInput(), NOW);
  assert.ok(r.job, r.error);
  assert.equal(r.job.job.status, 'Active');
  assert.equal(r.job.job.priceCents, 60000);
  assert.equal(r.job.job.dueDate, '2026-12-27');
  assert.equal(r.job.tasks.length, seedTasks('discovery', '2026-12-17').length);
  assert.equal(r.job.tasks[0].due, '2026-12-17');
  assert.equal(r.job.events.length, 1);
  assert.equal(r.job.events[0].kind, 'job.created');
  assert.equal(r.job.events[0].actor, 'Marco');
  const founding = createJob(q, jobInput({ founding: true }), NOW);
  assert.equal(founding.job.job.priceCents, 40000);
  const design = createJob(q, jobInput({ sprint: 'design' }), NOW);
  assert.equal(design.job.job.priceCents, 150000);
  const launch = createJob(q, jobInput({ sprint: 'launch' }), NOW);
  assert.equal(launch.job.job.priceCents, 90000);
  assert.equal(listJobs(q).length, 4);
});

t('store: proposal create needs approved/sent and takes price, sprint, client', () => {
  const q = freshDb();
  const proposal = parseProposalInput({
    prospectKey: 'prospect:sample-studio', clientName: 'Sample Owner', company: 'Sample Studio',
    projectName: 'Booking flow Discovery Sprint',
    coreProblem: 'customers call to finish booking because the next step is not clear',
    problemDetail: 'Customers hesitate at the deposit step and call the shop.',
    sprint: 'discovery', founding: true, foundingConfirmed: true,
    successOutcome: 'a ranked list of where booking breaks down',
    primaryOutcome: 'A teardown of the booking flow',
    operationalOutcome: 'A prioritized fix list',
    measurementOutcome: 'A baseline for booking completion',
    date: '2026-12-17',
  }, NOW).value;
  const draft = createProposalDraft(q, proposal, NOW).draft;
  const refused = createJob(q, parseJobInput({ proposalId: draft.id }, NOW).value, NOW);
  assert.match(refused.error, /approved or sent/);
  assert.match(createJob(q, parseJobInput({ proposalId: 999 }, NOW).value, NOW).error, /no such proposal/);
  setProposalStatus(q, draft.id, 'approved', NOW);
  const mismatch = createJob(q, parseJobInput({ proposalId: draft.id, sprint: 'design' }, NOW).value, NOW);
  assert.match(mismatch.error, /does not match/);
  const gated = createJob(q, parseJobInput({ proposalId: draft.id }, NOW).value, NOW);
  assert.equal(gated.agreementRequired, true); // no accepted agreement yet
  const agreement = createAgreementForProposal(q, draft.id, NOW).agreement;
  setAgreementStatus(q, agreement.id, parseAgreementStatusInput({ status: 'sent' }).value, NOW);
  setAgreementStatus(q, agreement.id,
    parseAgreementStatusInput({ status: 'accepted', acceptedDate: '2026-12-17', method: 'signed PDF returned by email' }).value, NOW);
  const r = createJob(q, parseJobInput({ proposalId: draft.id, startDate: '2026-12-18' }, NOW).value, NOW);
  assert.ok(r.job, r.error);
  assert.equal(r.job.job.client, 'Sample Studio');
  assert.equal(r.job.job.sprint, 'discovery');
  assert.equal(r.job.job.priceCents, 40000); // founding price from the proposal
  assert.equal(r.job.job.prospectKey, 'prospect:sample-studio');
  assert.equal(r.job.job.dueDate, '2026-12-28');
  assert.equal(r.job.agreement.status, 'accepted');
  assert.equal(r.job.agreement.acceptedDate, '2026-12-17');
});

t('store: agent deliverable lands Draft, versions climb, approval counts', () => {
  const q = freshDb();
  const job = createJob(q, jobInput({ sprint: 'design' }), NOW).job;
  const input = parseDeliverableInput({ type: 'Figma', title: 'Core flow', url: 'https://www.figma.com/file/abc' }).value;
  const first = addDeliverable(q, job.job.id, input, 'Agent', NOW);
  assert.equal(first.deliverable.status, 'Draft');
  assert.equal(first.deliverable.addedBy, 'Agent');
  assert.equal(first.deliverable.version, 1);
  const second = addDeliverable(q, job.job.id, input, 'Agent', NOW + 1);
  assert.equal(second.deliverable.version, 2);
  assert.deepEqual(missingDeliverables('design', second.job.deliverables),
    ['Figma', 'Screenshots', 'Documentation']); // Drafts do not count
  const approved = setDeliverableStatus(q, job.job.id, second.deliverable.id, 'Approved', NOW + 2);
  assert.equal(approved.deliverable.status, 'Approved');
  assert.deepEqual(missingDeliverables('design', approved.job.deliverables), ['Screenshots', 'Documentation']);
  assert.match(setDeliverableStatus(q, job.job.id, first.deliverable.id, 'Delivered', NOW).error, /cannot become/);
  const back = setDeliverableStatus(q, job.job.id, second.deliverable.id, 'Draft', NOW + 3);
  assert.equal(back.deliverable.status, 'Draft'); // request changes
  assert.ok(back.job.events.some((e) => e.actor === 'Agent' && e.kind === 'deliverable.added'));
});

t('store: agent claim/complete/block, done is final', () => {
  const q = freshDb();
  const job = createJob(q, jobInput(), NOW).job;
  const task = job.tasks.find((x) => x.owner === 'Agent');
  const claimed = agentTaskAction(q, job.job.id, task.id, 'claim', null, NOW);
  assert.equal(claimed.task.status, 'doing');
  assert.equal(claimed.task.owner, 'Agent');
  const blocked = agentTaskAction(q, job.job.id, task.id, 'block', 'Waiting on access', NOW + 1);
  assert.equal(blocked.task.status, 'blocked');
  assert.equal(blocked.task.note, 'Waiting on access');
  const done = agentTaskAction(q, job.job.id, task.id, 'complete', null, NOW + 2);
  assert.equal(done.task.status, 'done');
  assert.equal(done.task.completedAt, NOW + 2);
  assert.match(agentTaskAction(q, job.job.id, task.id, 'claim', null, NOW + 3).error, /done/);
  assert.equal(agentTaskAction(q, job.job.id, 999, 'claim', null, NOW).missing, true);
  assert.ok(done.job.events.some((e) => e.kind === 'task.complete' && e.actor === 'Agent'));
});

t('store: deposit/final invoices split 50/50, duplicate guard, approvals queue', () => {
  const q = freshDb();
  const job = createJob(q, jobInput({ priceCents: 60001 }), NOW).job;
  const deposit = createJobInvoice(q, job.job.id, 'deposit', NOW);
  assert.equal(deposit.invoice.amountCents, 30000);
  assert.equal(deposit.invoice.status, 'draft'); // never auto-sent
  assert.equal(deposit.invoice.dueDate, '2026-12-24'); // 7 days, v5.4 terms
  const again = createJobInvoice(q, job.job.id, 'deposit', NOW + 1);
  assert.equal(again.duplicate, true);
  assert.equal(again.invoice.id, deposit.invoice.id);
  const final = createJobInvoice(q, job.job.id, 'final', NOW);
  assert.equal(final.invoice.amountCents, 30001); // odd cent on final
  assert.deepEqual(final.job.invoices.map((i) => [i.kind, i.amountCents]),
    [['deposit', 30000], ['final', 30001]]);
  assert.deepEqual(listApprovalInvoices(q).map((i) => i.id).sort(),
    [deposit.invoice.id, final.invoice.id].sort());
  const founding = createJob(q, jobInput({ founding: true }), NOW).job;
  assert.equal(createJobInvoice(q, founding.job.id, 'deposit', NOW).invoice.amountCents, 20000);
  assert.equal(createJobInvoice(q, founding.job.id, 'final', NOW).invoice.amountCents, 20000);
  assert.equal(createJobInvoice(q, 999, 'deposit', NOW).missing, true);
});

t('store: handoff refuses missing deliverables, override records them', () => {
  const q = freshDb();
  const job = createJob(q, jobInput(), NOW).job;
  const refused = createHandoff(q, job.job.id, parseHandoffInput({ summary: 'All done.' }).value, NOW);
  assert.deepEqual(refused.missingDeliverables, ['Documentation', 'Screenshots']);
  const forced = createHandoff(q, job.job.id,
    parseHandoffInput({ summary: 'All done.', override: true }).value, NOW);
  assert.equal(forced.handoff.status, 'Draft');
  assert.deepEqual(forced.handoff.missing, ['Documentation', 'Screenshots']);
  assert.equal(forced.handoff.override, true);
  assert.match(setHandoffStatus(q, forced.handoff.id, 'Sent', NOW).error, /cannot become/);
  assert.equal(setHandoffStatus(q, forced.handoff.id, 'Approved', NOW).handoff.status, 'Approved');
  assert.equal(setHandoffStatus(q, forced.handoff.id, 'Draft', NOW).handoff.status, 'Draft');
  setHandoffStatus(q, forced.handoff.id, 'Approved', NOW);
  assert.equal(setHandoffStatus(q, forced.handoff.id, 'Sent', NOW).handoff.status, 'Sent');
});

t('store: Delivered spawns one follow-up task due in 7 days', () => {
  const q = freshDb();
  const job = createJob(q, jobInput(), NOW).job;
  const blocked = setJobStatus(q, job.job.id, 'Delivered', NOW);
  assert.match(blocked.error, /open tasks/);
  assert.ok(blocked.openTasks.length > 0);
  const delivered = setJobStatus(q, job.job.id, 'Delivered', NOW, 'Marco', { autoCompleteTasks: true });
  const followups = delivered.job.tasks.filter((x) => x.title === 'Review / follow-up with client');
  assert.equal(followups.length, 1);
  assert.equal(followups[0].due, '2026-12-24');
  assert.equal(followups[0].owner, 'Marco');
  setJobStatus(q, job.job.id, 'Active', NOW + 1);
  const again = setJobStatus(q, job.job.id, 'Delivered', NOW + 2);
  assert.equal(again.job.tasks.filter((x) => x.title === 'Review / follow-up with client').length, 1);
  assert.match(setJobStatus(q, job.job.id, 'QA', NOW).error, /cannot become/);
  assert.equal(setJobStatus(q, 999, 'Active', NOW).missing, true);
});

t('render: handoff has every section, escapes text, throws on placeholders', () => {
  const q = freshDb();
  const job = createJob(q, jobInput({ client: 'Sample <Studio> & Sons', sprint: 'design' }), NOW).job;
  const add = (type, title, extra) => addDeliverable(q, job.job.id,
    parseDeliverableInput({ type, title, ...extra }).value, 'Marco', NOW).deliverable;
  const figma = add('Figma', 'Core flow', { url: 'https://www.figma.com/file/abc' });
  add('Colors', 'Palette', { content: 'Ink #1c1c1a\nPaper #f4f4f2' });
  add('Fonts', 'Type', { content: 'Headings: Inter\nBody: Inter' });
  add('Logo', 'Primary logo', { url: 'https://example.com/logo.svg' });
  add('Screenshots', 'Before and after', { url: 'https://example.com/shots' });
  add('Documentation', 'Handoff notes', { content: 'Components and spacing specs.' });
  setDeliverableStatus(q, job.job.id, figma.id, 'Approved', NOW);
  createJobInvoice(q, job.job.id, 'final', NOW);
  const handoff = createHandoff(q, job.job.id, parseHandoffInput({
    summary: 'The core flow is redesigned and ready for build.',
    nextSteps: 'Review the prototype with your team this week.',
    override: true,
  }).value, NOW).handoff;
  const full = getJobFull(q, job.job.id);
  const html = renderHandoffHtml(full, handoff);
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(!html.includes('<script'));
  for (const s of [
    'Serrano Signal', 'Handoff: Design Sprint for Sample &lt;Studio&gt; &amp; Sons',
    'December 17, 2026', 'January 7, 2027', 'Summary',
    'The core flow is redesigned', 'Completed checklist', 'Deliverables',
    'Core flow', 'v1', 'https://www.figma.com/file/abc',
    'Brand kit', 'Palette', '#1c1c1a', 'Fonts', 'Primary logo',
    'Screenshots', 'Before and after', 'Documentation', 'Handoff notes',
    'Credentials transferred', 'No passwords are included',
    'Next steps', 'Review the prototype', '14-day bug-fix support',
    'Final invoice', 'INV-2026-0001', 'hello@serranosignal.com',
  ]) assert.ok(html.includes(s), s);
  assert.ok(!html.includes('Sample <Studio>'), 'client text must be escaped');
  const tampered = { ...handoff, summary: 'Done for [CLIENT NAME].' };
  assert.throws(() => renderHandoffHtml(full, tampered), /bracket placeholder/);
  const evil = {
    ...full,
    deliverables: [{ ...figma, url: 'javascript:alert(1)', title: '<img src=x onerror=alert(1)>' }],
  };
  const safe = renderHandoffHtml(evil, handoff, 'INV-2026-0009');
  assert.ok(!safe.includes('href="javascript:'), 'non-https urls are never linked');
  assert.ok(!safe.includes('<img'), 'deliverable titles are escaped');
  assert.ok(safe.includes('Final invoice: INV-2026-0009'));
});

t('phase + GA4 + expectations: setter logs, invalid refused, ID only', () => {
  const q = freshDb();
  const job = createJob(q, jobInput({ sprint: 'launch' }), NOW).job;
  assert.equal(job.job.phase, 'Kickoff');
  assert.deepEqual(phasesFor('launch'), ['Kickoff', 'Positioning', 'Copy', 'Content', 'GA4 setup', 'Production build', 'Domain and source handoff', 'Publish']);
  assert.equal(timelineExpectation('discovery').rangeLabel, '7 to 10 calendar days');
  assert.equal(timelineExpectation('marketing').estimate, false);
  assert.equal(timelineExpectation('marketing').rangeLabel, '14 to 21 calendar days');
  const moved = setJobPhase(q, job.job.id, 'GA4 setup', NOW + 1);
  assert.equal(moved.job.job.phase, 'GA4 setup');
  assert.ok(moved.job.events.some((e) => e.kind === 'job.phase'));
  assert.ok('error' in setJobPhase(q, job.job.id, 'Design', NOW + 2));
  assert.equal(parseGa4Input({ connected: true }).ok, false);
  assert.equal(parseGa4Input({ measurementId: 'nope' }).ok, false);
  const ga4 = parseGa4Input({ measurementId: 'g-abc123xyz', connected: true, events: [
    { name: 'generate_lead', done: true }, { name: 'book_call', done: true }, { name: 'purchase', done: false }] });
  assert.equal(ga4.ok, true); assert.equal(ga4.value.measurementId, 'G-ABC123XYZ');
  const saved = setJobGa4(q, job.job.id, ga4.value, NOW + 3);
  assert.equal(saved.job.job.ga4.connected, true);
  assert.equal(saved.job.job.ga4.events.filter((e) => e.done).length, 2);
  assert.ok(saved.job.events.some((e) => e.kind === 'job.ga4'));
  // agent read is listJobs: phase + ga4 ride along
  assert.equal(listJobs(q)[0].job.phase, 'GA4 setup');
});

t('3.4 cascade delete: deleting job removes children, keeps invoice records (void-only)', () => {
  const q = freshDb();
  const job = createJob(q, jobInput({ client: 'Cascade Co', prospectKey: 'prospect:cascade-co' }), NOW).job;
  addDeliverable(q, job.job.id, parseDeliverableInput({ type: 'Documentation', title: 'Notes', content: 'hi' }).value, 'Marco', NOW);
  createHandoff(q, job.job.id, parseHandoffInput({ summary: 'Done', override: true }).value, NOW);
  const inv = createJobInvoice(q, job.job.id, 'deposit', NOW).invoice;
  // QA -> Closed also works (with autoCompleteTasks when tasks remain open)
  assert.equal(setJobStatus(q, job.job.id, 'QA', NOW + 1).job.job.status, 'QA');
  assert.ok(setJobStatus(q, job.job.id, 'Closed', NOW + 2).openTasks.length > 0);
  assert.equal(setJobStatus(q, job.job.id, 'Closed', NOW + 2, 'Marco', { autoCompleteTasks: true }).job.job.status, 'Closed');
  const del = deleteJobCascade(q, job.job.id);
  assert.equal(del.deleted, true);
  assert.ok(del.counts.tasks >= 5 && del.counts.deliverables === 1 && del.counts.handoffs === 1 && del.counts.invoicesKept === 1);
  assert.equal(getJobFull(q, job.job.id), null);
  assert.equal(q(`SELECT COUNT(*) AS n FROM job_task WHERE job_id = ?`, job.job.id)[0].n, 0);
  assert.equal(q(`SELECT COUNT(*) AS n FROM deliverable WHERE job_id = ?`, job.job.id)[0].n, 0);
  assert.equal(q(`SELECT COUNT(*) AS n FROM handoff WHERE job_id = ?`, job.job.id)[0].n, 0);
  assert.equal(readInvoices(q).some((x) => x.id === inv.id), true, 'invoice stays on record, void-only by design');
  assert.equal(deleteJobCascade(q, 999).missing, true);
});

t('3.4 cascade delete: deleting prospect removes proposals, agreements, jobs, deliverables, handoffs; invoices stay', () => {
  const q = freshDb();
  const proposal = parseProposalInput({
    prospectKey: 'prospect:audit-shop', clientName: 'Owner', company: 'Audit Shop',
    projectName: 'Audit Shop Discovery', coreProblem: 'slow checkout', problemDetail: 'users drop off',
    sprint: 'discovery', successOutcome: 'clear fixes', primaryOutcome: 'teardown',
    operationalOutcome: 'fix list', measurementOutcome: 'baseline', date: '2026-12-17',
  }, NOW).value;
  const draft = createProposalDraft(q, proposal, NOW).draft;
  setProposalStatus(q, draft.id, 'approved', NOW);
  const agr = createAgreementForProposal(q, draft.id, NOW).agreement;
  setAgreementStatus(q, agr.id, parseAgreementStatusInput({ status: 'sent' }).value, NOW);
  setAgreementStatus(q, agr.id, parseAgreementStatusInput({ status: 'accepted', acceptedDate: '2026-12-17', method: 'Email' }).value, NOW);
  setProposalStatus(q, draft.id, 'sent', NOW); // even sent proposals cascade when prospect is deleted
  const job = createJob(q, parseJobInput({ proposalId: draft.id, startDate: '2026-12-17' }, NOW).value, NOW).job;
  addDeliverable(q, job.job.id, parseDeliverableInput({ type: 'Screenshots', title: 'Shots', content: 'img' }).value, 'Agent', NOW);
  createHandoff(q, job.job.id, parseHandoffInput({ summary: 'Wrap', override: true }).value, NOW);
  const inv = createJobInvoice(q, job.job.id, 'deposit', NOW).invoice;
  // Also test proposal delete cleans up its linked agreement on a separate non-sent proposal
  const draft2 = createProposalDraft(q, { ...proposal, prospectKey: 'prospect:other', projectName: 'Other' }, NOW).draft;
  setProposalStatus(q, draft2.id, 'approved', NOW);
  createAgreementForProposal(q, draft2.id, NOW);
  assert.equal(deleteProposalDraft(q, draft2.id).deleted, true);
  assert.equal(listAgreements(q).some((a) => a.proposalId === draft2.id), false, 'proposal delete removes its linked agreement');
  // Cascade delete prospect:audit-shop
  const c = deleteProspectCascade(q, 'prospect:audit-shop');
  assert.equal(c.proposals, 1);
  assert.equal(c.agreements, 1);
  assert.equal(c.jobs, 1);
  assert.equal(c.deliverables, 1);
  assert.equal(c.handoffs, 1);
  assert.equal(c.invoicesKept, 1);
  assert.equal(listAllProposals(q).length, 0);
  assert.equal(listAgreements(q).length, 0);
  assert.equal(listJobs(q).length, 0);
  assert.equal(readInvoices(q).some((x) => x.id === inv.id), true, 'invoice records stay untouched');
});

t('3.4 void suppress: voided job invoice suppressed from Ready unless explicit Re-issue chosen', () => {
  const q = freshDb();
  const job = createJob(q, jobInput({ client: 'Void Test Co' }), NOW).job;
  assert.deepEqual(readyFromJobs([job]).map((r) => r.invoiceKind), ['deposit']);
  const dep = createJobInvoice(q, job.job.id, 'deposit', NOW).invoice;
  changeInvoiceStatus(q, dep.id, parseStatusInput({ status: 'void' }, NOW).value, NOW);
  const afterVoid = getJobFull(q, job.job.id);
  assert.deepEqual(readyFromJobs([afterVoid]), [], 'void deposit is suppressed from Ready to invoice');
  assert.deepEqual(voidedReadyFromJobs([afterVoid]).map((r) => r.invoiceKind), ['deposit']);
  // Default create refuses without explicit reissue
  const blocked = createJobInvoice(q, job.job.id, 'deposit', NOW + 1);
  assert.equal(blocked.voidExists, true);
  assert.match(blocked.error, /Re-issue/);
  // Explicit Re-issue creates a fresh draft invoice while keeping the void record
  const reissued = createJobInvoice(q, job.job.id, 'deposit', NOW + 2, 'Marco', true);
  assert.ok(reissued.invoice && reissued.invoice.id !== dep.id);
  assert.equal(reissued.invoice.status, 'draft');
  assert.equal(readInvoices(q).length, 2, 'void invoice stays alongside the re-issued draft');
  assert.deepEqual(voidedReadyFromJobs([getJobFull(q, job.job.id)]), []);
});

t('3.4.6 seam 1: prospectKey validation, linkJobProspect, sample inheritance and cascade', () => {
  assert.equal(parseJobInput({ client: 'X', sprint: 'discovery', prospectKey: 'project:bad' }, NOW).ok, false);
  assert.equal(parseJobInput({ client: 'X', sprint: 'discovery', prospectKey: 'has spaces' }, NOW).ok, false);
  assert.equal(parseJobInput({ client: 'X', sprint: 'discovery', prospectKey: 'prospect:porchlight-co' }, NOW).ok, true);
  assert.equal(parseJobProspectLink({ prospectKey: 'prospect:porchlight-co' }).ok, true);
  assert.equal(parseJobProspectLink({ prospectKey: 'project:nope' }).ok, false);
  assert.equal(parseJobProspectLink({ prospectKey: 'prospect:ok', extra: 1 }).ok, false);

  const q = freshDb();
  const job = createJob(q, jobInput({ client: 'Porchlight Bakery', prospectKey: null }), NOW).job;
  assert.equal(job.job.prospectKey, null);
  assert.equal(job.job.test, false);
  const inv = createJobInvoice(q, job.job.id, 'deposit', NOW).invoice;
  assert.match(linkJobProspect(q, 999, 'prospect:porchlight-bakery', NOW).missing ? 'missing' : '', /missing/);
  assert.match(linkJobProspect(q, job.job.id, 'bad-key', NOW).error, /prospect:<id>/);
  const linked = linkJobProspect(q, job.job.id, 'prospect:porchlight-bakery', NOW + 1, { prospectName: 'Porchlight Bakery', prospectTest: true });
  assert.equal(linked.job.job.prospectKey, 'prospect:porchlight-bakery');
  assert.equal(linked.job.job.test, true, 'inherits sample flag from test prospect');
  assert.ok(linked.job.events.some((e) => e.kind === 'job.linked' && /Porchlight Bakery/.test(e.label)));
  assert.equal(linkJobProspect(q, job.job.id, 'prospect:porchlight-bakery', NOW + 2).alreadyLinked, true);
  assert.match(linkJobProspect(q, job.job.id, 'prospect:other', NOW + 2).error, /already linked/);
  // Cascade delete on prospect removes newly linked standalone job while keeping invoice
  const c = deleteProspectCascade(q, 'prospect:porchlight-bakery');
  assert.equal(c.jobs, 1);
  assert.equal(c.invoicesKept, 1);
  assert.equal(readInvoices(q).some((i) => i.id === inv.id), true);
});

t('3.4.6 seam 3: job.test defaults false, propagates from prospect, excludes ready/approval totals', () => {
  const q = freshDb();
  const liveJob = createJob(q, jobInput({ client: 'Real Studio' }), NOW).job;
  assert.equal(liveJob.job.test, false);
  const sampleJob = createJob(q, jobInput({ client: 'Porchlight Coffee', founding: true, test: true }), NOW).job;
  assert.equal(sampleJob.job.test, true);
  assert.equal(sampleJob.job.priceCents, 40000);
  const inherited = createJob(q, jobInput({ client: 'From Sample Prospect', founding: true }), NOW, 'Marco', { prospectTest: true }).job;
  assert.equal(inherited.job.test, true);
  // Sample jobs excluded from readyFromJobs and voidedReadyFromJobs
  assert.deepEqual(readyFromJobs([liveJob, sampleJob, inherited]).map((r) => r.jobId), [liveJob.job.id]);
  const sDep = createJobInvoice(q, sampleJob.job.id, 'deposit', NOW).invoice;
  assert.equal(listApprovalInvoices(q).find((i) => i.id === sDep.id).test, true);
  // Sample $400 job workspace exposes both $200 draft invoice buttons + asyncNote field + Sample label
  const wsHtml = jobWorkspaceHtml(getJobFull(q, sampleJob.job.id));
  assert.match(wsHtml, /id="job-invoice-async-note"/);
  assert.match(wsHtml, /Not created yet · \$200\.00/);
  assert.match(wsHtml, /Create final invoice/);
  assert.match(wsHtml, /Open in Invoicing/);
  assert.match(wsHtml, />Sample</);
  changeInvoiceStatus(q, sDep.id, parseStatusInput({ status: 'void' }, NOW).value, NOW);
  assert.deepEqual(voidedReadyFromJobs([getJobFull(q, sampleJob.job.id)]), []);
});

t('3.4.6 seam 4: template counts, progress cap, completion/auto-complete/phase & handoff gates', () => {
  assert.equal(seedTasks('discovery', '2026-12-17').length, 13);
  assert.equal(seedTasks('design', '2026-12-17').length, 10);
  assert.equal(seedTasks('launch', '2026-12-17').length, 15);
  assert.equal(seedTasks('marketing', '2026-12-17').length, 10);
  // Progress 13/21 = 62%, and 200/201 never rounds to 100%
  const mkTasks = (done, total) => Array.from({ length: total }, (_, i) => ({
    id: i + 1, jobId: 1, title: `t${i + 1}`, owner: 'Marco', status: i < done ? 'done' : 'todo',
    due: null, note: null, sort: i, createdAt: NOW, updatedAt: NOW, completedAt: i < done ? NOW : null,
  }));
  const p13 = jobProgress(mkTasks(13, 21));
  assert.equal(p13.done, 13); assert.equal(p13.total, 21); assert.equal(p13.percent, 62);
  assert.equal(jobProgress(mkTasks(200, 201)).percent, 99, 'open task can never read 100%');
  assert.equal(jobProgress(mkTasks(21, 21)).percent, 100);

  const q = freshDb();
  const job = createJob(q, jobInput({ sprint: 'design', client: 'Porchlight Gate' }), NOW).job;
  // Approve all required deliverables so only open tasks remain
  for (const type of requiredDeliverables('design')) {
    const d = addDeliverable(q, job.job.id, parseDeliverableInput({ type, title: `${type} v1`, content: 'real work' }).value, 'Marco', NOW).deliverable;
    setDeliverableStatus(q, job.job.id, d.id, 'Approved', NOW);
  }
  // Handoff blocked by open tasks even when deliverables are all approved
  const hBlocked = createHandoff(q, job.job.id, parseHandoffInput({}).value, NOW);
  assert.equal(hBlocked.openTasks.length, 10);
  assert.deepEqual(hBlocked.missingDeliverables, []);
  const hForced = createHandoff(q, job.job.id, parseHandoffInput({ override: true }).value, NOW);
  assert.match(hForced.handoff.summary, /0\/10 checklist tasks completed; 10 still open/);
  assert.match(renderHandoffHtml(hForced.job, hForced.handoff), /Open checklist tasks remaining at handoff: 10 of 10/);

  // Status Delivered blocked while tasks are open
  const sBlocked = setJobStatus(q, job.job.id, 'Delivered', NOW);
  assert.equal(sBlocked.openTasks.length, 10);
  assert.equal(getJobFull(q, job.job.id).job.status, 'Active');
  // Explicit auto-complete completes remaining tasks, logs event, aligns phase
  const sDone = setJobStatus(q, job.job.id, 'Delivered', NOW + 1, 'Marco', { autoCompleteTasks: true });
  assert.equal(sDone.autoCompletedTasks, 10);
  assert.equal(sDone.job.job.status, 'Delivered');
  assert.equal(sDone.job.job.phase, finalPhase('design'));
  assert.ok(sDone.job.events.some((e) => e.kind === 'tasks.autocompleted' && /Auto-completed 10 remaining tasks/.test(e.label)));
  assert.equal(openTasksForCompletion(sDone.job.tasks, 'Delivered').length, 0);
  // Handoff now succeeds cleanly without override
  const hClean = createHandoff(q, job.job.id, parseHandoffInput({}).value, NOW + 2);
  assert.ok(hClean.handoff);
  assert.equal(hClean.handoff.override, false);
});

t('3.4.8: Discovery marketing audit seeds, GA4 habit seeds and defaults', () => {
  const d = seedTasks('discovery', '2026-12-17').map((x) => x.title).join(' | ');
  assert.match(d, /local SEO check \(Google profile, reviews, service-area presence\)/);
  assert.match(d, /funnel leak map and data snapshot where visible \(unknowns labeled\)/);
  assert.match(d, /3 ranked growth moves/);
  assert.match(d, /clickable preview of the key fix \(sample data labeled, not a finished rebuild\)/);
  assert.ok(seedTasks('discovery', '2026-12-17').every((x) => x.dueOffsetDays <= 10));
  for (const sprint of ['design', 'launch']) {
    const titles = seedTasks(sprint, '2026-12-17').map((x) => x.title).join(' | ');
    assert.match(titles, /booking\/contact conversion events/, sprint);
    assert.match(titles, /baseline recorded/, sprint);
    assert.match(titles, /monthly data snapshot in client record/, sprint);
  }
  assert.deepEqual(defaultGa4Events().map((e) => e.name), ['book_appointment', 'contact_submit', 'generate_lead']);
});

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);

