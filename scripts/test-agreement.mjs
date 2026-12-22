// 3.1 preview: agreements, the job agreement gate, internal/unconfirmed Marketing
// Strategy requiring a Marco-entered price, and the agent-runner stub. Pure model
// (transitions, terms from the proposal sprint/price, strict status input: acceptance
// needs Marco's date + method, never a forged signature) plus the additive store
// against node:sqlite: approved/sent-only create, idempotent per proposal, void
// frees the slot, proposal job refused without an accepted agreement unless
// Marco overrides (logged), manual job ungated. Runner: missing env exits 2,
// --dry-run writes nothing, --claim claims one pending research item only.
//   node --experimental-transform-types --no-warnings --import ./scripts/lib/ts-hooks.mjs scripts/test-agreement.mjs
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import {
  AGREEMENT_STATUSES, agreementFromProposal, agreementPriceCents, agreementTerms,
  canTransitionAgreement, parseAgreementInput, parseAgreementStatusInput,
} from '../src/agreement.ts';
import { parseJobInput, renderHandoffHtml } from '../src/job.ts';
import { parseProposalInput } from '../src/proposal.ts';
import {
  acceptedAgreementForProposal, activeAgreementForProposal, createAgreementForProposal,
  ensureAgreementSchema, listAgreements, setAgreementStatus,
} from '../worker/agreement-store.ts';
import { createJob, createHandoff, ensureJobSchema, getJobFull } from '../worker/job-store.ts';
import { createProposalDraft, setProposalStatus } from '../worker/proposal-store.ts';

let n = 0, fails = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }
const NOW = Date.parse('2026-12-17T15:00:00Z'); // 10 AM ET, Dec 17 2026

function freshDb() {
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...args) => db.prepare(sql).all(...args);
  ensureJobSchema(q); // also ensures proposal + agreement schemas
  ensureAgreementSchema(q); // additive schema is idempotent
  return q;
}

function approvedProposal(q, over = {}) {
  const input = parseProposalInput({
    prospectKey: 'prospect:sample-studio', clientName: 'Sample Owner', company: 'Sample Studio',
    projectName: 'Booking flow Discovery Sprint',
    coreProblem: 'customers call to finish booking because the next step is not clear',
    problemDetail: 'Customers hesitate at the deposit step and call the shop.',
    sprint: 'discovery', founding: true, foundingConfirmed: true,
    successOutcome: 'a ranked list of where booking breaks down',
    primaryOutcome: 'A teardown of the booking flow',
    operationalOutcome: 'A prioritized fix list',
    measurementOutcome: 'A baseline for booking completion',
    date: '2026-12-17', ...over,
  }, NOW).value;
  const draft = createProposalDraft(q, input, NOW).draft;
  setProposalStatus(q, draft.id, 'approved', NOW);
  return draft;
}

const status = (body) => parseAgreementStatusInput(body).value;
function acceptAgreement(q, proposalId) {
  const a = createAgreementForProposal(q, proposalId, NOW).agreement;
  setAgreementStatus(q, a.id, status({ status: 'sent' }), NOW);
  return setAgreementStatus(q, a.id,
    status({ status: 'accepted', acceptedDate: '2026-12-17', method: 'signed PDF returned by email' }), NOW).agreement;
}

t('transitions: draft -> sent -> accepted, draft/sent -> void, finals stay final', () => {
  assert.deepEqual([...AGREEMENT_STATUSES], ['draft', 'sent', 'accepted', 'void']);
  assert.equal(canTransitionAgreement('draft', 'sent'), true);
  assert.equal(canTransitionAgreement('draft', 'void'), true);
  assert.equal(canTransitionAgreement('draft', 'accepted'), false); // must be sent first
  assert.equal(canTransitionAgreement('sent', 'accepted'), true);
  assert.equal(canTransitionAgreement('sent', 'void'), true);
  assert.equal(canTransitionAgreement('sent', 'draft'), false);
  assert.equal(canTransitionAgreement('accepted', 'void'), false);
  assert.equal(canTransitionAgreement('void', 'draft'), false);
});

t('terms: generated from sprint + price, founding price kept, marketing internal/unconfirmed requires price', () => {
  const founding = agreementTerms('discovery', 40000);
  assert.deepEqual(Object.keys(founding).sort(),
    ['ip', 'payment', 'revision', 'scope', 'support', 'timeline']);
  assert.ok(founding.scope.includes('Discovery Sprint'));
  assert.ok(founding.timeline.includes('7 to 10 calendar days'));
  assert.ok(founding.revision.includes('One consolidated revision round'));
  assert.ok(founding.payment.includes('$400') && founding.payment.includes('$200'));
  assert.ok(founding.payment.includes('Stripe Invoicing') && founding.payment.includes('7 days'));
  assert.ok(founding.ip.includes('final payment'));
  assert.ok(founding.support.includes('14 days'));
  const discovery = agreementTerms('discovery');
  assert.ok(discovery.payment.includes('$600') && discovery.payment.includes('$300'));
  const design = agreementTerms('design'); // standard price fills in
  assert.ok(design.payment.includes('$1,500') && design.payment.includes('$750') && design.timeline.includes('14 to 21 calendar days'));
  const launch = agreementTerms('launch');
  assert.ok(launch.payment.includes('$900') && launch.payment.includes('$450') && launch.timeline.includes('14 calendar days'));
  assert.ok(launch.scope.includes('Production site build') && launch.scope.includes('up to 8 sections'));
  assert.ok(launch.ip.includes('MX/TXT') && launch.support.includes('Stripe Subscription') && launch.support.includes('7 days') && launch.support.includes('self-managed $0/month'));
  assert.ok(!/Loom|Iggy/.test(JSON.stringify(launch)));
  assert.throws(() => agreementPriceCents('marketing'), /internal\/unconfirmed|priceCents/i);
  assert.throws(() => agreementTerms('marketing'), /internal\/unconfirmed|priceCents/i);
  const marketing = agreementTerms('marketing', 180000);
  assert.ok(marketing.scope.includes('Marketing Strategy'));
  assert.ok(/internal.*unconfirmed/i.test(marketing.scope));
  assert.ok(marketing.scope.includes('GA4 measurement plan'));
  assert.ok(marketing.payment.includes('$1,800') && marketing.payment.includes('$900'));
  assert.ok(marketing.timeline.includes('14 to 21 calendar days'));
  assert.ok(!marketing.timeline.includes('estimate'));
  assert.throws(() => agreementTerms('audit'), /unknown sprint/);
  assert.throws(() => agreementTerms('design', 0), /priceCents/);
});

t('input: create needs a proposalId; accepted needs date + method, nothing forged', () => {
  assert.deepEqual(parseAgreementInput({ proposalId: 7 }).value, { proposalId: 7 });
  assert.equal(parseAgreementInput({}).ok, false);
  assert.equal(parseAgreementInput({ proposalId: '7' }).ok, false);
  assert.equal(parseAgreementInput({ proposalId: 7, status: 'accepted' }).ok, false);
  assert.deepEqual(status({ status: 'sent' }), { status: 'sent', acceptedDate: null, method: null });
  assert.equal(parseAgreementStatusInput({ status: 'signed' }).ok, false);
  assert.equal(parseAgreementStatusInput({ status: 'accepted' }).ok, false);
  assert.equal(parseAgreementStatusInput({ status: 'accepted', acceptedDate: '2026-12-17' }).ok, false);
  assert.equal(parseAgreementStatusInput({ status: 'accepted', method: 'email confirmation' }).ok, false);
  assert.equal(parseAgreementStatusInput(
    { status: 'accepted', acceptedDate: '2026-02-30', method: 'email confirmation' }).ok, false);
  assert.equal(parseAgreementStatusInput({ status: 'sent', acceptedDate: '2026-12-17' }).ok, false);
  assert.equal(parseAgreementStatusInput(
    { status: 'accepted', acceptedDate: '2026-12-17', method: ' [METHOD] ' }).ok, false);
  assert.deepEqual(
    status({ status: 'accepted', acceptedDate: '2026-12-17', method: ' signed PDF  returned by email ' }),
    { status: 'accepted', acceptedDate: '2026-12-17', method: 'signed PDF returned by email' });
});

t('store: approved/sent only, idempotent per proposal, void frees the slot', () => {
  const q = freshDb();
  const draftOnly = createProposalDraft(q, parseProposalInput({
    prospectKey: 'prospect:draft-co', clientName: 'Draft Owner', projectName: 'Design Sprint',
    coreProblem: 'the signup flow loses people', problemDetail: 'People stop at step two.',
    sprint: 'design', successOutcome: 'a clearer flow', primaryOutcome: 'New screens',
    operationalOutcome: 'A prototype', measurementOutcome: 'A signup baseline', date: '2026-12-17',
  }, NOW).value, NOW).draft;
  assert.match(createAgreementForProposal(q, draftOnly.id, NOW).error, /approved or sent/);
  assert.equal(createAgreementForProposal(q, 999, NOW).missing, true);

  const proposal = approvedProposal(q);
  const created = createAgreementForProposal(q, proposal.id, NOW);
  assert.equal(created.agreement.status, 'draft');
  assert.equal(created.agreement.client, 'Sample Studio');
  assert.equal(created.agreement.prospectKey, 'prospect:sample-studio');
  assert.equal(created.agreement.sprint, 'discovery');
  assert.equal(created.agreement.priceCents, 40000); // founding price from the proposal
  assert.equal(created.agreement.sentAt, null);
  assert.equal(created.agreement.acceptedDate, null);
  assert.ok(created.agreement.terms.payment.includes('$400') && created.agreement.terms.payment.includes('$200'));
  const again = createAgreementForProposal(q, proposal.id, NOW + 1);
  assert.equal(again.duplicate, true);
  assert.equal(again.agreement.id, created.agreement.id);
  assert.equal(listAgreements(q).length, 1);

  // agreementFromProposal agrees with the stored draft
  const pure = agreementFromProposal({ ...proposal, status: 'approved' }, NOW);
  assert.equal(pure.client, 'Sample Studio');
  assert.deepEqual(pure.terms, created.agreement.terms);

  const voided = setAgreementStatus(q, created.agreement.id, status({ status: 'void' }), NOW + 2);
  assert.equal(voided.agreement.status, 'void');
  assert.equal(activeAgreementForProposal(q, proposal.id), null);
  const fresh = createAgreementForProposal(q, proposal.id, NOW + 3);
  assert.equal(fresh.agreement.status, 'draft');
  assert.notEqual(fresh.agreement.id, created.agreement.id);
  assert.equal(listAgreements(q).length, 2);
});

t('store: sent stamps sentAt; accepted records date + method; bad moves refused', () => {
  const q = freshDb();
  const proposal = approvedProposal(q);
  const a = createAgreementForProposal(q, proposal.id, NOW).agreement;
  assert.match(setAgreementStatus(q, a.id,
    status({ status: 'accepted', acceptedDate: '2026-12-17', method: 'email confirmation' }), NOW).error,
    /cannot become/);
  assert.equal(setAgreementStatus(q, 999, status({ status: 'sent' }), NOW).missing, true);
  const sent = setAgreementStatus(q, a.id, status({ status: 'sent' }), NOW + 10);
  assert.equal(sent.agreement.status, 'sent');
  assert.equal(sent.agreement.sentAt, NOW + 10);
  // store-level guard: a bare acceptance never lands, even bypassing the parser
  assert.match(setAgreementStatus(q, a.id,
    { status: 'accepted', acceptedDate: null, method: null }, NOW + 11).error, /date and the method/);
  const accepted = setAgreementStatus(q, a.id,
    status({ status: 'accepted', acceptedDate: '2026-12-17', method: 'e-sign service' }), NOW + 12);
  assert.equal(accepted.agreement.status, 'accepted');
  assert.equal(accepted.agreement.acceptedDate, '2026-12-17');
  assert.equal(accepted.agreement.acceptedMethod, 'e-sign service');
  assert.equal(accepted.agreement.sentAt, NOW + 10);
  assert.equal(acceptedAgreementForProposal(q, proposal.id).id, a.id);
  assert.match(setAgreementStatus(q, a.id, status({ status: 'void' }), NOW + 13).error, /cannot become/);
});

t('gate: proposal job needs an accepted agreement; override logs; manual ungated', () => {
  const q = freshDb();
  const proposal = approvedProposal(q);
  const refused = createJob(q, parseJobInput({ proposalId: proposal.id }, NOW).value, NOW);
  assert.equal(refused.agreementRequired, true);
  assert.match(refused.error, /no accepted agreement/);
  // a sent-but-not-accepted agreement still gates
  const a = createAgreementForProposal(q, proposal.id, NOW).agreement;
  setAgreementStatus(q, a.id, status({ status: 'sent' }), NOW);
  assert.equal(createJob(q, parseJobInput({ proposalId: proposal.id }, NOW).value, NOW).agreementRequired, true);
  // Marco override: job lands, override is on the client timeline
  const overridden = createJob(q,
    parseJobInput({ proposalId: proposal.id, agreementOverride: true }, NOW).value, NOW);
  assert.ok(overridden.job, overridden.error);
  assert.ok(overridden.job.events.some((e) => e.kind === 'agreement.override' && e.actor === 'Marco'));
  assert.equal(overridden.job.agreement.status, 'sent');
  // once accepted, no override needed and none is logged
  setAgreementStatus(q, a.id,
    status({ status: 'accepted', acceptedDate: '2026-12-17', method: 'email confirmation' }), NOW);
  const clean = createJob(q,
    parseJobInput({ proposalId: proposal.id, agreementOverride: true }, NOW).value, NOW);
  assert.ok(clean.job, clean.error);
  assert.ok(!clean.job.events.some((e) => e.kind === 'agreement.override'));
  assert.equal(clean.job.agreement.status, 'accepted');
  // manual job: no proposal, no gate, agreement null
  const manual = createJob(q,
    parseJobInput({ client: 'Walk-in Client', sprint: 'launch', startDate: '2026-12-17' }, NOW).value, NOW);
  assert.ok(manual.job, manual.error);
  assert.equal(manual.job.agreement, null);
  assert.equal(parseJobInput({ client: 'X', sprint: 'launch', agreementOverride: 'yes' }, NOW).ok, false);
});

t('marketing: internal/unconfirmed requires Marco-entered price, explicit price wins', () => {
  const q = freshDb();
  const missing = parseJobInput({ client: 'Sample Studio', sprint: 'marketing', startDate: '2026-12-17' }, NOW);
  assert.equal(missing.ok, false);
  assert.match(missing.error, /internal\/unconfirmed|priceCents/i);
  const storeRefused = createJob(q, {
    ...parseJobInput({ client: 'Sample Studio', sprint: 'discovery', startDate: '2026-12-17' }, NOW).value,
    sprint: 'marketing', priceCents: null,
  }, NOW);
  assert.match(storeRefused.error, /internal\/unconfirmed|priceCents/i);
  const custom = createJob(q, parseJobInput(
    { client: 'Sample Studio', sprint: 'marketing', priceCents: 180000, startDate: '2026-12-17' }, NOW).value, NOW);
  assert.ok(custom.job, custom.error);
  assert.equal(custom.job.job.priceCents, 180000);
  assert.equal(custom.job.job.sprint, 'marketing');
});

t('handoff: agreement reference line, or not recorded', () => {
  const q = freshDb();
  const proposal = approvedProposal(q);
  acceptAgreement(q, proposal.id);
  const job = createJob(q, parseJobInput({ proposalId: proposal.id }, NOW).value, NOW).job;
  const handoff = createHandoff(q, job.job.id,
    { summary: 'Wrapped up.', nextSteps: 'Review it.', override: true }, NOW).handoff;
  const html = renderHandoffHtml(getJobFull(q, job.job.id), handoff);
  assert.ok(html.includes('Agreement: accepted on December 17, 2026 (signed PDF returned by email)'), 'accepted line');
  const manual = createJob(q,
    parseJobInput({ client: 'Walk-in Client', sprint: 'discovery', startDate: '2026-12-17' }, NOW).value, NOW).job;
  const manualHandoff = createHandoff(q, manual.job.id,
    { summary: 'Wrapped up.', nextSteps: 'Review it.', override: true }, NOW).handoff;
  assert.ok(renderHandoffHtml(getJobFull(q, manual.job.id), manualHandoff)
    .includes('Agreement: not recorded'));
});

// ---------- agent-runner stub (spawned, against a local stub office) ----------

function runRunner(env, args = []) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['scripts/agent-runner.mjs', ...args],
      { cwd: new URL('..', import.meta.url).pathname, env });
    let out = '', errOut = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { errOut += d; });
    child.on('close', (code) => resolve({ code, out, errOut }));
  });
}

async function stubOffice(payloads) {
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    res.setHeader('content-type', 'application/json');
    if (req.url === '/api/research/queue') res.end(JSON.stringify({ jobs: payloads.research }));
    else if (req.url === '/api/agent/jobs') res.end(JSON.stringify({ jobs: payloads.jobs }));
    else if (req.url === '/api/agent/heartbeat') res.end(JSON.stringify({ ok: true }));
    else if (/^\/api\/research\/\d+\/claim$/.test(req.url)) {
      res.end(JSON.stringify({ ok: true, job: { id: 1, name: 'Sample Studio', status: 'researching' } }));
    } else { res.statusCode = 404; res.end(JSON.stringify({ error: 'not found' })); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, requests, url: `http://127.0.0.1:${server.address().port}` };
}

const baseEnv = { PATH: process.env.PATH };
const pendingResearch = [{ id: 1, itemKey: 'prospect:sample-studio', name: 'Sample Studio', status: 'pending' }];
const agentJobs = [{
  job: { id: 3, client: 'Sample Studio' },
  tasks: [
    { id: 9, title: 'Research: teardown', owner: 'Agent', status: 'todo' },
    { id: 10, title: 'Kickoff call', owner: 'Marco', status: 'todo' },
  ],
}];

n++;
try {
  const missing = await runRunner({ ...baseEnv });
  assert.equal(missing.code, 2);
  assert.match(missing.errOut, /OFFICE_URL and OFFICE_STATUS_TOKEN must be set/);
  const missingToken = await runRunner({ ...baseEnv, OFFICE_URL: 'http://127.0.0.1:9' });
  assert.equal(missingToken.code, 2);
  assert.match(missingToken.errOut, /OFFICE_STATUS_TOKEN must be set/);
  console.log('ok   runner: missing env exits 2 with a clear message');
} catch (e) { fails++; console.log('FAIL runner: missing env\n     ', e.message.split('\n')[0]); }

n++;
try {
  const stub = await stubOffice({ research: pendingResearch, jobs: agentJobs });
  const env = { ...baseEnv, OFFICE_URL: stub.url, OFFICE_STATUS_TOKEN: 'test-token' };
  const dry = await runRunner(env, ['--dry-run', '--claim']);
  assert.equal(dry.code, 0, dry.errOut);
  assert.match(dry.out, /research 1 pending/);
  assert.match(dry.out, /agent tasks 1 todo/);
  assert.match(dry.out, /would claim research #1/);
  assert.ok(!stub.requests.some((r) => r.startsWith('POST')), 'dry run must not write');
  const logOnly = await runRunner(env);
  assert.equal(logOnly.code, 0, logOnly.errOut);
  assert.match(logOnly.out, /log only, nothing claimed/);
  assert.match(logOnly.out, /heartbeat recorded/);
  assert.ok(!stub.requests.some((r) => r.includes('/claim')), 'no --claim, no claim write (heartbeat only)');
  const claimed = await runRunner(env, ['--claim']);
  assert.equal(claimed.code, 0, claimed.errOut);
  assert.match(claimed.out, /claimed research #1/);
  assert.deepEqual(stub.requests.filter((r) => r.startsWith('POST')),
    ['POST /api/agent/heartbeat', 'POST /api/agent/heartbeat', 'POST /api/research/1/claim']);
  assert.ok(!claimed.out.includes('test-token'), 'token never printed');
  stub.server.close();
  console.log('ok   runner: dry-run/log-only write nothing; --claim claims one pending research item');
} catch (e) { fails++; console.log('FAIL runner: dry-run/claim\n     ', e.message.split('\n')[0]); }

n++;
try {
  const stub = await stubOffice({ research: [], jobs: [] });
  const env = { ...baseEnv, OFFICE_URL: stub.url, OFFICE_STATUS_TOKEN: 'test-token' };
  const empty = await runRunner(env, ['--claim']);
  assert.equal(empty.code, 0, empty.errOut);
  assert.match(empty.out, /queues empty/);
  assert.deepEqual(stub.requests.filter((r) => r.startsWith('POST')), ['POST /api/agent/heartbeat'],
    'empty queues still heartbeat, claim nothing');
  stub.server.close();
  console.log('ok   runner: empty queues heartbeat and exit 0, nothing claimed');
} catch (e) { fails++; console.log('FAIL runner: empty queues\n     ', e.message.split('\n')[0]); }

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
