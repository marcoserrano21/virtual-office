// 2.1 unit tests: one-tap logging. The tap parser, the ET calendar helpers, the five merge
// rules, the funnel, hours and revenue math, follow-up due dates, the bots' payload, and the
// HTML builders (Log button, Follow-up due, the drawer's log). Plain node with type stripping.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseTapInput, parseFollowupInput, applyTaps, itemLog, fileRank, followupsPayload, etDay, weekOf, addDays, addBusinessDays, businessDaysBetween,
  FOLLOWUP_DEFAULT, FOLLOWUP_OWNER, TAPS_FOR, paidEarliest, yearBefore, UNDO_TOAST_MS, SNOOZE_DAYS, HOURS_WEEKS_BACK,
} from '../src/dashboard-taps.ts';
import { parseIngest } from '../src/dashboard-model.ts';
import { orphanTitle, tidyId } from '../src/dashboard/taps-view.ts';
import { canReadFollowups, ownerBotIdOf } from '../worker/bot-tokens.ts';
import { TEAM } from '../src/team.ts';
import { followupSection, logButton, statusBadge, drawerLog, logSheet, tapsOffered, hoursHint, orphansSection, tapList } from '../src/dashboard/taps-view.ts';
import { overview, prospects, communications, projects, funnel, kpis, analytics, scorecards } from '../src/dashboard/view.ts';
import { revenueChart } from '../src/dashboard/charts.ts';

let n = 0, fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
// Tue Nov 24 2026, 6:00 PM ET (11 PM UTC)
const NOW = Date.UTC(2026, 10, 24, 23, 0);
const DAY = 86_400_000;
const at = (d, h = 15) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00Z`); // 10 or 11 AM ET
let nextId = 1;
const tap = (key, kind, when, value = null, undoneAt = null) => ({ id: nextId++, key, kind, value, at: when, undoneAt });
const snap = (o = {}) => parseIngest({ version: 2, generatedAt: 1, example: false, scorecards: [], prospects: [], communications: [], projects: [], shelf: [], bodies: [], ...o }).value.snapshot;
const card = (week, o = {}) => ({ week, funnel: { prospects: { week: 1, total: 4 }, qualified: { week: 0, total: 1 }, approved: { week: 0, total: 1 }, sent: { week: 1, total: 3 }, discovery: { week: null, total: null }, proposals: { week: 0, total: 1 }, clients: { week: 0, total: 0 }, delivered: { week: 0, total: 0 }, revenue: { week: null, total: null } }, hours: { used: null, planned: 24, max: 30 }, ...o });
const st = { tab: 'overview', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null };

// ---------- calendar ----------
t('ET day and Monday weeks (DST-safe, evening UTC is still the ET day)', () => {
  assert.equal(etDay(NOW), '2026-11-24');
  assert.equal(etDay(Date.UTC(2026, 10, 25, 4, 30)), '2026-11-24', '11:30 PM ET is still the 24th');
  assert.equal(weekOf('2026-11-24'), '2026-11-23');
  assert.equal(weekOf('2026-11-29'), '2026-11-23', 'Sunday belongs to the week that started Monday');
  assert.equal(weekOf('2026-11-30'), '2026-11-30');
  assert.equal(addDays('2026-11-30', -7), '2026-11-23');
});
t('business days skip weekends', () => {
  assert.equal(addBusinessDays('2026-11-20', 5), '2026-11-27', 'Fri + 5 business days is next Fri');
  assert.equal(addBusinessDays('2026-11-24', 5), '2026-12-01');
  assert.equal(businessDaysBetween('2026-11-20', '2026-11-24'), 2);
  assert.equal(businessDaysBetween('2026-11-24', '2026-11-24'), 0);
});

// ---------- the tap parser ----------
t('tap parser: keys, kinds and which taps a row takes', () => {
  assert.ok(parseTapInput({ key: 'comm:a', kind: 'sent' }, NOW).ok);
  assert.ok(parseTapInput({ key: 'prospect:a-b', kind: 'replied' }, NOW).ok);
  assert.ok(parseTapInput({ key: 'project:a', kind: 'paid', amount: 500 }, NOW).ok);
  for (const bad of [{ key: 'file:a', kind: 'sent' }, { key: 'scorecard:2026-11-23', kind: 'sent' }, { key: 'comm:A', kind: 'sent' }, { key: 'comm:a', kind: 'delete' }, { key: 'comm:a', kind: 'paid', amount: 5 }, { key: 'prospect:a', kind: 'hours', hours: 1 }, [], null, 'x'])
    assert.equal(parseTapInput(bad, NOW).ok, false, JSON.stringify(bad));
  assert.deepEqual(TAPS_FOR.comm, ['sent', 'replied', 'followup', 'done', 'snooze']);
});
t('tap parser: Hours in quarter hours, 0.25 to 80, this week or up to 8 weeks back, Monday weeks only', () => {
  const ok = parseTapInput({ key: 'project:a', kind: 'hours', hours: '2.75' }, NOW);
  assert.ok(ok.ok, ok.error);
  assert.deepEqual(ok.value.value, { hours: 2.75, week: '2026-11-23' }, 'defaults to this week');
  assert.ok(parseTapInput({ key: 'project:a', kind: 'hours', hours: 80, week: addDays('2026-11-23', -7 * HOURS_WEEKS_BACK) }, NOW).ok, '8 weeks back is fine');
  for (const [h, w] of [[0, undefined], [0.1, undefined], [80.25, undefined], [-1, undefined], ['abc', undefined], [1, '2026-11-24'], [1, '2026-11-30'], [1, addDays('2026-11-23', -7 * (HOURS_WEEKS_BACK + 1))], [1, '2026-02-30']])
    assert.equal(parseTapInput({ key: 'project:a', kind: 'hours', hours: h, week: w }, NOW).ok, false, `${h} ${w}`);
});
t('tap parser: Paid in whole dollars, 1 to 1,000,000, a real day, not in the future', () => {
  const ok = parseTapInput({ key: 'project:a', kind: 'paid', amount: '$1,200' }, NOW);
  assert.deepEqual(ok.value.value, { amount: 1200, date: '2026-11-24' }, 'defaults to today ET');
  assert.ok(parseTapInput({ key: 'project:a', kind: 'paid', amount: 1, date: '2026-01-02' }, NOW).ok);
  for (const [a, d] of [[0, undefined], [1.5, undefined], [1_000_001, undefined], ['ten', undefined], [5, '2026-11-25'], [5, '2026-13-01']])
    assert.equal(parseTapInput({ key: 'project:a', kind: 'paid', amount: a, date: d }, NOW).ok, false, `${a} ${d}`);
});
t('tap parser: Snooze ignores input and ends 3 days out; the rest carry no value', () => {
  assert.deepEqual(parseTapInput({ key: 'comm:a', kind: 'snooze', until: '2099-01-01' }, NOW).value.value, { until: addDays('2026-11-24', SNOOZE_DAYS) });
  assert.equal(parseTapInput({ key: 'comm:a', kind: 'sent', amount: 5 }, NOW).value.value, null);
});
t('follow-up rule parser: whole days 1 to 30', () => {
  assert.deepEqual(parseFollowupInput({ days: '7' }).value, { days: 7 });
  for (const d of [0, 31, 2.5, 'x', null]) assert.equal(parseFollowupInput({ days: d }).ok, false, String(d));
  assert.equal(FOLLOWUP_DEFAULT.days, 5, 'open question 1: 5 business days');
  assert.equal(UNDO_TOAST_MS, 10_000, 'open question 8: 10 seconds');
  assert.equal(FOLLOWUP_OWNER.name, 'Yor', 'open question 3 (corrected): Yor keeps follow-ups');
});

// ---------- merge rules ----------
const comms = [
  { id: 'draft', title: 'Intro', who: 'Example Co', status: 'Draft prepared', updated: '2026-11-20' },
  { id: 'fu-file', title: 'Nudge', who: 'Sample Co', status: 'Follow-up required', updated: '2026-11-24' },
  { id: 'old', title: 'Old', who: 'Old Co', status: 'Approved', updated: '2026-11-01' },
];
t('rule 1: no tap, the file status stands and nothing is marked logged', () => {
  const a = applyTaps(snap({ communications: comms }), [], NOW);
  assert.equal(a.snapshot.communications[0].status, 'Draft prepared');
  assert.equal(a.snapshot.communications[0].logged, null);
});
t('rule 2: a tap newer than the file row wins (Sent turns a draft into Sent)', () => {
  const a = applyTaps(snap({ communications: comms }), [tap('comm:draft', 'sent', at('2026-11-23'))], NOW);
  assert.equal(a.snapshot.communications[0].status, 'Sent');
  assert.equal(a.snapshot.communications[0].logged, 'sent');
});
t('rule 3: the file wins when it is newer AND further along; the log still shows the tap', () => {
  const s = snap({ communications: comms });
  const a = applyTaps(s, [tap('comm:fu-file', 'sent', at('2026-11-20'))], NOW);
  assert.equal(a.snapshot.communications[1].status, 'Follow-up required');
  assert.equal(a.snapshot.communications[1].logged, null);
  const log = a.logs.get('comm:fu-file');
  assert.equal(log.fileWins, true);
  assert.equal(log.tapped.state, 'sent');
  const html = drawerLog('comm:fu-file', 'Follow-up required', log, [], 'Sample Co');
  assert.match(html, /the file wins/);
  // a newer tap wins again, and so does a tap that is further along than the file
  assert.equal(applyTaps(s, [tap('comm:fu-file', 'sent', at('2026-11-24', 20))], NOW).snapshot.communications[1].logged, 'sent', 'same day: the tap wins');
  assert.equal(applyTaps(s, [tap('comm:fu-file', 'replied', at('2026-11-20'))], NOW).snapshot.communications[1].logged, 'replied', 'older but further along: the tap wins');
});
t('rule 3 ranks: comm, prospect and project file statuses map onto Sent < Follow-up < Replied', () => {
  assert.deepEqual(['Draft prepared', 'Sent', 'Follow-up required'].map((x) => fileRank('comm', x)), [0, 1, 2]);
  assert.deepEqual(['Recommended', 'Contacted'].map((x) => fileRank('prospect', x)), [0, 1]);
  assert.deepEqual(['Proposal', 'Proposal sent', 'Active'].map((x) => fileRank('project', x)), [0, 1, 3]);
});
t('rule 4: Hours and Paid only add up, whatever the file says', () => {
  const s = snap({ projects: [{ id: 'site', title: 'Site', client: 'Example Co', stage: 'Delivered', updated: '2026-11-24' }] });
  const a = applyTaps(s, [tap('project:site', 'paid', at('2026-11-23'), { amount: 400, date: '2026-11-23' }), tap('project:site', 'paid', at('2026-11-24'), { amount: 600, date: '2026-11-24' }), tap('project:site', 'hours', at('2026-11-24'), { hours: 3.5, week: '2026-11-23' })], NOW);
  assert.equal(a.paidTotal, 1000);
  assert.equal(a.logs.get('project:site').hours[0].hours, 3.5);
  assert.equal(a.snapshot.projects[0].stage, 'Delivered');
});
t('rule 5: taps on items missing from the sync are kept as orphans and listed', () => {
  const a = applyTaps(snap({ communications: comms }), [tap('comm:gone', 'sent', at('2026-11-23'))], NOW);
  assert.equal(a.orphans.length, 1);
  assert.equal(a.orphans[0].key, 'comm:gone');
  assert.match(orphansSection(a.orphans, [tap('comm:gone', 'sent', at('2026-11-23'))]), /Logged, not in files/);
});
t('undo: an undone tap is ignored by the merge, the funnel and the reminders', () => {
  const a = applyTaps(snap({ communications: comms }), [tap('comm:draft', 'sent', at('2026-11-23'), null, at('2026-11-23', 16))], NOW);
  assert.equal(a.snapshot.communications[0].status, 'Draft prepared');
  assert.equal(a.due.length, 0);
});
t('a sync never sees taps: applyTaps does not change the snapshot it was given', () => {
  const s = snap({ communications: comms, scorecards: [card('2026-11-16')] });
  const before = JSON.stringify(s);
  applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-23')), tap('comm:draft', 'replied', at('2026-11-24'))], NOW);
  assert.equal(JSON.stringify(s), before);
});

// ---------- funnel, hours, revenue ----------
t('funnel: Sent counts once per item per week toward Outreach sent; Replied toward Discovery', () => {
  const s = snap({ communications: comms, scorecards: [card('2026-11-16')] });
  const a = applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-23')), tap('comm:draft', 'sent', at('2026-11-24')), tap('comm:old', 'sent', at('2026-11-24')), tap('comm:draft', 'replied', at('2026-11-24'))], NOW);
  const wk = a.snapshot.scorecards[0];
  assert.equal(wk.week, '2026-11-23');
  assert.equal(wk.synthetic, true, 'no file yet for this week');
  assert.deepEqual([wk.funnel.sent.week, wk.funnel.sent.total, wk.funnel.sent.tapped], [2, 5, true], 'files had 3 before, plus 2 tapped');
  assert.deepEqual([wk.funnel.discovery.week, wk.funnel.discovery.total, wk.funnel.discovery.partial], [1, 1, true], 'earlier unknown, so the total is the taps only and says so');
  assert.equal(wk.funnel.prospects.total, 4, 'untapped stages carry the last known running total');
  assert.equal(wk.funnel.prospects.week, null, 'and the week stays unknown');
  assert.equal(a.snapshot.scorecards[1].funnel.sent.total, 3, 'last week is untouched');
});
t('funnel: Sent on a proposal counts toward Proposals, not Outreach sent', () => {
  const s = snap({ projects: [{ id: 'prop', title: 'Prop', client: 'Example Co', stage: 'Proposal' }], scorecards: [card('2026-11-23')] });
  const a = applyTaps(s, [tap('project:prop', 'sent', at('2026-11-24'))], NOW);
  assert.equal(a.snapshot.scorecards[0].funnel.proposals.week, 1);
  assert.equal(a.snapshot.scorecards[0].funnel.sent.week, 1, 'the file value stands for outreach');
  assert.equal(a.snapshot.projects[0].stage, 'Proposal sent');
});
t('revenue: never both for one week; files up to the first logged week, then only Paid taps', () => {
  const cards = [card('2026-11-23', { funnel: { ...card('x').funnel, revenue: { week: 900, total: 2900 } } }), card('2026-11-16', { funnel: { ...card('x').funnel, revenue: { week: 500, total: 2000 } } })];
  const s = snap({ scorecards: cards, projects: [{ id: 'p', title: 'P', client: 'Example Co', stage: 'Active' }] });
  const a = applyTaps(s, [tap('project:p', 'paid', at('2026-11-24'), { amount: 750, date: '2026-11-24' })], NOW);
  const wk = a.snapshot.scorecards[0];
  assert.deepEqual([wk.funnel.revenue.week, wk.funnel.revenue.total], [750, 2750], 'the 900 in the file for this week is not added on top');
  assert.equal(a.snapshot.scorecards[1].funnel.revenue.total, 2000);
  assert.match(revenueChart(2750, { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true }, wk.week, true, true), /including what you logged as Paid/);
  assert.match(revenueChart(2750, { amount: 5000, date: '2027-06-30', updatedAt: null, isDefault: true }, wk.week, true, true), /not a forecast/);
});
t('revenue: a later week with no taps counts its file week value; a tapped week counts only the taps', () => {
  const rev = (w, tot) => ({ ...card('x').funnel, revenue: { week: w, total: tot } });
  const s = snap({ scorecards: [card('2026-11-23', { funnel: rev(900, 3000) }), card('2026-11-16', { funnel: rev(500, 2100) }), card('2026-11-09', { funnel: rev(100, 1600) })], projects: [{ id: 'p', title: 'P', client: 'Example Co', stage: 'Active' }] });
  const a = applyTaps(s, [tap('project:p', 'paid', at('2026-11-17'), { amount: 400, date: '2026-11-17' })], NOW);
  const [now, last] = a.snapshot.scorecards;
  assert.deepEqual([last.funnel.revenue.week, last.funnel.revenue.total], [400, 2000]);
  assert.deepEqual([now.funnel.revenue.week, now.funnel.revenue.total, now.funnel.revenue.tapped], [900, 2900, true], 'no taps this week: the file week counts, once');
});
t('revenue: with an unknown files total, the taps show instead of Unknown, labelled', () => {
  const s = snap({ scorecards: [card('2026-11-16'), card('2026-11-23')], projects: [{ id: 'p', title: 'P', client: 'Example Co', stage: 'Active' }] });
  const a = applyTaps(s, [tap('project:p', 'paid', at('2026-11-24'), { amount: 300, date: '2026-11-24' })], NOW);
  const v = a.snapshot.scorecards[0].funnel.revenue;
  assert.deepEqual([v.total, v.partial], [300, true]);
  assert.match(funnel(a.snapshot.scorecards[0]), /Logged by you\. Earlier weeks unknown\./);
  assert.match(kpis(a.snapshot, { ...st }), /\$300/);
});
t('clients: only the first Paid per client counts toward Clients acquired', () => {
  const s = snap({ scorecards: [card('2026-11-16'), card('2026-11-23')], projects: [{ id: 'a', title: 'A', client: 'Example Co', stage: 'Active' }, { id: 'b', title: 'B', client: 'example co', stage: 'Active' }, { id: 'c', title: 'C', client: 'Sample Co', stage: 'Active' }] });
  const a = applyTaps(s, [
    tap('project:a', 'paid', at('2026-11-17'), { amount: 100, date: '2026-11-17' }),
    tap('project:b', 'paid', at('2026-11-24'), { amount: 100, date: '2026-11-24' }),
    tap('project:c', 'paid', at('2026-11-24'), { amount: 100, date: '2026-11-24' }),
  ], NOW);
  assert.equal(a.snapshot.scorecards[1].funnel.clients.week, 1, 'Example Co, first paid last week');
  assert.equal(a.snapshot.scorecards[0].funnel.clients.week, 1, 'Sample Co this week; Example Co again does not count');
  assert.equal(a.snapshot.scorecards[0].funnel.clients.total, 2);
});
t('hours: the week sums every project\'s Hours taps and says it was logged', () => {
  const s = snap({ scorecards: [card('2026-11-23', { hours: { used: 4, planned: 24, max: 30 } })], projects: [{ id: 'a', title: 'A', stage: 'Active' }, { id: 'b', title: 'B', stage: 'Active' }] });
  const a = applyTaps(s, [tap('project:a', 'hours', at('2026-11-24'), { hours: 2.5, week: '2026-11-23' }), tap('project:b', 'hours', at('2026-11-24'), { hours: 3, week: '2026-11-23' }), tap('project:b', 'hours', at('2026-11-24'), { hours: 6, week: '2026-11-16' })], NOW);
  assert.equal(a.snapshot.scorecards[0].hours.used, 5.5, 'the file said 4; taps replace it for the week');
  assert.equal(a.snapshot.scorecards[0].hoursTapped, true);
  assert.equal(a.snapshot.scorecards[1].week, '2026-11-16');
  assert.equal(a.snapshot.scorecards[1].hours.used, 6, 'a back-dated week gets its own row');
  assert.match(kpis(a.snapshot, { ...st }), /logged by you/);
  assert.match(hoursHint(20, 6), /26 h of 24 planned, 30 max\. Over the 24 planned/);
  assert.match(hoursHint(28, 3), /Over the 30 hour max/);
});

// ---------- follow-ups ----------
const fuSnap = () => snap({ communications: comms, prospects: [{ id: 'pr', name: 'Prospect Co', status: 'Recommended', found: '2026-11-01' }] });
t('follow-up due: Sent with no Replied after 5 business days', () => {
  const s = fuSnap();
  assert.equal(applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-18'))], NOW).due.length, 0, '4 business days: not yet');
  const a = applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-17'))], NOW);
  assert.equal(a.due.length, 1);
  assert.deepEqual([a.due[0].reason, a.due[0].sentDay, a.due[0].dueDay, a.due[0].daysOverdue], ['no_reply', '2026-11-17', '2026-11-24', 0]);
  assert.equal(applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-10'))], NOW).due[0].daysOverdue, 5);
});
t('follow-up due: the rule is editable (2 days makes it due sooner, 10 later)', () => {
  const s = fuSnap(), taps = [tap('comm:draft', 'sent', at('2026-11-20'))];
  assert.equal(applyTaps(s, taps, NOW, { days: 2, updatedAt: 1, isDefault: false }).due.length, 1);
  assert.equal(applyTaps(s, taps, NOW, { days: 10, updatedAt: 1, isDefault: false }).due.length, 0);
});
t('follow-up due: Replied clears it (open question 2), Done clears it, a new Sent restarts the clock', () => {
  const s = fuSnap();
  assert.equal(applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-10')), tap('comm:draft', 'replied', at('2026-11-12'))], NOW).due.length, 0);
  assert.equal(applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-10')), tap('comm:draft', 'done', at('2026-11-24'))], NOW).due.length, 0);
  const again = applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-10')), tap('comm:draft', 'done', at('2026-11-12')), tap('comm:draft', 'sent', at('2026-11-16'))], NOW);
  assert.equal(again.due.length, 1);
  assert.equal(again.due[0].sentDay, '2026-11-16');
});
t('follow-up due: Snooze hides it for 3 days, then it comes back', () => {
  const s = fuSnap();
  const taps = [tap('comm:draft', 'sent', at('2026-11-10')), tap('comm:draft', 'snooze', at('2026-11-24'), { until: '2026-11-27' })];
  assert.equal(applyTaps(s, taps, NOW).due.length, 0);
  assert.equal(applyTaps(s, taps, NOW + 3 * DAY).due.length, 1);
});
t('follow-up due: Follow-up needed shows at once; a file that moved on wins', () => {
  const s = fuSnap();
  const a = applyTaps(s, [tap('prospect:pr', 'followup', at('2026-11-24'))], NOW);
  assert.equal(a.due.length, 1);
  assert.equal(a.due[0].reason, 'marked');
  assert.equal(a.due[0].who, 'Prospect Co');
  assert.equal(applyTaps(s, [tap('comm:fu-file', 'sent', at('2026-11-10'))], NOW).due.length, 0, 'file newer and further along');
});
t('GET /api/followups payload: no text bodies, no test rows, owner Yor, drafts only', () => {
  const s = snap({ communications: [...comms, { id: 'tst', title: 'T', who: 'Test Co', status: 'Draft prepared', test: true }] });
  const a = applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-10')), tap('comm:tst', 'sent', at('2026-11-10'))], NOW);
  const p = followupsPayload(a.due, FOLLOWUP_DEFAULT, NOW);
  assert.equal(p.due.length, 1, 'test rows left out');
  assert.deepEqual(Object.keys(p.due[0]).sort(), ['dayOverdue'.replace('day', 'days'), 'dueDay', 'key', 'kind', 'reason', 'sentDay', 'title', 'who'].sort());
  assert.deepEqual(p.owner, { key: 'yor', name: 'Yor' });
  assert.match(p.note, /Never send anything to a client/);
  assert.deepEqual(p.rule, { businessDays: 5, isDefault: true });
});

// ---------- Levi's fixes ----------
const html = (s) => s.replace(/\s+/g, ' ');
t('client tap ids: optional, 16 to 64 safe characters, carried through', () => {
  assert.equal(parseTapInput({ key: 'comm:a', kind: 'sent' }, NOW).value.clientId, null);
  assert.equal(parseTapInput({ key: 'comm:a', kind: 'sent', clientId: 'abcDEF0123456789_-' }, NOW).value.clientId, 'abcDEF0123456789_-');
  for (const bad of ['short', 'x'.repeat(65), 'has spaces in it ok', 12, null]) assert.equal(parseTapInput({ key: 'comm:a', kind: 'sent', clientId: bad }, NOW).ok, false, String(bad));
});
t('Paid dates: today back to 12 months, nothing older, nothing later', () => {
  const p = (date) => parseTapInput({ key: 'project:x', kind: 'paid', amount: 5, date }, NOW);
  assert.equal(paidEarliest('2026-11-24'), '2025-11-24');
  assert.equal(p('2026-11-24').ok, true);
  assert.equal(p('2025-11-24').ok, true, 'the same day a year earlier is in');
  assert.match(p('2025-11-23').error, /12 months/);
  assert.equal(p('2026-11-25').ok, false);
  assert.match(html(logSheet('project:x', 'X', ['hours', 'paid'], NOW, () => 0)), /min="2025-11-24"/, 'the date field says so too');
});
t('Paid window across a leap year: a calendar year back in ET, Feb 29 goes to Feb 28', () => {
  assert.equal(yearBefore('2028-02-29'), '2027-02-28');
  assert.equal(yearBefore('2029-02-28'), '2028-02-28');
  assert.equal(yearBefore('2028-03-01'), '2027-03-01');
  assert.equal(yearBefore('2025-03-01'), '2024-03-01', 'same day a year earlier');
  assert.equal(yearBefore('2024-12-31'), '2023-12-31');
  // 365 days before 2025-02-28 is 2024-02-29; a calendar year is 2024-02-28
  assert.equal(addDays('2025-02-28', -365), '2024-02-29');
  assert.equal(yearBefore('2025-02-28'), '2024-02-28');
  // the server check, on Feb 29 2028 at 6 PM ET and on Feb 28 2025
  const leapNow = Date.UTC(2028, 1, 29, 23, 0), plainNow = Date.UTC(2025, 1, 28, 23, 0);
  const paid = (date, now) => parseTapInput({ key: 'project:x', kind: 'paid', amount: 5, date }, now);
  assert.equal(paid('2027-02-28', leapNow).ok, true);
  assert.equal(paid('2027-02-27', leapNow).ok, false);
  assert.equal(paid('2024-02-28', plainNow).ok, true);
  assert.equal(paid('2024-02-27', plainNow).ok, false);
  assert.match(html(logSheet('project:x', 'X', ['paid'], leapNow, () => 0)), /min="2027-02-28"/, 'the page uses the same day');
});
t('orphans are named "Project: <title>" from the stored title, else a tidied id', () => {
  const taps = [tap('project:sample-portfolio-refresh', 'hours', at('2026-11-24'), { hours: 1, week: '2026-11-23' }), { ...tap('project:sample-portfolio-refresh', 'paid', at('2026-11-24'), { amount: 5, date: '2026-11-24' }), title: 'Portfolio refresh' }];
  assert.equal(orphanTitle('project:sample-portfolio-refresh', taps), 'Project: Portfolio refresh');
  assert.equal(orphanTitle('comm:old-bakery-note', []), 'Message: Old bakery note');
  assert.equal(tidyId('a_b--c'), 'A b c');
  assert.match(html(orphansSection([{ key: 'project:sample-portfolio-refresh' }], taps)), /<h3>Project: Portfolio refresh<\/h3>/);
  assert.match(html(orphansSection([{ key: 'prospect:x' }], [{ ...taps[0], key: 'prospect:x', title: '<b>' }])), /Prospect: &lt;b&gt;/, 'escaped');
});
t('/api/followups readers: the shared token and Yor only', () => {
  const yor = TEAM.find((m) => m.key === FOLLOWUP_OWNER.key).botId;
  assert.equal(canReadFollowups({ kind: 'shared' }, yor), 'ok');
  assert.equal(canReadFollowups({ kind: 'bot', botId: yor }, yor), 'ok');
  assert.equal(canReadFollowups({ kind: 'bot', botId: TEAM.find((m) => m.key === 'kurapika').botId }, yor), 'forbidden');
  assert.equal(canReadFollowups(null, yor), 'unauthorized');
});
t('/api/followups with no owner in the roster: the lookup never throws, only the shared token reads', () => {
  assert.equal(ownerBotIdOf(TEAM, 'yor'), TEAM.find((m) => m.key === 'yor').botId);
  assert.equal(ownerBotIdOf(TEAM.filter((m) => m.key !== 'yor'), 'yor'), null, 'Yor removed');
  assert.equal(ownerBotIdOf(TEAM.map((m) => (m.key === 'yor' ? { ...m, key: 'yor-forger' } : m)), 'yor'), null, 'Yor renamed');
  assert.equal(ownerBotIdOf([], 'yor'), null);
  assert.equal(canReadFollowups({ kind: 'shared' }, null), 'ok');
  assert.equal(canReadFollowups({ kind: 'bot', botId: TEAM.find((m) => m.key === 'yor').botId }, null), 'forbidden');
  assert.equal(canReadFollowups(null, null), 'unauthorized');
});
t('the Worker resolves the owner with the safe lookup (no non-null assertion at load)', () => {
  const src = readFileSync(new URL('../worker/index.ts', import.meta.url), 'utf8');
  assert.match(src, /FOLLOWUP_OWNER_BOT_ID = ownerBotIdOf\(TEAM, FOLLOWUP_OWNER\.key\)/);
  assert.doesNotMatch(src, /TEAM\.find\([^)]*\)!/);
});

// ---------- HTML ----------
t('Frieren fixes: Analytics says taps count, history marks logged weeks, one follow-up term', () => {
  const s = fuSnap();
  const a = applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-24'))], NOW);
  assert.match(html(analytics(a.snapshot, { ...st, tab: 'analytics' })), /Charts use synced facts plus what you log here/);
  const sc = html(scorecards(a.snapshot, { ...st, tab: 'scorecards' }));
  assert.match(sc.slice(sc.indexOf('hist-h')), /tap-mark">Logged by you</, 'the history marks the tapped week');
  const ov = html(overview(applyTaps(s, [tap('comm:draft', 'followup', at('2026-11-24'))], NOW).snapshot, { ...st, tab: 'overview' }));
  assert.doesNotMatch(ov, /Follow-up required/, 'the page never says Follow-up required');
});
t('rows carry a 44 px Log button named for the item, and a logged badge when a tap wins', () => {
  const s = fuSnap();
  const a = applyTaps(s, [tap('comm:draft', 'replied', at('2026-11-24'))], NOW);
  const c = html(communications(a.snapshot, { ...st, tab: 'communications' }));
  assert.match(c, /data-log="comm:draft"/);
  assert.match(c, /class="btn btn-sm log-btn"/);
  assert.match(c, /Log<span class="sr-only"> for Example Co<\/span>/);
  // one chip per row, the winner, then a visible "logged by you" and what the file says
  const row = c.slice(c.indexOf('data-item="comm:draft"'));
  const cell = row.slice(row.indexOf('data-label="Status"'), row.indexOf('data-label="Updated"'));
  assert.equal((cell.match(/class="badge /g) || []).length, 1, 'one status chip in the status cell');
  assert.match(cell, />Replied<\/span><span class="tap-mark">logged by you<\/span><span class="file-was">File: Draft prepared\.<\/span>/);
  assert.doesNotMatch(c, /sr-only">, logged by you/);
  assert.match(html(prospects(a.snapshot, { ...st, tab: 'prospects' })), /data-log="prospect:pr"/);
  assert.doesNotMatch(statusBadge('Sent', 'info', null), /logged/);
  assert.doesNotMatch(statusBadge('Sent', 'info', 'sent', 'Sent'), /file-was/, 'no file line when they agree');
  assert.match(statusBadge('Follow-up required', 'alert', null), />Follow-up needed</, 'one term: Follow-up needed');
  assert.match(logButton('comm:<x>', '<b>'), /&lt;b&gt;/, 'escaped');
});
t('the Log sheet offers the scope\'s taps: messages and prospects Sent, Replied, Follow-up; proposals add Paid; projects Hours and Paid', () => {
  const s = snap({ projects: [{ id: 'prop', title: 'Prop', stage: 'Proposal sent' }, { id: 'live', title: 'Live', stage: 'Active' }] });
  assert.deepEqual(tapsOffered('comm:x', s), ['sent', 'replied', 'followup']);
  assert.deepEqual(tapsOffered('project:prop', s), ['sent', 'replied', 'paid']);
  assert.deepEqual(tapsOffered('project:live', s), ['hours', 'paid']);
  const sheet = html(logSheet('project:live', 'Live', ['hours', 'paid'], NOW, () => 0));
  assert.match(sheet, /data-form="hours"/);
  assert.match(sheet, /data-form="paid"/);
  assert.match(sheet, /This week \(Nov 23, 2026\)/);
  assert.equal((sheet.match(/<option /g) || []).length, HOURS_WEEKS_BACK + 1);
  assert.match(sheet, /max="2026-11-24"/, 'no future Paid dates');
  assert.match(sheet, /Nothing is sent to anyone/);
});
t('overview: Follow-up due sits right after Needs you, with Replied, Snooze 3 days and Done', () => {
  const s = fuSnap();
  const a = applyTaps(s, [tap('comm:draft', 'sent', at('2026-11-10'))], NOW);
  const o = html(overview(a.snapshot, { ...st, due: a.due, followup: FOLLOWUP_DEFAULT, orphans: a.orphans, taps: [], now: NOW }));
  const ids = [...o.matchAll(/<h2 id="([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.slice(0, 2), ['needs-h', 'fu-h']);
  for (const k of ['replied', 'snooze', 'done']) assert.match(o, new RegExp(`data-tap="${k}" data-key="comm:draft"`));
  assert.match(o, /5 business days/);
  assert.match(o, /data-frule-edit/);
  assert.match(o, /Yor drafts the follow-up for you to approve/);
  assert.match(html(followupSection([], FOLLOWUP_DEFAULT, false, NOW)), /No follow-ups due/);
});
t('the drawer log lists taps newest first with Undo, and shows undone ones struck through', () => {
  const taps = [tap('comm:draft', 'sent', at('2026-11-20')), tap('comm:draft', 'replied', at('2026-11-23'), null, at('2026-11-23', 16))];
  const l = html(tapList(taps, 'comm:draft'));
  assert.ok(l.indexOf('Replied') < l.indexOf('Sent'), 'newest first');
  assert.match(l, /data-undo="\d+"/);
  assert.match(l, /tap-row undone/);
  assert.equal((l.match(/data-undo=/g) || []).length, 1, 'no Undo on an undone tap');
  assert.equal(drawerLog('file:x', null, undefined, [], 'x'), '', 'files take no taps');
});
t('analytics still has five charts and the revenue chart reads the taps', () => {
  const s = snap({ scorecards: [card('2026-11-23')], projects: [{ id: 'p', title: 'P', stage: 'Active' }] });
  const a = applyTaps(s, [tap('project:p', 'paid', at('2026-11-24'), { amount: 250, date: '2026-11-24' })], NOW);
  const h = analytics(a.snapshot, { ...st, tab: 'analytics' });
  assert.equal((h.match(/<figure class="chart/g) || []).length, 5);
  assert.match(h, /\$250/);
});
t('projects table has a Log column with a hidden header', () => {
  const s = snap({ projects: [{ id: 'p', title: 'P', stage: 'Active' }] });
  const h = html(projects(s, { ...st, tab: 'projects' }));
  assert.match(h, /<th scope="col" class="act-col"><span class="sr-only">Log<\/span><\/th>/);
  assert.match(h, /data-log="project:p"/);
});
t('the example fixture still parses and merges with no taps unchanged', () => {
  const ex = parseIngest(JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'))).value.snapshot;
  const a = applyTaps(ex, [], NOW);
  assert.equal(JSON.stringify(a.snapshot.scorecards), JSON.stringify(ex.scorecards));
  assert.deepEqual(a.snapshot.communications.map((c) => c.status), ex.communications.map((c) => c.status));
  void itemLog;
});

console.log(`\ntaps: ${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
