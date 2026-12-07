#!/usr/bin/env node
// 1.8.0 dashboard unit tests: the snapshot validator (src/dashboard-model.ts), the brief
// parsers (scripts/lib/dashboard-parse.mjs) on the FICTIONAL fixtures in
// scripts/fixtures/dashboard-briefs, and the page's HTML builders (src/dashboard/view.ts).
//   npm run test:dashboard
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseSnapshot, cleanText, summarize, DASHBOARD_MAX_ROWS } from '../src/dashboard-model.ts';
import { classifyStatus, latestStatus, parseProspectLog, parseScorecard, buildSnapshot, slug, tidyArea } from './lib/dashboard-parse.mjs';
import { snapshotFrom } from './sync-dashboard.mjs';
import { COMM_STATUSES } from '../src/dashboard-model.ts';
import { esc, badge, COMM_TONE, overview, prospects, communications, projects, scorecards, tabBody, exampleBanner, noData, freshness, fmtTime } from '../src/dashboard/view.ts';

let n = 0, fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const example = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));
const fixtureDir = fileURLToPath(new URL('./fixtures/dashboard-briefs', import.meta.url));
const base = () => ({ version: 1, generatedAt: 1, example: false, scorecards: [], prospects: [], communications: [], projects: [] });

// ---------- model ----------
t('the example fixture is valid and labeled as example', () => {
  const r = parseSnapshot(example);
  assert.ok(r.ok, r.error);
  assert.equal(r.value.example, true);
  for (const p of r.value.prospects) assert.match(p.name, /Example|Sample|Demo|Placeholder|Mock|Fictional/);
});
t('an empty snapshot is valid and summarizes to zeros and unknown revenue', () => {
  const r = parseSnapshot(base());
  assert.ok(r.ok);
  const s = summarize(r.value);
  assert.equal(s.awaiting, 0); assert.equal(s.revenue, null); assert.equal(s.latestWeek, null);
});
t('bad shapes are refused with a clear message', () => {
  const bad = [
    [null, /JSON object/], [[], /JSON object/], [{ ...base(), version: 3 }, /version/], [{ ...base(), generatedAt: 'x' }, /generatedAt/],
    [{ ...base(), prospects: {} }, /must be a list/],
    [{ ...base(), prospects: [{ id: 'Bad Id', name: 'x', status: 'New' }] }, /id must be/],
    [{ ...base(), prospects: [{ id: 'a', name: '', status: 'New' }] }, /name is required/],
    [{ ...base(), prospects: [{ id: 'a', name: 'A', status: 'Hot lead' }] }, /status must be one of/],
    [{ ...base(), communications: [{ id: 'a', title: 'T', status: 'Delivered' }] }, /status must be one of/],
    [{ ...base(), projects: [{ id: 'a', title: 'T', stage: 'Won' }] }, /stage must be one of/],
    [{ ...base(), scorecards: [{ week: '21/01/2030' }] }, /week must be/],
    [{ ...base(), prospects: [{ id: 'a', name: 'A', status: 'New' }, { id: 'a', name: 'B', status: 'New' }] }, /repeats id/],
    [{ ...base(), prospects: Array.from({ length: DASHBOARD_MAX_ROWS + 1 }, (_, i) => ({ id: `p${i}`, name: 'A', status: 'New' })) }, /more than/],
  ];
  for (const [raw, re] of bad) { const r = parseSnapshot(raw); assert.equal(r.ok, false); assert.match(r.error, re); }
});
t('free text loses links, emails, phone numbers and control characters, and is capped', () => {
  assert.equal(cleanText('Call 555-010-0199 or mail a@b.co, see https://x.y/z\u0007now', 200), 'Call [phone] or mail [email], see [link] now');
  assert.equal(cleanText('x'.repeat(100), 10).length, 10);
  assert.equal(cleanText(42, 10), null);
  const r = parseSnapshot({ ...base(), prospects: [{ id: 'a', name: 'A', status: 'New', note: 'hi@example.com', extra: 'dropped' }] });
  assert.equal(r.value.prospects[0].note, '[email]');
  assert.equal('extra' in r.value.prospects[0], false);
});
t('scorecards sort newest first; unknown numbers stay null, never zero', () => {
  const r = parseSnapshot({ ...base(), scorecards: [{ week: '2030-01-07', funnel: { revenue: { week: 'unknown', total: -1 } } }, { week: '2030-01-14' }] });
  assert.deepEqual(r.value.scorecards.map((s) => s.week), ['2030-01-14', '2030-01-07']);
  assert.deepEqual(r.value.scorecards[1].funnel.revenue, { week: null, total: null });
});
t('summary leaves test rows out of the counts', () => {
  const r = parseSnapshot({ ...base(), communications: [
    { id: 'a', title: 'T', status: "Awaiting Marco's approval", test: true },
    { id: 'b', title: 'T', status: "Awaiting Marco's approval" },
  ] });
  assert.equal(summarize(r.value).awaiting, 1);
});

// ---------- parsers ----------
t('status lines: negations never count as sent, the latest line wins', () => {
  assert.equal(classifyStatus("Status: Awaiting Marco's approval. Not marked Sent until Marco sends it."), "Awaiting Marco's approval");
  assert.equal(classifyStatus('Status: internal review only. Nothing sent.'), null);
  assert.equal(classifyStatus('Status: NOT sent, waiting'), null);
  assert.equal(classifyStatus('**Sent** (simulated)'), 'Sent');
  assert.equal(classifyStatus('Status: Approved by Marco'), 'Approved');
  assert.equal(classifyStatus('Status: Follow-up required'), 'Follow-up required');
  assert.equal(classifyStatus('Status: Draft prepared'), 'Draft prepared');
  assert.equal(latestStatus("Status: Awaiting Marco's approval.\n\n**Status update, Jan 8: Sent.**"), 'Sent');
  assert.equal(latestStatus('Status: Draft prepared.\n\n## Status update\n\n**Approved** by Marco.'), 'Approved');
});
t('the prospect log reads verdicts and the EXCLUDED line', () => {
  const rows = parseProspectLog('recommended-log.md', readFileSync(`${fixtureDir}/prospects/recommended-log.md`, 'utf8'));
  const by = Object.fromEntries(rows.filter((r) => !r.drop).map((r) => [r.name, r.status]));
  assert.equal(by['Sample Street Bakery'], 'Recommended');
  assert.equal(by['Demo Dental Studio'], 'Not a fit');
  assert.equal(by['Example River Florist'], 'In review');
  assert.deepEqual(rows.filter((r) => r.drop).map((r) => r.name), ['Demo Dental Studio', 'Placeholder Cafe and Catering']);
});
t('a whole fixture folder becomes a valid snapshot with the right statuses', () => {
  const s = snapshotFrom(fixtureDir, `${fixtureDir}/scorecards`, 1);
  const r = parseSnapshot(s);
  assert.ok(r.ok, r.error);
  const p = Object.fromEntries(s.prospects.map((x) => [x.name, x]));
  assert.equal(p['Example River Florist'].status, 'Outreach drafted');
  assert.equal(p['Example River Florist'].confidence, 'medium');
  assert.equal(p['Example River Florist'].by, 'Kurapika');
  assert.equal(p['Demo Dental Studio'].status, 'Dropped');
  assert.equal(p['Sample Street Bakery'].area, 'bakery, Sampletown', 'street address left out');
  assert.equal(p['Test Shop Co.'].status, 'Contacted');
  assert.equal(p['Test Shop Co.'].test, true);
  const c = Object.fromEntries(s.communications.map((x) => [x.id, x]));
  assert.equal(c['2030-01-07-example-river-florist-outreach'].status, "Awaiting Marco's approval");
  assert.equal(c['2030-01-07-example-river-florist-outreach'].channel, 'Contact form');
  assert.equal(c['2030-01-07-example-river-florist-outreach'].by, 'Yor');
  assert.equal(c['2030-01-07-test-shop-outreach'].status, 'Sent');
  assert.equal(c['2030-01-07-test-shop-proposal-reply'].status, 'Sent');
  assert.deepEqual(s.projects.map((x) => [x.title, x.stage, x.value, x.test]), [['Order Form', 'Proposal sent', null, true]]);
  assert.equal(s.scorecards[0].week, '2030-01-07');
  assert.deepEqual(s.scorecards[0].funnel.proposals, { week: 0, total: null });
  assert.deepEqual(s.scorecards[0].hours, { used: 6, planned: 24, max: 30 });
});
t('nothing sensitive survives the parse and clean (no emails, phones or links)', () => {
  const r = parseSnapshot(snapshotFrom(fixtureDir, `${fixtureDir}/scorecards`, 1));
  const text = JSON.stringify(r.value);
  assert.doesNotMatch(text, /@example\.com|555-010|https?:\/\//);
});
t('a scorecard table row and an unknown value parse', () => {
  const [c] = parseScorecard('2030-02-04.md', 'Week of 2030-02-04\n| Prospects found | 4 | unknown |\n9 Revenue collected: unknown / $1,250\n');
  assert.deepEqual(c.funnel.prospects, { week: 4, total: null });
  assert.deepEqual(c.funnel.revenue, { week: null, total: 1250 });
});
t('the scorecard format from the strategy doc parses, and "Open client items" is not a funnel line', () => {
  const [c] = parseScorecard('x.md', [
    'SERRANO STUDIO WEEKLY SCORECARD, week of Jan 7, 2030', 'Funnel (this week / cumulative):',
    '1 Prospects identified 4 / 6', '2 Qualified 2 / 3', '3 Outreach approved by Marco 1 / 1', '4 Outreach sent by Marco 0 / 0',
    '5 Discovery conversations unknown / 0', '6 Proposals 0 / 0', '7 Clients acquired 0 / 0', '8 Projects delivered 0 / 0',
    '9 Revenue collected ($, against the $5,000 stretch target): $0 / $0', 'Hours used: 7 of 5 to 10',
    "Open client items, each with a status: Draft prepared / Awaiting Marco's approval", 'One blocker: example', 'One next action: example next',
  ].join('\n'));
  assert.equal(c.week, '2030-01-07');
  assert.deepEqual(c.funnel.prospects, { week: 4, total: 6 });
  assert.deepEqual(c.funnel.approved, { week: 1, total: 1 });
  assert.deepEqual(c.funnel.sent, { week: 0, total: 0 });
  assert.deepEqual(c.funnel.discovery, { week: null, total: 0 });
  assert.deepEqual(c.funnel.clients, { week: 0, total: 0 });
  assert.deepEqual(c.funnel.revenue, { week: 0, total: 0 });
  assert.equal(c.blocker, 'example'); assert.equal(c.next, 'example next');
});
t('slug and tidyArea', () => {
  assert.equal(slug("Placeholder's Cafe & Catering"), 'placeholders-cafe-and-catering');
  assert.equal(tidyArea('Cafe, 12 Main St, Orlando'), 'Cafe, Orlando');
  assert.equal(tidyArea(null), null);
});
t('buildSnapshot with no files is an empty, valid snapshot (an empty state, not fake rows)', () => {
  const s = buildSnapshot({ now: 1 });
  assert.ok(parseSnapshot(s).ok);
  assert.equal(s.prospects.length + s.communications.length + s.projects.length + s.scorecards.length, 0);
});

// ---------- view ----------
const st = { tab: 'overview', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null };
const ex = parseSnapshot(example).value;
t('every value is escaped', () => {
  assert.equal(esc('<img src=x onerror=1>"\''), '&lt;img src=x onerror=1&gt;&quot;&#39;');
  const r = parseSnapshot({ ...base(), prospects: [{ id: 'a', name: '<script>x</script>', status: 'New' }] }).value;
  const html = prospects(r, { ...st, tab: 'prospects' });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});
t('the example banner shows only for example data', () => {
  assert.match(exampleBanner(ex), /Example data/);
  assert.equal(exampleBanner({ ...ex, example: false }), '');
  assert.equal(exampleBanner(null), '');
});
t('every message status has one badge tone and keeps its words', () => {
  const tones = Object.values(COMM_TONE);
  assert.deepEqual(Object.keys(COMM_TONE), [...COMM_STATUSES]);
  assert.equal(new Set(tones).size, tones.length, 'five statuses, five tones');
  assert.match(badge("Awaiting Marco's approval", COMM_TONE["Awaiting Marco's approval"]), /class="badge tone-warn".*Awaiting Marco&#39;s approval/);
});
t('overview shows the counts, the needs list and the revenue meter from the scorecard', () => {
  const html = overview(ex, st);
  // Needs you comes first, before this week's numbers. 2.3: no tally row; each row carries its own status.
  assert.ok(html.indexOf('id="needs-h"') < html.indexOf('id="kpi-h"'), 'Needs you is the first section');
  assert.doesNotMatch(html, /class="tally"/);
  assert.match(html, /Needs your approval/); // 2.3 (spec 2.5): second person on screen
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /Marco/);
  assert.match(html, />Follow-up needed</);
  assert.doesNotMatch(html, /Follow-up required/, "2.1: the page says Follow-up needed, the file term stays in the data only");
  assert.match(html, /Example River Florist/);
  assert.match(html, /role="meter"/);
  const none = overview(parseSnapshot(base()).value, st);
  assert.match(none, /Unknown/);
  assert.match(none, /Nothing is waiting on you/);
  assert.match(none, /No scorecard synced yet/);
});
t('filters and search narrow the rows; test rows hide until asked', () => {
  const p = prospects(ex, { ...st, prospectStatus: 'Recommended' });
  assert.match(p, /1 of 7 prospects/);
  assert.match(prospects(ex, { ...st, query: 'tea' }), /1 of 7 prospects/);
  assert.match(communications(ex, { ...st, commStatus: 'Sent' }), /Outreach email/);
  const withTest = parseSnapshot({ ...base(), projects: [{ id: 'a', title: 'Sim project', stage: 'Scoping', test: true }] }).value;
  assert.match(projects(withTest, st), /No projects or proposals synced yet/);
  assert.match(projects(withTest, { ...st, showTest: true }), /Sim project.*Test/s);
});
t('every tab renders for the example and for an empty snapshot', () => {
  const empty = parseSnapshot(base()).value;
  for (const tab of ['overview', 'scorecards', 'prospects', 'communications', 'projects']) {
    assert.ok(tabBody(ex, { ...st, tab }).length > 100, tab);
    assert.ok(tabBody(empty, { ...st, tab }).length > 20, tab);
  }
  assert.match(scorecards(ex, { ...st, week: '2030-01-14' }), /<option value="2030-01-14" selected>/);
  assert.match(noData(), /No dashboard data yet/);
});
t('times read in Eastern time with an ET label', () => {
  assert.equal(fmtTime(Date.UTC(2030, 0, 21, 15, 0)), 'Mon, Jan 21, 10:00 AM ET');
  assert.equal(freshness({ now: 10, snapshot: null, receivedAt: null }), 'No data synced yet');
  assert.match(freshness({ now: Date.UTC(2030, 0, 21, 16), snapshot: ex, receivedAt: Date.UTC(2030, 0, 21, 15) }), /^Synced 1 h ago · Mon, Jan 21, 10:00 AM ET$/);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
