// 3.0.2: Serrano Signal proposals. Pure model (v5.4 prices, founding gate, validation,
// selected-sprint-only rendering, metrics table, escaping, placeholder failure) plus the
// additive store against node:sqlite, the same statements the Durable Object runs.
//   node --experimental-transform-types --no-warnings --import ./scripts/lib/ts-hooks.mjs scripts/test-proposal.mjs
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  SPRINTS, canTransitionProposal, createProposalDraft, escapeHtml, formatProposalPrice,
  parseProposalInput, paymentSplit, proposalPriceCents, proposalValidUntil, renderProposalHtml,
} from '../src/proposal.ts';
import {
  createProposalDraft as storeCreate, deleteProposalDraft, ensureProposalSchema,
  getProposalDraft, listAllProposals, listProposalsByProspect, setProposalStatus,
} from '../worker/proposal-store.ts';

let n = 0, fails = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }
const NOW = Date.parse('2026-12-17T15:00:00Z'); // 10 AM ET, Dec 17 2026

const base = (over = {}) => ({
  prospectKey: 'prospect:sample-studio',
  clientName: 'Sample Owner',
  company: 'Sample Studio',
  projectName: 'Booking flow Discovery Sprint',
  coreProblem: 'customers start booking online and then call the shop to finish because the next step is not clear',
  problemDetail: 'Customers start booking online, hesitate at the deposit step, and call the shop to finish.',
  sprint: 'discovery',
  successOutcome: 'you have a ranked list of exactly where booking breaks down and what to fix first',
  primaryOutcome: 'A clear teardown of the booking flow showing where customers hesitate and drop off',
  operationalOutcome: 'A prioritized fix list and v1 action plan your team or developer can execute immediately',
  measurementOutcome: 'A baseline for booking completion that can be measured again after the fixes ship',
  date: '2026-12-17',
  ...over,
});
const draft = (over = {}) => createProposalDraft(parseProposalInput(base(over), NOW).value);
const html = (over = {}) => renderProposalHtml(draft(over));

t('price: v5.4 fixed prices, founding Discovery, 50/50 split, formatting', () => {
  assert.equal(proposalPriceCents('discovery', false), 60000);
  assert.equal(proposalPriceCents('discovery', true), 40000);
  assert.equal(proposalPriceCents('design', false), 150000);
  assert.equal(proposalPriceCents('launch', false), 90000);
  assert.throws(() => proposalPriceCents('design', true), /founding rate only applies/);
  assert.throws(() => proposalPriceCents('launch', true), /founding rate only applies/);
  assert.deepEqual(paymentSplit(60000), { upfrontCents: 30000, deliveryCents: 30000 });
  assert.deepEqual(paymentSplit(40000), { upfrontCents: 20000, deliveryCents: 20000 });
  assert.deepEqual(paymentSplit(150000), { upfrontCents: 75000, deliveryCents: 75000 });
  assert.deepEqual(paymentSplit(90000), { upfrontCents: 45000, deliveryCents: 45000 });
  assert.equal(formatProposalPrice(150000), '$1,500');
  assert.equal(formatProposalPrice(40000), '$400');
  assert.equal(SPRINTS.discovery.timeline, '7 to 10 calendar days');
  assert.equal(SPRINTS.design.timeline, '14 to 21 calendar days');
  assert.equal(SPRINTS.launch.timeline, '14 calendar days');
});

t('founding: needs Marco confirmation, Discovery only, no stray confirmation', () => {
  const unconfirmed = parseProposalInput(base({ founding: true }), NOW);
  assert.equal(unconfirmed.ok, false);
  assert.match(unconfirmed.error, /foundingConfirmed/);
  assert.equal(parseProposalInput(base({ founding: true, foundingConfirmed: false }), NOW).ok, false);
  const ok = parseProposalInput(base({ founding: true, foundingConfirmed: true }), NOW);
  assert.equal(ok.ok, true, ok.error);
  assert.equal(createProposalDraft(ok.value).priceCents, 40000);
  assert.equal(parseProposalInput(base({ sprint: 'design', founding: true, foundingConfirmed: true }), NOW).ok, false);
  assert.equal(parseProposalInput(base({ sprint: 'launch', founding: true, foundingConfirmed: true }), NOW).ok, false);
  assert.equal(parseProposalInput(base({ foundingConfirmed: true }), NOW).ok, false);
  assert.equal(parseProposalInput(base({ founding: 'yes' }), NOW).ok, false);
  assert.match(html({ founding: true, foundingConfirmed: true }), /Selected sprint total: \$400/);
  assert.match(html({ founding: true, foundingConfirmed: true }), /Founding client rate: \$400 for the first 3/);
  assert.match(html({ founding: true, foundingConfirmed: true }), /50% \(\$200\) upfront/);
  assert.match(html({ founding: true, foundingConfirmed: true }), /50% \(\$200\) on delivery/);
  assert.match(html(), /Selected sprint total: \$600/);
});

t('validation: required fields, strict keys, sprint, date, prospect key, lengths', () => {
  const bad = [
    {}, null, [],
    base({ prospectKey: '' }), base({ prospectKey: 'has spaces' }), base({ prospectKey: 7 }),
    base({ clientName: '' }), base({ clientName: 'x'.repeat(81) }), base({ projectName: '' }),
    base({ coreProblem: '' }), base({ problemDetail: '' }), base({ successOutcome: '' }),
    base({ primaryOutcome: '' }), base({ operationalOutcome: '' }), base({ measurementOutcome: '' }),
    base({ sprint: 'audit' }), base({ sprint: '' }), base({ date: '2026-02-30' }),
    base({ date: '12/17/2026' }), base({ clientId: 'short' }), base({ surprise: true }),
    base({ priceCents: 1 }), base({ status: 'sent' }),
  ];
  for (const b of bad) assert.equal(parseProposalInput(b, NOW).ok, false, JSON.stringify(b));
  const minimal = base();
  delete minimal.company; delete minimal.date;
  const r = parseProposalInput(minimal, NOW);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual([r.value.company, r.value.date, r.value.founding, r.value.metrics, r.value.clientId],
    [null, '2026-12-17', false, [], null]);
  assert.equal(proposalValidUntil('2026-12-17'), '2027-01-16');
});

t('placeholder: parse refuses bracket text, render throws if one survives', () => {
  assert.equal(parseProposalInput(base({ clientName: '[CLIENT NAME]' }), NOW).ok, false);
  assert.equal(parseProposalInput(base({ problemDetail: 'Replace [DESCRIBE THE FRICTION] here.' }), NOW).ok, false);
  assert.equal(parseProposalInput(base({ metrics: [{ metric: '[e.g. signup rate]', baseline: '2%', target: '4%', measuredBy: 'GA4' }] }), NOW).ok, false);
  const tampered = { ...draft(), clientName: '[CLIENT NAME]' };
  assert.throws(() => renderProposalHtml(tampered), /bracket placeholder/);
  const wrongPrice = { ...draft(), priceCents: 1 };
  assert.throws(() => renderProposalHtml(wrongPrice), /does not match/);
  assert.ok(!/\[[^\]\n]+\]/.test(html()));
});

t('render: complete standalone document, v5.4 terms, dates valid 30 days', () => {
  const out = html();
  assert.ok(out.startsWith('<!doctype html>'));
  assert.ok(out.includes('<style>') && out.includes('@media print') && out.includes('@page'));
  assert.ok(!out.includes('<script'));
  for (const s of [
    'Serrano Signal', 'Proposal: Booking flow Discovery Sprint', 'Sample Owner / Sample Studio',
    'December 17, 2026', 'January 16, 2027', 'good for 30 days',
    'Discovery Sprint', 'Design Sprint', 'Launch Sprint', // comparison table keeps all three
    '$600 ($400 founding rate for the first 3 clients)', '$1,500', '$900',
    '7 to 10 calendar days', '14 to 21 calendar days', '14 calendar days',
    '50% ($300) upfront', '50% ($300) on delivery', 'Stripe Invoicing',
    'one consolidated revision round', '$400 credit', 'Design Sprint ($1,500)', 'within 30 days of completing a Discovery Sprint',
    'Sundays and Mondays, plus Tuesdays through Saturdays after 8:00 PM ET, by appointment',
    'Async work runs Tuesdays through Saturdays, and I reply within 1 business day',
    'hello@serranosignal.com', 'calendly.com/mhmjay15/30min',
    'Demo Drive Hub', 'Independence note', 'not affiliated with, sponsored by, or endorsed by',
  ]) assert.ok(out.includes(s), s);
  // Marketing Strategy is unconfirmed and must stay completely off proposals.
  assert.ok(!/Marketing Strategy/i.test(out), 'Marketing Strategy leaked into proposal');
  assert.ok(!out.includes('$2,000'), '$2,000 leaked into proposal');
  assert.ok(!out.includes('$2,500'), 'old $2,500 leaked into proposal');
  // No advisor count anywhere (Marco has not picked 12 vs 15).
  assert.ok(!/\b\d+ advisors\b/.test(out), 'advisor count leaked');
  assert.ok(!out.includes('12 advisors') && !out.includes('15 advisors'));
  // v5.4: Marco calls, recorded walkthrough, no Loom/Iggy client-facing, care vs self-managed.
  for (const s of ['Marco Serrano, for your kickoff, walkthrough, and close calls','recorded screen walkthrough','smooth playback','$99/month Care Plan','automatic Stripe Subscription',"7 days' notice",'self-managed','self-manage for $0/month','Regards,','Marco Serrano | Serrano Signal']) assert.ok(out.includes(s), s);
  assert.ok(!/Loom|Iggy/.test(out), 'Loom/Iggy leaked client-facing');
  assert.ok(!out.includes('demo.serranosignal.com') && !out.includes('https://serranosignal.com'), 'private domain leaked');
  const launch = html({ sprint: 'launch' });
  for (const s of ['Production site build and live deployment','client-owned','Custom domain DNS','MX/TXT','source repository','one primary landing page up to 8 sections','Ecommerce checkout','custom booking engine','quoted separately','kill switch','no autonomous booking','final 50% is due upon completion of the live staging build']) assert.ok(launch.includes(s), s);
});

t('selected-only: exactly one detail section, the other sprints stay in the table only', () => {
  const markers = {
    discovery: 'Prioritized fix list ranked by conversion impact',
    design: 'up to 6 to 8 screens',
    launch: '10 ready-to-publish launch post drafts',
  };
  for (const [sprint, marker] of Object.entries(markers)) {
    const out = html({ sprint });
    assert.equal((out.match(/data-sprint-detail=/g) || []).length, 1, sprint);
    assert.ok(out.includes(`data-sprint-detail="${sprint}"`), sprint);
    assert.ok(out.includes(marker), `${sprint} detail missing`);
    for (const [other, otherMarker] of Object.entries(markers)) {
      if (other !== sprint) assert.ok(!out.includes(otherMarker), `${other} detail leaked into ${sprint}`);
    }
    // The comparison table still names all three sprints.
    for (const name of ['Discovery Sprint', 'Design Sprint', 'Launch Sprint']) assert.ok(out.includes(name));
  }
  assert.ok(html({ sprint: 'design' }).includes('up to 8 sections'));
  assert.ok(html({ sprint: 'launch' }).includes('up to 3 core conversion events'));
  assert.match(html({ sprint: 'design' }), /Selected sprint total: \$1,500/);
  assert.match(html({ sprint: 'design' }), /50% \(\$750\) upfront/);
  assert.match(html({ sprint: 'design' }), /50% \(\$750\) on delivery/);
  assert.match(html({ sprint: 'launch' }), /Selected sprint total: \$900/);
  assert.match(html({ sprint: 'launch' }), /50% \(\$450\) upfront/);
  assert.match(html({ sprint: 'launch' }), /50% \(\$450\) on delivery/);
});

t('metrics: table omitted when empty, included with real rows, all fields required', () => {
  const none = html({ metrics: [] });
  assert.ok(!none.includes('How we will measure progress'));
  assert.ok(!none.includes('<th>Baseline</th>'));
  const rows = [{ metric: 'Booking completion rate', baseline: '31%', target: '45%', measuredBy: 'GA4 booking event' }];
  const some = html({ metrics: rows });
  assert.ok(some.includes('How we will measure progress'));
  for (const s of ['<th>Metric</th>', '<th>Baseline</th>', '<th>Target</th>', '<th>How it is measured</th>',
    'Booking completion rate', '31%', '45%', 'GA4 booking event']) assert.ok(some.includes(s), s);
  for (const bad of [
    [{ metric: 'Rate', target: '45%', measuredBy: 'GA4' }],
    [{ metric: 'Rate', baseline: '', target: '45%', measuredBy: 'GA4' }],
    [{ metric: 'Rate', baseline: '31%', measuredBy: 'GA4' }],
    [{ metric: 'Rate', baseline: '31%', target: '45%' }],
    [{ metric: 'Rate', baseline: '31%', target: '45%', measuredBy: 'GA4', extra: 1 }],
    ['not an object'], 'not a list',
    Array.from({ length: 7 }, () => rows[0]),
  ]) assert.equal(parseProposalInput(base({ metrics: bad }), NOW).ok, false, JSON.stringify(bad));
});

t('escape: user text cannot break out of the document', () => {
  const out = html({
    clientName: '<script>alert(1)</script>',
    company: 'A & "B" <Co>',
    projectName: "O'Brien <b>bold</b>",
    problemDetail: 'Fish & chips <img src=x onerror=alert(1)>',
    metrics: [{ metric: '<b>Rate</b>', baseline: '1<2', target: '3>2', measuredBy: '"GA4"' }],
  });
  assert.ok(!out.includes('<script>alert(1)</script>'));
  assert.ok(!out.includes('<img src=x'));
  assert.ok(out.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(out.includes('A &amp; &quot;B&quot; &lt;Co&gt;'));
  assert.ok(out.includes('O&#39;Brien &lt;b&gt;bold&lt;/b&gt;'));
  assert.ok(out.includes('&lt;b&gt;Rate&lt;/b&gt;'));
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
});

t('transitions: draft -> approved -> sent, approved can return, sent terminal', () => {
  assert.equal(canTransitionProposal('draft', 'approved'), true);
  assert.equal(canTransitionProposal('draft', 'sent'), false);
  assert.equal(canTransitionProposal('approved', 'sent'), true);
  assert.equal(canTransitionProposal('approved', 'draft'), true);
  assert.equal(canTransitionProposal('sent', 'draft'), false);
  assert.equal(canTransitionProposal('sent', 'approved'), false);
});

// ---------- store ----------

function freshDb() {
  const db = new DatabaseSync(':memory:');
  const q = (s, ...a) => db.prepare(s).all(...a);
  ensureProposalSchema(q);
  ensureProposalSchema(q); // additive and idempotent
  return q;
}
const input = (over = {}) => parseProposalInput(base(over), NOW).value;

t('store: create/list/get, price recomputed, newest first, by prospect', () => {
  const q = freshDb();
  const a = storeCreate(q, input(), NOW).draft;
  assert.deepEqual([a.id, a.status, a.priceCents, a.validUntil, a.createdAt, a.updatedAt],
    [1, 'draft', 60000, '2027-01-16', NOW, NOW]);
  const b = storeCreate(q, input({ sprint: 'design', projectName: 'Booking flow redesign' }), NOW + 1000).draft;
  const c = storeCreate(q, input({ prospectKey: 'prospect:other', founding: true, foundingConfirmed: true }), NOW + 2000).draft;
  assert.equal(b.priceCents, 150000);
  assert.equal(c.priceCents, 40000);
  assert.deepEqual(listAllProposals(q).map((d) => d.id), [c.id, b.id, a.id]);
  assert.deepEqual(listProposalsByProspect(q, 'prospect:sample-studio').map((d) => d.id), [b.id, a.id]);
  assert.deepEqual(listProposalsByProspect(q, 'prospect:nobody'), []);
  assert.equal(getProposalDraft(q, a.id).clientName, 'Sample Owner');
  assert.equal(getProposalDraft(q, 999), null);
  assert.ok(renderProposalHtml(getProposalDraft(q, c.id)).includes('Selected sprint total: $400'));
});

t('store: clientId retry returns the first draft, reuse with new input conflicts', () => {
  const q = freshDb();
  const withId = input({ clientId: 'a'.repeat(32) });
  const first = storeCreate(q, withId, NOW);
  const retry = storeCreate(q, withId, NOW + 1000);
  assert.equal(retry.duplicate, true);
  assert.equal(retry.draft.id, first.draft.id);
  assert.equal(storeCreate(q, { ...withId, sprint: 'launch' }, NOW).conflict, true);
  assert.equal(listAllProposals(q).length, 1);
});

t('store: status moves enforce approval before sent; delete refuses sent', () => {
  const q = freshDb();
  const a = storeCreate(q, input(), NOW).draft;
  assert.match(setProposalStatus(q, a.id, 'sent', NOW).error, /cannot become sent/);
  assert.equal(setProposalStatus(q, 999, 'approved', NOW).missing, true);
  const approved = setProposalStatus(q, a.id, 'approved', NOW + 1000).draft;
  assert.deepEqual([approved.status, approved.updatedAt], ['approved', NOW + 1000]);
  assert.equal(setProposalStatus(q, a.id, 'draft', NOW + 2000).draft.status, 'draft');
  setProposalStatus(q, a.id, 'approved', NOW + 3000);
  assert.equal(setProposalStatus(q, a.id, 'sent', NOW + 4000).draft.status, 'sent');
  assert.match(deleteProposalDraft(q, a.id).error, /sent proposal cannot be deleted/);
  assert.equal(getProposalDraft(q, a.id).status, 'sent');
  const b = storeCreate(q, input({ projectName: 'Second draft' }), NOW).draft;
  assert.deepEqual(deleteProposalDraft(q, b.id), { deleted: true });
  assert.equal(getProposalDraft(q, b.id), null);
  assert.equal(deleteProposalDraft(q, 999).missing, true);
});

t('3.4.8: Discovery marketing audit scope, prices unchanged, Marketing Strategy off defaults', () => {
  const inc = SPRINTS.discovery.included.join(' ');
  assert.match(inc, /Marketing audit: local SEO check \(Google profile, reviews, and service-area presence\), funnel leak map, and a data snapshot where data is visible \(unknowns labeled, never invented\)/);
  assert.match(inc, /3 ranked growth moves/);
  assert.match(inc, /Clickable working preview of the key fix/);
  assert.match(SPRINTS.discovery.deliverables.join(' '), /Marketing audit: local SEO check, funnel leak map, visible-data snapshot, 3 ranked growth moves/);
  assert.match(html(), /Marketing audit/);
  assert.equal(SPRINTS.discovery.priceCents, 60000);
  assert.equal(SPRINTS.discovery.foundingPriceCents, 40000);
  assert.equal(SPRINTS.design.priceCents, 150000);
  assert.equal(SPRINTS.launch.priceCents, 90000);
  assert.ok(!JSON.stringify(SPRINTS).includes('200000'), 'Marketing Strategy $2,000 stays off proposal defaults');
  assert.match(SPRINTS.design.included.join(' '), /GA4 analytics habit: booking and contact conversion events/);
  assert.match(SPRINTS.launch.included.join(' '), /monthly data snapshot/);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);

