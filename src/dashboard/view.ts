// 1.8.0 dashboard: pure HTML builders. Every value from the snapshot goes through esc(),
// so the page never renders markup from data. No DOM access here, so node can test it.
import {
  COMM_STATUSES, FUNNEL, PROJECT_STAGES, PROSPECT_STATUSES, REVENUE_TARGET, summarize,
  type Communication, type DashboardResponse, type DashboardSnapshot, type Project, type Prospect, type Scorecard,
} from '../dashboard-model';

export const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'scorecards', label: 'Scorecards' },
  { id: 'prospects', label: 'Prospects' },
  { id: 'communications', label: 'Communications' },
  { id: 'projects', label: 'Projects' },
] as const;
export type TabId = (typeof TABS)[number]['id'];

export interface ViewState {
  tab: TabId;
  query: string;
  prospectStatus: string;
  commStatus: string;
  showTest: boolean;
  week: string | null;
}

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

interface Col { label: string; num?: boolean; status?: boolean; wide?: boolean }
const cell = (c: Col, html: string) => `<td data-label="${esc(c.label)}"${c.num || c.status || c.wide ? ` class="${[c.num ? 'num' : '', c.status ? 'status-col' : '', c.wide ? 'wide' : ''].filter(Boolean).join(' ')}"` : ''}><span class="v">${html}</span></td>`;
/** The row title cell. On phones it also carries the status badge (the status column hides). */
const titleCell = (title: string, badges: string, status = '') => `<td class="primary"><span class="v">${title}</span><span class="title-badges">${status ? `<span class="status-copy">${status}</span>` : ''}${badges}</span></td>`;

function table(caption: string, cols: Col[], rows: string[], empty: { title: string; body: string }): string {
  if (!rows.length) return emptyBox(empty.title, empty.body);
  return `<div class="table-wrap"><table class="rows"><caption class="sr-only">${esc(caption)}</caption>
<thead><tr>${cols.map((c) => `<th scope="col"${c.num ? ' class="num"' : ''}>${esc(c.label)}</th>`).join('')}</tr></thead>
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
    prospects: { n: visible(s.prospects, showTest).length },
    communications: { n: visible(s.communications, showTest).length },
    projects: { n: visible(s.projects, showTest).length },
  };
}

// ---------- overview ----------

const NEED_ORDER = ["Awaiting Marco's approval", 'Follow-up required', 'Approved'];
function needsYou(comms: Communication[]): Communication[] {
  return comms
    .filter((c) => NEED_ORDER.includes(c.status))
    .sort((a, b) => NEED_ORDER.indexOf(a.status) - NEED_ORDER.indexOf(b.status) || (b.updated ?? '').localeCompare(a.updated ?? ''));
}
const NEED_HINT: Record<string, string> = {
  "Awaiting Marco's approval": 'Review the draft',
  'Follow-up required': 'Needs a reply or a nudge',
  Approved: 'Ready for you to send',
};

function stat(label: string, value: string, note: string, tab?: TabId, extra = ''): string {
  const inner = `<span class="stat-label">${esc(label)}</span><span class="stat-value">${esc(value)}</span><span class="stat-note">${esc(note)}</span>${extra}`;
  return tab
    ? `<li><a class="card stat" href="#${tab}" data-tab-link="${tab}">${inner}</a></li>`
    : `<li><div class="card stat">${inner}</div></li>`;
}

export function overview(s: DashboardSnapshot, st: ViewState): string {
  const sum = summarize(s);
  const needs = needsYou(visible(s.communications, st.showTest));
  const latest: Scorecard | null = s.scorecards[0] ?? null;
  const rev = sum.revenue;
  const pct = rev === null ? null : Math.min(100, Math.round((rev / REVENUE_TARGET) * 100));
  const tally = [
    [sum.awaiting, 'awaiting your approval', 'warn'],
    [sum.followUps, sum.followUps === 1 ? 'follow-up due' : 'follow-ups due', 'alert'],
    [sum.approvedNotSent, 'approved, not sent', 'ok'],
  ] as const;
  const needList = needs.length
    ? `<ul class="list">${needs.map((c) => `<li class="item"><p class="item-title">${esc(c.who ?? c.title)} ${testBadge(c)}</p><p class="item-sub">${esc(c.title)}${c.channel ? ` · ${esc(c.channel)}` : ''} · ${esc(NEED_HINT[c.status] ?? '')}</p><div class="item-meta">${badge(c.status, COMM_TONE[c.status])}${c.updated ? `<time datetime="${esc(c.updated)}">${esc(fmtDay(c.updated))}</time>` : ''}</div></li>`).join('')}</ul>`
    : `<div class="empty"><p class="empty-title">You're all caught up</p><p>Nothing is waiting on you. No draft needs approval and no follow-up is due.</p></div>`;
  const hero = `<section class="card hero section" aria-labelledby="needs-h">
${sectionHead('needs-h', `Needs you${needs.length ? ` <span class="sr-only">:</span><span class="tab-n warn">${needs.length}</span>` : ''}`, needs.length ? '<a href="#communications" data-tab-link="communications">All messages</a>' : '')}
${needs.length ? `<div class="tally">${tally.filter(([n]) => n > 0).map(([n, l, tone]) => badge(`${n} ${l}`, tone)).join('')}</div>` : ''}
${needList}
</section>`;
  const meter = rev === null ? ''
    : `<div class="meter" role="meter" aria-label="Revenue toward the goal" aria-valuemin="0" aria-valuemax="${REVENUE_TARGET}" aria-valuenow="${rev}" aria-valuetext="${esc(fmtMoney(rev))} of ${esc(fmtMoney(REVENUE_TARGET))}"><span style="width:${pct}%"></span></div>`;
  const stats = `<section class="section" aria-labelledby="glance-h">
${sectionHead('glance-h', 'At a glance', latest ? `<span class="aside">Week of ${esc(fmtDay(latest.week))}</span>` : '')}
<ul class="stats">
${stat('Revenue', rev === null ? 'Unknown' : fmtMoney(rev), rev === null ? (latest ? 'Not in the latest scorecard' : 'No scorecard synced yet') : `of the ${fmtMoney(REVENUE_TARGET)} goal`, latest ? 'scorecards' : undefined, meter)}
${stat('Prospects in play', String(sum.prospectsTracked), 'Not dropped or ruled out', 'prospects')}
${stat('Messages sent', String(sum.sent), 'Sent by you', 'communications')}
${stat('Open projects', String(sum.openProjects), 'Scoping to active', 'projects')}
</ul></section>`;
  const funnelCard = latest
    ? `<section class="card card-pad section" aria-labelledby="funnel-h">${sectionHead('funnel-h', "This week's funnel", `<span class="aside">Week of ${esc(fmtDay(latest.week))}</span>`)}${funnel(latest)}</section>`
    : `<section class="section" aria-labelledby="funnel-h">${sectionHead('funnel-h', 'Weekly funnel')}${emptyBox('No scorecard synced yet', 'The funnel appears after the first Monday scorecard is synced.')}</section>`;
  return `<div class="stack">${hero}${stats}${funnelCard}</div>`;
}

/** The nine funnel stages: label, a bar scaled to the first stage, and aligned week / total columns. */
export function funnel(c: Scorecard): string {
  const max = Math.max(1, ...FUNNEL.filter((f) => f.key !== 'revenue').map((f) => c.funnel[f.key].total ?? c.funnel[f.key].week ?? 0));
  const rows = FUNNEL.map((f) => {
    const v = c.funnel[f.key];
    const money = f.key === 'revenue';
    const tot = money ? fmtMoney(v.total) : fmtNum(v.total);
    const wk = money ? fmtMoney(v.week) : fmtNum(v.week);
    const w = money || v.total === null ? 0 : Math.round((v.total / max) * 100);
    return `<tr><th scope="row">${esc(f.label)}</th><td class="bar" aria-hidden="true"><span class="bar-track"><span style="width:${w}%"></span></span></td><td class="num">${esc(wk)}</td><td class="num">${esc(tot)}</td></tr>`;
  }).join('');
  return `<table class="funnel"><caption class="sr-only">Funnel: this week and running total</caption><thead><tr><th scope="col"><span class="sr-only">Stage</span></th><th scope="col" class="bar"><span class="sr-only">Share</span></th><th scope="col" class="num">Week</th><th scope="col" class="num">Total</th></tr></thead><tbody>${rows}</tbody></table>
<p class="note">A question mark means the scorecard says unknown.</p>`;
}

// ---------- scorecards ----------

export function scorecards(s: DashboardSnapshot, st: ViewState): string {
  if (!s.scorecards.length) return emptyBox('No weekly scorecards synced yet', 'They come from the Monday scorecard, one file per week.');
  const cur = s.scorecards.find((c) => c.week === st.week) ?? s.scorecards[0];
  const weeks = `<label class="field"><span>Week</span><select id="week-select">${s.scorecards.map((c) => `<option value="${esc(c.week)}"${c.week === cur.week ? ' selected' : ''}>Week of ${esc(fmtDay(c.week))}</option>`).join('')}</select></label>`;
  const h = cur.hours;
  const hrs = h.used === null && h.planned === null ? 'Unknown' : `${fmtNum(h.used)} used of ${fmtNum(h.planned)} planned${h.max !== null ? `, ${h.max} max` : ''}`;
  const cols: Col[] = [{ label: 'Week' }, { label: 'Prospects', num: true }, { label: 'Outreach sent', num: true }, { label: 'Proposals', num: true }, { label: 'Clients', num: true }, { label: 'Revenue', num: true }];
  const history = table('Weekly history', cols, s.scorecards.map((c) => `<tr>${titleCell(esc(`Week of ${fmtDay(c.week)}`), '')}${cell(cols[1], esc(fmtNum(c.funnel.prospects.week)))}${cell(cols[2], esc(fmtNum(c.funnel.sent.week)))}${cell(cols[3], esc(fmtNum(c.funnel.proposals.week)))}${cell(cols[4], esc(fmtNum(c.funnel.clients.week)))}${cell(cols[5], esc(fmtMoney(c.funnel.revenue.total)))}</tr>`), { title: '', body: '' });
  return `<div class="stack">
<div class="toolbar">${weeks}</div>
<div class="grid2">
<section class="card card-pad section" aria-labelledby="sc-h">${sectionHead('sc-h', 'Funnel')}${funnel(cur)}</section>
<section class="card card-pad section" aria-labelledby="sc2-h">${sectionHead('sc2-h', 'The week')}
<dl class="facts"><dt>Hours</dt><dd>${esc(hrs)}</dd><dt>Blocker</dt><dd>${cur.blocker ? esc(cur.blocker) : 'None listed'}</dd><dt>Next action</dt><dd>${cur.next ? esc(cur.next) : 'None listed'}</dd></dl></section>
</div>
<section class="section" aria-labelledby="hist-h">${sectionHead('hist-h', 'History')}${history}</section>
</div>`;
}

// ---------- prospects ----------

function filterChips(name: string, all: readonly string[], counts: Map<string, number>, cur: string): string {
  const btn = (v: string, label: string, n: number) => `<button type="button" class="fchip" data-${name}="${esc(v)}" aria-pressed="${cur === v}">${esc(label)} <span class="n">${n}</span></button>`;
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return `<div class="chips" role="group" aria-label="Filter by status">${btn('', 'All', total)}${all.filter((s) => counts.get(s)).map((s) => btn(s, s, counts.get(s)!)).join('')}</div>`;
}
const countBy = <T>(xs: T[], k: (x: T) => string) => xs.reduce((m, x) => m.set(k(x), (m.get(k(x)) ?? 0) + 1), new Map<string, number>());

const P_COLS: Col[] = [{ label: 'Business' }, { label: 'Area' }, { label: 'Status', status: true }, { label: 'Found', num: true }, { label: 'By' }, { label: 'Confidence' }, { label: 'Note', wide: true }];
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
  const b = badge(p.status, PROSPECT_TONE[p.status]);
  return `<tr>${titleCell(esc(p.name), testBadge(p), b)}${cell(P_COLS[1], p.area ? esc(p.area) : dash)}${cell(P_COLS[2], b)}${cell(P_COLS[3], esc(fmtDay(p.found)))}${cell(P_COLS[4], p.by ? esc(p.by) : dash)}${cell(P_COLS[5], p.confidence ? esc(p.confidence) : dash)}${cell(P_COLS[6], p.note ? esc(p.note) : dash)}</tr>`;
}

// ---------- communications ----------

const C_COLS: Col[] = [{ label: 'To' }, { label: 'Message' }, { label: 'Channel' }, { label: 'Status', status: true }, { label: 'Updated', num: true }, { label: 'By' }];
export function communications(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.communications, st.showTest);
  const order = (c: Communication) => COMM_STATUSES.indexOf(c.status);
  const rows = base.filter((c) => !st.commStatus || c.status === st.commStatus).sort((a, b) => order(a) - order(b) || (b.updated ?? '').localeCompare(a.updated ?? ''));
  return `<div class="stack">
<div class="toolbar">${filterChips('cstatus', COMM_STATUSES, countBy(base, (c) => c.status), st.commStatus)}</div>
<p class="note">Statuses come from the files the bots write. Nothing is sent from this page; only you send a client message.</p>
${table('Communications', C_COLS, rows.map(commRow), base.length ? { title: 'No messages with that status', body: 'Pick another status to see more.' } : { title: 'No client messages synced yet', body: 'Drafts and sent messages show up here after the next sync.' })}
</div>`;
}
function commRow(c: Communication): string {
  const b = badge(c.status, COMM_TONE[c.status]);
  return `<tr>${titleCell(c.who ? esc(c.who) : 'Unknown', testBadge(c), b)}${cell(C_COLS[1], esc(c.title))}${cell(C_COLS[2], c.channel ? esc(c.channel) : dash)}${cell(C_COLS[3], b)}${cell(C_COLS[4], esc(fmtDay(c.updated)))}${cell(C_COLS[5], c.by ? esc(c.by) : dash)}</tr>`;
}

// ---------- projects ----------

const J_COLS: Col[] = [{ label: 'Project' }, { label: 'Client' }, { label: 'Stage', status: true }, { label: 'Value', num: true }, { label: 'Updated', num: true }];
export function projects(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.projects, st.showTest);
  const order = (p: Project) => PROJECT_STAGES.indexOf(p.stage);
  const rows = [...base].sort((a, b) => order(a) - order(b) || (b.updated ?? '').localeCompare(a.updated ?? ''));
  return `<div class="stack">${table('Projects and proposals', J_COLS, rows.map((p) => {
    const b = badge(p.stage, PROJECT_TONE[p.stage]);
    return `<tr>${titleCell(esc(p.title), testBadge(p), b)}${cell(J_COLS[1], p.client ? esc(p.client) : dash)}${cell(J_COLS[2], b)}${cell(J_COLS[3], esc(fmtMoney(p.value)))}${cell(J_COLS[4], esc(fmtDay(p.updated)))}</tr>`;
  }), { title: 'No projects or proposals synced yet', body: 'Scopes and proposals show up here after the next sync.' })}</div>`;
}

export function testCount(s: DashboardSnapshot): number {
  return [...s.prospects, ...s.communications, ...s.projects].filter((x) => x.test).length;
}

export function tabBody(s: DashboardSnapshot, st: ViewState): string {
  switch (st.tab) {
    case 'scorecards': return scorecards(s, st);
    case 'prospects': return prospects(s, st);
    case 'communications': return communications(s, st);
    case 'projects': return projects(s, st);
    default: return overview(s, st);
  }
}
