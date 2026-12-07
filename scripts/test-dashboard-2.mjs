// 2.0 dashboard unit tests: v2 ingest and bodies, the goal parser, the charts (unknown is a
// gap, never 0; the trend's one-week empty state), the drawer's safe renderer, item info,
// the new tabs, and the bodies builder on the fixture briefs.
import { applyCards } from '../src/board.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseIngest, parseSnapshot, parseGoalInput, upgradeStored, GOAL_DEFAULT, GOAL_MAX, DASHBOARD_MAX_BODIES, ITEM_KEY } from '../src/dashboard-model.ts';
import { bar, funnelChart, revenueChart, pipelineChart, messageMixChart, trendChart } from '../src/dashboard/charts.ts';
import { renderBody, itemInfo, noBodyHtml } from '../src/dashboard/detail.ts';
import { overview, kpis, pipeline, analytics, shelf, tabBody, tabCounts, TABS, funnel } from '../src/dashboard/view.ts';
import { snapshotFrom, toV1, isOldOffice } from './sync-dashboard.mjs';

let n = 0, fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const example = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));
const fixtureDir = fileURLToPath(new URL('./fixtures/dashboard-briefs', import.meta.url));
const base = (v = 2) => ({ version: v, generatedAt: 1, example: false, scorecards: [], prospects: [], communications: [], projects: [] });
const st = { tab: 'overview', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null };
const ex = parseIngest(example).value;
const exs = ex.snapshot;

// ---------- v2 ingest ----------
t('v2 example: bodies parse, rows know whether they have text', () => {
  assert.equal(exs.version, 2);
  assert.ok(ex.bodies.length >= 5);
  const c = exs.communications.find((x) => x.id === 'example-river-florist-outreach');
  assert.equal(c.hasBody, true);
  assert.ok(exs.communications.some((x) => !x.hasBody), 'a row with no body says so');
  assert.equal(exs.shelf.length, 4);
  for (const b of ex.bodies) assert.match(b.key, ITEM_KEY);
});
t('version 1 still ingests (old bots), with no bodies and no shelf', () => {
  const r = parseIngest({ ...base(1), prospects: [{ id: 'a', name: 'A', status: 'New' }], bodies: [{ key: 'prospect:a', title: 'x', text: 'y' }] });
  assert.ok(r.ok, r.error);
  assert.equal(r.value.bodies.length, 0);
  assert.equal(r.value.snapshot.prospects[0].hasBody, false);
});
t('bodies are sanitized on ingest, bad keys and too many are refused', () => {
  const r = parseIngest({ ...base(), prospects: [{ id: 'a', name: 'A', status: 'New' }], bodies: [{ key: 'prospect:a', title: 'A', text: 'Call 555-201-3344 or mail a@b.co\npassword: hunter2\nok line' }] });
  assert.ok(r.ok, r.error);
  const txt = r.value.bodies[0].text;
  assert.doesNotMatch(txt, /555|a@b\.co|hunter2/);
  assert.match(txt, /ok line/);
  assert.equal(parseIngest({ ...base(), bodies: [{ key: '../etc', title: 'x', text: 'y' }] }).ok, false);
  const many = Array.from({ length: DASHBOARD_MAX_BODIES + 1 }, (_, i) => ({ key: `file:f${i}`, title: 'x', text: 'y' }));
  assert.equal(parseIngest({ ...base(), bodies: many }).ok, false);
});
t('a stored 1.8 snapshot upgrades to v2 with hasBody false', () => {
  const old = { ...base(1), prospects: [{ id: 'a', name: 'A', status: 'New', test: false }] };
  const u = upgradeStored(old);
  assert.equal(u.version, 2);
  assert.equal(u.prospects[0].hasBody, false);
  assert.deepEqual(u.shelf, []);
});

// ---------- goal ----------
t('goal input: whole dollars 1..1,000,000 and a real day', () => {
  assert.deepEqual(parseGoalInput({ amount: 5000, date: '2027-06-30' }), { ok: true, value: { amount: 5000, date: '2027-06-30' } });
  assert.deepEqual(parseGoalInput({ amount: '$7,500', date: '2027-12-31' }).value, { amount: 7500, date: '2027-12-31' });
  for (const amount of [0, -1, 1.5, GOAL_MAX + 1, '5k', '', null, '1e4', NaN]) assert.equal(parseGoalInput({ amount, date: '2027-06-30' }).ok, false, String(amount));
  for (const date of ['2027-02-30', '2027-13-01', '27-06-30', '', null, '1999-12-31', '2101-01-01']) assert.equal(parseGoalInput({ amount: 5000, date }).ok, false, String(date));
  assert.equal(parseGoalInput(null).ok, false);
  assert.equal(parseGoalInput([5000]).ok, false);
  assert.deepEqual([GOAL_DEFAULT.amount, GOAL_DEFAULT.date, GOAL_DEFAULT.isDefault], [5000, '2027-06-30', true]);
});
t('every place that shows the goal reads the setting, and says stretch target, not a forecast', () => {
  const goal = { amount: 12000, date: '2027-09-30', updatedAt: Date.UTC(2026, 10, 17, 4), isDefault: false };
  const html = overview(exs, { ...st, goal });
  assert.match(html, /\$12,000 stretch goal by Sep 30, 2027/);
  assert.match(html, /stretch goal by Sep 30, 2027, not a forecast/i);
  assert.doesNotMatch(html, /\$5,000/);
  assert.match(kpis(exs, { ...st, goal }), /aria-valuemax="12000"/);
  const chart = revenueChart(1200, goal, '2030-01-21', true);
  assert.match(chart, /Stretch target, not a forecast: \$12,000 by Sep 30, 2027/);
  assert.match(chart, /10% collected so far/);
  assert.match(chart, /data-goal-edit/);
  assert.match(analytics(exs, { ...st, goal }), /\$12,000/);
  assert.match(overview(exs, st), /\$5,000 stretch goal by Jun 30, 2027/, 'the default when nothing is set');
});

// ---------- charts ----------
t('unknown is a hatched gap with a label, never a zero bar', () => {
  assert.match(bar(null), /pat-unknown/);
  assert.doesNotMatch(bar(null), /c-sa/);
  assert.doesNotMatch(bar(0), /c-sa/, 'zero draws only the track');
  assert.match(bar(50, 'b'), /width="50.00"[^>]*pat-b/);
  const c = exs.scorecards[0];
  const withUnknown = { ...c, funnel: { ...c.funnel, discovery: { week: null, total: null } } };
  const html = funnelChart(withUnknown);
  assert.match(html, /Unknown/);
  assert.match(html, /pat-unknown/);
  assert.match(revenueChart(null, GOAL_DEFAULT, '2030-01-21'), /Unknown.*does not record revenue/s);
});
t('charts have a title, a description and a data table toggle', () => {
  for (const html of [funnelChart(exs.scorecards[0]), revenueChart(100, GOAL_DEFAULT, null), pipelineChart(exs.prospects), messageMixChart(exs.communications), trendChart(exs.scorecards)]) {
    assert.match(html, /<figure[^>]+aria-labelledby="[^"]+-t"[^>]+aria-describedby="[^"]+-d"/);
    assert.match(html, /<h2 id="[^"]+-t">/); // 2.3: h2, no skip from the page h1
  }
  assert.match(pipelineChart(exs.prospects), /Show the numbers/);
  assert.match(messageMixChart(exs.communications), /A draft is never counted as sent/);
});
t('the trend needs two weeks; one week is an empty state, not a fake line', () => {
  const one = trendChart([exs.scorecards[0]]);
  assert.match(one, /A trend needs two weeks\. One scorecard is synced so far\./);
  assert.doesNotMatch(one, /ccol/);
  assert.match(trendChart([]), /No scorecard synced yet/);
  if (exs.scorecards.length >= 2) assert.match(trendChart(exs.scorecards), /class="ccol"/);
});
t('empty charts say so', () => {
  assert.match(pipelineChart([]), /No prospects synced yet/);
  assert.match(messageMixChart([]), /No client messages synced yet/);
  assert.match(funnelChart(null), /No scorecard synced yet/);
});

// ---------- the drawer ----------
t('renderBody escapes everything and keeps only allowed https links', () => {
  const html = renderBody('# Title\n<script>alert(1)</script>\n- one **two** `three`\n\n[site](https://riverflorist.example/menu) and https://evil.example/x and javascript:alert(1)\n\n| a | b |\n|---|---|\n| <b>1</b> | 2 |', ['https://riverflorist.example']);
  assert.doesNotMatch(html, /<script>|<b>1<\/b>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /<h3>Title<\/h3>/);
  assert.match(html, /<li>one <strong>two<\/strong> <code>three<\/code><\/li>/);
  assert.match(html, /<a href="https:\/\/riverflorist\.example\/menu" target="_blank" rel="noopener noreferrer nofollow">site/);
  assert.doesNotMatch(html, /href="https:\/\/evil/);
  assert.match(html, /evil\.example/, 'a link that is not allowed stays as text');
  assert.doesNotMatch(html, /href="javascript/);
  assert.match(html, /<table>.*<th scope="col">a<\/th>.*&lt;b&gt;1&lt;\/b&gt;/s);
  assert.match(renderBody('see https://github.com/marcoserrano21/virtual-office/pull/1.'), /<a href="https:\/\/github\.com\/marcoserrano21\/virtual-office\/pull\/1"/);
  assert.doesNotMatch(renderBody('x <img src=x onerror=alert(1)> "q"'), /<img/);
});
t('item info: the right tab, honest notes, and a plain no-text state', () => {
  const c = itemInfo(exs, 'comm:example-river-florist-outreach');
  assert.equal(c.tab, 'communications');
  assert.match(c.note, /Chat history isn.t synced/);
  assert.match(c.note, /not been sent unless you sent it|Marked Sent/);
  assert.equal(itemInfo(exs, 'prospect:example-river-florist').tab, 'prospects');
  assert.equal(itemInfo(exs, 'scorecard:2030-01-21').tab, 'scorecards');
  assert.equal(itemInfo(exs, 'file:example-pitch-package').tab, 'shelf');
  assert.equal(itemInfo(exs, 'comm:nope'), null);
  assert.equal(itemInfo(null, 'comm:x'), null);
  assert.match(noBodyHtml(c), /No text was synced for this item/);
  assert.match(noBodyHtml(c), /Nothing is made up/);
});
t('rows with text link to the drawer by hash', () => {
  const html = tabBody(exs, { ...st, tab: 'communications' });
  assert.match(html, /href="#comm:example-river-florist-outreach" data-item="comm:example-river-florist-outreach"/);
  assert.match(tabBody(exs, { ...st, tab: 'communications' }), /Chat history isn.t synced/);
});

// ---------- new tabs ----------
t('overview (2.3 de-dupe): Needs you first, then this week; the count and the goal show once, no charts', () => {
  const html = overview(exs, st);
  const i = (s) => html.indexOf(s);
  assert.ok(i('id="needs-h"') > -1 && i('id="needs-h"') < i('id="kpi-h"'));
  assert.doesNotMatch(html, /Nothing on this page sends anything/, 'spec 1.6: the helper note is gone');
  assert.doesNotMatch(html, /Waiting on you/, 'the needs-you count is only in the Needs you heading');
  assert.equal((html.match(/stretch goal by/g) ?? []).length, 1, 'the goal shows once');
  assert.equal((html.replace(/<[^>]+>/g, ' ').match(/stretch/gi) ?? []).length, 1, 'spec 1.7: "stretch" once on Overview');
  assert.equal((html.match(/data-goal-edit/g) ?? []).length, 1, 'spec 1.7: one Edit goal');
  assert.doesNotMatch(html, /<figure|id="funnel-h"/, 'revenue, pipeline and funnel charts live on Analytics and Scorecards');
  assert.match(html, /Open work/);
});
t('hours show only when a scorecard records them', () => {
  const noHours = { ...exs, scorecards: exs.scorecards.map((c) => ({ ...c, hours: { ...c.hours, used: null } })) };
  assert.doesNotMatch(kpis(noHours, st), /Hours this week/);
  const withHours = { ...exs, scorecards: exs.scorecards.map((c, i) => (i ? c : { ...c, hours: { used: 12, planned: null, max: null } })) };
  assert.match(kpis(withHours, st), /Hours this week.*12 h.*24 planned \/ 30 max/s);
  // 2.3: a scorecard's own planned/max (old briefs said 10 and 15) never replaces the 24 / 30 capacity
  const oldBrief = { ...exs, scorecards: exs.scorecards.map((c, i) => (i ? c : { ...c, hours: { used: 8, planned: 10, max: 15 } })) };
  assert.match(kpis(oldBrief, st), /24 planned \/ 30 max/);
  assert.doesNotMatch(kpis(oldBrief, st), /\b10\b.*planned|max 15/);
});
t('pipeline board (2.2 replaces the read-only kanban): 4 prospect columns, 3 project columns, cards open the drawer', () => {
  const html = pipeline(exs, { ...st, board: applyCards(exs, []) });
  assert.equal((html.match(/class="kcol[ "]/g) ?? []).length, 4);
  assert.match(html, /To review[\s\S]*Recommended[\s\S]*Reaching out[\s\S]*Closed/);
  assert.match(html, /data-item="prospect:example-river-florist"/);
  assert.match(html, /data-card-menu="prospect:example-river-florist"/);
  const projects = pipeline(exs, { ...st, board: applyCards(exs, []), boardKind: 'project' });
  assert.equal((projects.match(/class="kcol[ "]/g) ?? []).length, 3);
});
t('shelf: read-only files by group, notes on this device only, no invoices', () => {
  const html = shelf(exs, { ...st, tab: 'shelf' });
  assert.match(html, /Pitch and pricing/);
  assert.match(html, /On this device only/);
  assert.match(html, /id="notes-text"/);
  assert.match(html, /No invoices or payments live here/);
  assert.match(shelf(parseIngest(base()).value.snapshot, st), /No files on the shelf yet/);
});
t('every tab renders, including the new ones, for example and empty data', () => {
  const empty = parseIngest(base()).value.snapshot;
  for (const { id } of TABS) {
    assert.ok(tabBody(exs, { ...st, tab: id }).length > 100, id);
    assert.ok(tabBody(empty, { ...st, tab: id }).length > 20, id);
  }
  const c = tabCounts(exs, false);
  assert.ok('pipeline' in c && 'shelf' in c);
});

t('overview funnel: bars are running totals; an unknown total is hatched and never sets the scale', () => {
  const c = exs.scorecards[0];
  const blank = Object.fromEntries(Object.keys(c.funnel).map((k) => [k, { week: null, total: null }]));
  const mixed = { ...c, funnel: { ...blank, prospects: { week: 40, total: null }, qualified: { week: 1, total: 2 }, approved: { week: 1, total: 1 } } };
  const html = funnel(mixed);
  const rows = html.split('<tr>').slice(2);
  const row = (label) => rows.find((r) => r.includes(`>${label}<`)) ?? '';
  assert.match(row('Prospects identified'), /bar-track unknown/);
  assert.match(row('Qualified'), /width:100%/, 'the largest known total sets the scale, not a week value');
  assert.match(row('Outreach approved by Marco'), /width:50%/);
  assert.match(html, /Bars show the running total/);
});

// ---------- bodies builder on the fixture briefs ----------
t('fixture briefs: every row with a file gets clean text, the shelf groups files', () => {
  const s = snapshotFrom(fixtureDir, `${fixtureDir}/scorecards`, 1, null, true);
  const r = parseIngest(s);
  assert.ok(r.ok, r.error);
  const v = r.value;
  assert.ok(v.bodies.length > 0);
  const withText = [...v.snapshot.prospects, ...v.snapshot.communications, ...v.snapshot.projects, ...v.snapshot.scorecards].filter((x) => x.hasBody);
  assert.ok(withText.length > 0);
  const all = v.bodies.map((b) => b.text).join('\n');
  assert.doesNotMatch(all, /[\w.+-]+@[\w-]+\.[\w.]+/, 'no emails');
  assert.doesNotMatch(all, /\(\d{3}\)\s?\d{3}-\d{4}|\b\d{3}-\d{3}-\d{4}\b/, 'no phones');
  assert.doesNotMatch(all, /^.*\b(password|token|secret)\b.*$/im, 'no secret lines');
  for (const b of v.bodies) for (const l of b.links) assert.match(l, /^https:\/\//);
  const noBodies = snapshotFrom(fixtureDir, `${fixtureDir}/scorecards`, 1, null, false);
  assert.deepEqual(noBodies.bodies, []);
});

t('sync before the 2.0 deploy: a 1.8.x office gets the same rows as version 1, a 2.0 office never triggers it', () => {
  assert.equal(isOldOffice(400, '{"error":"version must be 1"}'), true);
  assert.equal(isOldOffice(413, '{"error":"body must be under 256 KB"}'), true);
  assert.equal(isOldOffice(413, '{"error":"body must be under 2048 KB"}'), false, '2.0 size limit');
  assert.equal(isOldOffice(413, '{"error":"rows must be under 256 KB without bodies"}'), false, '2.0 rows limit');
  assert.equal(isOldOffice(400, '{"error":"version must be 2"}'), false);
  const v1 = toV1({ ...exs, bodies: ex.bodies });
  assert.equal(v1.version, 1);
  assert.deepEqual(Object.keys(v1).sort(), ['communications', 'example', 'generatedAt', 'projects', 'prospects', 'scorecards', 'version']);
  assert.equal(v1.prospects.length, exs.prospects.length);
  assert.ok(v1.prospects.every((p) => !('hasBody' in p)));
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
