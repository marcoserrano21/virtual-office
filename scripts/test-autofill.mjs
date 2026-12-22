// 3.4.6 regression tests: pure auto-fill mappers across all 7 forms,
// v5.4 locked prices, verified facts only, unknowns left blank.
import assert from 'node:assert/strict';
import {
  autofillHandoff, autofillInvoice, autofillJob, autofillMessage,
  autofillNotes, autofillProposal, autofillProspect, v52LockedPriceCents,
} from '../src/autofill.ts';

let n = 0, fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}

const prospect = {
  id: 'porchlight', name: 'Porchlight Cafe', area: 'Lake Nona', status: 'Recommended',
  found: '2026-12-01', by: 'Marco', note: 'Slow mobile menu checkout', confidence: 'high',
  website: 'https://porchlight.example', contact: 'Elena Ortiz',
  nextStep: 'Send Discovery note', nextStepDue: '2026-12-22', test: true,
  country: 'Germany', timezone: 'Europe/Berlin', currency: 'EUR', language: 'de',
  phoneCode: '+49', addressCountry: 'Germany', asyncNote: 'Async 9am CET',
  source: 'Brief', hasBody: false,
};

const noteText = [
  '## Context',
  'Cafe owner prefers Email.',
  '## Evidence',
  'Mobile order page takes 5 taps before checkout',
  '## Offer',
  'Founding Discovery Sprint ($400)',
  '## Exact send script',
  'Hi Elena, I spotted friction on your mobile order flow.',
  '## Follow-up',
  'Follow up after 3 business days.',
  '## Success check',
  'Owner books a 30-min kickoff call.',
].join('\n');

t('v5.4 locked prices match canonical values and marketing is null', () => {
  assert.equal(v52LockedPriceCents('discovery', true), 40000);
  assert.equal(v52LockedPriceCents('discovery', false), 60000);
  assert.equal(v52LockedPriceCents('design', false), 150000);
  assert.equal(v52LockedPriceCents('launch', false), 90000);
  assert.equal(v52LockedPriceCents('marketing', false), null);
});

t('autofillProspect maps verified fields and lists unknowns', () => {
  const af = autofillProspect({ name: 'Bare Shop', status: 'New' });
  assert.equal(af.values.name, 'Bare Shop');
  assert.equal(af.values.contact, '');
  assert.ok(af.unknowns.includes('contact') && af.unknowns.includes('website'));
});

t('autofillProposal uses structured notes, never invents foundingConfirmed or metrics', () => {
  const af = autofillProposal(prospect, noteText);
  assert.equal(af.values.clientName, 'Elena Ortiz');
  assert.equal(af.values.company, 'Porchlight Cafe');
  assert.equal(af.values.sprint, 'discovery');
  assert.equal(af.values.foundingHint, true);
  assert.equal(af.values.lockedPriceCents, 60000);
  assert.match(af.values.coreProblem, /5 taps/);
  assert.match(af.values.operationalOutcome, /kickoff call/);
  assert.equal(af.values.currency, 'EUR');
  assert.equal(af.values.asyncNote, 'Async 9am CET');

  const empty = autofillProposal({ ...prospect, note: null, contact: null }, null);
  assert.equal(empty.values.coreProblem, '');
  assert.equal(empty.values.operationalOutcome, '');
  assert.ok(empty.unknowns.includes('core problem') && empty.unknowns.includes('outcomes/metrics'));
});

t('autofillJob mirrors sample test flag, intl fields, and v5.4 price', () => {
  const af = autofillJob({ prospect, noteText, today: '2026-12-20' });
  assert.equal(af.values.client, 'Porchlight Cafe');
  assert.equal(af.values.prospectKey, 'prospect:porchlight');
  assert.equal(af.values.test, true);
  assert.equal(af.values.priceCents, 60000);
  assert.equal(af.values.timezone, 'Europe/Berlin');
  assert.equal(af.values.asyncNote, 'Async 9am CET');
});

t('autofillInvoice computes 50% split and preserves intl fields', () => {
  const af = autofillInvoice({
    clientOption: {
      name: 'Porchlight Cafe', source: 'job', projectKey: null, projectTitle: null, jobId: 7,
      currency: 'EUR', country: 'Germany', timezone: 'Europe/Berlin', language: 'de',
      phoneCode: '+49', addressCountry: 'Germany', asyncNote: 'Async 9am CET',
      sprint: 'discovery', priceCents: 40000,
    },
    today: '2026-12-20',
  });
  assert.equal(af.values.amountCents, 20000);
  assert.equal(af.values.dueDate, '2026-12-27');
  assert.equal(af.values.currency, 'EUR');
  assert.equal(af.values.asyncNote, 'Async 9am CET');
});

t('autofillMessage prioritizes Exact send script and falls back safely', () => {
  const withScript = autofillMessage({ key: 'prospect:porchlight', prospect, noteText });
  assert.equal(withScript.values.usedSavedScript, true);
  assert.equal(withScript.values.body, 'Hi Elena, I spotted friction on your mobile order flow.');
  assert.equal(withScript.values.channel, 'Email');

  const noScript = autofillMessage({ key: 'prospect:porchlight', prospect: { ...prospect, contact: null }, noteText: null });
  assert.equal(noScript.values.usedSavedScript, false);
  assert.match(noScript.values.body, /^Hi there,/);
});

t('autofillNotes never overwrites existing sections and leaves unknowns blank', () => {
  const af = autofillNotes(prospect, '## Context\nAlready written.');
  assert.equal(af.values.context, undefined);
  assert.match(af.values.followup, /Send Discovery note/);
  assert.equal(af.values.evidence, undefined);
  assert.equal(af.values.script, undefined);
});

t('autofillHandoff builds verified summary and 14-day bug-fix support', () => {
  const full = {
    job: { id: 7, client: 'Porchlight Cafe', prospectKey: 'prospect:porchlight', proposalId: null, sprint: 'discovery', phase: 'Delivery', status: 'Delivered', priceCents: 40000, startDate: '2026-12-10', dueDate: '2026-12-20', createdAt: 0, updatedAt: 0, ga4: { measurementId: null, connected: false, events: [] } },
    tasks: [{ id: 1, jobId: 7, title: 'Audit', owner: 'Marco', status: 'done', due: null, note: null, sort: 0, createdAt: 0, updatedAt: 0, completedAt: 1 }],
    deliverables: [{ id: 1, jobId: 7, type: 'Documentation', title: 'Report', url: null, content: null, version: 1, addedBy: 'Marco', status: 'Approved', createdAt: 0, updatedAt: 0 }],
    handoffs: [], events: [],
    invoices: [{ id: 2, number: 'INV-2026-0002', kind: 'final', status: 'draft', amountCents: 20000 }],
    agreement: null,
  };
  const af = autofillHandoff(full, noteText);
  assert.match(af.values.summary, /1\/1 checklist tasks completed/);
  assert.match(af.values.summary, /INV-2026-0002/);
  assert.match(af.values.nextSteps, /14 days of handoff/);
  assert.match(af.values.nextSteps, /Stripe Subscription/);
  assert.match(af.values.nextSteps, /self-managed \$0\/month/);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
