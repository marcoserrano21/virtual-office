// 3.4.6 regression tests: Messages live leak fix, unified Sent history,
// status distinction, filters, sorting, and 10/page pagination.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { parseSendInput } from '../src/ops.ts';
import { buildMessageRecords, filterMessages, groupMessageThreads, paginateMessages, sortMessages, threadKeyOf, threadPage } from '../src/messages-model.ts';
import { autoScorecards } from '../src/ops.ts';
import { dashboardCounts, composeRecipientsHtml, iggyQueueHtml, messages, scorecards } from '../src/dashboard/view.ts';
import { ensureOpsSchema, readOps, recordSend } from '../worker/ops-store.ts';

let n = 0, fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}

const NOW = Date.parse('2026-12-20T18:00:00Z');
const TODAY = '2026-12-20';
const emptySnap = {
  version: 2, generatedAt: NOW, example: false, scorecards: [],
  prospects: [
    { id: 'porchlight', name: 'Porchlight Cafe', area: 'Orlando', status: 'Contacted', found: '2026-12-10', by: 'Marco', note: null, confidence: 'high', test: false, source: 'Added', hasBody: false },
    { id: 'sample-co', name: 'Sample Co', area: 'Orlando', status: 'New', found: '2026-12-10', by: 'Marco', note: null, confidence: 'low', test: true, source: 'Sample', hasBody: false },
  ],
  communications: [],
  projects: [], shelf: [],
};

t('ops-store persists body, recipient, sendKind, outcome and keeps legacy callers working', () => {
  const db = new DatabaseSync(':memory:');
  const q = (s, ...a) => db.prepare(s).all(...a);
  ensureOpsSchema(q); ensureOpsSchema(q);
  const legacy = parseSendInput({ key: 'prospect:porchlight', channel: 'Email', sentDate: '2026-12-19', template: 'follow-up' }, NOW);
  assert.equal(legacy.ok, true, legacy.error);
  const savedLegacy = recordSend(q, legacy.value, NOW - 86_400_000);
  assert.equal(savedLegacy.sendKind, 'log-as-sent');
  assert.equal(savedLegacy.body, null);

  const full = parseSendInput({
    key: 'prospect:porchlight', channel: 'DM', sentDate: TODAY, template: 'check-in',
    body: 'Hi Sam,\nQuick check-in on the menu flow.', recipient: 'Porchlight Cafe',
    sendKind: 'actually-sent', outcome: 'Booked call',
  }, NOW);
  assert.equal(full.ok, true, full.error);
  recordSend(q, full.value, NOW);

  const ops = readOps(q, NOW);
  assert.equal(ops.sends.length, 2);
  assert.equal(ops.sends[0].sendKind, 'actually-sent');
  assert.equal(ops.sends[0].outcome, 'Booked call');
  assert.equal(ops.sends[0].recipient, 'Porchlight Cafe');
  assert.match(ops.sends[0].body, /Quick check-in/);
  assert.equal(ops.sends[1].sendKind, 'log-as-sent');
});

t('logged sends appear even when snapshot.communications is empty; sample sends stay visible with Sample badge and distinguishing counts', () => {
  const res = {
    now: NOW, snapshot: emptySnap, receivedAt: NOW, goal: { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true },
    ops: {
      snoozes: {}, reviewed: {}, notifRead: {}, runner: null, botTokens: null, syncRequestedAt: null,
      sends: [
        { id: 1, key: 'prospect:porchlight', channel: 'Email', sentDate: TODAY, replyDue: '2026-12-23', template: 'follow-up', body: 'Exact logged outreach copy', recipient: 'Porchlight Cafe', sendKind: 'log-as-sent', outcome: 'Awaiting reply', createdAt: NOW },
        { id: 2, key: 'prospect:sample-co', channel: 'DM', sentDate: TODAY, replyDue: '2026-12-23', template: null, body: 'Sample copy', recipient: 'Sample Co', sendKind: 'log-as-sent', outcome: 'Awaiting reply', createdAt: NOW },
      ],
    },
  };
  const built = buildMessageRecords(emptySnap, res, false);
  assert.equal(built.records.length, 2);
  assert.equal(built.realCount, 1);
  assert.equal(built.sampleCount, 1);
  assert.equal(built.hiddenSampleCount, 0);
  const counts = dashboardCounts(emptySnap, false, { tab: 'messages', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null, res });
  assert.equal(counts.messages, 2);
  assert.equal(counts.realMessages, 1);
  assert.equal(counts.sampleMessages, 1);
  const html = messages(emptySnap, { tab: 'messages', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null, now: NOW, res });
  assert.match(html, /Porchlight Cafe/);
  assert.match(html, /Exact logged outreach copy/);
  assert.match(html, /Logged as sent \(doesn&#39;t send\)/);
  assert.match(html, /Sample copy/);
  assert.match(html, />Sample</);
  assert.match(html, /1 real · 1 sample/);
  // Real totals stay unchanged (sample send excluded from autoScorecards)
  const auto = autoScorecards({
    prospects: emptySnap.prospects, proposals: [], agreements: [], jobs: [], invoices: [], taps: [], sends: res.ops.sends,
  }, NOW);
  assert.equal(auto[0].sent, 1);
});

t('composeRecipientsHtml includes sample prospects and jobs labeled (Sample) even when showTest is false', () => {
  const sampleOnlySnap = {
    ...emptySnap,
    prospects: [emptySnap.prospects[1]],
  };
  const sampleOnlyRes = {
    now: NOW, snapshot: sampleOnlySnap, receivedAt: NOW, goal: { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true },
    jobs: [
      {
        job: { id: 42, client: 'Sample Co', prospectKey: 'prospect:sample-co', proposalId: null, sprint: 'discovery', phase: 'Kickoff', status: 'Active', priceCents: 40000, startDate: TODAY, dueDate: '2026-12-30', test: true, createdAt: NOW, updatedAt: NOW, ga4: { measurementId: null, connected: false, events: [] } },
        tasks: [], deliverables: [], handoffs: [], events: [], invoices: [], agreement: null,
      },
    ],
    ops: { snoozes: {}, reviewed: {}, notifRead: {}, runner: null, botTokens: null, syncRequestedAt: null, sends: [] },
  };
  const opts = composeRecipientsHtml(sampleOnlySnap, sampleOnlyRes, false, '');
  assert.doesNotMatch(opts, /No matching recipients/);
  assert.match(opts, /value="prospect:sample-co"[^>]*data-recipient="Sample Co"[^>]*>Sample Co \(Sample\) · New</);
  assert.match(opts, /value="job:42"[^>]*data-recipient="Sample Co"[^>]*>Sample Co · Discovery Sprint \(Sample\) \(Active\)</);
});

t('distinguishes draft, approved, log-as-sent, actually-sent, and reply', () => {
  const snap = {
    ...emptySnap,
    communications: [
      { id: 'c-draft', title: 'Draft outreach', who: 'Alpha', channel: 'Email', status: 'Draft prepared', updated: TODAY, by: 'Yor', test: false, source: 'brief', hasBody: false },
      { id: 'c-app', title: 'Approved outreach', who: 'Beta', channel: 'Email', status: 'Approved', updated: TODAY, by: 'Yor', test: false, source: 'brief', hasBody: false },
    ],
  };
  const res = {
    now: NOW, snapshot: snap, receivedAt: NOW, goal: { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true },
    ops: {
      snoozes: {}, reviewed: {}, notifRead: {}, runner: null, botTokens: null, syncRequestedAt: null,
      sends: [
        { id: 10, key: 'prospect:porchlight', channel: 'Email', sentDate: '2026-12-18', replyDue: '2026-12-23', template: null, body: 'Logged text', recipient: 'Porchlight Cafe', sendKind: 'log-as-sent', outcome: 'Awaiting reply', createdAt: NOW - 2000 },
        { id: 11, key: 'prospect:porchlight', channel: 'DM', sentDate: '2026-12-19', replyDue: '2026-12-24', template: null, body: 'Confirmed text', recipient: 'Porchlight Cafe', sendKind: 'actually-sent', outcome: 'Awaiting reply', createdAt: NOW - 1000 },
        { id: 12, key: 'prospect:porchlight', channel: 'DM', sentDate: TODAY, replyDue: '2026-12-23', template: null, body: 'They said yes!', recipient: 'Porchlight Cafe', sendKind: 'reply', outcome: 'Replied', createdAt: NOW },
      ],
    },
  };
  const { records } = buildMessageRecords(snap, res, false);
  const kinds = new Set(records.map((r) => r.statusKind));
  assert.deepEqual([...kinds].sort(), ['actually-sent', 'approved', 'draft', 'log-as-sent', 'reply']);
});

t('filters, sort (newest/oldest), and 10/page pagination preserve state', () => {
  const sends = Array.from({ length: 23 }, (_, i) => ({
    id: i + 1,
    key: 'prospect:porchlight',
    channel: i % 2 === 0 ? 'Email' : 'DM',
    sentDate: `2026-12-${String((i % 20) + 1).padStart(2, '0')}`,
    replyDue: '2026-12-28',
    template: null,
    body: `Message #${i + 1} ${i % 3 === 0 ? 'pricing' : 'followup'}`,
    recipient: i % 2 === 0 ? 'Porchlight Cafe' : 'Harbor Goods',
    sendKind: i % 5 === 0 ? 'reply' : 'log-as-sent',
    outcome: i % 5 === 0 ? 'Replied' : 'Awaiting reply',
    createdAt: NOW + i * 1000,
  }));
  const res = {
    now: NOW, snapshot: emptySnap, receivedAt: NOW, goal: { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true },
    ops: { snoozes: {}, reviewed: {}, notifRead: {}, runner: null, botTokens: null, syncRequestedAt: null, sends },
  };
  const { records } = buildMessageRecords(emptySnap, res, false);
  assert.equal(records.length, 23);

  const newest = sortMessages(records, 'newest');
  assert.equal(newest[0].send.id, 23);
  const oldest = sortMessages(records, 'oldest');
  assert.equal(oldest[0].send.id, 1);

  const p1 = paginateMessages(newest, 1, 10);
  assert.equal(p1.items.length, 10);
  assert.deepEqual([p1.page, p1.totalPages, p1.start, p1.end, p1.hasPrev, p1.hasNext], [1, 3, 1, 10, false, true]);
  assert.deepEqual(p1.pageNumbers, [1, 2, 3]);

  const p3 = paginateMessages(newest, 3, 10);
  assert.equal(p3.items.length, 3);
  assert.deepEqual([p3.page, p3.start, p3.end, p3.hasPrev, p3.hasNext], [3, 21, 23, true, false]);
  assert.equal(paginateMessages(newest, 99, 10).page, 3);

  const filtered = filterMessages(newest, { prospect: 'Harbor Goods', channel: 'DM', query: 'pricing', today: TODAY });
  assert.ok(filtered.length > 0 && filtered.every((r) => r.channel === 'DM' && r.recipient === 'Harbor Goods' && r.copy.includes('pricing')));

  const html = messages(emptySnap, {
    tab: 'messages', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null, now: NOW, res,
    msgPage: 2, msgSort: 'oldest', msgQuery: 'Message',
  });
  assert.match(html, /Showing 1–\d+ of \d+ threads?/); // 3.4.18: pagination counts threads
  assert.match(html, /aria-current="page">1</); // threads fit one page, page clamps
  assert.match(html, /value="oldest" selected/);
});


t('3.4.18 threads: same client groups into one thread, pagination counts threads', () => {
  const mk = (id, prospectKey, recipient, ts, channel='DM') => ({ id, source:'send', key: prospectKey ?? 'comm:x', prospectKey, recipient, title:'Follow-up', copy:'hi', channel, statusKind:'actually-sent', statusLabel:'Actually sent', tone:'ok', sentDate:'2026-12-21', timestamp: ts, outcome:'Awaiting reply', replyDue:null, followupReason:null, test:false, comm:null, send:null });
  const recs = [mk('a','prospect:ub','UB Hair Salon',300), mk('b','prospect:ub','UB Hair Salon',100), mk('c','prospect:ub','UB Hair Salon',200,'Email'), mk('d','prospect:lam',"Lam's Detailing",250), mk('e',null,'Walk-in Lead',400)];
  const threads = groupMessageThreads(recs);
  assert.equal(threads.length, 3);
  const ub = threads.find((x) => x.id === 'prospect:ub');
  assert.equal(ub.records.length, 3);
  assert.deepEqual(ub.records.map((r) => r.id), ['a','c','b']); // newest first in model
  assert.deepEqual(ub.channels.sort(), ['DM','Email']);
  assert.equal(threads[0].recipient, 'Walk-in Lead'); // latest activity first
  assert.equal(threadKeyOf(mk('z',null,'  Walk-in Lead ',1)), 'recipient:walk-in lead');
  const page = paginateMessages(threads, 1, 2);
  assert.deepEqual([page.items.length, page.total, page.totalPages], [2, 3, 2]);
});


t('3.4.19 inside-thread pagination and filters cap the scroll at 5', () => {
  const mk = (i) => ({ id:`r${i}`, source:'send', key:'prospect:ub', prospectKey:'prospect:ub', recipient:'UB Hair Salon', title:`Message ${i}`, copy:i % 2 ? 'pricing note' : 'hello', channel:i % 2 ? 'Email' : 'DM', statusKind:i % 3 ? 'actually-sent' : 'reply', statusLabel:'Sent', tone:'ok', sentDate:'2026-12-21', timestamp:i, outcome:'Awaiting reply', replyDue:null, followupReason:null, test:false, comm:null, send:null });
  const recs = Array.from({length:12}, (_,i)=>mk(i+1));
  const page2 = threadPage(recs, {page:2});
  assert.deepEqual([page2.items.length,page2.total,page2.totalPages,page2.start,page2.end],[5,12,3,6,10]);
  assert.equal(threadPage(recs,{query:'pricing'}).total,6);
  assert.equal(threadPage(recs,{channel:'DM',status:'reply'}).items.every(r=>r.channel==='DM'&&r.statusKind==='reply'),true);
  assert.equal(threadPage(recs,{sort:'newest'}).items[0].id,'r12');
});

t('3.4.19 Iggy queue groups due, calls, outgoing and coming up; Scorecards lead plain', () => {
  const snap = {...emptySnap, prospects:[{...emptySnap.prospects[0], nextStep:'Consultation call', nextStepDue:'2026-12-28'}],
    communications:[{id:'draft1',title:'Intro draft',who:'Porchlight Cafe',channel:'Email',status:'Draft prepared',updated:TODAY,by:'Iggy',test:false,source:'brief',hasBody:false}]};
  const st = {tab:'today',query:'',prospectStatus:'',commStatus:'',showTest:false,week:null,now:NOW,
    due:[{key:'prospect:porchlight',who:'Porchlight Cafe',title:'Follow-up',sentDay:'2026-12-17',dueDay:TODAY,daysOverdue:0,reason:'auto',test:false}],
    res:{now:NOW,snapshot:snap,receivedAt:NOW,goal:{amount:5000,date:'2027-06-30',updatedAt:null,isDefault:true},ops:{snoozes:{},reviewed:{},notifRead:{},runner:null,botTokens:null,syncRequestedAt:null,sends:[{id:9,key:'prospect:porchlight',channel:'Email',sentDate:TODAY,replyDue:'2026-12-28',template:'follow-up',body:'hi',recipient:'Porchlight Cafe',sendKind:'actually-sent',outcome:'Awaiting reply',createdAt:NOW}]},activity:[]}};
  const q = iggyQueueHtml(snap, st, NOW);
  for (const label of ["Iggy's queue",'Due now','Consultations and calls','Messages to go out','Coming up','Iggy owns follow-ups']) assert.match(q, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  const sc = scorecards(snap, {...st,tab:'scorecards'});
  assert.ok(sc.indexOf('How we') < sc.indexOf('The four numbers that matter'));
  assert.ok(sc.indexOf('The four numbers that matter') < sc.indexOf('Details, only if you want them'));
  assert.match(sc,/class="score-fold"/);
  assert.doesNotMatch(sc,/Insights &amp; strategy/);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
