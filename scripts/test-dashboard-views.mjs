// 2.0 dashboard unit tests: v2 ingest and bodies, the goal parser, the charts (unknown is a
// gap, never 0; the trend's one-week empty state), the drawer's safe renderer, item info,
// the new tabs, and the bodies builder on the fixture briefs.
import { applyCards } from '../src/board.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseIngest, parseSnapshot, parseGoalInput, upgradeStored, GOAL_DEFAULT, GOAL_MAX, DASHBOARD_MAX_BODIES, ITEM_KEY } from '../src/dashboard-model.ts';
import { renderBody, itemInfo, noBodyHtml } from '../src/dashboard/detail.ts';
import { today, kpis, work, filesHtml, scorecards, tabBody, tabCounts, TABS, funnel } from '../src/dashboard/view.ts';
import { snapshotFrom, toV1, isOldOffice } from './sync-dashboard.mjs';
import { agreementCardHtml, agreementSectionHtml, MARKETING_OPTION_LABEL, marketingDeliverables } from '../src/dashboard/agreement-view.ts';
import { approvalInboxHtml } from '../src/dashboard/jobs-view.ts';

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
t('every place that shows the goal reads the setting', () => {
  const goal = { amount: 12000, date: '2027-09-30', updatedAt: Date.UTC(2026, 10, 17, 4), isDefault: false };
  const html = today(exs, { ...st, goal });
  assert.match(html, /Our target: \$12,000 by Sep 30, 2027/);
  assert.doesNotMatch(html, /\$5,000/);
  assert.match(kpis(exs, { ...st, goal }), /aria-valuemax="12000"/);
  const sc = scorecards(exs, { ...st, tab: 'scorecards', goal });
  assert.match(sc, /Our target: \$12,000 by Sep 30, 2027/);
  assert.equal((sc.match(/data-goal-edit/g) ?? []).length, 1);
  assert.doesNotMatch(sc, /<figure/);
  assert.equal(TABS.length, 4);
  assert.deepEqual(TABS.map((x) => x.id), ['today', 'work', 'messages', 'scorecards']);
  assert.match(today(exs, st), /Our target: \$5,000 by Jun 30, 2027/, 'the default when nothing is set');
});

// ---------- 2.3: the charts are gone (D2, D22); unknown on the Scorecards funnel is still a hatched gap ----------
t('the Scorecards funnel shows unknown as a hatched gap, never a zero bar', () => {
  const c = exs.scorecards[0];
  const withUnknown = { ...exs, scorecards: [{ ...c, funnel: { ...c.funnel, discovery: { week: null, total: null } } }, ...exs.scorecards.slice(1)] };
  assert.match(tabBody(withUnknown, { ...st, tab: 'scorecards' }), /bar-track unknown/);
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
  assert.equal(c.tab, 'messages');
  assert.match(c.note, /goes out only when you send it|Marked Sent/);
  assert.equal(itemInfo(exs, 'prospect:example-river-florist').tab, 'work');
  assert.equal(itemInfo(exs, 'prospect:example-river-florist').board, 'prospect');
  assert.equal(itemInfo(exs, 'scorecard:2030-01-21').tab, 'scorecards');
  assert.equal(itemInfo(exs, 'file:example-pitch-package').tab, null);
  assert.equal(itemInfo(exs, 'comm:nope'), null);
  assert.equal(itemInfo(null, 'comm:x'), null);
  assert.match(noBodyHtml(c), /No text synced for this one/);
});
t('rows with text link to the drawer by hash', () => {
  const html = tabBody(exs, { ...st, tab: 'messages' });
  assert.match(html, /href="#comm:example-river-florist-outreach" data-item="comm:example-river-florist-outreach"/);
  assert.doesNotMatch(html, /Chat history/);
  assert.match(html, /data-card-menu="comm:example-river-florist-outreach"/, 'message rows carry the one 3-dot action menu');
  assert.doesNotMatch(html, /data-card-del="comm:/, 'no standalone Delete on message rows');
  const menuSrc = readFileSync(new URL('../src/dashboard/board-ui.ts', import.meta.url), 'utf8');
  const menuActs = [...menuSrc.matchAll(/act\('([a-z]+)',/g)].map((m) => m[1]);
  assert.deepEqual(menuActs, ['log', 'move', 'edit', 'proposal', 'delete'], '3-dot menu is Log/Move/Edit/Generate Proposal/Delete only, no Open or note');
  assert.doesNotMatch(menuSrc, /Add \/ edit note/, 'note editing lives in the drawer body, not the menu');
});

// ---------- new tabs ----------
t('today: approval inbox first, then this week; the count and the goal show once', () => {
  const html = today(exs, st);
  const i = (s) => html.indexOf(s);
  assert.ok(i('id="inbox-h"') > -1 && i('id="inbox-h"') < i('id="kpi-h"'));
  assert.doesNotMatch(html, /Nothing on this page sends anything/);
  assert.doesNotMatch(html, /Waiting on you/);
  assert.equal((html.match(/Our target:/g) ?? []).length, 1, 'the goal shows once');
  assert.equal((html.match(/data-goal-edit/g) ?? []).length, 1, 'one Edit goal');
  assert.doesNotMatch(html, /<figure|id="funnel-h"/);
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
t('work board: 4 prospect columns, 3 project columns, cards open the drawer', () => {
  const html = work(exs, { ...st, tab: 'work', board: applyCards(exs, []), workView: 'board' });
  assert.equal((html.match(/class="kcol[ "]/g) ?? []).length, 4);
  assert.match(html, /To review[\s\S]*Recommended[\s\S]*Reaching out[\s\S]*Closed/);
  assert.match(html, /data-item="prospect:example-river-florist"/);
  assert.match(html, /data-card-menu="prospect:example-river-florist"/);
  const projects = work(exs, { ...st, tab: 'work', board: applyCards(exs, []), boardKind: 'project', workView: 'board' });
  assert.equal((projects.match(/class="kcol[ "]/g) ?? []).length, 3);
});
t('reference files: grouped, and the dialog says no invoice runs here', () => {
  const html = filesHtml(exs, false);
  assert.match(html, /Pitch and pricing/);
  assert.doesNotMatch(html, /id="notes-text"|check-list/);
  assert.match(html, /No invoice or payment runs through this page/);
  assert.match(filesHtml(parseIngest(base()).value.snapshot, false), /No reference files yet/);
});
t('every tab renders for example and empty data', () => {
  const empty = parseIngest(base()).value.snapshot;
  for (const { id } of TABS) {
    assert.ok(tabBody(exs, { ...st, tab: id, board: applyCards(exs, []) }).length > 100, id);
    assert.ok(tabBody(empty, { ...st, tab: id }).length > 20, id);
  }
  const c = tabCounts(exs, false);
  assert.ok('today' in c && 'work' in c && 'messages' in c);
  assert.ok(!('shelf' in c) && !('pipeline' in c));
});

t('overview funnel: bars are running totals; an unknown total is hatched and never sets the scale', () => {
  const c = exs.scorecards[0];
  const blank = Object.fromEntries(Object.keys(c.funnel).map((k) => [k, { week: null, total: null }]));
  const mixed = { ...c, funnel: { ...blank, prospects: { week: 40, total: null }, qualified: { week: 1, total: 2 }, approved: { week: 1, total: 1 } } };
  const html = funnel(mixed);
  const rows = html.split('<tr>').slice(2);
  const row = (label) => rows.find((r) => r.includes(`>${label}<`)) ?? '';
  assert.match(row('Prospects identified'), /bar-track unknown/);
  assert.match(row('Qualified'), /data-w="100"/, 'the largest known total sets the scale, not a week value');
  assert.match(row('Outreach you approved'), /data-w="50"/);
  assert.doesNotMatch(html, /style="/, 'strict style-src self: no inline style attributes');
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

// ---------- 3.1: agreements + Marketing Strategy add-on ----------
const agr = (status, over = {}) => ({
  id: 7, proposalId: 3, prospectKey: 'prospect:acme', client: 'Acme <b>Co</b>', sprint: 'discovery',
  priceCents: 60000, status,
  terms: { scope: 'Scope text', timeline: '7 to 10 days', revision: 'One round', payment: '50/50', ip: 'Yours on final payment', support: '14 days' },
  sentAt: status === 'draft' ? null : 1766000000000,
  acceptedDate: status === 'accepted' ? '2026-12-17' : null,
  acceptedMethod: status === 'accepted' ? 'signed PDF by email' : null,
  createdAt: 1766000000000, updatedAt: 1766000000000, ...over,
});
const prop = (status) => ({ id: 3, status, projectName: 'Acme Discovery Sprint' });
t('agreement section: only approved/sent proposals, one primary per state, terms expandable', () => {
  assert.equal(agreementSectionHtml(prop('draft'), null), '', 'a draft proposal has no agreement section');
  assert.match(agreementSectionHtml(prop('approved'), null), /data-agreement-create="3"[^>]*>Create agreement</);
  const draft = agreementSectionHtml(prop('sent'), agr('draft'));
  assert.match(draft, /Agreement draft/);
  assert.match(draft, /btn-primary" data-agreement-status="7:sent">Log as sent \(doesn't send\)</);
  assert.match(draft, /data-agreement-status="7:void">Void agreement</, 'void lives in the 3-dot menu');
  assert.match(draft, /<details class="agreement-terms"><summary>Terms summary<\/summary>/);
  assert.match(draft, /Scope text/);
  const sent = agreementSectionHtml(prop('sent'), agr('sent'));
  assert.match(sent, /btn-primary" data-agreement-accept="7" aria-haspopup="dialog">Record accepted</);
  const accepted = agreementSectionHtml(prop('sent'), agr('accepted'));
  assert.match(accepted, /Agreement accepted/);
  assert.match(accepted, /recorded by Marco \(client accepted outside the app\)\./);
  assert.doesNotMatch(accepted, /data-agreement-(accept|status|create)/, 'accepted is final, no actions');
  assert.match(agreementSectionHtml(prop('sent'), agr('void')), /Create new agreement/);
});
t('approval inbox: agreements in the one money+age queue with state primary and Open prospect', () => {
  const res = { proposals: [], jobs: [], approvalInvoices: [], agreements: [agr('draft'), agr('sent', { id: 8, client: 'Beta' }), agr('accepted', { id: 9, client: 'Gamma' })] };
  const html = approvalInboxHtml(exs, res, false);
  assert.match(html, /Approval inbox/);
  assert.doesNotMatch(html, /Sorted by money and age/);
  assert.match(html, /data-agreement-status="7:sent">Log as sent \(doesn't send\)</);
  assert.match(html, /data-agreement-accept="8" aria-haspopup="dialog">Record accepted</);
  assert.match(html, /href="#prospect:acme" data-item="prospect:acme">Open prospect</);
  assert.doesNotMatch(html, /Gamma/, 'an accepted agreement is not pending');
  assert.doesNotMatch(html, /Acme <b>Co<\/b>/, 'client names are escaped');
});
t('job workspace agreement card: reference, accepted record, missing states', () => {
  const full = (agreement, proposalId = 3) => ({ job: { id: 1, client: 'Acme', proposalId }, agreement });
  const card = agreementCardHtml(full(agr('accepted')));
  assert.match(card, /Agreement accepted/);
  assert.match(card, /Agreement #7 · Proposal #3/);
  assert.match(card, /signed PDF by email/);
  assert.match(agreementCardHtml(full(null)), /No agreement on record/);
  assert.match(agreementCardHtml(full(null)), /data-agreement-create="3"/);
  assert.doesNotMatch(agreementCardHtml(full(null, null)), /data-agreement-create/, 'a manual job has no proposal to create from');
  assert.match(agreementCardHtml({ job: { id: 1, client: 'Acme', proposalId: 3 } }), /not in this data yet/, 'older data says so instead of guessing');
});
t('Marketing Strategy: internal/unconfirmed, no $2,000 default, off proposal dialog', () => {
  assert.match(MARKETING_OPTION_LABEL, /Marketing Strategy/);
  assert.match(MARKETING_OPTION_LABEL, /internal\/unconfirmed/);
  assert.match(MARKETING_OPTION_LABEL, /Marco/);
  assert.doesNotMatch(MARKETING_OPTION_LABEL, /\$?2,?000/);
  assert.deepEqual(marketingDeliverables(), ['Strategy doc', 'Audience research', 'Content calendar', 'Campaign plan', 'Analytics report']);
  const dashHtml = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
  const mainSrc = readFileSync(new URL('../src/dashboard/main.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(mainSrc, /proposal-marketing-note/);
  assert.doesNotMatch(mainSrc, /MARKETING_PRICE_CENTS|MARKETING_ADDON_NOTE/);
  assert.match(dashHtml, /Discovery Sprint, \$600, 7 to 10 days/);
  assert.match(dashHtml, /Founding Discovery, \$400, first 3 clients/);
  assert.match(dashHtml, /Design Sprint, \$1,500, 14 to 21 days/);
  assert.match(dashHtml, /Launch Sprint, \$900, 14 days/);
  assert.match(dashHtml, /Marketing Strategy \(internal\/unconfirmed\), price set by Marco/);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
