// 1.8.0 dashboard: pure HTML builders. Every value from the snapshot goes through esc(),
// so the page never renders markup from data. No DOM access here, so node can test it.
// Every row, card and KPI with a source links to its item (#<kind>:<id>), which opens the drawer.
// 3.0: four tabs. Today (next steps, follow-ups, the week), Work (prospects and projects as a board
// or a list), Messages, Scorecards. Reference files open from the menu and from search.
import {
  COMM_STATUSES, FUNNEL, statusText, GOAL_DEFAULT, PROJECT_STAGES, PROSPECT_STATUSES, SHELF_GROUPS, summarize,
  type Communication, type DashboardResponse, type DashboardSnapshot, type Goal, type Project, type Prospect, type Scorecard,
} from '../dashboard-model';
import { FOLLOWUP_DEFAULT, type FollowupDue, type FollowupRule, type ItemLog, type Tap } from '../dashboard-taps';
import { followupSection, logButton, orphansSection, statusBadge } from './taps-view';
import { menuBtn } from './board-view';
import type { Board, BoardKind } from '../board';
import { boardHtml, needsCount, prospectsHtml, syncItems } from './board-view';
import { approvalExtraCount, approvalInboxHtml, jobsSectionHtml } from './jobs-view';
import { COPY } from './copy';

export const TABS = [
  { id: 'today', label: COPY.tabs.today },
  { id: 'work', label: COPY.tabs.work },
  { id: 'messages', label: COPY.tabs.messages },
  { id: 'scorecards', label: COPY.tabs.scorecards },
] as const;
export type TabId = (typeof TABS)[number]['id'];
export type WorkView = 'board' | 'list';
/** Old links keep working: each 2.x tab maps to where its content lives now. */
export const LEGACY_TABS: Record<string, { tab: TabId; kind?: BoardKind; view?: WorkView }> = {
  overview: { tab: 'today' }, analytics: { tab: 'scorecards' }, communications: { tab: 'messages' },
  pipeline: { tab: 'work', view: 'board' }, prospects: { tab: 'work', kind: 'prospect', view: 'list' }, projects: { tab: 'work', kind: 'project', view: 'list' },
};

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
  /** 2.2: the board after your moves and edits, which board and stage shows, and the rest of the 2.2 response. */
  board?: Board | null;
  boardKind?: BoardKind;
  stage?: string;
  res?: DashboardResponse | null;
  /** 3.0: Work shows a board or a list; each board column shows 5 cards a page (key: "<kind>:<column>"). */
  workView?: WorkView;
  colPage?: Record<string, number>;
}

/** Marco's weekly capacity: 24 planned hours, 30 max. Shown only next to hours a scorecard recorded.
 *  2.3: always these numbers; a scorecard's own planned/max (old briefs said 10 and 15) no longer overrides them. */
export const CAPACITY = { planned: 24, max: 30 } as const;
const CAP = `${CAPACITY.planned} planned / ${CAPACITY.max} max`;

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
export const PROSPECT_TONE: Record<string, Tone> = {
  New: 'plain', 'In review': 'info', Recommended: 'ok', 'Outreach drafted': 'warn', Contacted: 'info', 'Not a fit': 'plain', Dropped: 'plain',
};
export const PROJECT_TONE: Record<string, Tone> = {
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
  if (!res.snapshot || res.receivedAt === null) return COPY.noSync;
  const ago = Math.max(0, res.now - res.receivedAt);
  const h = Math.floor(ago / 3_600_000);
  const rel = ago < 90_000 ? 'just now' : h < 1 ? `${Math.round(ago / 60_000)} min ago` : h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`;
  return COPY.synced(rel, fmtTime(res.receivedAt));
}

export function exampleBanner(s: DashboardSnapshot | null): string {
  if (!s?.example) return '';
  return `<div class="banner example" role="note">${esc(COPY.example)}</div>`;
}

export function noData(): string {
  return `<section class="card empty-state" aria-labelledby="empty-h">
<h2 id="empty-h">${esc(COPY.noDataTitle)}</h2>
<p>${esc(COPY.noDataBody)}</p>
<p class="note">${COPY.noDataCmd}</p>
</section>`;
}

/** Counts in the tab bar: next steps on Today, work in play, messages. */
export function tabCounts(s: DashboardSnapshot | null, showTest: boolean, st?: ViewState): Partial<Record<TabId, { n: number }>> {
  if (!s) return {};
  const needs = needsYou(visible(s.communications, showTest)).length + needsCount(st?.res?.sync, st?.board ?? null)
    + approvalExtraCount(s, st?.res, showTest);
  const live = visible(s.prospects, showTest).filter((p) => p.status !== 'Dropped' && p.status !== 'Not a fit').length
    + visible(s.projects, showTest).filter((p) => p.stage !== 'Delivered' && p.stage !== 'Closed').length;
  return {
    today: needs ? { n: needs } : undefined,
    work: live ? { n: live } : undefined,
    messages: { n: visible(s.communications, showTest).length },
  };
}

// ---------- today ----------

const NEED_ORDER = ["Awaiting Marco's approval", 'Follow-up required', 'Approved'];
export function needsYou(comms: Communication[]): Communication[] {
  return comms
    .filter((c) => NEED_ORDER.includes(c.status))
    .sort((a, b) => NEED_ORDER.indexOf(a.status) - NEED_ORDER.indexOf(b.status) || (b.updated ?? '').localeCompare(a.updated ?? ''));
}
function stat(label: string, value: string, note: string, href?: string, extra = '', key?: string, unknown = false): string {
  const inner = `<span class="stat-label">${esc(label)}</span><span class="stat-value${unknown ? ' unk' : ''}">${esc(value)}</span><span class="stat-note">${esc(note)}</span>${extra}`;
  if (key) return `<li><a class="card stat" href="${esc(itemHref(key))}" data-item="${esc(key)}">${inner}</a></li>`;
  return href
    ? `<li><a class="card stat" href="#${href}" data-tab-link="${href}">${inner}</a></li>`
    : `<li><div class="card stat">${inner}</div></li>`;
}

const money0 = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
/** "Our target: $5,000 by Jun 30, 2027." */
export const goalLine = (g: Goal) => COPY.goalLine(money0(g.amount), fmtDay(g.date));

/** The KPI strip: revenue vs the stretch goal, prospects, waiting on Marco, open work, hours (only when recorded). */
export function kpis(s: DashboardSnapshot, st: ViewState): string {
  const goal = st.goal ?? GOAL_DEFAULT;
  const sum = summarize(s);
  const latest: Scorecard | null = s.scorecards[0] ?? null;
  const rev = sum.revenue;
  const pct = rev === null ? null : Math.min(100, Math.round((rev / goal.amount) * 100));
  const drafts = visible(s.communications, st.showTest).filter((c) => c.status === 'Draft prepared').length;
  const openProjects = visible(s.projects, st.showTest).filter((p) => p.stage !== 'Delivered' && p.stage !== 'Closed').length;
  const meter = rev === null ? ''
    : `<span class="meter" role="meter" aria-label="Revenue collected toward the stretch goal" aria-valuemin="0" aria-valuemax="${goal.amount}" aria-valuenow="${Math.min(rev, goal.amount)}" aria-valuetext="${esc(fmtMoney(rev))} of ${esc(money0(goal.amount))}"><span data-w="${pct}"></span></span>`;
  const revKey = latest?.hasBody ? `scorecard:${latest.week}` : undefined;
  const h = latest?.hours;
  const hours = h && h.used !== null
    ? stat(COPY.hoursWeek, `${h.used} h`, `${CAP}${latest?.hoursTapped ? ', logged by you' : ''}`, 'scorecards', '', latest?.hasBody ? `scorecard:${latest.week}` : undefined)
    : '';
  return `<section class="section" aria-labelledby="kpi-h">
${sectionHead('kpi-h', COPY.thisWeek, `<span class="aside">${esc(latest ? COPY.weekOf(fmtDay(latest.week)) : COPY.noScorecard)}</span>`)}
<ul class="stats kpis">
${stat(COPY.revenue, rev === null ? 'Unknown' : fmtMoney(rev), rev === null ? COPY.revenueUnknown(!!latest) : `of ${money0(goal.amount)}`, 'scorecards', meter, revKey, rev === null)}
${stat(COPY.inPlay, String(sum.prospectsTracked), COPY.inPlayNote, 'work')}
${stat(COPY.openWork, String(openProjects + drafts), COPY.openWorkNote(openProjects, drafts), 'work')}
${hours}
</ul>
<p class="note goal-note">${esc(goalLine(goal))}${goal.isDefault ? '' : esc(COPY.goalSetOn(fmtTime(goal.updatedAt!)))} <button type="button" class="linkish" data-goal-edit>${esc(COPY.editGoal)}</button></p>
</section>`;
}

export function today(s: DashboardSnapshot, st: ViewState): string {
  const needs = needsYou(visible(s.communications, st.showTest));
  const sync = syncItems(st.res?.sync);
  const extra = needsCount(st.res?.sync, st.board ?? null);
  const nc = st.board?.conflicts.length ?? 0;
  const callList = nc ? `<p class="item">${badge(COPY.needsCall, 'warn')} ${esc(COPY.conflicts(nc))} <a href="#work" data-tab-link="work" data-work-board>${esc(COPY.openConflicts(nc))}</a></p>` : '';
  const needList = needs.length
    ? `<ul class="list">${needs.map((c) => `<li class="item linked-item"><p class="item-title">${itemLink(`comm:${c.id}`, esc(c.who ?? c.title))} ${testBadge(c)}</p><div class="item-line"><p class="item-sub">${esc(c.title)}</p>${statusBadge(c.status, COMM_TONE[c.status], c.logged, c.fileStatus)}${c.updated ? `<time datetime="${esc(c.updated)}">${esc(fmtDay(c.updated))}</time>` : ''}</div><div class="item-meta"><span class="row-acts">${logButton(`comm:${c.id}`, c.who ?? c.title)}${menuBtn(`comm:${c.id}`, `${c.who ?? 'Unknown'}: ${c.title}`)}</span></div></li>`).join('')}</ul>`
    : sync || callList ? '' : `<div class="empty"><p class="empty-title">${esc(COPY.caughtUpTitle)}</p><p>${esc(COPY.caughtUpBody)}</p></div>`;
  const hero = `<section class="card hero section" aria-labelledby="needs-h">
${sectionHead('needs-h', `${esc(COPY.needsYou)}${needs.length + extra ? ` <span class="sr-only">:</span><span class="tab-n warn">${needs.length + extra}</span>` : ''}`, needs.length ? `<a href="#messages" data-tab-link="messages">${esc(COPY.allMessages)}</a>` : '')}
${sync}${callList}${needList}
</section>`;
  const fu = followupSection(st.due ?? [], st.followup ?? FOLLOWUP_DEFAULT, st.showTest, st.now ?? Date.now());
  // 3.1: the approval inbox sits on top; the next-steps count lives in the Needs you heading
  // only, the goal in the KPI strip only, the funnel on Scorecards
  return `<div class="stack">${approvalInboxHtml(s, st.res, st.showTest)}${hero}${fu}${kpis(s, st)}${orphansSection(st.orphans ?? [], st.taps ?? [])}</div>`;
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
    return `<tr><th scope="row">${esc(f.label)}${mark}</th><td class="bar" aria-hidden="true"><span class="bar-track${unknown ? ' unknown' : ''}">${unknown ? '' : `<span data-w="${w}"></span>`}</span></td><td class="num">${esc(wk)}</td><td class="num">${esc(tot)}</td></tr>`;
  }).join('');
  return `<table class="funnel"><caption class="sr-only">Funnel: this week and running total</caption><thead><tr><th scope="col"><span class="sr-only">Stage</span></th><th scope="col" class="bar"><span class="sr-only">Share</span></th><th scope="col" class="num">Week</th><th scope="col" class="num">Total</th></tr></thead><tbody>${rows}</tbody></table>
<p class="note">${esc(COPY.funnelNote)}${FUNNEL.some((f) => c.funnel[f.key].tapped) ? esc(COPY.funnelTapped) : ''}${c.synthetic ? esc(COPY.funnelSynthetic) : ''}</p>`;
}

// ---------- scorecards ----------

/** 2.1: a week whose numbers include your taps says so in the history */
const weekLogged = (c: Scorecard) => (c.hoursTapped || FUNNEL.some((f) => c.funnel[f.key].weekTapped) ? '<span class="tap-mark">Logged by you</span>' : '');

export function scorecards(s: DashboardSnapshot, st: ViewState): string {
  const goal = st.goal ?? GOAL_DEFAULT;
  const rev = summarize(s).revenue;
  const logged = !!s.scorecards[0]?.funnel.revenue.tapped;
  const goalCard = `<section class="card card-pad section" aria-labelledby="goal-h"><h2 id="goal-h">${esc(COPY.revenue)}</h2>
<p class="big${rev === null ? ' unk' : ''}">${rev === null ? 'Unknown' : esc(fmtMoney(rev))} <span class="of">of ${esc(money0(goal.amount))}</span></p>
<p class="note goal-note">${esc(goalLine(goal))}${logged ? esc(COPY.includesPaid) : ''} <button type="button" class="linkish" data-goal-edit>${esc(COPY.editGoal)}</button></p>
</section>`;
  if (!s.scorecards.length) return `<div class="stack">${goalCard}${emptyBox(COPY.scorecardsNoneTitle, COPY.scorecardsNoneBody)}</div>`;
  const cur = s.scorecards.find((c) => c.week === st.week) ?? s.scorecards[0];
  const weeks = `<label class="field"><span>Week</span><select id="week-select">${s.scorecards.map((c) => `<option value="${esc(c.week)}"${c.week === cur.week ? ' selected' : ''}>Week of ${esc(fmtDay(c.week))}</option>`).join('')}</select></label>`;
  const h = cur.hours;
  const hrs = h.used === null ? 'Unknown' : `${fmtNum(h.used)} used, ${CAP}${cur.hoursTapped ? ' (logged by you)' : ''}`;
  const cols: Col[] = [{ label: 'Week' }, { label: 'Prospects', num: true }, { label: 'Outreach sent', num: true }, { label: 'Proposals', num: true }, { label: 'Clients', num: true }, { label: 'Revenue', num: true }];
  const history = table('Weekly history', cols, s.scorecards.map((c) => `<tr>${titleCell(esc(`Week of ${fmtDay(c.week)}`), weekLogged(c), '', `scorecard:${c.week}`)}${cell(cols[1], esc(fmtNum(c.funnel.prospects.week)))}${cell(cols[2], esc(fmtNum(c.funnel.sent.week)))}${cell(cols[3], esc(fmtNum(c.funnel.proposals.week)))}${cell(cols[4], esc(fmtNum(c.funnel.clients.week)))}${cell(cols[5], esc(fmtMoney(c.funnel.revenue.total)))}</tr>`), { title: '', body: '' });
  return `<div class="stack">
${goalCard}
<div class="toolbar">${weeks}</div>
<div class="grid2">
<section class="card card-pad section" aria-labelledby="sc-h">${sectionHead('sc-h', 'Funnel')}${funnel(cur)}</section>
<section class="card card-pad section" aria-labelledby="sc2-h">${sectionHead('sc2-h', COPY.theWeek, cur.hasBody ? `<span class="aside">${itemLink(`scorecard:${cur.week}`, COPY.openScorecard, '')}</span>` : '')}
<dl class="facts"><dt>Hours</dt><dd>${esc(hrs)}</dd><dt>Blocker</dt><dd>${cur.blocker ? esc(cur.blocker) : COPY.noneListed}</dd><dt>Your next step</dt><dd>${cur.next ? esc(cur.next) : COPY.noneListed}</dd></dl></section>
</div>
<section class="section" aria-labelledby="hist-h">${sectionHead('hist-h', 'History')}${history}</section>
</div>`;
}

// ---------- prospects ----------

export function filterChips(name: string, all: readonly string[], counts: Map<string, number>, cur: string): string {
  const btn = (v: string, label: string, n: number) => `<button type="button" class="fchip" data-${name}="${esc(v)}" aria-pressed="${cur === v}">${esc(label)} <span class="n">${n}</span></button>`;
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return `<div class="chips" role="group" aria-label="Filter by status">${btn('', 'All', total)}${all.filter((s) => counts.get(s)).map((s) => btn(s, statusText(s), counts.get(s)!)).join('')}</div>`;
}
export const countBy = <T>(xs: T[], k: (x: T) => string) => xs.reduce((m, x) => m.set(k(x), (m.get(k(x)) ?? 0) + 1), new Map<string, number>());

export const prospects = (s: DashboardSnapshot, st: ViewState) => prospectsHtml(visible(s.prospects, st.showTest), st.query, st.prospectStatus, st.board ?? null);

// ---------- messages ----------

const C_COLS: Col[] = [{ label: 'To' }, { label: 'Message' }, { label: 'Channel' }, { label: 'Status', status: true }, { label: 'Updated', num: true }, { label: 'By' }, LOG_COL];
export function messages(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.communications, st.showTest);
  const order = (c: Communication) => COMM_STATUSES.indexOf(c.status);
  const rows = base.filter((c) => !st.commStatus || c.status === st.commStatus).sort((a, b) => order(a) - order(b) || (b.updated ?? '').localeCompare(a.updated ?? ''));
  const gone = (st.res?.deleted ?? []).filter((d) => d.key.startsWith('comm:'));
  return `<div class="stack">
<div class="toolbar">${filterChips('cstatus', COMM_STATUSES, countBy(base, (c) => c.status), st.commStatus)}</div>
${table('Client messages', C_COLS, rows.map(commRow), base.length ? { title: COPY.noStatusTitle, body: COPY.noStatusBody } : { title: COPY.noMessagesTitle, body: COPY.noMessagesBody })}
${gone.length ? `<p class="note">${esc(COPY.deletedHere(gone.map((d) => d.title).join(', ')))}</p>` : ''}
</div>`;
}
function commRow(c: Communication): string {
  const b = statusBadge(c.status, COMM_TONE[c.status], c.logged, c.fileStatus);
  return `<tr>${titleCell(c.who ? esc(c.who) : 'Unknown', testBadge(c), b, `comm:${c.id}`)}${cell(C_COLS[1], esc(c.title))}${cell(C_COLS[2], c.channel ? esc(c.channel) : dash)}${cell(C_COLS[3], b)}${cell(C_COLS[4], esc(fmtDay(c.updated)))}${cell(C_COLS[5], c.by ? esc(c.by) : dash)}${cell(LOG_COL, `<span class="row-acts">${logButton(`comm:${c.id}`, c.who ?? c.title)}${menuBtn(`comm:${c.id}`, `${c.who ?? 'Unknown'}: ${c.title}`)}</span>`)}</tr>`;
}

// ---------- projects ----------

const J_COLS: Col[] = [{ label: 'Project' }, { label: 'Client' }, { label: 'Stage', status: true }, { label: 'Value', num: true }, { label: 'Updated', num: true }, LOG_COL];
export function projects(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.projects, st.showTest);
  const order = (p: Project) => PROJECT_STAGES.indexOf(p.stage);
  const rows = [...base].sort((a, b) => order(a) - order(b) || (b.updated ?? '').localeCompare(a.updated ?? ''));
  return `<div class="stack">${table('Projects and proposals', J_COLS, rows.map((p) => {
    const b = statusBadge(p.stage, PROJECT_TONE[p.stage], p.logged, p.fileStatus);
    return `<tr>${titleCell(esc(p.title), testBadge(p), b, `project:${p.id}`)}${cell(J_COLS[1], p.client ? esc(p.client) : dash)}${cell(J_COLS[2], b)}${cell(J_COLS[3], esc(fmtMoney(p.value)))}${cell(J_COLS[4], esc(fmtDay(p.updated)))}${cell(LOG_COL, `<span class="row-acts">${logButton(`project:${p.id}`, p.title)}${menuBtn(`project:${p.id}`, p.title)}</span>`)}</tr>`;
  }), { title: COPY.noProjectsTitle, body: COPY.noProjectsBody })}</div>`;
}

export function testCount(s: DashboardSnapshot): number {
  return [...s.prospects, ...s.communications, ...s.projects, ...(s.shelf ?? [])].filter((x) => x.test).length;
}

// ---------- work: prospects and projects, as a board or a list ----------

export function work(s: DashboardSnapshot, st: ViewState): string {
  const kind = st.boardKind ?? 'prospect', view = st.workView ?? 'board';
  const pill = (attr: string, v: string, label: string, on: boolean) => `<button type="button" class="fchip" ${attr}="${v}" aria-pressed="${on}">${esc(label)}</button>`;
  // Phone: the view switch is icons only (the label stays for wider screens and as the aria-label),
  // and Add drops to "+ Add", so kind + view + Add fit one compact toolbar row.
  const viewPill = (v: WorkView, label: string, path: string) => `<button type="button" class="fchip view-btn" data-view="${v}" aria-pressed="${view === v}" aria-label="${esc(label)} view" title="${esc(label)} view"><svg class="ic view-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg><span class="view-lbl">${esc(label)}</span></button>`;
  const bar = `<div class="work-bar"><div class="chips seg-kind" role="group" aria-label="Show">${pill('data-board', 'prospect', COPY.prospects, kind === 'prospect')}${pill('data-board', 'project', COPY.projects, kind === 'project')}</div><div class="work-bar-acts"><div class="chips seg-view" role="group" aria-label="View">${viewPill('board', COPY.board, 'M5 4v16M12 4v10M19 4v13')}${viewPill('list', COPY.list, 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01')}</div><button type="button" class="btn btn-sm btn-primary add-prospect" data-add-prospect aria-haspopup="dialog" aria-label="${esc(COPY.addProspect)}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span class="add-lbl-full">${esc(COPY.addProspect)}</span><span class="add-lbl-short" aria-hidden="true">Add</span></button></div></div>`;
  const body = view === 'list'
    ? kind === 'prospect' ? prospects(s, st) : projects(s, st)
    : st.board ? boardHtml(st.board, kind, st.stage ?? '', st.showTest, st.res?.deleted, st.colPage) : noData();
  // 3.1: Jobs above the board/list, no extra pill row
  return `<div class="stack work-stack">${jobsSectionHtml(st.res)}${bar}${body}</div>`;
}

// ---------- reference files (3.0: was the Shelf tab; opens from the menu and from search) ----------

export function filesHtml(s: DashboardSnapshot | null, showTest: boolean): string {
  const items = visible(s?.shelf ?? [], showTest);
  const groups = SHELF_GROUPS.map((g) => [g, items.filter((i) => i.group === g)] as const).filter(([, xs]) => xs.length);
  if (!groups.length) return `<p class="note">${esc(COPY.filesNone)}</p>`;
  return `${groups.map(([g, xs], gi) => `<section class="files-group" aria-labelledby="fg-${gi}"><h3 id="fg-${gi}">${esc(g)} <span class="n">${xs.length}</span></h3><ul class="files-list">${xs.map((f) => `<li><a class="file-link" href="${esc(itemHref(`file:${f.id}`))}" data-item="${esc(`file:${f.id}`)}" data-close><span class="kname">${esc(f.title)}</span><span class="kmeta">${esc(f.source ?? '')}${f.updated ? ` · ${esc(fmtDay(f.updated))}` : ''}</span></a>${testBadge(f)}</li>`).join('')}</ul></section>`).join('')}<p class="note">${esc(COPY.filesNote)}</p>`;
}

export function tabBody(s: DashboardSnapshot, st: ViewState): string {
  switch (st.tab) {
    case 'scorecards': return scorecards(s, st);
    case 'messages': return messages(s, st);
    case 'work': return work(s, st);
    default: return today(s, st);
  }
}
