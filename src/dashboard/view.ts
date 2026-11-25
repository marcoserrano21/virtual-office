// 1.8.0 dashboard: pure HTML builders. Every value from the snapshot goes through esc(),
// so the page never renders markup from data. No DOM access here, so node can test it.
// 2.0: every row, card and KPI with a source links to its item (#<kind>:<id>), which opens
// the detail drawer; the overview is a KPI strip under Needs you; new Pipeline, Analytics and
// Shelf tabs; the revenue goal comes from the Durable Object (ViewState.goal).
import {
  COMM_STATUSES, FUNNEL, statusText, GOAL_DEFAULT, PROJECT_STAGES, PROSPECT_STATUSES, SHELF_GROUPS, summarize,
  type Communication, type DashboardResponse, type DashboardSnapshot, type Goal, type Project, type Prospect, type Scorecard,
} from '../dashboard-model';
import { funnelChart, messageMixChart, pipelineChart, revenueChart, trendChart } from './charts';
import { FOLLOWUP_DEFAULT, type FollowupDue, type FollowupRule, type ItemLog, type Tap } from '../dashboard-taps';
import { followupSection, logButton, orphansSection, statusBadge } from './taps-view';

export const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'pipeline', label: 'Pipeline' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'scorecards', label: 'Scorecards' },
  { id: 'prospects', label: 'Prospects' },
  { id: 'communications', label: 'Communications' },
  { id: 'projects', label: 'Projects' },
  { id: 'shelf', label: 'Shelf' },
] as const;
export type TabId = (typeof TABS)[number]['id'];

export interface ViewState {
  tab: TabId;
  query: string;
  prospectStatus: string;
  commStatus: string;
  showTest: boolean;
  week: string | null;
  /** 2.0: the revenue goal from GET /api/dashboard. Defaults to $5,000 by Jun 30, 2027. */
  goal?: Goal;
  /** 2.1: from applyTaps: follow-ups due, the rule, taps on items missing from the sync, all taps. */
  due?: FollowupDue[];
  followup?: FollowupRule;
  orphans?: ItemLog[];
  taps?: Tap[];
  now?: number;
}

/** Marco's weekly capacity: 24 planned hours, 30 max. Shown only next to hours a scorecard recorded. */
export const CAPACITY = { planned: 24, max: 30 } as const;

/** 2.0: a link that opens an item in the detail drawer. */
export const itemHref = (key: string) => `#${key}`;
const itemLink = (key: string, html: string, cls = 'row-link') => `<a class="${cls}" href="${esc(itemHref(key))}" data-item="${esc(key)}">${html}</a>`;

export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const ET = 'America/New_York';
/** "Mon, Jan 21, 10:00 AM ET" */
export function fmtTime(ms: number): string {
  return `${new Intl.DateTimeFormat('en-US', { timeZone: ET, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(ms)} ET`;
}
/** YYYY-MM-DD as "Jan 21, 2030" (a calendar day, no zone shift). */
export function fmtDay(d: string | null): string {
  if (!d) return '—';
  const [y, m, day] = d.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(Date.UTC(y, m - 1, day));
}
export function fmtMoney(n: number | null): string {
  return n === null ? 'Unknown' : `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}
const fmtNum = (n: number | null) => (n === null ? '?' : String(n));

const dash = '<span class="unk" aria-label="not recorded">—</span>';

// ---------- components ----------

export type Tone = 'plain' | 'warn' | 'alert' | 'ok' | 'info';
/** One colour per meaning, used everywhere a status shows (text label always included). */
export const COMM_TONE: Record<string, Tone> = {
  'Draft prepared': 'plain', "Awaiting Marco's approval": 'warn', Approved: 'ok', Sent: 'info', 'Follow-up required': 'alert',
};
const PROSPECT_TONE: Record<string, Tone> = {
  New: 'plain', 'In review': 'info', Recommended: 'ok', 'Outreach drafted': 'warn', Contacted: 'info', 'Not a fit': 'plain', Dropped: 'plain',
};
const PROJECT_TONE: Record<string, Tone> = {
  Scoping: 'plain', Proposal: 'warn', 'Proposal sent': 'info', Active: 'ok', Delivered: 'ok', Paused: 'plain', Closed: 'plain',
};
export function badge(text: string, tone: Tone = 'plain', cls = ''): string {
  return `<span class="badge tone-${tone}${cls ? ` ${cls}` : ''}"><span class="dot" aria-hidden="true"></span>${esc(text)}</span>`;
}
const testBadge = (row: { test: boolean }) => (row.test ? '<span class="badge test" title="From the simulation or a fictional test file">Test</span>' : '');

interface Col { label: string; num?: boolean; status?: boolean; wide?: boolean; act?: boolean }
const cell = (c: Col, html: string) => `<td data-label="${esc(c.label)}"${c.num || c.status || c.wide || c.act ? ` class="${[c.num ? 'num' : '', c.status ? 'status-col' : '', c.wide ? 'wide' : '', c.act ? 'act-col' : ''].filter(Boolean).join(' ')}"` : ''}><span class="v">${html}</span></td>`;
/** 2.1: the last column of a row: its Log button. */
const LOG_COL: Col = { label: 'Log', act: true };
/** The row title cell. On phones it also carries the status badge (the status column hides). */
const titleCell = (title: string, badges: string, status = '', key = '') => `<td class="primary"><span class="v">${key ? itemLink(key, title) : title}</span><span class="title-badges">${status ? `<span class="status-copy">${status}</span>` : ''}${badges}</span></td>`;

function table(caption: string, cols: Col[], rows: string[], empty: { title: string; body: string }): string {
  if (!rows.length) return emptyBox(empty.title, empty.body);
  return `<div class="table-wrap"><table class="rows linked"><caption class="sr-only">${esc(caption)}</caption>
<thead><tr>${cols.map((c) => `<th scope="col"${c.num ? ' class="num"' : c.act ? ' class="act-col"' : ''}>${c.act ? `<span class="sr-only">${esc(c.label)}</span>` : esc(c.label)}</th>`).join('')}</tr></thead>
<tbody>${rows.join('')}</tbody></table></div>`;
}
function emptyBox(title: string, body: string): string {
  return `<div class="card empty"><p class="empty-title">${esc(title)}</p><p>${esc(body)}</p></div>`;
}
function sectionHead(id: string, title: string, aside = ''): string {
  return `<div class="section-head"><h2 id="${id}">${title}</h2>${aside}</div>`;
}

export function visible<T extends { test: boolean }>(xs: T[], showTest: boolean): T[] {
  return showTest ? xs : xs.filter((x) => !x.test);
}

// ---------- header bits ----------

export function freshness(res: DashboardResponse): string {
  if (!res.snapshot || res.receivedAt === null) return 'No data synced yet';
  const ago = Math.max(0, res.now - res.receivedAt);
  const h = Math.floor(ago / 3_600_000);
  const rel = ago < 90_000 ? 'just now' : h < 1 ? `${Math.round(ago / 60_000)} min ago` : h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`;
  return `Synced ${rel} · ${fmtTime(res.receivedAt)}`;
}

export function exampleBanner(s: DashboardSnapshot | null): string {
  if (!s?.example) return '';
  return `<div class="banner example" role="note"><strong>Example data.</strong> <span>Every name and number here is fictional (scripts/fixtures/dashboard-example.json). A real sync replaces it.</span></div>`;
}

export function noData(): string {
  return `<section class="card empty-state" aria-labelledby="empty-h">
<h2 id="empty-h">No dashboard data yet</h2>
<p>This page only shows what the bots have written down: weekly scorecards, prospect briefs, message drafts and proposals. Nothing has been synced to the office yet.</p>
<p class="note">On the box, run <code>node scripts/sync-dashboard.mjs</code> to check the counts, then add <code>--post --remote</code> to send a snapshot. See docs/CURRENT-STATE.md.</p>
</section>`;
}

/** Counts shown in the tab bar. Needs you on Overview, row counts elsewhere. */
export function tabCounts(s: DashboardSnapshot | null, showTest: boolean): Partial<Record<TabId, { n: number; tone?: 'warn' }>> {
  if (!s) return {};
  const needs = needsYou(visible(s.communications, showTest)).length;
  return {
    overview: needs ? { n: needs, tone: 'warn' } : undefined,
    pipeline: { n: visible(s.prospects, showTest).filter((p) => p.status !== 'Dropped' && p.status !== 'Not a fit').length },
    shelf: { n: visible(s.shelf ?? [], showTest).length },
    prospects: { n: visible(s.prospects, showTest).length },
    communications: { n: visible(s.communications, showTest).length },
    projects: { n: visible(s.projects, showTest).length },
  };
}

// ---------- overview ----------

const NEED_ORDER = ["Awaiting Marco's approval", 'Follow-up required', 'Approved'];
export function needsYou(comms: Communication[]): Communication[] {
  return comms
    .filter((c) => NEED_ORDER.includes(c.status))
    .sort((a, b) => NEED_ORDER.indexOf(a.status) - NEED_ORDER.indexOf(b.status) || (b.updated ?? '').localeCompare(a.updated ?? ''));
}
const NEED_HINT: Record<string, string> = {
  "Awaiting Marco's approval": 'Review the draft',
  'Follow-up required': 'Needs a reply or a nudge',
  Approved: 'Ready for you to send',
};

function stat(label: string, value: string, note: string, href?: string, extra = '', key?: string, unknown = false): string {
  const inner = `<span class="stat-label">${esc(label)}</span><span class="stat-value${unknown ? ' unk' : ''}">${esc(value)}</span><span class="stat-note">${esc(note)}</span>${extra}`;
  if (key) return `<li><a class="card stat" href="${esc(itemHref(key))}" data-item="${esc(key)}">${inner}</a></li>`;
  return href
    ? `<li><a class="card stat" href="#${href}" data-tab-link="${href}">${inner}</a></li>`
    : `<li><div class="card stat">${inner}</div></li>`;
}

const money0 = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
/** "$5,000 stretch goal by Jun 30, 2027" */
export const goalLine = (g: Goal) => `${money0(g.amount)} stretch goal by ${fmtDay(g.date)}`;

/** The KPI strip: revenue vs the stretch goal, prospects, waiting on Marco, open work, hours (only when recorded). */
export function kpis(s: DashboardSnapshot, st: ViewState): string {
  const goal = st.goal ?? GOAL_DEFAULT;
  const sum = summarize(s);
  const latest: Scorecard | null = s.scorecards[0] ?? null;
  const rev = sum.revenue;
  const pct = rev === null ? null : Math.min(100, Math.round((rev / goal.amount) * 100));
  const needs = needsYou(visible(s.communications, st.showTest)).length;
  const drafts = visible(s.communications, st.showTest).filter((c) => c.status === 'Draft prepared').length;
  const openProjects = visible(s.projects, st.showTest).filter((p) => p.stage !== 'Delivered' && p.stage !== 'Closed').length;
  const meter = rev === null ? ''
    : `<span class="meter" role="meter" aria-label="Revenue collected toward the stretch goal" aria-valuemin="0" aria-valuemax="${goal.amount}" aria-valuenow="${Math.min(rev, goal.amount)}" aria-valuetext="${esc(fmtMoney(rev))} of ${esc(money0(goal.amount))}"><span style="width:${pct}%"></span></span>`;
  const revKey = latest?.hasBody ? `scorecard:${latest.week}` : undefined;
  const h = latest?.hours;
  const hours = h && h.used !== null
    ? stat('Hours this week', `${h.used} h`, `Plan ${h.planned ?? CAPACITY.planned}, max ${h.max ?? CAPACITY.max}${latest?.hoursTapped ? ', logged by you' : ''}`, 'scorecards', '', latest?.hasBody ? `scorecard:${latest.week}` : undefined)
    : '';
  return `<section class="section" aria-labelledby="kpi-h">
${sectionHead('kpi-h', 'At a glance', latest ? `<span class="aside">Scorecard week of ${esc(fmtDay(latest.week))}</span>` : '<span class="aside">No scorecard yet</span>')}
<ul class="stats kpis">
${stat('Revenue collected', rev === null ? 'Unknown' : fmtMoney(rev), rev === null ? (latest ? 'Not in the latest scorecard' : 'No scorecard synced yet') : `of the ${goalLine(goal)}. Not a forecast.`, latest ? 'scorecards' : 'analytics', meter, revKey, rev === null)}
${stat('Prospects in play', String(sum.prospectsTracked), 'Not dropped or ruled out', 'pipeline')}
${stat('Waiting on you', String(needs), needs ? 'Approvals, follow-ups, ready to send' : 'Nothing waiting', 'overview')}
${stat('Open work', String(openProjects + drafts), `${openProjects} open ${openProjects === 1 ? 'project' : 'projects'}, ${drafts} ${drafts === 1 ? 'draft' : 'drafts'} in progress`, 'projects')}
${hours}
</ul>
<p class="note goal-note">${esc(goalLine(goal))} is a stretch target, not a forecast.${goal.isDefault ? '' : ` You set it on ${esc(fmtTime(goal.updatedAt!))}.`} <button type="button" class="linkish" data-goal-edit>Edit goal</button></p>
</section>`;
}

export function overview(s: DashboardSnapshot, st: ViewState): string {
  const sum = summarize(s);
  const needs = needsYou(visible(s.communications, st.showTest));
  const latest: Scorecard | null = s.scorecards[0] ?? null;
  const tally = [
    [sum.awaiting, 'awaiting your approval', 'warn'],
    [sum.followUps, sum.followUps === 1 ? 'follow-up needed' : 'follow-ups needed', 'alert'],
    [sum.approvedNotSent, 'approved, not sent', 'ok'],
  ] as const;
  const needList = needs.length
    ? `<ul class="list">${needs.map((c) => `<li class="item linked-item"><p class="item-title">${itemLink(`comm:${c.id}`, esc(c.who ?? c.title))} ${testBadge(c)}</p><p class="item-sub">${esc(c.title)}${c.channel ? ` · ${esc(c.channel)}` : ''} · ${esc(NEED_HINT[c.status] ?? '')}</p><div class="item-meta">${statusBadge(c.status, COMM_TONE[c.status], c.logged, c.fileStatus)}${c.updated ? `<time datetime="${esc(c.updated)}">${esc(fmtDay(c.updated))}</time>` : ''}${logButton(`comm:${c.id}`, c.who ?? c.title)}</div></li>`).join('')}</ul>`
    : `<div class="empty"><p class="empty-title">You're all caught up</p><p>Nothing is waiting on you. No draft needs approval and no follow-up is needed.</p></div>`;
  const hero = `<section class="card hero section" aria-labelledby="needs-h">
${sectionHead('needs-h', `Needs you${needs.length ? ` <span class="sr-only">:</span><span class="tab-n warn">${needs.length}</span>` : ''}`, needs.length ? '<a href="#communications" data-tab-link="communications">All messages</a>' : '')}
${needs.length ? `<div class="tally">${tally.filter(([n]) => n > 0).map(([n, l, tone]) => badge(`${n} ${l}`, tone)).join('')}</div>` : ''}
${needList}
<p class="note pad">Nothing on this page sends anything. Open a message to read the draft, then send it yourself.</p>
</section>`;
  const live = visible(s.prospects, st.showTest);
  const charts = `<div class="grid2">${revenueChart(sum.revenue, st.goal ?? GOAL_DEFAULT, latest?.week ?? null, true, !!latest?.funnel.revenue.tapped)}${pipelineChart(live)}</div>`;
  const funnelCard = latest
    ? `<section class="card card-pad section" aria-labelledby="funnel-h">${sectionHead('funnel-h', "This week's funnel", `<span class="aside">${latest.hasBody ? itemLink(`scorecard:${latest.week}`, 'Open the scorecard', '') : `Week of ${esc(fmtDay(latest.week))}`}</span>`)}${funnel(latest)}</section>`
    : `<section class="section" aria-labelledby="funnel-h">${sectionHead('funnel-h', 'Weekly funnel')}${emptyBox('No scorecard synced yet', 'The funnel appears after the first Monday scorecard is synced.')}</section>`;
  const fu = followupSection(st.due ?? [], st.followup ?? FOLLOWUP_DEFAULT, st.showTest, st.now ?? Date.now());
  return `<div class="stack">${hero}${fu}${kpis(s, st)}${charts}${funnelCard}${orphansSection(st.orphans ?? [], st.taps ?? [])}</div>`;
}

/** The nine funnel stages: label, a running-total bar, and aligned week / total columns. */
export function funnel(c: Scorecard): string {
  // bars show the running total, scaled to the largest known total (an unknown total never sets the scale)
  const max = Math.max(1, ...FUNNEL.filter((f) => f.key !== 'revenue').map((f) => c.funnel[f.key].total ?? 0));
  const rows = FUNNEL.map((f) => {
    const v = c.funnel[f.key];
    const money = f.key === 'revenue';
    const tot = money ? fmtMoney(v.total) : fmtNum(v.total);
    const wk = money ? fmtMoney(v.week) : fmtNum(v.week);
    const w = money || v.total === null ? 0 : Math.round((v.total / max) * 100);
    const unknown = !money && v.total === null;
    const mark = v.tapped ? ` <span class="tap-mark">${v.partial ? 'Logged by you. Earlier weeks unknown.' : 'Logged by you'}</span>` : '';
    return `<tr><th scope="row">${esc(f.label)}${mark}</th><td class="bar" aria-hidden="true"><span class="bar-track${unknown ? ' unknown' : ''}">${unknown ? '' : `<span style="width:${w}%"></span>`}</span></td><td class="num">${esc(wk)}</td><td class="num">${esc(tot)}</td></tr>`;
  }).join('');
  return `<table class="funnel"><caption class="sr-only">Funnel: this week and running total</caption><thead><tr><th scope="col"><span class="sr-only">Stage</span></th><th scope="col" class="bar"><span class="sr-only">Share</span></th><th scope="col" class="num">Week</th><th scope="col" class="num">Total</th></tr></thead><tbody>${rows}</tbody></table>
<p class="note">Bars show the running total. A hatched bar or a question mark means the scorecard says unknown.${FUNNEL.some((f) => c.funnel[f.key].tapped) ? ' Rows marked Logged by you use your taps for the weeks you logged, and the scorecard for the rest.' : ''}${c.synthetic ? ' No scorecard file for this week yet: only your taps are counted.' : ''}</p>`;
}

// ---------- scorecards ----------

/** 2.1: a week whose numbers include your taps says so in the history */
const weekLogged = (c: Scorecard) => (c.hoursTapped || FUNNEL.some((f) => c.funnel[f.key].weekTapped) ? '<span class="tap-mark">Logged by you</span>' : '');

export function scorecards(s: DashboardSnapshot, st: ViewState): string {
  if (!s.scorecards.length) return emptyBox('No weekly scorecards synced yet', 'They come from the Monday scorecard, one file per week.');
  const cur = s.scorecards.find((c) => c.week === st.week) ?? s.scorecards[0];
  const weeks = `<label class="field"><span>Week</span><select id="week-select">${s.scorecards.map((c) => `<option value="${esc(c.week)}"${c.week === cur.week ? ' selected' : ''}>Week of ${esc(fmtDay(c.week))}</option>`).join('')}</select></label>`;
  const h = cur.hours;
  const hrs = h.used === null && h.planned === null ? 'Unknown' : `${fmtNum(h.used)} used of ${fmtNum(h.planned ?? CAPACITY.planned)} planned, ${h.max ?? CAPACITY.max} max${cur.hoursTapped ? ' (logged by you)' : ''}`;
  const cols: Col[] = [{ label: 'Week' }, { label: 'Prospects', num: true }, { label: 'Outreach sent', num: true }, { label: 'Proposals', num: true }, { label: 'Clients', num: true }, { label: 'Revenue', num: true }];
  const history = table('Weekly history', cols, s.scorecards.map((c) => `<tr>${titleCell(esc(`Week of ${fmtDay(c.week)}`), weekLogged(c), '', `scorecard:${c.week}`)}${cell(cols[1], esc(fmtNum(c.funnel.prospects.week)))}${cell(cols[2], esc(fmtNum(c.funnel.sent.week)))}${cell(cols[3], esc(fmtNum(c.funnel.proposals.week)))}${cell(cols[4], esc(fmtNum(c.funnel.clients.week)))}${cell(cols[5], esc(fmtMoney(c.funnel.revenue.total)))}</tr>`), { title: '', body: '' });
  return `<div class="stack">
<div class="toolbar">${weeks}</div>
<div class="grid2">
<section class="card card-pad section" aria-labelledby="sc-h">${sectionHead('sc-h', 'Funnel')}${funnel(cur)}</section>
<section class="card card-pad section" aria-labelledby="sc2-h">${sectionHead('sc2-h', 'The week', cur.hasBody ? `<span class="aside">${itemLink(`scorecard:${cur.week}`, 'Open the scorecard', '')}</span>` : '')}
<dl class="facts"><dt>Hours</dt><dd>${esc(hrs)}</dd><dt>Blocker</dt><dd>${cur.blocker ? esc(cur.blocker) : 'None listed'}</dd><dt>Next action</dt><dd>${cur.next ? esc(cur.next) : 'None listed'}</dd></dl></section>
</div>
<section class="section" aria-labelledby="hist-h">${sectionHead('hist-h', 'History')}${history}</section>
</div>`;
}

// ---------- prospects ----------

function filterChips(name: string, all: readonly string[], counts: Map<string, number>, cur: string): string {
  const btn = (v: string, label: string, n: number) => `<button type="button" class="fchip" data-${name}="${esc(v)}" aria-pressed="${cur === v}">${esc(label)} <span class="n">${n}</span></button>`;
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return `<div class="chips" role="group" aria-label="Filter by status">${btn('', 'All', total)}${all.filter((s) => counts.get(s)).map((s) => btn(s, statusText(s), counts.get(s)!)).join('')}</div>`;
}
const countBy = <T>(xs: T[], k: (x: T) => string) => xs.reduce((m, x) => m.set(k(x), (m.get(k(x)) ?? 0) + 1), new Map<string, number>());

const P_COLS: Col[] = [{ label: 'Business' }, { label: 'Area' }, { label: 'Status', status: true }, { label: 'Found', num: true }, { label: 'By' }, { label: 'Confidence' }, { label: 'Note', wide: true }, LOG_COL];
export function prospects(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.prospects, st.showTest);
  const q = st.query.trim().toLowerCase();
  const rows = base.filter((p) => (!st.prospectStatus || p.status === st.prospectStatus) && (!q || `${p.name} ${p.area ?? ''} ${p.note ?? ''} ${p.by ?? ''}`.toLowerCase().includes(q)));
  return `<div class="stack">
<div class="toolbar has-search"><label class="field search"><span>Search</span><input id="q" type="search" value="${esc(st.query)}" placeholder="Name, area or note" autocomplete="off" /></label>${filterChips('pstatus', PROSPECT_STATUSES, countBy(base, (p) => p.status), st.prospectStatus)}</div>
<p class="count" aria-live="polite">${rows.length} of ${base.length} prospects</p>
${table('Prospects', P_COLS, rows.map(prospectRow), base.length ? { title: 'No prospects match', body: 'Try another status or clear the search.' } : { title: 'No prospects synced yet', body: 'Prospect briefs show up here after the next sync.' })}
</div>`;
}
function prospectRow(p: Prospect): string {
  const b = statusBadge(p.status, PROSPECT_TONE[p.status], p.logged, p.fileStatus);
  return `<tr>${titleCell(esc(p.name), testBadge(p), b, `prospect:${p.id}`)}${cell(P_COLS[1], p.area ? esc(p.area) : dash)}${cell(P_COLS[2], b)}${cell(P_COLS[3], esc(fmtDay(p.found)))}${cell(P_COLS[4], p.by ? esc(p.by) : dash)}${cell(P_COLS[5], p.confidence ? esc(p.confidence) : dash)}${cell(P_COLS[6], p.note ? esc(p.note) : dash)}${cell(LOG_COL, logButton(`prospect:${p.id}`, p.name))}</tr>`;
}

// ---------- communications ----------

const C_COLS: Col[] = [{ label: 'To' }, { label: 'Message' }, { label: 'Channel' }, { label: 'Status', status: true }, { label: 'Updated', num: true }, { label: 'By' }, LOG_COL];
export function communications(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.communications, st.showTest);
  const order = (c: Communication) => COMM_STATUSES.indexOf(c.status);
  const rows = base.filter((c) => !st.commStatus || c.status === st.commStatus).sort((a, b) => order(a) - order(b) || (b.updated ?? '').localeCompare(a.updated ?? ''));
  return `<div class="stack">
<div class="toolbar">${filterChips('cstatus', COMM_STATUSES, countBy(base, (c) => c.status), st.commStatus)}</div>
<p class="note">Statuses come from the files the bots write. Open a row to read the draft. Nothing is sent from this page; only you send a client message. Chat history isn't synced, only the files.</p>
${table('Communications', C_COLS, rows.map(commRow), base.length ? { title: 'No messages with that status', body: 'Pick another status to see more.' } : { title: 'No client messages synced yet', body: 'Drafts and sent messages show up here after the next sync.' })}
</div>`;
}
function commRow(c: Communication): string {
  const b = statusBadge(c.status, COMM_TONE[c.status], c.logged, c.fileStatus);
  return `<tr>${titleCell(c.who ? esc(c.who) : 'Unknown', testBadge(c), b, `comm:${c.id}`)}${cell(C_COLS[1], esc(c.title))}${cell(C_COLS[2], c.channel ? esc(c.channel) : dash)}${cell(C_COLS[3], b)}${cell(C_COLS[4], esc(fmtDay(c.updated)))}${cell(C_COLS[5], c.by ? esc(c.by) : dash)}${cell(LOG_COL, logButton(`comm:${c.id}`, c.who ?? c.title))}</tr>`;
}

// ---------- projects ----------

const J_COLS: Col[] = [{ label: 'Project' }, { label: 'Client' }, { label: 'Stage', status: true }, { label: 'Value', num: true }, { label: 'Updated', num: true }, LOG_COL];
export function projects(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.projects, st.showTest);
  const order = (p: Project) => PROJECT_STAGES.indexOf(p.stage);
  const rows = [...base].sort((a, b) => order(a) - order(b) || (b.updated ?? '').localeCompare(a.updated ?? ''));
  return `<div class="stack">${table('Projects and proposals', J_COLS, rows.map((p) => {
    const b = statusBadge(p.stage, PROJECT_TONE[p.stage], p.logged, p.fileStatus);
    return `<tr>${titleCell(esc(p.title), testBadge(p), b, `project:${p.id}`)}${cell(J_COLS[1], p.client ? esc(p.client) : dash)}${cell(J_COLS[2], b)}${cell(J_COLS[3], esc(fmtMoney(p.value)))}${cell(J_COLS[4], esc(fmtDay(p.updated)))}${cell(LOG_COL, logButton(`project:${p.id}`, p.title))}</tr>`;
  }), { title: 'No projects or proposals synced yet', body: 'Scopes and proposals show up here after the next sync.' })}</div>`;
}

export function testCount(s: DashboardSnapshot): number {
  return [...s.prospects, ...s.communications, ...s.projects, ...(s.shelf ?? [])].filter((x) => x.test).length;
}

// ---------- 2.0: pipeline board ----------

const PROSPECT_HINT: Record<string, string> = {
  New: 'Just found', 'In review': 'Bots are checking', Recommended: 'Worth a look', 'Outreach drafted': 'A draft waits for you',
  Contacted: 'You reached out', 'Not a fit': 'Ruled out', Dropped: 'Dropped',
};
export function pipeline(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.prospects, st.showTest);
  const projs = visible(s.projects, st.showTest);
  if (!base.length && !projs.length) return emptyBox('Nothing in the pipeline yet', 'Prospect briefs and proposals show up here after the next sync.');
  const col = (title: string, hint: string, cards: string[], id: string) => `<section class="kcol" aria-labelledby="${id}"><h3 id="${id}" class="kcol-h"><span>${esc(title)}</span><span class="tab-n">${cards.length}</span></h3><p class="kcol-hint">${esc(hint)}</p>${cards.length ? `<ul class="kcards">${cards.join('')}</ul>` : '<p class="kempty">None</p>'}</section>`;
  const pcard = (p: Prospect) => `<li class="kcard">${itemLink(`prospect:${p.id}`, `<span class="kname">${esc(p.name)}</span>`, 'kcard-link')}<span class="kmeta">${[p.area, p.found ? fmtDay(p.found) : null, p.confidence ? `confidence ${p.confidence}` : null].filter(Boolean).map(esc).join(' · ') || 'No details'}</span>${testBadge(p)}</li>`;
  const jcard = (p: Project) => `<li class="kcard">${itemLink(`project:${p.id}`, `<span class="kname">${esc(p.title)}</span>`, 'kcard-link')}<span class="kmeta">${[p.client, p.updated ? fmtDay(p.updated) : null, p.value !== null ? fmtMoney(p.value) : null].filter(Boolean).map(esc).join(' · ') || 'No details'}</span>${testBadge(p)}</li>`;
  const pcols = PROSPECT_STATUSES.map((stt, i) => col(stt, PROSPECT_HINT[stt], base.filter((p) => p.status === stt).map(pcard), `kp-${i}`)).join('');
  const jcols = PROJECT_STAGES.filter((stg) => projs.some((p) => p.stage === stg) || ['Scoping', 'Proposal', 'Proposal sent', 'Active'].includes(stg))
    .map((stg, i) => col(stg, '', projs.filter((p) => p.stage === stg).map(jcard), `kj-${i}`)).join('');
  return `<div class="stack">
<section class="section" aria-labelledby="board-h">${sectionHead('board-h', 'Prospects by stage', '<span class="aside">Scroll sideways for every stage</span>')}<div class="kanban" role="region" aria-labelledby="board-h" tabindex="0">${pcols}</div></section>
<section class="section" aria-labelledby="board2-h">${sectionHead('board2-h', 'Projects by stage')}<div class="kanban" role="region" aria-labelledby="board2-h" tabindex="0">${jcols}</div></section>
<p class="note">Read only. Stages come from the bot briefs and message status lines. Moving a card happens in the files, not here.</p>
</div>`;
}

// ---------- 2.0: analytics ----------

export function analytics(s: DashboardSnapshot, st: ViewState): string {
  const sum = summarize(s);
  const latest = s.scorecards[0] ?? null;
  return `<div class="stack">
<p class="note">Charts use synced facts plus what you log here. Hatched means unknown, never zero. A figure marked Logged by you uses your taps for the weeks you logged, and the scorecard for the rest. Every chart has its numbers one click away.</p>
<div class="grid2">${revenueChart(sum.revenue, st.goal ?? GOAL_DEFAULT, latest?.week ?? null, true, !!latest?.funnel.revenue.tapped)}${messageMixChart(visible(s.communications, st.showTest))}</div>
<div class="grid2">${funnelChart(latest)}${pipelineChart(visible(s.prospects, st.showTest))}</div>
${trendChart(s.scorecards)}
</div>`;
}

// ---------- 2.0: freelancer shelf ----------

export function shelf(s: DashboardSnapshot, st: ViewState): string {
  const items = visible(s.shelf ?? [], st.showTest);
  const groups = SHELF_GROUPS.map((g) => [g, items.filter((i) => i.group === g)] as const).filter(([, xs]) => xs.length);
  const files = groups.length
    ? groups.map(([g, xs], gi) => `<section class="section" aria-labelledby="sh-${gi}">${sectionHead(`sh-${gi}`, esc(g), `<span class="aside">${xs.length}</span>`)}<ul class="shelf-list">${xs.map((f) => `<li class="card shelf-item">${itemLink(`file:${f.id}`, `<span class="kname">${esc(f.title)}</span>`, 'kcard-link')}<span class="kmeta">${esc(f.source ?? '')}${f.updated ? ` · ${esc(fmtDay(f.updated))}` : ''}</span>${testBadge(f)}</li>`).join('')}</ul></section>`).join('')
    : emptyBox('No files on the shelf yet', 'The pitch package, scorecard format, scopes and the payments plan show up here after the next sync.');
  return `<div class="shelf-grid">
<div class="stack">${sectionHead('shelf-h', 'Your files', '<span class="aside">Read only, synced from the box</span>')}${files}
<p class="note">No invoices or payments live here. The payments notes are plans the bots wrote, nothing more.</p></div>
<aside class="card card-pad notes-panel" aria-labelledby="notes-h">
<div class="section-head"><h2 id="notes-h">Notes and checklist</h2><span class="badge tone-plain"><span class="dot" aria-hidden="true"></span>On this device only</span></div>
<p class="note">Saved in this browser only. Not synced, not backed up, and the bots can't see it.</p>
<label class="field"><span>Notes</span><textarea id="notes-text" rows="6" maxlength="20000" placeholder="Anything you want to remember"></textarea></label>
<form id="check-add" class="check-add"><label class="field grow"><span>New checklist item</span><input id="check-new" type="text" maxlength="200" autocomplete="off" /></label><button type="submit" class="btn">Add</button></form>
<ul id="check-list" class="check-list" aria-label="Checklist"></ul>
<p id="notes-status" class="note" aria-live="polite"></p>
</aside>
</div>`;
}

export function tabBody(s: DashboardSnapshot, st: ViewState): string {
  switch (st.tab) {
    case 'scorecards': return scorecards(s, st);
    case 'prospects': return prospects(s, st);
    case 'communications': return communications(s, st);
    case 'projects': return projects(s, st);
    case 'pipeline': return pipeline(s, st);
    case 'analytics': return analytics(s, st);
    case 'shelf': return shelf(s, st);
    default: return overview(s, st);
  }
}
