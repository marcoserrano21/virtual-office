// 1.8.0 dashboard: pure HTML builders. Every value from the snapshot goes through esc(),
// so the page never renders markup from data. No DOM access here, so node can test it.
// Every row, card and KPI with a source links to its item (#<kind>:<id>), which opens the drawer.
// 3.0: four tabs. Today (next steps, follow-ups, the week), Work (prospects and projects as a board
// or a list), Messages, Scorecards. Reference files open from the menu and from search.
import { lanesFromBots, lanesFromFeed, liveOpsHtml } from './live-ops';
import {
  COMM_STATUSES, FUNNEL, statusText, GOAL_DEFAULT, PROJECT_STAGES, PROSPECT_STATUSES, SHELF_GROUPS, summarize,
  type Communication, type DashboardResponse, type DashboardSnapshot, type Goal, type Project, type Prospect, type Scorecard,
} from '../dashboard-model';
import { duplicateGroups, freshnessSla, runnerSla, messengerFallback, rateLabel } from '../audit-fixes';
import { FOLLOWUP_DEFAULT, type FollowupDue, type FollowupRule, type ItemLog, type Tap } from '../dashboard-taps';
import { logButton, orphansSection, statusBadge } from './taps-view';
import { menuBtn } from './board-view';
import type { Board, BoardKind } from '../board';
import { boardHtml, prospectsHtml } from './board-view';
import { approvalInboxHtml, inboxCount, inboxItems, jobsOf, jobsSectionHtml, moneyCents, overdueCount, overdueHtml, sprintLabel } from './jobs-view';
import { MESSAGE_TEMPLATES, SEND_CHANNELS, SEND_KINDS, SEND_OUTCOMES, ageLabel, autoScorecards, outstandingCents, paidTotalCents, renderTemplate, type AutoWeek } from '../ops';
import type { InvoiceFact } from '../ops';
import { isStale } from '../sync-guard';
import { COPY } from './copy';
import { insightsSectionHtml } from './insights-view';
import { etToday } from '../proposal';
import type { JobFull } from '../job';
import { buildMessageRecords, filterMessages, groupMessageThreads, MESSAGE_STATUS_KINDS, MESSAGE_STATUS_LABELS, paginateMessages, sortMessages, threadPage, type MessageRecord, type MessageThread, type ThreadToolState } from '../messages-model';
import { buildCalendarEvents, todayInTz } from '../calendar-model';
import {
  ACTIVITY_CHANNELS, ACTIVITY_STATUSES, ACTIVITY_STATUS_LABELS, ACTIVITY_TYPES, ACTIVITY_TYPE_LABELS,
  filterActivity, sortActivity, type ActivityEntry, type ActivityStatus,
} from '../activity-log';
import { defaultCalendarState, renderCalendarHtml, type CalendarState } from '../calendar-ui';
import { renderSpiralCalendarHtml } from '../spiral-calendar';
import { emptySignalState, signalRoomHtml, type SignalRoomState } from './signal-view';
import { applicationsQueueHtml, countNewApplications, emptyApplicationsState, type ApplicationsState } from './applications-view';
import { foundingState, foundingSeats, foundingVisible } from '../founding';

export const TABS = [
  { id: 'today', label: COPY.tabs.today },
  { id: 'work', label: COPY.tabs.work },
  { id: 'messages', label: COPY.tabs.messages },
  { id: 'scorecards', label: COPY.tabs.scorecards },
] as const;
export type TabId = (typeof TABS)[number]['id'];
export type WorkView = 'board' | 'list' | 'calendar';
/** Old links keep working: each 2.x tab maps to where its content lives now. */
export const LEGACY_TABS: Record<string, { tab: TabId; kind?: BoardKind; view?: WorkView }> = {
  overview: { tab: 'today' }, analytics: { tab: 'scorecards' }, insights: { tab: 'scorecards' }, communications: { tab: 'messages' }, signal: { tab: 'messages' },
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
  /** 3.4: Insights & strategy separate test/mock toggle (default off). */
  insightsIncludeTest?: boolean;
  /** 3.4.6: Messages Sent view filters, sort, pagination, view switch, and calendar state. */
  msgProspect?: string;
  msgChannel?: string;
  msgDate?: string;
  msgQuery?: string;
  msgSort?: 'az' | 'newest' | 'oldest';
  msgPage?: number;
  msgView?: 'list' | 'applications' | 'signal' | 'activity' | 'calendar';
  signal?: SignalRoomState;
  applications?: ApplicationsState;
  msgFiltersOpen?: boolean;
  actFiltersOpen?: boolean;
  workFiltersOpen?: boolean;
  /** Marco Dec 31: prospects grid page (10 a page) and bulk selection kept across pages. */
  gridPage?: number;
  bulkSelected?: string[];
  actQuery?: string; actType?: string; actStatus?: string; actChannel?: string;
  actSort?: 'newest' | 'oldest'; actPage?: number; actHighlight?: number;
  tz?: string;
  workCal?: CalendarState;
  msgCal?: CalendarState;
  /** 3.4.19: per-thread search/filter/sort/page and which threads are open. */
  threadTools?: Record<string, ThreadToolState>;
  openThreads?: string[];
}

/** Marco's weekly capacity: 24 planned hours, 30 max. Shown only next to hours a scorecard recorded.
 *  2.3: always these numbers; a scorecard's own planned/max (old briefs said 10 and 15) no longer overrides them. */
export const CAPACITY = { planned: 24, max: 30 } as const;
const CAP = `${CAPACITY.planned} planned / ${CAPACITY.max} max`;

/** 2.0: a link that opens an item in the detail drawer. */
export const itemHref = (key: string) => `#${key}`;
const itemLink = (key: string, html: string, cls = 'row-link') => `<a class="${cls}" href="${esc(itemHref(key))}" data-item="${esc(key)}">${html}</a>`;

/** Marco Dec 24: copy actions are icon-only everywhere (label lives in aria-label/title). */
export const COPY_ICON = '<svg class="ic copy-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
export const copyIconBtn = (attrs: string, label: string, extra = '') =>
  `<button type="button" class="btn icon copy-btn" ${attrs} aria-label="${esc(label)}" title="${esc(label)}"${extra}>${COPY_ICON}</button>`;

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
  New: 'plain', 'In review': 'info', Recommended: 'ok', 'Outreach drafted': 'warn', Contacted: 'info', Replied: 'ok', Proposal: 'warn', Won: 'ok', 'Not a fit': 'plain', Dropped: 'plain',
};
export const PROJECT_TONE: Record<string, Tone> = {
  Scoping: 'plain', Proposal: 'warn', 'Proposal sent': 'info', Active: 'ok', Delivered: 'ok', Paused: 'plain', Closed: 'plain',
};
export function badge(text: string, tone: Tone = 'plain', cls = ''): string {
  return `<span class="badge tone-${tone}${cls ? ` ${cls}` : ''}"><span class="dot" aria-hidden="true"></span>${esc(text)}</span>`;
}
const testBadge = (row: { test: boolean }) => (row.test ? '<span class="badge test" title="From the simulation or a fictional test file">Test</span>' : '');
const sampleBadge = (row: { test: boolean }) => (row.test ? '<span class="badge test" title="Sample/test record — excluded from real totals">Sample</span>' : '');

interface Col { label: string; num?: boolean; status?: boolean; wide?: boolean; act?: boolean }
const cell = (c: Col, html: string) => `<td data-label="${esc(c.label)}"${c.num || c.status || c.wide || c.act ? ` class="${[c.num ? 'num' : '', c.status ? 'status-col' : '', c.wide ? 'wide' : '', c.act ? 'act-col' : ''].filter(Boolean).join(' ')}"` : ''}><span class="v">${html}</span></td>`;
/** 2.1: the last column of a row: its Log button. */
const LOG_COL: Col = { label: 'Log', act: true };
/** The row title cell. On phones it also carries the status badge (the status column hides). */
const titleCell = (title: string, badges: string, status = '', key = '') => `<td class="primary"><span class="v">${key ? itemLink(key, title) : title}</span><span class="title-badges">${status ? `<span class="status-copy">${status}</span>` : ''}${badges}</span></td>`;

function table(caption: string, cols: Col[], rows: string[], empty: { title: string; body: string; cta?: string }): string {
  if (!rows.length) return emptyBox(empty.title, empty.body, empty.cta ?? '');
  return `<div class="table-wrap"><table class="rows linked"><caption class="sr-only">${esc(caption)}</caption>
<thead><tr>${cols.map((c) => `<th scope="col"${c.num ? ' class="num"' : c.act ? ' class="act-col"' : ''}>${c.act ? `<span class="sr-only">${esc(c.label)}</span>` : esc(c.label)}</th>`).join('')}</tr></thead>
<tbody>${rows.join('')}</tbody></table></div>`;
}
function emptyBox(title: string, body: string, cta = ''): string {
  return `<div class="card empty"><p class="empty-title">${esc(title)}</p><p>${esc(body)}</p>${cta ? `<div class="empty-cta">${cta}</div>` : ''}</div>`;
}
function sectionHead(id: string, title: string, aside = ''): string {
  return `<div class="section-head"><h2 id="${id}">${title}</h2>${aside}</div>`;
}

export function visible<T extends { test: boolean }>(xs: T[], showTest: boolean): T[] {
  return showTest ? xs : xs.filter((x) => !x.test);
}

// ---------- header bits ----------

export function lastSyncAt(res: DashboardResponse | null | undefined): number | null {
  return Math.max(res?.sync?.todayAt ?? 0, res?.sync?.postAt ?? 0, res?.receivedAt ?? 0) || null;
}

export function freshness(res: DashboardResponse): string {
  const at = lastSyncAt(res);
  if (!res.snapshot || at === null) return COPY.noSync;
  const ago = Math.max(0, res.now - at);
  const h = Math.floor(ago / 3_600_000);
  const rel = ago < 90_000 ? 'just now' : h < 1 ? `${Math.round(ago / 60_000)} min ago` : h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`;
  return COPY.synced(rel, fmtTime(at));
}

export function exampleBanner(s: DashboardSnapshot | null): string {
  if (!s?.example) return '';
  return `<div class="banner example" role="note">${esc(COPY.example)}</div>`;
}

/** 3.4: content-shaped loading skeleton per tab instead of blank Loading text. */
export function dashboardSkeletonHtml(tab: TabId = 'today'): string {
  const row = '<li class="item"><div class="skeleton" aria-hidden="true"><span></span><span class="short"></span></div></li>';
  const stat = '<li><div class="card stat"><div class="skeleton" aria-hidden="true"><span class="short"></span><span></span></div></div></li>';
  const wrap = (inner: string) => `<div class="stack" role="status" aria-busy="true" aria-label="${esc(COPY.loadingPanel)}"><span class="sr-only">${esc(COPY.loadingPanel)}</span>${inner}<p class="note sk-slow" hidden>Taking longer than usual…</p><div class="row-btns act-row"><button type="button" class="btn btn-sm" id="retry">Retry loading</button></div></div>`;
  if (tab === 'work') {
    const col = `<div class="card card-pad"><div class="skeleton sk-h" aria-hidden="true"><span class="short"></span></div><div class="skeleton sk-row" aria-hidden="true"><span></span><span class="short"></span></div><div class="skeleton sk-row" aria-hidden="true"><span></span><span class="short"></span></div></div>`;
    return wrap(`<div class="skeleton sk-bar" aria-hidden="true"><span class="short"></span></div><div class="board">${col}${col}</div>`);
  }
  if (tab === 'messages') {
    return wrap(`<div class="skeleton sk-bar" aria-hidden="true"><span class="short"></span></div><section class="card"><ul class="list">${row}${row}${row}${row}</ul></section>`);
  }
  if (tab === 'scorecards') {
    return wrap(`<section class="card card-pad section"><div class="skeleton sk-h" aria-hidden="true"><span class="short"></span></div><div class="skeleton" aria-hidden="true"><span></span><span class="short"></span></div></section><ul class="stats kpis">${stat}${stat}${stat}</ul>`);
  }
  return wrap(`<section class="card card-pad section"><div class="skeleton" aria-hidden="true"><span></span><span class="short"></span></div></section>
<section class="card hero section"><div class="section-head"><div class="skeleton sk-h" aria-hidden="true"><span class="short"></span></div></div><ul class="list">${row}${row}${row}</ul></section>
<ul class="stats kpis">${stat}${stat}${stat}${stat}</ul>`);
}

export function noData(): string {
  return `<section class="card empty-state" aria-labelledby="empty-h">
<h2 id="empty-h">${esc(COPY.noDataTitle)}</h2>
<p>${esc(COPY.noDataBody)}</p>
<div class="row-btns act-row"><button type="button" class="btn btn-primary" data-add-prospect aria-haspopup="dialog">Add your first prospect</button></div>

</section>`;
}

/** Counts in the tab bar. 3.2: Today IS the inbox count, one function, so the
 *  tab badge and the inbox heading can never disagree again. */
export interface DashboardCounts {
  today: number; work: number; messages: number; realMessages: number; sampleMessages: number;
  prospectsInPlay: number; openProjects: number; draftMessages: number; openJobs: number;
  closedProspects: number; closedProjects: number;
}
/** 3.3: the one counts source. Tabs, KPIs, the jobs heading and Today all read
 *  this, over the live snapshot only, so deleted rows count nowhere, Closed
 *  included. Work = prospects in play + open projects + open jobs. */
export function dashboardCounts(s: DashboardSnapshot, showTest: boolean, st?: ViewState): DashboardCounts {
  const prospects = visible(s.prospects, showTest);
  const projects = visible(s.projects, showTest);
  const testProspectKeys = new Set(s.prospects.filter((p) => p.test).map((p) => `prospect:${p.id}`));
  const prospectsInPlay = prospects.filter((x) => x.status !== 'Dropped' && x.status !== 'Not a fit').length;
  const openProjects = projects.filter((x) => x.stage !== 'Delivered' && x.stage !== 'Closed').length;
  const openJobs = jobsOf(st?.res).filter((j) =>
    j.job.status !== 'Closed' && (showTest || (!j.job.test && !(j.job.prospectKey && testProspectKeys.has(j.job.prospectKey)))),
  ).length;
  const msgBuilt = buildMessageRecords(s, st?.res, showTest);
  return {
    today: inboxCount(s, st?.res, showTest, st?.now ?? Date.now(), st?.board?.conflicts ?? []),
    work: prospectsInPlay + openProjects + openJobs,
    messages: msgBuilt.records.length,
    realMessages: msgBuilt.realCount,
    sampleMessages: msgBuilt.sampleCount,
    prospectsInPlay, openProjects, openJobs,
    draftMessages: visible(s.communications, showTest).filter((c) => c.status === 'Draft prepared').length,
    closedProspects: prospects.length - prospectsInPlay,
    closedProjects: projects.length - openProjects,
  };
}
export function tabCounts(s: DashboardSnapshot | null, showTest: boolean, st?: ViewState): Partial<Record<TabId, { n: number }>> {
  if (!s) return {};
  const c = dashboardCounts(s, showTest, st);
  return {
    today: c.today ? { n: c.today } : undefined,
    work: c.work ? { n: c.work } : undefined,
    messages: { n: c.messages },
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
  const inner = `<span class="stat-label">${esc(label)}</span><span class="stat-value${unknown ? ' unk' : ''}">${esc(value)}</span>${extra}`;
  if (key) return `<li><a class="card stat" href="${esc(itemHref(key))}" data-item="${esc(key)}">${inner}</a></li>`;
  return href
    ? `<li><a class="card stat" href="#${href}" data-tab-link="${href}">${inner}</a></li>`
    : `<li><div class="card stat">${inner}</div></li>`;
}

const money0 = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
/** "Our target: $5,000 by Jun 30, 2027." */
export const goalLine = (g: Goal) => COPY.goalLine(money0(g.amount), fmtDay(g.date));

export function collectedRevenueDollars(s: DashboardSnapshot, invFacts: readonly InvoiceFact[] | undefined): number | null {
  if (invFacts !== undefined) return paidTotalCents(invFacts) / 100;
  return summarize(s).revenue;
}

/** The KPI strip: revenue vs the stretch goal, prospects, waiting on Marco, open work, hours (only when recorded). */
export function kpis(s: DashboardSnapshot, st: ViewState): string {
  const goal = st.goal ?? GOAL_DEFAULT;
  const latest: Scorecard | null = s.scorecards[0] ?? null;
  const invFacts = st.res?.invoices;
  const rev = collectedRevenueDollars(s, invFacts);
  const pct = rev === null ? null : Math.min(100, Math.round((rev / goal.amount) * 100));
  const counts = dashboardCounts(s, st.showTest, st);
  const drafts = counts.draftMessages;
  const openProjects = counts.openProjects;
  const meter = rev === null ? ''
    : `<span class="meter" role="meter" aria-label="Revenue collected toward the stretch goal" aria-valuemin="0" aria-valuemax="${goal.amount}" aria-valuenow="${Math.min(rev, goal.amount)}" aria-valuetext="${esc(fmtMoney(rev))} of ${esc(money0(goal.amount))}"><span data-w="${pct}"></span></span>`;
  const revKey = latest?.hasBody ? `scorecard:${latest.week}` : undefined;
  const revNote = rev === null
    ? COPY.revenueUnknown(!!latest)
    : invFacts !== undefined
      ? `of ${money0(goal.amount)} · paid invoices only${invFacts.some((i) => i.status === 'void') ? ' (void excluded)' : ''}`
      : `of ${money0(goal.amount)}`;
  const h = latest?.hours;
  const hours = h && h.used !== null
    ? stat(COPY.hoursWeek, `${h.used} h · ${CAP}${latest?.hoursTapped ? ' · logged by you' : ''}`, `${CAP}${latest?.hoursTapped ? ', logged by you' : ''}`, 'scorecards', '', latest?.hasBody ? `scorecard:${latest.week}` : undefined)
    : '';
  return `<section class="section" aria-labelledby="kpi-h">
${sectionHead('kpi-h', COPY.thisWeek, `<span class="aside">${esc(latest ? COPY.weekOf(fmtDay(latest.week)) : COPY.noScorecard)}</span>`)}
<ul class="stats kpis">
${stat(COPY.revenue, rev === null ? 'Unknown' : fmtMoney(rev), revNote, 'scorecards', meter, revKey, rev === null)}
${stat(COPY.inPlay, String(counts.prospectsInPlay), COPY.inPlayNote, 'work')}
${stat(COPY.openWork, String(openProjects + drafts + counts.openJobs), `${COPY.openWorkNote(openProjects, drafts)}, ${counts.openJobs} ${counts.openJobs === 1 ? 'job' : 'jobs'}`, 'work')}
${hours}
</ul>
${invFacts !== undefined ? `<p class="note">paid invoices only${invFacts.some((i) => i.status === 'void') ? ' (void excluded)' : ''}</p>` : ''}
<p class="note goal-note">${esc(goalLine(goal))}${goal.isDefault ? '' : esc(COPY.goalSetOn(fmtTime(goal.updatedAt!)))} <button type="button" class="linkish" data-goal-edit>${esc(COPY.editGoal)}</button></p>
</section>`;
}

/** 3.2: runner status, token readiness and sync freshness, plainly labeled.
 *  Activations you still own are named, never dressed up as done. */
export function runnerCard(st: ViewState): string {
  const res = st.res;
  const now = st.now ?? Date.now();
  const runner = res?.ops?.runner ?? null;
  const hasBeat = Boolean(runner?.lastRunAt);
  const tok = res?.ops?.botTokens ?? null;
  const syncAt = lastSyncAt(res);
  const externalAt = res?.sync?.externalAt ?? null;
  const stale = syncAt !== null && (now - syncAt > 48 * 3_600_000 || isStale(syncAt, now));
  const auto = res?.ops?.automation ?? null;
  const autoAlerts = auto ? auto.alerts.filter((a) => !a.ackedAt).length : 0;
  const oneLiner = `Sync ${syncAt ? ageLabel(syncAt, now) : 'never'} · Runner ${hasBeat ? `checked in ${ageLabel(runner!.lastRunAt!, now)}` : 'not scheduled'} · Queue ${hasBeat ? runner!.queueDepth : 'unknown until heartbeat'}`;
  const syncNote = externalAt ? `Briefs last imported ${esc(fmtTime(externalAt))}; Sync today refreshes Virtual Office records.` : 'Briefs import date not recorded; Sync today refreshes Virtual Office records.';
  const row = (label: string, value: string, tone: Tone = 'plain') =>
    `<li class="runner-row"><span>${esc(label)}</span>${badge(value, tone)}</li>`;
  return `<section class="card card-pad section runner" aria-labelledby="runner-h">
<div class="section-head"><h2 id="runner-h">Sync and runner</h2></div>
<p class="runner-one">${esc(oneLiner)}</p>
<p class="note" data-sync-note>${syncNote}</p>
<details class="runner-check"><summary>Details and activation checklist</summary>
<ul class="runner-list">
${row('Dashboard sync', syncAt ? `Synced ${ageLabel(syncAt, now)} · ${fmtTime(syncAt)}` : 'Never synced (tap Sync today)', syncAt && !stale ? 'ok' : 'warn')}
${row('Briefs imported', externalAt ? `${ageLabel(externalAt, now)} · ${fmtTime(externalAt)}` : 'Not recorded (unknown)', externalAt ? 'ok' : 'warn')}
${row('Runner heartbeat', hasBeat ? `${ageLabel(runner!.lastRunAt!, now)} · ${fmtTime(runner!.lastRunAt!)}` : 'Never (not scheduled)', hasBeat ? 'ok' : 'warn')}
${row('Sync SLA', freshnessSla(syncAt,now).state==='breach'?'Breached (48h+)':freshnessSla(syncAt,now).state==='warn'?'Aging (24h+)':syncAt?'Within SLA':'Unknown', freshnessSla(syncAt,now).state==='ok'?'ok':'warn')}
${row('Runner SLA', runnerSla(runner?.lastRunAt,runner?.queueDepth,now).label, runnerSla(runner?.lastRunAt,runner?.queueDepth,now).blocked?'alert':'warn')}
${row('Queue depth', hasBeat ? `${runner!.queueDepth} (${runner!.researchPending} research, ${runner!.agentTasks} agent tasks)` : 'Unknown until heartbeat', hasBeat && runner!.queueDepth ? 'warn' : 'plain')}
${row('Automation', auto?.lastTickAt ? `Checked ${ageLabel(auto.lastTickAt, now)} · ${fmtTime(auto.lastTickAt)} · ${autoAlerts} alerts` : 'Never ran (not scheduled)', auto?.lastTickAt && !autoAlerts ? 'ok' : 'warn')}
${row('Backup', auto?.backupAt ? `${ageLabel(auto.backupAt, now)} · ${fmtTime(auto.backupAt)} · ${auto.backupSource ?? 'saved'}` : 'No backup recorded', auto?.backupAt ? 'ok' : 'warn')}
${row('Alerts', 'Dashboard in-app only (never auto-sends)', 'plain')}
${row('Shared agent token', tok ? (tok.sharedTokenSet ? 'Set' : 'Not set') : 'Unknown (not reported)', tok?.sharedTokenSet ? 'ok' : tok ? 'alert' : 'warn')}
${row('Per-bot tokens', tok ? `${tok.perBotConfigured} of ${tok.perBotTotal} configured${tok.requireBotTokens ? ' · required for status pushes' : ' · shared token still accepted'}` : 'Unknown (not reported)', tok && tok.perBotConfigured >= tok.perBotTotal ? 'ok' : 'warn')}
</ul>
<ul class="check-list">
<li>${tok?.sharedTokenSet ? 'Done' : 'To do'}: shared STATUS_TOKEN set on the Worker (value never shown here)</li>
<li>${tok && tok.perBotConfigured >= tok.perBotTotal ? 'Done' : 'To do'}: per-bot tokens for every active bot (${tok ? `${tok.perBotConfigured}/${tok.perBotTotal}` : 'unknown'})</li>
<li>${tok?.requireBotTokens ? 'Done' : 'To do'}: REQUIRE_BOT_TOKENS=1 once every bot has its own token</li>
<li>Activation blocker (Marco gate): distribute per-bot tokens via secure secret flow (wrangler secret put BOT_TOKENS) and install runner schedule on an always-on host (docs/ACTIVATION.md). Runner never approves or sends.</li>
<li>Stripe is live: send a real Stripe invoice only after a confirmed yes plus written scope; letters only show Pay online when you paste a real link.</li>
</ul></details>
</section>`;
}

export function runnerStatusLine(st: ViewState): string {
  const res = st.res; const now = st.now ?? Date.now();
  const syncAt = lastSyncAt(res);
  const runner = res?.ops?.runner ?? null;
  const hasBeat = Boolean(runner?.lastRunAt);
  return `<details class="status-line-fold"><summary>Sync ${syncAt ? esc(ageLabel(syncAt, now)) : 'never'} · Runner ${hasBeat ? esc(ageLabel(runner!.lastRunAt!, now)) : 'not scheduled'}</summary>${runnerCard(st)}</details>`;
}
/**
 * 3.4 polish: plain-English guided next step for Today, plus a single-column quick guide
 * explaining pipeline/ops jargon. Uses <div role="region"> with <p> title (no <h2 id>) and
 * second-person copy so Today heading order and copy guards stay intact.
 */
export function startGuideHtml(s: DashboardSnapshot, st: ViewState, now: number = Date.now()): string {
  const overdue = overdueCount(st.res, now, st.showTest);
  const inbox = inboxCount(s, st.res, st.showTest, now, st.board?.conflicts ?? []);
  const fu = (st.due ?? []).filter((d) => st.showTest || !d.test).length;
  const counts = dashboardCounts(s, st.showTest, st);
  const totalJobs = jobsOf(st.res).length;
  const totalProspects = visible(s.prospects, st.showTest).length;

  let step: string;
  let cta: string;
  if (overdue > 0) {
    step = `Start with overdue work: ${overdue} ${overdue === 1 ? 'item is' : 'items are'} past due.`;
    cta = '<a class="btn btn-sm btn-primary" href="#overdue-h" data-scroll-to="overdue-h">Jump to overdue</a>';
  } else if (inbox > 0) {
    step = `Start with your approval inbox: ${inbox} ${inbox === 1 ? 'item is' : 'items are'} waiting for your review, highest value and oldest first.`;
    cta = '<a class="btn btn-sm btn-primary" href="#inbox-h" data-scroll-to="inbox-h">Review inbox</a>';
  } else if (fu > 0) {
    step = `Inbox clear—${fu} ${fu === 1 ? 'follow-up is' : 'follow-ups are'} due next.`;
    cta = '<a class="btn btn-sm btn-primary" href="#iggy-queue-h" data-scroll-to="iggy-queue-h">Open Iggy\u2019s queue</a>';
  } else if (totalProspects === 0 && totalJobs === 0 && counts.openProjects === 0) {
    step = 'Add your first prospect or tap Sync today.';
    cta = '<button type="button" class="btn btn-sm btn-primary" data-add-prospect aria-haspopup="dialog">Add your first prospect</button>';
  } else {
    step = 'You are caught up for today—check Work, log a message, or review Scorecards.';
    cta = '<a class="btn btn-sm btn-primary" href="#work" data-tab-link="work">Open Work</a>';
  }

  const terms = COPY.glossary.map(([term, def]) => `<dt>${esc(term)}</dt><dd>${esc(def)}</dd>`).join('');
  return `<div class="card start-guide" role="region" aria-label="${esc(COPY.guideAria)}">
<div class="guide-head"><div class="guide-copy"><p class="guide-kicker">${esc(COPY.guideAria)}</p><p class="guide-title">${esc(step)}</p></div>${cta}</div>
<details class="guide-fold"><summary>${esc(COPY.guideSummary)}</summary><dl class="glossary">${terms}</dl></details>
</div>`;
}

export interface QueueEntry {
  identity: string;
  group: 'due' | 'calls' | 'outgoing' | 'upcoming';
  subjectKey: string;
  dueDay: string | null;
  title: string;
  sub: string;
  href: string;
  badgeText: string;
  tone: Tone;
  acts?: string;
}

export interface IggyQueueResult {
  due: QueueEntry[];
  calls: QueueEntry[];
  outgoing: QueueEntry[];
  upcoming: QueueEntry[];
  total: number;
}

const normQueueName = (v: string | null | undefined): string =>
  String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const isQueueCall = (v: string | null | undefined): boolean =>
  /\b(?:consult(?:ation)?|call|kickoff|meeting)\b|live\s+walkthrough/i.test(v ?? '');
const isPreContactStatus = (status: string): boolean =>
  status === 'New' || status === 'In review' || status === 'Recommended' || status === 'Outreach drafted';
const isSendGatedProspect = (p: Pick<Prospect, 'nextStep' | 'note'>): boolean =>
  /\b(?:gated|gate|24h|premise|approval|hold|held|founding)\b/i.test(`${p.nextStep ?? ''} ${p.note ?? ''}`);

/** 3.10.0 trust fix: pure, strictly deduped Iggy queue builder.
 *  Priority order: Due now > Consultations and calls > Messages to go out > Coming up.
 *  Stable identity = `<subjectKey>|<kind>|<dayOrCommId>`, one entry per real obligation.
 *  Includes any active prospect with nextStepDue regardless of stage label (e.g. In review)
 *  with honest gate labels, never presenting send-gated items as sent. */
export function buildIggyQueue(s: DashboardSnapshot, st: ViewState, now: number): IggyQueueResult {
  const today = todayInTz(now, st.tz || 'America/New_York');
  const prospects = visible(s.prospects, st.showTest).filter((x) => x.status !== 'Dropped' && x.status !== 'Not a fit');
  const prospectByKey = new Map(prospects.map((p) => [`prospect:${p.id}`, p]));
  const prospectByName = new Map(prospects.map((p) => [normQueueName(p.name), p]));
  const commByKey = new Map(s.communications.map((c) => [`comm:${c.id}`, c]));
  const resolveSubject = (rawKey: string | null | undefined, label?: string | null): string => {
    if (rawKey && (rawKey.startsWith('prospect:') || rawKey.startsWith('job:'))) return rawKey;
    if (rawKey && rawKey.startsWith('comm:')) {
      const c = commByKey.get(rawKey);
      const byCommWho = c?.who ? prospectByName.get(normQueueName(c.who)) : undefined;
      if (byCommWho) return `prospect:${byCommWho.id}`;
    }
    const byLabel = label ? prospectByName.get(normQueueName(label)) : undefined;
    if (byLabel) return `prospect:${byLabel.id}`;
    return rawKey || `label:${normQueueName(label)}`;
  };

  const seenIdentity = new Set<string>();
  const seenDueSubject = new Set<string>();
  const seenCommKeys = new Set<string>();
  const seenSubjectDate = new Set<string>();
  const prospectFutureSubjects = new Set<string>();

  const dueEntries: QueueEntry[] = [];
  const callEntries: QueueEntry[] = [];
  const outgoingEntries: QueueEntry[] = [];
  const upcomingEntries: QueueEntry[] = [];

  // 1. Due now (highest priority)
  const due = (st.due ?? []).filter((d) => st.showTest || !d.test);
  for (const d of due) {
    const subjectKey = resolveSubject(d.key, d.who ?? d.title);
    const identity = `${subjectKey}|followup|${d.dueDay}`;
    if (seenDueSubject.has(subjectKey) || seenIdentity.has(identity)) continue;
    seenDueSubject.add(subjectKey);
    seenIdentity.add(identity);
    seenSubjectDate.add(`${subjectKey}|${d.dueDay}`);
    if (d.key.startsWith('comm:')) seenCommKeys.add(d.key);
    dueEntries.push({
      identity,
      group: 'due',
      subjectKey,
      dueDay: d.dueDay,
      title: d.who ?? d.title,
      sub: `${d.title} · follow-up due ${fmtDay(d.dueDay)}${d.daysOverdue > 0 ? ` · ${d.daysOverdue}d overdue` : ''}`,
      href: `#${d.key}`,
      badgeText: d.daysOverdue > 0 ? 'Overdue' : 'Due now',
      tone: d.daysOverdue > 0 ? 'alert' : 'warn',
      acts: `<div class="fu-acts" role="group" aria-label="${esc(`Follow-up for ${d.who ?? d.title}`)}"><button type="button" class="btn btn-sm btn-primary" data-tap="replied" data-key="${esc(d.key)}">Replied</button><details class="act-menu"><summary class="btn icon kmenu" aria-label="${esc(`More actions for ${d.who ?? d.title}`)}" aria-haspopup="menu" title="More actions"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></summary><div class="act-menu-pop down" role="menu"><button type="button" role="menuitem" class="menu-act" data-tap="snooze" data-key="${esc(d.key)}">Snooze 3 days</button><button type="button" role="menuitem" class="menu-act" data-tap="done" data-key="${esc(d.key)}">Done</button></div></details></div>`,
    });
  }
  for (const x of prospects) {
    if (!x.nextStepDue || x.nextStepDue > today) continue;
    const subjectKey = `prospect:${x.id}`;
    const identity = `${subjectKey}|followup|${x.nextStepDue}`;
    if (seenDueSubject.has(subjectKey) || seenIdentity.has(identity)) continue;
    seenDueSubject.add(subjectKey);
    seenIdentity.add(identity);
    seenSubjectDate.add(`${subjectKey}|${x.nextStepDue}`);
    const pre = isPreContactStatus(x.status);
    const gated = isSendGatedProspect(x);
    const badgeText = pre && gated
      ? (x.nextStepDue < today ? 'Overdue · send gated' : 'Send gated · not sent')
      : (x.nextStepDue < today ? 'Overdue' : 'Due now');
    const tone: Tone = x.nextStepDue < today ? 'alert' : 'warn';
    dueEntries.push({
      identity,
      group: 'due',
      subjectKey,
      dueDay: x.nextStepDue,
      title: x.name,
      sub: `${x.nextStep || 'Next step'} · due ${fmtDay(x.nextStepDue)}${pre ? ` · ${x.status}` : ''}`,
      href: `#prospect:${x.id}`,
      badgeText,
      tone,
    });
  }
  dueEntries.sort((a, b) => (a.dueDay ?? '9999-99-99').localeCompare(b.dueDay ?? '9999-99-99') || a.title.localeCompare(b.title));

  // 2. Consultations and calls
  for (const x of prospects) {
    if (!isQueueCall(x.nextStep) || (x.nextStepDue && x.nextStepDue < today)) continue;
    const subjectKey = `prospect:${x.id}`;
    const dayKey = x.nextStepDue ?? 'unscheduled';
    if (x.nextStepDue && seenSubjectDate.has(`${subjectKey}|${x.nextStepDue}`)) continue;
    const identity = `${subjectKey}|call|${dayKey}`;
    if (seenIdentity.has(identity)) continue;
    seenIdentity.add(identity);
    if (x.nextStepDue) seenSubjectDate.add(`${subjectKey}|${x.nextStepDue}`);
    callEntries.push({
      identity,
      group: 'calls',
      subjectKey,
      dueDay: x.nextStepDue ?? null,
      title: x.name,
      sub: `${x.nextStep}${x.nextStepDue ? ` · ${fmtDay(x.nextStepDue)}` : ' · date to set'}`,
      href: `#prospect:${x.id}`,
      badgeText: 'Consultation / call',
      tone: 'info',
    });
  }
  for (const a of (st.res?.activity ?? [])) {
    if (a.deletedAt || a.status !== 'scheduled' || a.date < today) continue;
    if (!isQueueCall(`${a.title} ${a.details ?? ''}`)) continue;
    if (!st.showTest && a.test) continue;
    const subjectKey = resolveSubject(a.relatedKey, a.relatedLabel || a.title);
    const keyFallback = subjectKey.startsWith('label:') ? `activity:${a.id}` : subjectKey;
    const identity = `${keyFallback}|call|${a.date}`;
    if (seenSubjectDate.has(`${keyFallback}|${a.date}`) || seenIdentity.has(identity)) continue;
    seenIdentity.add(identity);
    seenSubjectDate.add(`${keyFallback}|${a.date}`);
    callEntries.push({
      identity,
      group: 'calls',
      subjectKey: keyFallback,
      dueDay: a.date,
      title: a.relatedLabel || a.title,
      sub: `${a.title} · ${fmtDay(a.date)}${a.time ? ` · ${a.time}` : ''} · ${a.channel}`,
      href: a.relatedKey?.startsWith('prospect:') ? `#${a.relatedKey}` : '#messages',
      badgeText: 'Scheduled',
      tone: 'info',
    });
  }
  callEntries.sort((a, b) => (a.dueDay ?? '9999-99-99').localeCompare(b.dueDay ?? '9999-99-99') || a.title.localeCompare(b.title));

  // 3. Messages to go out
  for (const c of visible(s.communications, st.showTest)) {
    if (c.status !== 'Draft prepared' && c.status !== 'Approved' && c.status !== 'Follow-up required') continue;
    const commKey = `comm:${c.id}`;
    if (seenCommKeys.has(commKey)) continue;
    const subjectKey = resolveSubject(commKey, c.who ?? c.title);
    if (c.status === 'Follow-up required' && seenDueSubject.has(subjectKey)) continue;
    const identity = `${subjectKey}|message|${commKey}`;
    if (seenIdentity.has(identity)) continue;
    seenIdentity.add(identity);
    seenCommKeys.add(commKey);
    outgoingEntries.push({
      identity,
      group: 'outgoing',
      subjectKey,
      dueDay: c.updated ?? null,
      title: c.who ?? c.title,
      sub: `${c.title} · ${c.channel || 'channel to set'}`,
      href: `#${commKey}`,
      badgeText: c.status === 'Approved' ? 'Approved, to go out' : c.status === 'Follow-up required' ? 'Follow-up to send' : 'Draft to finish',
      tone: c.status === 'Follow-up required' ? 'alert' : 'warn',
    });
  }
  outgoingEntries.sort((a, b) => a.title.localeCompare(b.title));

  // 4. Coming up — authoritative prospect nextStepDue FIRST (any active stage, incl. In review)
  for (const x of prospects) {
    if (!x.nextStepDue || x.nextStepDue <= today || isQueueCall(x.nextStep)) continue;
    const subjectKey = `prospect:${x.id}`;
    const identity = `${subjectKey}|followup|${x.nextStepDue}`;
    if (seenIdentity.has(identity) || seenSubjectDate.has(`${subjectKey}|${x.nextStepDue}`)) continue;
    seenIdentity.add(identity);
    seenSubjectDate.add(`${subjectKey}|${x.nextStepDue}`);
    prospectFutureSubjects.add(subjectKey);
    const pre = isPreContactStatus(x.status);
    const gated = isSendGatedProspect(x);
    const badgeText = pre && gated
      ? 'Send gated · not sent'
      : pre
        ? 'Not sent · planned'
        : gated
          ? 'Send gated'
          : 'Coming up';
    const tone: Tone = gated ? 'warn' : 'plain';
    upcomingEntries.push({
      identity,
      group: 'upcoming',
      subjectKey,
      dueDay: x.nextStepDue,
      title: x.name,
      sub: `${x.nextStep || 'Next step'} · ${fmtDay(x.nextStepDue)}${pre ? ` · ${x.status}` : ''}`,
      href: `#prospect:${x.id}`,
      badgeText,
      tone,
    });
  }
  // Secondary Coming up: sent outreach records whose subject has no authoritative prospect future date
  for (const r of buildMessageRecords(s, st.res, st.showTest).records) {
    if (!st.showTest && r.test) continue;
    if (r.statusKind !== 'log-as-sent' && r.statusKind !== 'actually-sent') continue;
    if (!r.replyDue || r.replyDue <= today) continue;
    const resolvedProspect = r.prospectKey
      ? prospectByKey.get(r.prospectKey)
      : prospectByName.get(normQueueName(r.recipient));
    const subjectKey = resolvedProspect ? `prospect:${resolvedProspect.id}` : (r.prospectKey ?? `recipient:${normQueueName(r.recipient)}`);
    if (prospectFutureSubjects.has(subjectKey)) continue;
    const identity = `${subjectKey}|followup|${r.replyDue}`;
    if (seenSubjectDate.has(`${subjectKey}|${r.replyDue}`) || seenIdentity.has(identity)) continue;
    seenIdentity.add(identity);
    seenSubjectDate.add(`${subjectKey}|${r.replyDue}`);
    upcomingEntries.push({
      identity,
      group: 'upcoming',
      subjectKey,
      dueDay: r.replyDue,
      title: r.recipient,
      sub: `Follow-up check · ${fmtDay(r.replyDue)} · ${r.channel || 'channel logged'}`,
      href: r.prospectKey ? `#${r.prospectKey}` : '#messages',
      badgeText: 'Coming up',
      tone: 'plain',
    });
  }
  upcomingEntries.sort((a, b) => (a.dueDay ?? '9999-99-99').localeCompare(b.dueDay ?? '9999-99-99') || a.title.localeCompare(b.title));

  return {
    due: dueEntries,
    calls: callEntries,
    outgoing: outgoingEntries,
    upcoming: upcomingEntries,
    total: dueEntries.length + callEntries.length + outgoingEntries.length + upcomingEntries.length,
  };
}

/** 3.4.19: one Iggy-owned queue. Marco should not have to hunt follow-ups,
 * consultations, or outgoing messages across Today, Work and Messages. */
export function iggyQueueHtml(s: DashboardSnapshot, st: ViewState, now: number): string {
  const q = buildIggyQueue(s, st, now);
  const renderRow = (e: QueueEntry) =>
    `<li class="item queue-item" data-queue-id="${esc(e.identity)}"><p class="item-title">${e.href ? `<a class="row-link" href="${esc(e.href)}" data-item="${esc(e.href.slice(1))}">${esc(e.title)}</a>` : esc(e.title)}</p><p class="item-sub">${esc(e.sub)}</p>${e.badgeText ? `<p class="inbox-badges">${badge(e.badgeText, e.tone)}</p>` : ''}${e.acts ?? ''}</li>`;
  const groups: [string, string, QueueEntry[], string][] = [
    ['Due now', 'Follow-ups needing action today', q.due, 'Nothing due right now.'],
    ['Consultations and calls', 'Scheduled calls and consultations', q.calls, 'No consultations or calls scheduled yet.'],
    ['Messages to go out', 'Drafts and approved messages waiting', q.outgoing, 'No drafts or approved messages waiting to go out.'],
    ['Coming up', 'Future follow-ups, in date order', q.upcoming, 'No future follow-ups scheduled yet.'],
  ];
  return `<section class="card section iggy-queue" aria-labelledby="iggy-queue-h">
<div class="section-head"><h2 id="iggy-queue-h">Iggy's queue${q.total ? ` <span class="sr-only">:</span><span class="tab-n">${q.total}</span>` : ''}</h2><span class="aside">Follow-ups, consultations, outgoing messages.</span></div>

${groups.map(([label, hint, entries, empty], i) => `<details class="queue-fold"${i === 0 && entries.length ? ' open' : ''}><summary class="fold-summary"><span class="fold-label"><span class="fold-title">${esc(label)}</span><span class="fold-hint">${esc(hint)}</span></span><span class="queue-count${entries.length===0?' count-zero':''}" aria-label="${entries.length} items">${entries.length}</span><span class="fold-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></summary>${entries.length ? `<ul class="list">${entries.map(renderRow).join('')}</ul>` : `<p class="note queue-empty">${esc(empty)}</p>`}</details>`).join('')}
<p class="note">${COPY.followupRule((st.followup ?? FOLLOWUP_DEFAULT).days)} <button type="button" class="linkish" data-frule-edit>${esc(COPY.editRule)}</button></p>
</section>`;
}

function realFoundingState(st: ViewState) {
  const testProspectKeys = new Set((st.res?.snapshot?.prospects ?? []).filter((p) => p.test).map((p) => `prospect:${p.id}`));
  return foundingState({
    agreements: (st.res?.agreements ?? []).filter((a) => !testProspectKeys.has(a.prospectKey)),
    proposals: (st.res?.proposals ?? []).filter((p) => !testProspectKeys.has(p.prospectKey)),
    jobs: (st.res?.jobs ?? []).filter((j) => !j.job.test && !(j.job.prospectKey && testProspectKeys.has(j.job.prospectKey))),
    invoices: (st.res?.invoices ?? []).filter((i) => !i.test && !i.deletedAt),
  });
}

export function foundingHtml(st: ViewState): string {
  const f = realFoundingState(st);
  if (!foundingVisible(f)) return '';
  return `<section class="card card-pad section founding-card" aria-label="Founding spots"><div class="founding-row"><div><p class="founding-label">Founding spots</p><p class="founding-value">${esc(f.label)}</p><p class="note">${f.open} open · ${f.claimed} of ${f.total} claimed (signed agreement or first paid invoice only), owner Iggy.</p><p class="money-path" aria-label="Money path">Discovery → Design → Launch → Care Plan</p></div><p class="founding-seats" aria-label="${f.claimed} of ${f.total} claimed">${foundingSeats(f)}</p></div></section>`;
}
export function today(s: DashboardSnapshot, st: ViewState): string {
  const now = st.now ?? Date.now();
  const blocked = visible(s.communications, st.showTest).map(c=>({c,f:messengerFallback(c.channel,c.who)})).filter(x=>x.f);
  const messenger = blocked.length ? `<section class="card card-pad section" aria-label="Messenger blocker"><h2>Messenger blocker</h2><p class="note">${blocked.length} draft${blocked.length===1?'':'s'} routed to Facebook Messenger. Fallback: ${esc(blocked[0].f!.fallback)}. ${esc(blocked[0].f!.note)}</p><div class="row-btns act-row"><button type="button" class="btn btn-sm btn-primary" data-compose-open aria-haspopup="dialog">Write via fallback</button></div></section>` : '';
  const counts = dashboardCounts(s, st.showTest, st);
  const pulse = `<p class="pulse-line" aria-label="Business pulse">${counts.prospectsInPlay} prospects in play · ${counts.openJobs} open jobs · <a href="#scorecards" data-tab-link="scorecards">Scorecards</a></p>`;
  const guide = visible(s.prospects, st.showTest).length === 0 ? startGuideHtml(s, st, now) : '';
  return `<div class="stack">${guide}${foundingHtml(st)}${messenger}${approvalInboxHtml(s, st.res, st.showTest, now, st.board?.conflicts ?? [])}${iggyQueueHtml(s, st, now)}<section class="card">${liveOpsHtml(st.res?.laneOps?.length ? lanesFromFeed(st.res.laneOps) : lanesFromBots(st.res?.bots), { sample: !!s.example, now })}</section>${overdueHtml(st.res, now, st.showTest)}${pulse}${runnerStatusLine(st)}${orphansSection(st.orphans ?? [], st.taps ?? [])}</div>`;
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

export interface ScorecardVerdict {
  verdict: string;
  detail: string;
  actionLabel: string;
  actionHtml: string;
}

/** 3.4 polish: one plain-English verdict + one recommended action for Scorecards. */
export function scorecardVerdict(cur: AutoWeek, invFacts: readonly InvoiceFact[], prospectsCount: number): ScorecardVerdict {
  const out = outstandingCents(invFacts);
  if (out > 0) {
    return {
      verdict: `${moneyCents(out)} is waiting to be paid`,
      detail: 'Follow up on sent invoices and mark them paid once the money lands.',
      actionLabel: 'Open Invoicing',
      actionHtml: '<a class="btn btn-sm btn-primary" href="/invoicing">Open Invoicing</a>',
    };
  }
  if (cur.paidCents > 0) {
    return {
      verdict: `${moneyCents(cur.paidCents)} collected this week`,
      detail: 'Keep active work moving and log your next outreach.',
      actionLabel: 'Open Work',
      actionHtml: '<a class="btn btn-sm btn-primary" href="#work" data-tab-link="work">Open Work</a>',
    };
  }
  if (cur.proposals > 0 || cur.jobsStarted > 0) {
    const bits = [
      cur.proposals ? `${cur.proposals} ${cur.proposals === 1 ? 'proposal' : 'proposals'}` : '',
      cur.jobsStarted ? `${cur.jobsStarted} ${cur.jobsStarted === 1 ? 'job' : 'jobs'} started` : '',
    ].filter(Boolean).join(' and ');
    return {
      verdict: `Work is moving: ${bits} this week`,
      detail: 'Review open steps in Work so drafts and approvals do not stall.',
      actionLabel: 'Review Work',
      actionHtml: '<a class="btn btn-sm btn-primary" href="#work" data-tab-link="work">Review Work</a>',
    };
  }
  if (cur.sent > 0) {
    return {
      verdict: `${cur.sent} ${cur.sent === 1 ? 'message' : 'messages'} sent this week`,
      detail: 'Check Today for follow-ups due after a few business days.',
      actionLabel: 'Check Today',
      actionHtml: '<a class="btn btn-sm btn-primary" href="#today" data-tab-link="today">Check Today</a>',
    };
  }
  if (cur.prospects > 0) {
    return {
      verdict: `${cur.prospects} ${cur.prospects === 1 ? 'prospect' : 'prospects'} added this week, no sends logged yet`,
      detail: 'Next step: log an outreach message to start a real conversation.',
      actionLabel: 'Log a message',
      actionHtml: '<button type="button" class="btn btn-sm btn-primary" data-compose-open aria-haspopup="dialog">Log a message</button>',
    };
  }
  if (prospectsCount === 0) {
    return {
      verdict: 'Quiet week — no prospects added yet',
      detail: 'Start small by adding one business you want to help, then track every step here.',
      actionLabel: 'Add your first prospect',
      actionHtml: '<button type="button" class="btn btn-sm btn-primary" data-add-prospect aria-haspopup="dialog">Add your first prospect</button>',
    };
  }
  return {
    verdict: 'Quiet week — no activity logged yet',
    detail: 'Pick one prospect in Work or log a message you sent to get this week moving.',
    actionLabel: 'Open Work',
    actionHtml: '<a class="btn btn-sm btn-primary" href="#work" data-tab-link="work">Open Work</a>',
  };
}

export interface ScorecardTruth {
  prospectsInPlay: number;
  openJobs: number;
  followupsDue: number;
  sends: number;
  replies: number;
  founding: ReturnType<typeof foundingState>;
  collectedDollars: number | null;
  syncAt: number | null;
  syncStale: boolean;
}

/** 3.10.0 trust fix: single derivation for Scorecards matching Today, Work, Messages & Invoicing.
 *  Sample/test rows, void invoices, deleted invoices, and legacy manual scorecards never inflate live totals. */
export function scorecardTruth(s: DashboardSnapshot, st: ViewState, now: number): ScorecardTruth {
  const realSt: ViewState = { ...st, showTest: false };
  const counts = dashboardCounts(s, false, realSt);
  const queue = buildIggyQueue(s, realSt, now);
  const msgRecords = buildMessageRecords(s, st.res, false).records.filter((r) => !r.test);
  const realProspects = s.prospects.filter((p) => !p.test);
  const realProspectByKey = new Map(realProspects.map((p) => [`prospect:${p.id}`, p]));
  const realProspectByName = new Map(realProspects.map((p) => [normQueueName(p.name), p]));
  const realCommByKey = new Map(s.communications.filter((c) => !c.test).map((c) => [`comm:${c.id}`, c]));
  const testProspectKeys = new Set(s.prospects.filter((p) => p.test).map((p) => `prospect:${p.id}`));
  const testCommKeys = new Set(s.communications.filter((c) => c.test).map((c) => `comm:${c.id}`));
  const testJobKeys = new Set(
    (st.res?.jobs ?? [])
      .filter((j) => j.job.test === true || (j.job.prospectKey && testProspectKeys.has(j.job.prospectKey)))
      .map((j) => `job:${j.job.id}`),
  );
  const isTestKey = (k: string) => testProspectKeys.has(k) || testCommKeys.has(k) || testJobKeys.has(k);
  const subjectOf = (k: string, recipient?: string | null): string => {
    if (k.startsWith('prospect:') && realProspectByKey.has(k)) return k;
    if (k.startsWith('comm:')) {
      const c = realCommByKey.get(k);
      const p = c?.who ? realProspectByName.get(normQueueName(c.who)) : undefined;
      if (p) return `prospect:${p.id}`;
    }
    const byName = recipient ? realProspectByName.get(normQueueName(recipient)) : undefined;
    return byName ? `prospect:${byName.id}` : k;
  };

  let sends = 0;
  const sentRecordKeys = new Set<string>();
  const replySubjects = new Set<string>();
  for (const r of msgRecords) {
    if (r.statusKind === 'log-as-sent' || r.statusKind === 'actually-sent') {
      sends++;
      sentRecordKeys.add(r.key);
      if (r.prospectKey) sentRecordKeys.add(r.prospectKey);
    } else if (r.statusKind === 'reply') {
      replySubjects.add(subjectOf(r.prospectKey ?? r.key, r.recipient));
    }
  }
  for (const t of (st.taps ?? [])) {
    if (t.undoneAt || isTestKey(t.key)) continue;
    if (t.kind === 'sent' && !sentRecordKeys.has(t.key)) {
      sentRecordKeys.add(t.key);
      sends++;
    } else if (t.kind === 'replied') {
      replySubjects.add(subjectOf(t.key));
    }
  }
  for (const p of realProspects) {
    if (p.status === 'Replied' || p.logged === 'replied') replySubjects.add(`prospect:${p.id}`);
  }
  const syncAt = lastSyncAt(st.res);
  return {
    prospectsInPlay: counts.prospectsInPlay,
    openJobs: counts.openJobs,
    followupsDue: queue.due.length,
    sends,
    replies: replySubjects.size,
    founding: realFoundingState(st),
    collectedDollars: collectedRevenueDollars(s, st.res?.invoices),
    syncAt,
    syncStale: syncAt === null || now - syncAt > 48 * 3_600_000,
  };
}

export function scorecards(s: DashboardSnapshot, st: ViewState): string {
  const goal = st.goal ?? GOAL_DEFAULT;
  const now = st.now ?? Date.now();
  const invFactsOpt = st.res?.invoices;
  const invFacts = invFactsOpt ?? [];
  const truth = scorecardTruth(s, st, now);
  const rev = truth.collectedDollars;
  const weeks = autoScorecards({
    prospects: s.prospects,
    communications: s.communications,
    proposals: st.res?.proposals ?? [],
    agreements: st.res?.agreements ?? [],
    jobs: st.res?.jobs ?? [],
    invoices: invFacts,
    taps: st.taps ?? [],
    sends: st.res?.ops?.sends ?? [],
  }, now);
  const cur = weeks[0];
  const v = scorecardVerdict(cur, invFacts, truth.prospectsInPlay);
  const freshLine = truth.syncAt
    ? `Data as of ${fmtTime(truth.syncAt)}${truth.syncStale ? ' · Stale (>48h)' : ''}`
    : 'Not synced · freshness unknown';
  const moneyBasis = invFactsOpt !== undefined
    ? 'Recorded payments only (void & sample excluded)'
    : 'Invoicing not loaded · showing latest recorded scorecard total or Unknown';
  const goalCard = `<section class="card card-pad section" aria-labelledby="goal-h"><h2 id="goal-h">How we\u2019re doing</h2>
<div class="verdict-box"><div class="guide-copy"><p class="verdict-line">${esc(v.verdict)}</p><p class="note">${esc(v.detail)}</p></div>${v.actionHtml}</div>
<p class="big${rev === null ? ' unk' : ''}">${rev === null ? 'Unknown' : esc(fmtMoney(rev))} <span class="of">of ${esc(money0(goal.amount))}</span></p>
<p class="note">${esc(moneyBasis)} · ${esc(freshLine)}.</p>
<p class="note goal-note">${esc(goalLine(goal))}${invFactsOpt === undefined && s.scorecards[0]?.funnel.revenue.tapped ? esc(COPY.includesPaid) : ''} <button type="button" class="linkish" data-goal-edit>${esc(COPY.editGoal)}</button></p>

</section>`;
  const stat = (label: string, value: string, note = '') => `<li><div class="card stat"><span class="stat-label">${esc(label)}</span><span class="stat-value">${esc(value)}</span>${note ? `<span class="stat-note">${esc(note)}</span>` : ''}</div></li>`;
  const metrics = [
    { label: 'Prospects found', n: cur.prospects, value: String(cur.prospects), note: '' },
    { label: 'Messages sent', n: cur.sent, value: String(cur.sent), note: '' },
    { label: 'Replies logged', n: cur.replies, value: String(cur.replies), note: '' },
    { label: 'Proposals', n: cur.proposals, value: String(cur.proposals), note: `${cur.proposalsApproved} approved` },
    { label: 'Agreements accepted', n: cur.agreementsAccepted, value: String(cur.agreementsAccepted), note: '' },
    { label: 'Jobs started', n: cur.jobsStarted, value: String(cur.jobsStarted), note: '' },
    { label: 'Deliverables approved', n: cur.deliverablesApproved, value: String(cur.deliverablesApproved), note: '' },
    { label: 'Paid this week', n: cur.paidCents, value: moneyCents(cur.paidCents), note: '' },
    { label: 'Hours logged', n: cur.hours, value: `${cur.hours} h`, note: '' },
  ];
  const keyMetrics = [
    { label: 'Collected', value: rev === null ? 'Unknown' : fmtMoney(rev), note: invFactsOpt !== undefined ? 'Recorded payments only' : 'Invoicing not loaded' },
    { label: 'Prospects in play', value: String(truth.prospectsInPlay), note: 'Matches Work' },
    { label: 'Outreach sent', value: String(truth.sends), note: `${truth.replies} ${truth.replies === 1 ? 'reply' : 'replies'} logged` },
    { label: 'Follow-ups due', value: String(truth.followupsDue), note: 'Matches Today Due now' },
  ];
  const keyHtml = `<section class="section" aria-labelledby="key-sc-h">${sectionHead('key-sc-h', 'The four numbers that matter', `<span class="aside">Week of ${esc(fmtDay(cur.week))}</span>`)}<ul class="stats kpis">${keyMetrics.map((m) => stat(m.label, m.value, m.note)).join('')}</ul></section>`;
  const autoBody = `<ul class="stats kpis">${metrics.filter((m) => m.n > 0).map((m) => stat(m.label, m.value, m.note)).join('') || '<li><p class="note">Nothing logged yet this week.</p></li>'}</ul>${metrics.some((m) => m.n === 0) ? `<p class="note">At zero: ${esc(metrics.filter((m) => m.n === 0).map((m) => m.label).join(', '))}.</p>` : ''}`;
  const auto = `<details class="score-fold"><summary class="fold-summary"><span class="fold-label"><span class="fold-title">This week in full</span><span class="fold-hint">Week of ${esc(fmtDay(cur.week))} · outstanding ${esc(moneyCents(outstandingCents(invFacts)))}</span></span><span class="fold-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></summary><div class="score-fold-body"><p class="note">Paid only${invFacts.some((i) => i.status === 'void') ? ' · void excluded' : ''}.</p>${autoBody}</div></details>`;
  const activeWeeks = weeks.filter((w) => w.prospects || w.sent || w.replies || w.proposals || w.jobsStarted || w.paidCents || w.hours);
  const cols: Col[] = [{ label: 'Week' }, { label: 'Prospects', num: true }, { label: 'Sent', num: true }, { label: 'Proposals', num: true }, { label: 'Jobs', num: true }, { label: 'Paid', num: true }, { label: 'Hours', num: true }];
  const history = table(
    'Auto scorecard history',
    cols,
    activeWeeks.map((w) => `<tr>${titleCell(esc(`Week of ${fmtDay(w.week)}`), '', '', '')}${cell(cols[1], esc(String(w.prospects)))}${cell(cols[2], esc(String(w.sent)))}${cell(cols[3], esc(String(w.proposals)))}${cell(cols[4], esc(String(w.jobsStarted)))}${cell(cols[5], esc(moneyCents(w.paidCents)))}${cell(cols[6], esc(String(w.hours)))}</tr>`),
    {
      title: 'No recorded activity in the last 8 weeks',
      body: 'Weekly rows appear automatically as soon as you add prospects, log sends, start jobs or mark invoices paid.',
      cta: '<a class="btn btn-sm" href="#work" data-tab-link="work">Go to Work</a>',
    },
  );
  const quietNote = '';
  const legacy = s.scorecards.length
    ? `<details class="legacy-sc"><summary>Record health archive: legacy manual scorecards (${s.scorecards.length}), read-only</summary>

${s.scorecards.map((c) => `<section class="card card-pad section" aria-label="Legacy scorecard week of ${esc(fmtDay(c.week))}"><h3>Week of ${esc(fmtDay(c.week))} ${badge('Legacy, read-only', 'plain')}</h3>${funnel(c)}</section>`).join('')}
</details>`
    : '';
  return `<div class="stack">${goalCard}${foundingHtml(st)}${keyHtml}<details class="score-fold score-group"><summary class="fold-summary"><span class="fold-label"><span class="fold-title">This week</span><span class="fold-hint">Full week and past weeks</span></span><span class="fold-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></summary><div class="score-fold-body">${auto}<details class="score-fold"><summary class="fold-summary"><span class="fold-label"><span class="fold-title">Past weeks</span><span class="fold-hint">${activeWeeks.length} active of the last ${weeks.length} weeks</span></span><span class="fold-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></summary><div class="score-fold-body">${history}${quietNote}</div></details></div></details>${insightsSectionHtml(s, st)}${runnerStatusLine(st)}${legacy}</div>`;
}

// ---------- prospects ----------

export function filterChips(name: string, all: readonly string[], counts: Map<string, number>, cur: string): string {
  const btn = (v: string, label: string, n: number) => `<button type="button" class="fchip" data-${name}="${esc(v)}" aria-pressed="${cur === v}">${esc(label)} <span class="n">${n}</span></button>`;
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return `<div class="chips" role="group" aria-label="Filter by status">${btn('', 'All', total)}${all.filter((s) => counts.get(s)).map((s) => btn(s, statusText(s), counts.get(s)!)).join('')}</div>`;
}
export const countBy = <T>(xs: T[], k: (x: T) => string) => xs.reduce((m, x) => m.set(k(x), (m.get(k(x)) ?? 0) + 1), new Map<string, number>());

export const prospects = (s: DashboardSnapshot, st: ViewState) => prospectsHtml(visible(s.prospects, st.showTest), st.query, st.prospectStatus, st.board ?? null, st.workFiltersOpen, st.gridPage ?? 0, st.bulkSelected ?? []);

// ---------- messages ----------

/** 3.4: To-list options for Write/Log message: all prospects + all jobs + existing drafts/messages (sample labeled (Sample)), with optional stage filter. */
export function composeRecipientsHtml(s: DashboardSnapshot | null, res: DashboardResponse | null | undefined, _showTest: boolean, stageFilter = ''): string {
  const testProspectKeys = new Set((s?.prospects ?? []).filter((p) => p.test).map((p) => `prospect:${p.id}`));
  const isSampleJob = (j: JobFull) => j.job.test === true || Boolean(j.job.prospectKey && testProspectKeys.has(j.job.prospectKey));
  const prospects = s
    ? [...s.prospects.filter((p) => !stageFilter || p.status === stageFilter)].sort((a, b) => Number(a.test) - Number(b.test))
    : [];
  const jobs = [...jobsOf(res).filter((j) => !stageFilter || j.job.status === stageFilter)]
    .sort((a, b) => Number(isSampleJob(a)) - Number(isSampleJob(b)));
  const comms = s
    ? [...s.communications.filter((c) => !stageFilter || c.status === stageFilter)].sort((a, b) => Number(a.test) - Number(b.test))
    : [];
  const contactFor = (who: string | null) => who && s
    ? s.prospects.find((x) => x.name.toLowerCase() === who.toLowerCase())?.contact ?? ''
    : '';
  const groups: string[] = [];
  if (prospects.length) {
    groups.push(`<optgroup label="Prospects">${prospects.map((p) =>
      `<option value="prospect:${esc(p.id)}" data-name="${esc(p.contact ?? '')}" data-project="${esc(p.name)}" data-recipient="${esc(p.name)}">${esc(p.name)}${p.test ? ' (Sample)' : ''} · ${esc(p.status)}</option>`).join('')}</optgroup>`);
  }
  if (jobs.length) {
    groups.push(`<optgroup label="Jobs">${jobs.map((j) => {
      const sample = isSampleJob(j);
      return `<option value="job:${j.job.id}" data-name="" data-project="${esc(`${sprintLabel(j.job.sprint)} for ${j.job.client}`)}" data-recipient="${esc(j.job.client)}">${esc(j.job.client)} · ${esc(sprintLabel(j.job.sprint))}${sample ? ' (Sample)' : ''} (${esc(j.job.status)})</option>`;
    }).join('')}</optgroup>`);
  }
  if (comms.length) {
    groups.push(`<optgroup label="Messages">${comms.map((c) => {
      const clean = c.who ?? c.title;
      return `<option value="comm:${esc(c.id)}" data-name="${esc(contactFor(c.who))}" data-project="" data-recipient="${esc(clean)}">${esc(clean)} · ${esc(c.title)}${c.test ? ' (Sample)' : ''}</option>`;
    }).join('')}</optgroup>`);
  }
  return groups.join('') || '<option value="">No matching recipients</option>';
}

export function composeDialogHtml(s: DashboardSnapshot | null, st: ViewState, stageFilter = ''): string {
  const stages = [...PROSPECT_STATUSES, 'Active', 'Blocked', 'QA', 'Delivered', 'Closed'];
  const uniqStages = [...new Set(stages)];
  const opts = composeRecipientsHtml(s, st.res, st.showTest, stageFilter);
  const firstProspect = s ? (visible(s.prospects, st.showTest)[0] ?? s.prospects[0] ?? null) : null;
  const firstComm = s ? (visible(s.communications, st.showTest)[0] ?? s.communications[0] ?? null) : null;
  const contactFor = (who: string | null) => who && s
    ? s.prospects.find((x) => x.name.toLowerCase() === who.toLowerCase())?.contact ?? ''
    : '';
  const initName = firstProspect ? (firstProspect.contact || undefined) : firstComm ? (contactFor(firstComm.who) || undefined) : undefined;
  return `<dialog id="compose" class="goal-dialog" aria-labelledby="compose-h">
<form id="compose-form" class="goal-box" novalidate>
<div class="dialog-head"><h2 id="compose-h">Write or log a message</h2><button type="button" class="btn icon" data-close aria-label="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
<p class="note">Logging here records that you sent it—you always send messages yourself.</p>
<p class="autofill-banner" id="compose-autofill" hidden></p>
<div class="compose-grid">
<label class="field"><span>Stage filter <span class="hint">optional</span></span><select id="compose-stage"><option value="">All stages (prospects + jobs)</option>${uniqStages.map((x) => `<option value="${esc(x)}"${stageFilter === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
<label class="field"><span>To</span><select name="key" id="compose-to">${opts}</select></label>
<label class="field"><span>Template</span><select name="template" id="compose-template">${MESSAGE_TEMPLATES.map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join('')}</select></label>
<label class="field"><span>Channel</span><select name="channel" id="compose-channel">${SEND_CHANNELS.map((c) => `<option>${c}</option>`).join('')}</select></label>
<label class="field"><span>Record as</span><select name="sendKind" id="compose-kind">${SEND_KINDS.map((k) => `<option value="${k}">${k === 'log-as-sent' ? "Logged as sent (doesn't send)" : k === 'actually-sent' ? 'Actually sent (confirmed)' : 'Reply received / logged'}</option>`).join('')}</select></label>
<label class="field"><span>Outcome</span><select name="outcome" id="compose-outcome">${SEND_OUTCOMES.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select></label>
<label class="field"><span>Sent date</span><input name="sentDate" id="compose-date" type="date" /></label>
</div>
<label class="field"><span>Message</span><textarea name="body" id="compose-body" rows="5">${esc(renderTemplate('follow-up', { name: initName }))}</textarea></label>
<p class="note" id="compose-due" aria-live="polite">Reply due 3 business days after outreach.</p>
<p class="form-err" id="compose-err" role="alert"></p>
<div class="row-btns act-row compose-acts">${copyIconBtn('id="compose-copy"', 'Copy message')}<button type="submit" class="btn btn-primary" id="compose-sent">Log as sent (doesn't send)</button></div>
</form></dialog>`;
}


// ---------- 3.4.11 activity/content log ----------
const ACTIVITY_TONE: Record<ActivityStatus, Tone> = {
  draft: 'plain', scheduled: 'warn', sent: 'info', published: 'ok', replied: 'ok', completed: 'ok', cancelled: 'alert',
};
export function activityDialogHtml(s: DashboardSnapshot | null, st: ViewState): string {
  const related = composeRecipientsHtml(s, st.res, st.showTest);
  return `<dialog id="activity" class="goal-dialog activity-dialog" aria-labelledby="activity-h">
<form id="activity-form" class="goal-box" novalidate>
<h2 id="activity-h">Log activity</h2>
<p class="note">Records what happened, nothing sends or publishes from here.</p>
<input type="hidden" id="activity-id" />
<div class="compose-grid activity-grid">
<label class="field"><span>Date</span><input id="activity-date" type="date" required /></label>
<label class="field"><span>Time <span class="hint">optional</span></span><input id="activity-time" type="time" /></label>
<label class="field"><span>Type</span><select id="activity-type">${ACTIVITY_TYPES.map((t) => `<option value="${t}">${ACTIVITY_TYPE_LABELS[t]}</option>`).join('')}</select></label>
<label class="field"><span>Status</span><select id="activity-status">${ACTIVITY_STATUSES.map((t) => `<option value="${t}">${ACTIVITY_STATUS_LABELS[t]}</option>`).join('')}</select></label>
<label class="field"><span>Channel</span><select id="activity-channel">${ACTIVITY_CHANNELS.map((c) => `<option>${c}</option>`).join('')}</select></label>
<label class="field"><span>Related record <span class="hint">optional</span></span><select id="activity-related"><option value="">General business activity</option>${related}</select></label>
</div>
<label class="field"><span>Title</span><input id="activity-title" maxlength="180" placeholder="What happened?" required /></label>
<label class="field"><span>Related label <span class="hint">optional, kept if the record is renamed</span></span><input id="activity-related-label" maxlength="180" placeholder="Client, prospect, campaign, or event" /></label>
<div class="compose-grid activity-grid">
<label class="field"><span>Live link <span class="hint">optional</span></span><input id="activity-link" type="url" inputmode="url" placeholder="https://…" /></label>
<label class="field"><span>Preview / screenshot link <span class="hint">optional</span></span><input id="activity-preview-url" type="url" inputmode="url" placeholder="https://…" /></label>
</div>
<label class="field"><span>Preview note <span class="hint">what the screenshot or preview shows</span></span><textarea id="activity-preview-note" rows="2" maxlength="1000"></textarea></label>
<label class="field"><span>Response / outcome</span><textarea id="activity-response" rows="2" maxlength="2000" placeholder="No reply yet, replied, booked, declined…"></textarea></label>
<label class="field"><span>Details</span><textarea id="activity-details" rows="4" maxlength="8000" placeholder="Exact copy, who it went to, and anything future-you needs."></textarea></label>
<label class="check-row activity-sample"><input id="activity-test" type="checkbox" /> <span>Sample / test entry</span></label>
<p class="form-err" id="activity-err" role="alert"></p>
<div class="row-btns act-row activity-actions"><button type="submit" class="btn btn-primary" id="activity-save">Save activity</button><button type="button" class="btn" data-close>Cancel</button></div>
</form></dialog>`;
}
function activityCard(e: ActivityEntry, st: ViewState): string {
  const audit = (st.res?.activityAudit ?? []).filter((a) => a.activityId === e.id);
  const links = [
    e.link ? `<a class="btn btn-sm" href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">Live link</a>` : '',
    e.previewUrl ? `<a class="btn btn-sm" href="${esc(e.previewUrl)}" target="_blank" rel="noopener noreferrer">Preview</a>` : '',
    e.relatedKey?.startsWith('job:') ? `<button type="button" class="btn btn-sm" data-job-open="${esc(e.relatedKey.slice(4))}">Open job</button>`
      : e.relatedKey ? `<a class="btn btn-sm" href="#${esc(e.relatedKey)}" data-item="${esc(e.relatedKey)}">Open related</a>` : '',
  ].filter(Boolean).join('');
  return `<li class="msg-card activity-card${st.actHighlight === e.id ? ' activity-highlight' : ''}" id="activity-${e.id}">
    <div class="msg-card-head">
      <div class="activity-title-wrap"><p class="msg-card-title">${esc(e.title)}</p>
      <p class="item-sub">${esc(ACTIVITY_TYPE_LABELS[e.type])} · ${esc(e.channel)}${e.relatedLabel ? ` · ${esc(e.relatedLabel)}` : ''}</p></div>
      <div class="title-badges">${badge(ACTIVITY_STATUS_LABELS[e.status], ACTIVITY_TONE[e.status])}${sampleBadge(e)}</div>
    </div>
    <div class="msg-card-meta"><span>${esc(fmtDay(e.date))}${e.time ? ` · ${esc(e.time)}` : ''}</span><span>Updated ${esc(fmtTime(e.updatedAt))}</span></div>
    ${e.response ? `<p class="activity-block"><strong>Response:</strong> ${esc(e.response)}</p>` : ''}
    ${e.previewNote ? `<p class="activity-block"><strong>Preview:</strong> ${esc(e.previewNote)}</p>` : ''}
    ${e.details ? `<blockquote class="msg-copy activity-details">${esc(e.details)}</blockquote>` : ''}
    <div class="row-btns act-row activity-card-actions">${links}<button type="button" class="btn btn-sm" data-activity-edit="${e.id}">Edit</button><button type="button" class="btn btn-sm del-btn" data-activity-delete="${e.id}">Delete</button></div>
    ${audit.length ? `<details class="drawer-fold activity-audit"><summary>History (${audit.length})</summary><div class="drawer-fold-body"><ul class="tap-list">${audit.map((a) => `<li class="tap-row"><span class="tap-what">${esc(a.summary)}<span class="tap-when">${esc(fmtTime(a.at))}</span></span></li>`).join('')}</ul></div></details>` : ''}
  </li>`;
}
export function activityLogHtml(s: DashboardSnapshot, st: ViewState): string {
  const all = (st.res?.activity ?? []).filter((e) => !e.deletedAt);
  const filtered = sortActivity(filterActivity(all, {
    query: st.actQuery, type: st.actType, status: st.actStatus, channel: st.actChannel,
  }), st.actSort ?? 'newest');
  const paged = paginateMessages(filtered, st.actPage ?? 1, 10);
  const channels = [...new Set([...ACTIVITY_CHANNELS, ...all.map((e) => e.channel)])];
  const actCount = [st.actType, st.actStatus, st.actChannel, st.actSort && st.actSort !== 'newest' ? st.actSort : ''].filter(Boolean).length;
  const filterBar = `<div class="msg-toolbar filter-wrap">
    <div class="filter-bar-top">
      <label class="field filter-search"><span class="sr-only">Search activity</span><input id="activity-search" type="search" placeholder="Search activity" value="${esc(st.actQuery ?? '')}" autocomplete="off" /></label>
      <details class="filter-sheet" data-filter-sheet="act"${st.actFiltersOpen ? ' open' : ''}>
        <summary class="filter-sheet-btn"><span>Filters</span>${actCount ? `<span class="filter-count">${actCount}</span>` : ''}</summary>
        <div class="filter-sheet-body">
          <div class="msg-filters activity-filters">
            <label class="field"><span class="sr-only">Filter by type</span><select id="activity-type-filter"><option value="">All types</option>${ACTIVITY_TYPES.map((t) => `<option value="${t}"${st.actType === t ? ' selected' : ''}>${ACTIVITY_TYPE_LABELS[t]}</option>`).join('')}</select></label>
            <label class="field"><span class="sr-only">Filter by status</span><select id="activity-status-filter"><option value="">All statuses</option>${ACTIVITY_STATUSES.map((t) => `<option value="${t}"${st.actStatus === t ? ' selected' : ''}>${ACTIVITY_STATUS_LABELS[t]}</option>`).join('')}</select></label>
            <label class="field"><span class="sr-only">Filter by channel</span><select id="activity-channel-filter"><option value="">All channels</option>${channels.map((c) => `<option${st.actChannel === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
            <label class="field"><span class="sr-only">Sort activity</span><select id="activity-sort"><option value="newest"${(st.actSort ?? 'newest') === 'newest' ? ' selected' : ''}>Newest first</option><option value="oldest"${st.actSort === 'oldest' ? ' selected' : ''}>Oldest first</option></select></label>
          </div>
        </div>
      </details>
    </div>
  </div>`;
  let body = '';
  if (!all.length) {
    body = emptyBox('No activity logged yet', 'Log posts, outreach, replies, matching intros, and business events here with their date, channel, live link, preview, status, and response.',
      '<button type="button" class="btn btn-sm btn-primary" data-activity-open aria-haspopup="dialog">Log activity</button>');
  } else if (!filtered.length) {
    body = emptyBox('Nothing matches', 'Try a different search or clear the activity filters.',
      '<button type="button" class="btn btn-sm" data-activity-clear>Show all activity</button>');
  } else {
    body = `<ul class="msg-list" aria-label="Activity log">${paged.items.map((e) => activityCard(e, st)).join('')}</ul>
    <nav class="msg-pager" aria-label="Activity pagination"><span class="msg-pager-info" aria-live="polite">Showing ${paged.start}–${paged.end} of ${paged.total}</span>
    <div class="msg-pager-btns"><button type="button" class="btn btn-sm" data-activity-page="${paged.page - 1}"${paged.hasPrev ? '' : ' disabled'}>Previous</button>
    ${pagerWindow(paged.page, paged.totalPages).map((pn) => pn === 0 ? '<span class="pager-gap" aria-hidden="true">\u2026</span>' : `<button type="button" class="btn btn-sm" data-activity-page="${pn}"${pn === paged.page ? ' aria-current="page"' : ''}>${pn}</button>`).join('')}
    <button type="button" class="btn btn-sm" data-activity-page="${paged.page + 1}"${paged.hasNext ? '' : ' disabled'}>Next</button></div></nav>`;
  }
  return `${filterBar}${body}`;
}

const C_COLS: Col[] = [{ label: 'To' }, { label: 'Message' }, { label: 'Channel' }, { label: 'Status', status: true }, { label: 'Updated', num: true }, { label: 'By' }, LOG_COL];
/** Page buttons stay bounded at 100+ clients: first, last, current \u00b11, gaps as 0. */
export function pagerWindow(page: number, pageCount: number): number[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const keep = [...new Set([1, page - 1, page, page + 1, pageCount])].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);
  const out: number[] = [];
  for (const n of keep) { if (out.length && n - out[out.length - 1] > 1) out.push(0); out.push(n); }
  return out;
}
export function messages(s: DashboardSnapshot, st: ViewState): string {
  const { records: allRecords, realCount, sampleCount, hiddenSampleCount } = buildMessageRecords(s, st.res, st.showTest);
  const now = st.now ?? Date.now();
  const tz = st.tz || 'America/New_York';
  const today = todayInTz(now, tz);
  const msgView = st.msgView ?? 'list';
  const sort = st.msgSort ?? 'az';
  const statusCounts = new Map<string, number>();
  for (const r of allRecords) statusCounts.set(r.statusKind, (statusCounts.get(r.statusKind) ?? 0) + 1);

  const selectedStatuses = (st.commStatus ?? '').split(',').map((v) => v.trim()).filter(Boolean);
  const chipBtn = (v: string, label: string, n: number) => {
    const on = v === '' ? selectedStatuses.length === 0 : selectedStatuses.includes(v);
    const x = on && v !== '' ? '<span class="chip-x" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></span>' : '';
    const aria = v === '' ? 'Show all statuses' : on ? `Remove ${label} filter` : `Add ${label} filter`;
    return `<button type="button" class="fchip" data-cstatus="${esc(v)}" aria-pressed="${on}" aria-label="${esc(aria)}">${esc(label)} <span class="n">${n}</span>${x}</button>`;
  };
  const sigUnread = st.signal?.unread ?? 0;
  const appNew = countNewApplications(st.applications?.items ?? []);
  const viewSwitch = `<div class="seg seg-msg-view" role="group" aria-label="Messages view">
    <button type="button" data-msg-view="list" aria-pressed="${msgView === 'list'}">Sent &amp; list</button>
    <button type="button" data-msg-view="applications" aria-pressed="${msgView === 'applications'}">Applications${appNew ? ` <span class="tab-n">${appNew}</span>` : ''}</button>
    <button type="button" data-msg-view="signal" aria-pressed="${msgView === 'signal'}">Signal Room${sigUnread ? ` <span class="tab-n">${sigUnread}</span>` : ''}</button>
    <button type="button" data-msg-view="activity" aria-pressed="${msgView === 'activity'}">Activity</button>
    <button type="button" data-msg-view="calendar" aria-pressed="${msgView === 'calendar'}">Calendar</button>
  </div>`;
  const topBar = msgView === 'activity'
    ? `<div class="toolbar messages-bar">${viewSwitch}<div class="row-btns act-row"><button type="button" class="btn btn-sm btn-primary" data-activity-open aria-haspopup="dialog">Log activity</button></div></div>`
    : msgView === 'signal' || msgView === 'applications'
      ? `<div class="toolbar messages-bar">${viewSwitch}</div>`
      : `<div class="toolbar messages-bar">${viewSwitch}<div class="row-btns act-row"><button type="button" class="btn btn-sm btn-primary" data-compose-open aria-haspopup="dialog">Write message…</button></div></div>`;

  if (msgView === 'applications') {
    return `<div class="stack">${topBar}${applicationsQueueHtml(st.applications ?? emptyApplicationsState(), fmtTime)}${composeDialogHtml(s, st)}${activityDialogHtml(s, st)}</div>`;
  }

  if (msgView === 'signal') {
    return `<div class="stack">${topBar}${signalRoomHtml(st.signal ?? emptySignalState(), fmtTime)}${composeDialogHtml(s, st)}${activityDialogHtml(s, st)}</div>`;
  }

  if (msgView === 'calendar') {
    const events = buildCalendarEvents({ snapshot: s, res: st.res }, { scope: 'messages', showTest: true, today, tz });
    const calSt = st.msgCal ?? defaultCalendarState(today);
    return `<div class="stack">${topBar}${renderCalendarHtml(events, calSt, { scope: 'messages', today, tz, linkMode: 'dashboard' })}${composeDialogHtml(s, st)}${activityDialogHtml(s, st)}</div>`;
  }

  if (msgView === 'activity') {
    return `<div class="stack">${topBar}${activityLogHtml(s, st)}${composeDialogHtml(s, st)}${activityDialogHtml(s, st)}</div>`;
  }

  const recipientOpts = [...new Set(allRecords.map((r) => r.recipient).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const channelOpts = [...new Set([...SEND_CHANNELS, ...allRecords.map((r) => r.channel).filter(Boolean)])];
  const filtered = filterMessages(allRecords, {
    prospect: st.msgProspect,
    channel: st.msgChannel,
    date: st.msgDate,
    status: st.commStatus,
    query: st.msgQuery,
    today,
  });
  const sorted = sortMessages(filtered, sort === 'oldest' ? 'oldest' : 'newest');
  // 3.4.18: one thread per client/project/customer; pagination counts threads, not messages.
  // Marco Dec 24: the client list is alphabetical by default so 100+ clients stay findable;
  // newest/oldest activity remain one tap away in the sort select.
  const threads = groupMessageThreads(sorted);
  if (sort === 'az') threads.sort((a, b) => a.recipient.localeCompare(b.recipient, undefined, { sensitivity: 'base' }));
  else if (sort === 'oldest') threads.reverse();
  const paged = paginateMessages(threads, st.msgPage ?? 1, 10);

  const msgFilterCount = selectedStatuses.length + [st.msgProspect, st.msgChannel, st.msgDate, sort !== 'az' ? sort : ''].filter(Boolean).length;
  const visibleStatusKinds = MESSAGE_STATUS_KINDS.filter((k) => (statusCounts.get(k) ?? 0) > 0 || selectedStatuses.includes(k));
  const filterBar = `<div class="msg-toolbar filter-wrap">
    <div class="filter-bar-top">
      <label class="field filter-search"><span class="sr-only">Search messages</span><input id="msg-search" type="search" placeholder="Search messages" value="${esc(st.msgQuery ?? '')}" autocomplete="off" /></label>
      <details class="filter-sheet" data-filter-sheet="msg"${st.msgFiltersOpen ? ' open' : ''}>
        <summary class="filter-sheet-btn"><span>Filters</span>${msgFilterCount ? `<span class="filter-count">${msgFilterCount}</span>` : ''}</summary>
        <div class="filter-sheet-body">
          <div class="chips" role="group" aria-label="Filter by status">${chipBtn('', 'All', allRecords.length)}${visibleStatusKinds.map((k) => chipBtn(k, MESSAGE_STATUS_LABELS[k], statusCounts.get(k) ?? 0)).join('')}</div>
          <div class="msg-filters">
            <label class="field"><span class="sr-only">Filter by prospect</span><select id="msg-prospect"><option value="">All recipients</option>${recipientOpts.map((name) => `<option value="${esc(name)}"${st.msgProspect === name ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select></label>
            <label class="field"><span class="sr-only">Filter by channel</span><select id="msg-channel"><option value="">All channels</option>${channelOpts.map((ch) => `<option value="${esc(ch)}"${st.msgChannel === ch ? ' selected' : ''}>${esc(ch)}</option>`).join('')}</select></label>
            <label class="field"><span class="sr-only">Filter by date</span><select id="msg-date"><option value=""${!st.msgDate ? ' selected' : ''}>All dates</option><option value="today"${st.msgDate === 'today' ? ' selected' : ''}>Today</option><option value="7d"${st.msgDate === '7d' ? ' selected' : ''}>Last 7 days</option><option value="30d"${st.msgDate === '30d' ? ' selected' : ''}>Last 30 days</option></select></label>
            <label class="field"><span class="sr-only">Sort clients</span><select id="msg-sort"><option value="az"${sort === 'az' ? ' selected' : ''}>Clients A\u2013Z</option><option value="newest"${sort === 'newest' ? ' selected' : ''}>Newest activity</option><option value="oldest"${sort === 'oldest' ? ' selected' : ''}>Oldest activity</option></select></label>
          </div>
        </div>
      </details>
    </div>
  </div>`;

  const sampleNote = sampleCount > 0
    ? `<p class="note msg-sample-note">${realCount} real · ${sampleCount} sample (sample messages stay visible with a Sample badge and stay excluded from real totals and Scorecards).</p>`
    : '';
  const hiddenNote = hiddenSampleCount > 0 && !st.showTest
    ? `<p class="note">${hiddenSampleCount} synced sample ${hiddenSampleCount === 1 ? 'draft is' : 'drafts are'} hidden — toggle Show test rows in Menu to view.</p>`
    : '';

  let bodyHtml = '';
  if (!allRecords.length) {
    bodyHtml = emptyBox(COPY.noMessagesTitle, COPY.noMessagesBody, '<button type="button" class="btn btn-sm btn-primary" data-compose-open aria-haspopup="dialog">Write or log a message</button>');
  } else if (!sorted.length) {
    bodyHtml = emptyBox(COPY.noStatusTitle, COPY.noStatusBody, '<button type="button" class="btn btn-sm" data-msg-clear-filters>Show all messages</button>');
  } else {
    const pagerHtml = `<nav class="msg-pager" aria-label="Message threads pagination">
      <span class="msg-pager-info" aria-live="polite">Showing ${paged.start}\u2013${paged.end} of ${paged.total} ${paged.total === 1 ? 'thread' : 'threads'}</span>
      <div class="msg-pager-btns">
        <button type="button" class="btn btn-sm" data-msg-page="${paged.page - 1}"${paged.hasPrev ? '' : ' disabled'}>Previous</button>
        ${pagerWindow(paged.page, paged.totalPages).map((pn) => pn === 0 ? '<span class="pager-gap" aria-hidden="true">\u2026</span>' : `<button type="button" class="btn btn-sm" data-msg-page="${pn}"${pn === paged.page ? ' aria-current="page"' : ''}>${pn}</button>`).join('')}
        <button type="button" class="btn btn-sm" data-msg-page="${paged.page + 1}"${paged.hasNext ? '' : ' disabled'}>Next</button>
      </div>
    </nav>`;
    const soon = new Date(Date.parse(`${today}T12:00:00Z`) + 2 * 86400000).toISOString().slice(0, 10);
    const noteDot = (t: MessageThread): string => {
      const replies = t.records.filter((r) => r.statusKind === 'reply').length;
      const overdue = t.records.filter((r) => r.statusKind !== 'reply' && r.replyDue && r.replyDue < today).length;
      const dueSoon = t.records.filter((r) => r.statusKind !== 'reply' && r.replyDue && r.replyDue >= today && r.replyDue <= soon).length;
      const pick = overdue ? { cls: 'is-red', n: overdue, label: `${overdue} overdue follow-up${overdue === 1 ? '' : 's'} to check` }
        : dueSoon ? { cls: 'is-yellow', n: dueSoon, label: `${dueSoon} follow-up${dueSoon === 1 ? '' : 's'} due soon` }
        : replies ? { cls: 'is-green', n: replies, label: `${replies} repl${replies === 1 ? 'y' : 'ies'} to check` } : null;
      return pick ? `<span class="thread-note ${pick.cls}" role="img" aria-label="${esc(pick.label)}" title="${esc(pick.label)}">${pick.n}</span>` : '';
    };
    bodyHtml = `<div class="msg-split"><nav class="thread-index" aria-label="Clients, alphabetical">${paged.items.map((t)=>`<a href="#messages" data-thread-jump="${esc(t.id)}"><span class="thread-index-name">${esc(t.recipient)}</span>${noteDot(t)}</a>`).join('')}</nav><ul class="msg-list msg-threads" aria-label="Message threads by client">${paged.items.map((t) => threadCard(t, st)).join('')}</ul></div>${pagerHtml}`;
  }

  return `<div class="stack">${topBar}${filterBar}${sampleNote}${hiddenNote}${bodyHtml}${composeDialogHtml(s, st)}${activityDialogHtml(s, st)}</div>`;
}
function threadMessage(r: MessageRecord): string {
  const acts = r.source === 'comm' && r.comm
    ? `<span class="row-acts">${logButton(`comm:${r.comm.id}`, r.recipient)}${menuBtn(`comm:${r.comm.id}`, `${r.recipient}: ${r.title}`)}</span>`
    : '';
  return `<li class="thread-msg">
    <div class="msg-card-head"><p class="thread-msg-title">${r.source === 'comm' && r.comm ? `<a href="#comm:${esc(r.comm.id)}" data-item="comm:${esc(r.comm.id)}">${esc(r.title)}</a>` : esc(r.title)}</p><div class="title-badges">${r.comm ? statusBadge(r.statusLabel, r.tone, r.comm.logged, r.comm.fileStatus) : badge(r.statusLabel, r.tone)}${sampleBadge(r)}${acts}</div></div>
    <div class="msg-card-meta">
      ${r.channel ? `<span>${esc(r.channel)}</span>` : ''}
      <span>${esc(fmtTime(r.timestamp))}${r.sentDate ? ` (${esc(fmtDay(r.sentDate))})` : ''}</span>
      ${r.outcome ? `<span>Outcome: ${esc(r.outcome)}</span>` : ''}
      ${r.replyDue ? `<span>Follow-up ${esc(fmtDay(r.replyDue))} (${esc(r.followupReason ?? '+3 business days')})</span>` : ''}
      ${r.comm?.by ? `<span>By ${esc(r.comm.by)}</span>` : ''}
    </div>
    ${r.copy ? `<blockquote class="msg-copy">${esc(r.copy)}</blockquote>` : ''}
  </li>`;
}

/** 3.4.19: one expandable thread per client, with its own search, filters, sort and 5-per-page pager. */
function threadCard(t: MessageThread, st: ViewState): string {
  const n = t.records.length;
  const tool = st.threadTools?.[t.id] ?? {};
  const page = threadPage(t.records, tool, 5);
  const open = t.jobKey
    ? `<button type="button" class="cal-event-link" data-job-open="${esc(t.jobKey.slice(4))}">Open job</button>`
    : t.prospectKey
      ? `<a class="cal-event-link" href="#${esc(t.prospectKey)}" data-item="${esc(t.prospectKey)}">Open prospect</a>`
      : '';
  const latest = t.latest;
  const statuses = [...new Set(t.records.map((r) => r.statusKind))];
  const active = !!(tool.query || tool.status || tool.channel || (tool.sort && tool.sort !== 'oldest'));
  const tools = n > 1 ? `<div class="thread-tools" aria-label="Filter messages in this thread">
    <label class="field"><span class="sr-only">Search this thread</span><input type="search" data-thread-query="${esc(t.id)}" placeholder="Search this thread" value="${esc(tool.query ?? '')}" autocomplete="off" /></label>
    <label class="field"><span class="sr-only">Status in this thread</span><select data-thread-status="${esc(t.id)}"><option value="">All statuses</option>${statuses.map((k) => `<option value="${k}"${tool.status === k ? ' selected' : ''}>${esc(MESSAGE_STATUS_LABELS[k])}</option>`).join('')}</select></label>
    <label class="field"><span class="sr-only">Channel in this thread</span><select data-thread-channel="${esc(t.id)}"><option value="">All channels</option>${t.channels.map((c) => `<option value="${esc(c)}"${tool.channel === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
    <label class="field"><span class="sr-only">Sort this thread</span><select data-thread-sort="${esc(t.id)}"><option value="oldest"${(tool.sort ?? 'oldest') === 'oldest' ? ' selected' : ''}>Oldest first</option><option value="newest"${tool.sort === 'newest' ? ' selected' : ''}>Newest first</option></select></label>
    ${active ? `<button type="button" class="btn btn-sm" data-thread-clear="${esc(t.id)}">Clear</button>` : ''}
  </div>` : '';
  const pager = page.total > 5 ? `<nav class="msg-pager thread-pager" aria-label="Messages in this thread, pagination">
    <span class="msg-pager-info" aria-live="polite">Showing ${page.start}\u2013${page.end} of ${page.total}</span>
    <div class="msg-pager-btns"><button type="button" class="btn btn-sm" data-thread-page="${esc(t.id)}:${page.page - 1}"${page.hasPrev ? '' : ' disabled'}>Previous</button>
    ${pagerWindow(page.page, page.totalPages).map((pn) => pn === 0 ? '<span class="pager-gap" aria-hidden="true">\u2026</span>' : `<button type="button" class="btn btn-sm" data-thread-page="${esc(t.id)}:${pn}"${pn === page.page ? ' aria-current="page"' : ''}>${pn}</button>`).join('')}
    <button type="button" class="btn btn-sm" data-thread-page="${esc(t.id)}:${page.page + 1}"${page.hasNext ? '' : ' disabled'}>Next</button></div></nav>` : '';
  const list = page.items.length
    ? `<ol class="thread-msgs">${page.items.map((r) => threadMessage(r)).join('')}</ol>`
    : '<div class="empty"><p class="empty-title">Nothing in this thread matches</p><p>Clear the thread filters to see every message.</p></div>';
  return `<li class="msg-card msg-thread">
    <details class="thread-fold" data-thread-fold="${esc(t.id)}"${st.openThreads?.includes(t.id) ? ' open' : ''}>
      <summary class="thread-summary">
        <span class="thread-head">
          <span class="msg-card-title">${esc(t.recipient)}</span>
          <span class="item-sub">${n} ${n === 1 ? 'message' : 'messages'}${t.channels.length ? ` \u00b7 ${esc(t.channels.join(', '))}` : ''} \u00b7 latest ${esc(fmtDay(latest.sentDate ?? latest.comm?.updated ?? null))}</span>
          <span class="item-sub thread-latest">${esc(latest.title)}${latest.outcome ? ` \u00b7 ${esc(latest.outcome)}` : ''}</span>
        </span>
        <span class="title-badges">${badge(latest.statusLabel, latest.tone)}${sampleBadge(t)}</span>
        <span class="fold-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>
      </summary>
      <div class="thread-body">
        <div class="thread-quick" role="group" aria-label="Thread quick actions">${open}<button type="button" class="btn btn-sm" data-compose-open="${esc(t.prospectKey ?? t.jobKey ?? '')}" aria-haspopup="dialog">Log message</button><button type="button" class="btn btn-sm" data-thread-latest="${esc(t.id)}">Jump to latest</button>${t.prospectKey ? `<button type="button" class="btn btn-sm" data-proposal-for="${esc(t.prospectKey)}">Generate proposal</button>` : ''}<span class="note">Log only, does not send.</span></div>
        ${tools}${list}${pager}
      </div>
    </details>
  </li>`;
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
  }), { title: COPY.noProjectsTitle, body: COPY.noProjectsBody, cta: '<button type="button" class="btn btn-sm btn-primary" data-job-new aria-haspopup="dialog">New job</button>' })}</div>`;
}

/**
 * 3.4 polish: keyboard-first search & command ranking.
 * Leading `>` filters to commands only. Empty query surfaces the 4 core action commands
 * (`quick: true`) and urgent live items first.
 */
export function rankPaletteCommands<T extends { id: string; label: string; hint: string; hay: string; live: number; quick?: boolean }>(all: readonly T[], rawQuery: string): T[] {
  const trimmed = rawQuery.trim();
  const cmdOnly = trimmed.startsWith('>');
  const q = (cmdOnly ? trimmed.slice(1) : trimmed).trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const pool = cmdOnly ? all.filter((c) => c.id.startsWith('cmd:')) : all;
  const filtered = pool.filter((c) => words.every((w) => c.hay.toLowerCase().includes(w)));
  const score = (c: T) => {
    if (!words.length) {
      if (cmdOnly) return (c.quick ? 10 : 0) + c.live;
      return (c.quick ? 10 : 0) + (c.live >= 2 ? c.live + 4 : c.live);
    }
    const label = c.label.toLowerCase();
    return (label.startsWith(words[0]) ? 8 : 0) + (c.id.startsWith('cmd:') ? 2 : 0) + (c.quick ? 1 : 0) + c.live;
  };
  return filtered.sort((a, b) => score(b) - score(a) || a.label.localeCompare(b.label)).slice(0, 40);
}

export interface TestRowBreakdown {
  prospects: number;
  messages: number;
  projects: number;
  files: number;
  total: number;
}

/** Counts only sample/test rows across prospects, messages, projects and reference files.
 *  Explicitly excludes void invoices and legacy read-only scorecards. */
export function testRowBreakdown(s: DashboardSnapshot): TestRowBreakdown {
  const isTest = (x: { test?: boolean }) => x.test === true;
  const prospects = s.prospects.filter(isTest).length;
  const messages = s.communications.filter(isTest).length;
  const projects = s.projects.filter(isTest).length;
  const files = (s.shelf ?? []).filter(isTest).length;
  return { prospects, messages, projects, files, total: prospects + messages + projects + files };
}

export function testCount(s: DashboardSnapshot, jobs?: readonly JobFull[]): number {
  const sampleJobs = (jobs ?? []).filter((j) => j.job.test === true).length;
  return testRowBreakdown(s).total + sampleJobs;
}

export function testBreakdownNote(s: DashboardSnapshot, jobs?: readonly JobFull[]): string {
  const b = testRowBreakdown(s);
  const sampleJobs = (jobs ?? []).filter((j) => j.job.test === true).length;
  const parts: string[] = [];
  if (b.prospects) parts.push(`${b.prospects} sample/test ${b.prospects === 1 ? 'prospect' : 'prospects'}`);
  if (sampleJobs) parts.push(`${sampleJobs} sample ${sampleJobs === 1 ? 'job' : 'jobs'}`);
  if (b.messages) parts.push(`${b.messages} ${b.messages === 1 ? 'message' : 'messages'}`);
  if (b.projects) parts.push(`${b.projects} ${b.projects === 1 ? 'project' : 'projects'}`);
  if (b.files) parts.push(`${b.files} reference ${b.files === 1 ? 'file' : 'files'}`);
  const covers = parts.length
    ? `Covers ${parts.join(', ')}`
    : 'Covers sample/test prospects, jobs, messages, projects and reference files';
  return `${covers} (Void invoices stay in Invoicing and legacy scorecards stay read-only in Scorecards).`;
}

// ---------- work: prospects and projects, as a board or a list ----------

export function work(s: DashboardSnapshot, st: ViewState): string {
  const kind = st.boardKind ?? 'prospect', view = st.workView ?? 'board';
  const pill = (attr: string, v: string, label: string, on: boolean) => `<button type="button" class="fchip" ${attr}="${v}" aria-pressed="${on}">${esc(label)}</button>`;
  // 3.2: board/list always shows icon + text, on phones too. No cryptic toggle.
  const viewPill = (v: WorkView, label: string, path: string) => `<button type="button" class="fchip view-btn" data-view="${v}" aria-pressed="${view === v}" aria-label="${esc(label)} view" title="${esc(label)} view"><svg class="ic view-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg><span class="view-lbl">${esc(label)}</span></button>`;
  const bar = `<div class="work-bar"><div class="chips seg-kind" role="group" aria-label="Show">${pill('data-board', 'prospect', COPY.prospects, kind === 'prospect')}${pill('data-board', 'project', COPY.projects, kind === 'project')}</div><div class="work-bar-acts"><div class="chips seg-view" role="group" aria-label="View">${viewPill('board', 'Pipeline', 'M5 4v16M12 4v10M19 4v13')}${viewPill('list', 'Grid', 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01')}${viewPill('calendar', 'Calendar', 'M4 7h16M8 3v4M16 3v4M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z')}</div><button type="button" class="btn btn-sm btn-primary add-prospect" data-add-prospect aria-haspopup="dialog" aria-label="${esc(COPY.addProspect)}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span class="add-lbl-full">${esc(COPY.addProspect)}</span><span class="add-lbl-short" aria-hidden="true">Add</span></button></div></div>`;
  const tz = st.tz || 'America/New_York';
  const today = todayInTz(st.now ?? Date.now(), tz);
  const body = view === 'calendar'
    ? renderSpiralCalendarHtml(
        buildCalendarEvents({ snapshot: s, res: st.res }, { scope: 'all', showTest: true, today, tz }),
        st.workCal ?? defaultCalendarState(today),
        { today },
      )
    : view === 'list'
      ? kind === 'prospect' ? prospects(s, st) : projects(s, st)
      : st.board ? boardHtml(st.board, kind, st.stage ?? '', st.showTest, st.res?.deleted, st.colPage) : noData();
  // 3.2: prospects/projects first (the pipeline Marco works), jobs below.
  const dupes = duplicateGroups(visible(s.prospects, st.showTest));
  const dupeHtml = dupes.length ? `<section class="card card-pad section" aria-label="Possible duplicates"><h2>Possible duplicates (${dupes.length})</h2>${dupes.map(g=>`<p class="note"><strong>${esc(g.canonical)}</strong>: ${g.rows.map(r=>esc(r.name)).join(' · ')} — same canonical ID. Merge preview preserves every field and writes an audit entry; nothing merges without your confirm.</p>`).join('')}</section>` : '';
  return `<div class="stack work-stack">${bar}${dupeHtml}${body}<details class="jobs-fold"><summary class="fold-summary"><span class="fold-label"><span class="fold-title">Jobs</span><span class="fold-hint">Active client work, separate from prospects</span></span><span class="fold-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></summary>${jobsSectionHtml(st.res, st.showTest)}</details></div>`;
}

// ---------- reference files (3.0: was the Shelf tab; opens from the menu and from search) ----------

export function filesHtml(s: DashboardSnapshot | null, showTest: boolean): string {
  const items = visible(s?.shelf ?? [], showTest);
  const groups = SHELF_GROUPS.map((g) => [g, items.filter((i) => i.group === g)] as const).filter(([, xs]) => xs.length);
  if (!groups.length) return `<p class="note">${esc(COPY.filesNone)}</p>`;
  return `${groups.map(([g, xs], gi) => `<section class="files-group" aria-labelledby="fg-${gi}"><h3 id="fg-${gi}">${esc(g)} <span class="n">${xs.length}</span></h3><ul class="files-list">${xs.map((f) => `<li><a class="file-link" href="${esc(itemHref(`file:${f.id}`))}" data-item="${esc(`file:${f.id}`)}" data-close><span class="kname">${esc(f.title)}</span><span class="kmeta">${esc(f.source ?? '')}${f.updated ? ` · ${esc(fmtDay(f.updated))}` : ''}</span></a>${testBadge(f)}</li>`).join('')}</ul></section>`).join('')}<p class="note">${esc(COPY.filesNote)}</p>`;
}

export interface Notification { key: string; kind: string; title: string; sub: string; at: number; read: boolean; href?: string; jobId?: number }

/** 3.2: in-app notifications only. Derived from the same records as the inbox;
 *  read state persists server-side. No push or email is claimed or sent. */
export function notifications(s: DashboardSnapshot, st: ViewState): Notification[] {
  const now = st.now ?? Date.now();
  const read = st.res?.ops?.notifRead ?? {};
  const out: Notification[] = [];
  const push = (n: Omit<Notification, 'read'>) => out.push({ ...n, read: !!read[n.key] });
  for (const it of inboxItems(s, st.res, st.showTest, now, st.board?.conflicts ?? []).filter((x) => !x.snoozedUntil)) {
    const jobMatch = /data-job-open="(\d+)"/.exec(it.open?.attrs ?? '');
    push({ key: `approval:${it.key}`, kind: 'Approval needed', title: it.title, sub: `${it.kind} · ${it.sub}`, at: it.createdAt,
      href: it.open?.href, jobId: jobMatch ? Number(jobMatch[1]) : undefined });
  }
  for (const full of st.res?.jobs ?? []) {
    if (!st.showTest && full.job.test) continue;
    for (const t of full.tasks.filter((x) => x.status === 'blocked' && now - x.updatedAt > 24 * 3_600_000)) {
      push({ key: `blocked:${full.job.id}:${t.id}:${Math.floor(t.updatedAt / 86_400_000)}`, kind: 'Blocked over 24h', title: t.title, sub: `${full.job.client} · blocked ${ageLabel(t.updatedAt, now)}`, at: t.updatedAt, jobId: full.job.id });
    }
    if (full.job.status === 'Blocked' && now - full.job.updatedAt > 24 * 3_600_000) {
      push({ key: `blocked-job:${full.job.id}:${Math.floor(full.job.updatedAt / 86_400_000)}`, kind: 'Blocked over 24h', title: `${full.job.client} job is blocked`, sub: `Blocked ${ageLabel(full.job.updatedAt, now)}`, at: full.job.updatedAt, jobId: full.job.id });
    }
  }
  for (const d of st.due ?? []) {
    if (d.test && !st.showTest) continue;
    push({ key: `followup:${d.key}:${d.sentDay}`, kind: 'Follow-up due', title: d.who ?? d.title, sub: d.title, at: now - d.daysOverdue * 86_400_000, href: `#${d.key}` });
  }
  const today = etToday(now);
  for (const inv of st.res?.invoices ?? []) {
    if (!st.showTest && inv.test) continue;
    if (inv.status === 'sent' && inv.dueDate < today) {
      push({ key: `overdue:${inv.id}:${inv.dueDate}`, kind: 'Invoice overdue', title: `${inv.number} · ${inv.client}`, sub: `${moneyCents(inv.amountCents, inv.currency)} due ${fmtDay(inv.dueDate)}`, at: Date.parse(`${inv.dueDate}T12:00:00Z`), href: `/invoicing#inv-${inv.id}` });
    }
  }
  const seen = new Set<string>();
  return out.filter((n) => (seen.has(n.key) ? false : (seen.add(n.key), true)))
    .sort((a, b) => Number(a.read) - Number(b.read) || b.at - a.at);
}

export function digestText(list: Notification[], now: number): string {
  const unread = list.filter((n) => !n.read);
  const lines = [`Serrano Signal digest · ${fmtTime(now)}`, `${unread.length} unread of ${list.length} notifications (in-app only)`];
  for (const n of unread.slice(0, 30)) lines.push(`- [${n.kind}] ${n.title}: ${n.sub}`);
  if (!unread.length) lines.push('- All clear. Nothing unread.');
  return lines.join('\n');
}

export function tabBody(s: DashboardSnapshot, st: ViewState): string {
  switch (st.tab) {
    case 'scorecards': return scorecards(s, st);
    case 'messages': return messages(s, st);
    case 'work': return work(s, st);
    default: return today(s, st);
  }
}
