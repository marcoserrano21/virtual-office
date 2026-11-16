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
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const dash = '<span class="unk" aria-label="not recorded">—</span>';
const cell = (label: string, html: string, cls = '') => `<td data-label="${esc(label)}"${cls ? ` class="${cls}"` : ''}>${html}</td>`;
const chip = (kind: string, text: string) => `<span class="chip ${kind}-${slug(text)}">${esc(text)}</span>`;
const testBadge = (row: { test: boolean }) => (row.test ? ' <span class="badge test" title="From the simulation or a fictional test file">Test</span>' : '');

function table(caption: string, heads: string[], rows: string[], empty: string): string {
  if (!rows.length) return `<p class="empty">${esc(empty)}</p>`;
  return `<div class="table-wrap"><table class="rows"><caption class="sr-only">${esc(caption)}</caption>
<thead><tr>${heads.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.join('')}</tbody></table></div>`;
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
  return `<div class="banner example" role="note"><strong>Example data.</strong> Every name and number on this page is fictional, from scripts/fixtures/dashboard-example.json. A real sync replaces it.</div>`;
}

export function noData(): string {
  return `<section class="empty-state" aria-labelledby="empty-h">
<h2 id="empty-h">No dashboard data yet</h2>
<p>This page only shows what the bots have written down: weekly scorecards, prospect briefs, message drafts and proposals. Nothing has been synced to the office yet.</p>
<p>On the box, run <code>node scripts/sync-dashboard.mjs</code> to check the counts, then add <code>--post --remote</code> to send a snapshot. See docs/DASHBOARD.md.</p>
</section>`;
}

// ---------- overview ----------

function kpi(label: string, value: string, note: string, tone = '', tab?: TabId): string {
  const inner = `<span class="kpi-label">${esc(label)}</span><span class="kpi-value">${esc(value)}</span><span class="kpi-note">${esc(note)}</span>`;
  return tab
    ? `<li><a class="kpi ${tone}" href="#${tab}" data-tab-link="${tab}">${inner}</a></li>`
    : `<li><div class="kpi ${tone}">${inner}</div></li>`;
}

export function overview(s: DashboardSnapshot, st: ViewState): string {
  const sum = summarize(s);
  const comms = visible(s.communications, st.showTest);
  const needs = comms.filter((c) => c.status === "Awaiting Marco's approval" || c.status === 'Follow-up required' || c.status === 'Approved');
  const latest: Scorecard | null = s.scorecards[0] ?? null;
  const rev = sum.revenue;
  const pct = rev === null ? null : Math.min(100, Math.round((rev / REVENUE_TARGET) * 100));
  const kpis = [
    kpi('Awaiting your approval', String(sum.awaiting), sum.awaiting === 1 ? 'message' : 'messages', sum.awaiting ? 'warn' : '', 'communications'),
    kpi('Follow-ups due', String(sum.followUps), 'need a reply or nudge', sum.followUps ? 'alert' : '', 'communications'),
    kpi('Approved, not sent', String(sum.approvedNotSent), 'ready for you to send', '', 'communications'),
    kpi('Prospects in play', String(sum.prospectsTracked), 'not dropped or ruled out', '', 'prospects'),
    kpi('Open projects', String(sum.openProjects), 'scoping to active', '', 'projects'),
  ].join('');
  const revenue = `<section class="panel revenue" aria-labelledby="rev-h">
<h2 id="rev-h">Revenue toward ${esc(fmtMoney(REVENUE_TARGET))}</h2>
${rev === null
    ? `<p class="big">Unknown</p><p class="muted">${latest ? 'The latest scorecard does not list revenue.' : 'Comes from the weekly scorecard. None synced yet.'}</p>`
    : `<p class="big">${esc(fmtMoney(rev))} <span class="muted">of ${esc(fmtMoney(REVENUE_TARGET))}</span></p>
<div class="meter" role="meter" aria-label="Revenue toward the goal" aria-valuemin="0" aria-valuemax="${REVENUE_TARGET}" aria-valuenow="${rev}" aria-valuetext="${esc(fmtMoney(rev))} of ${esc(fmtMoney(REVENUE_TARGET))}"><span style="width:${pct}%"></span></div>
<p class="muted">From the scorecard for the week of ${esc(fmtDay(latest!.week))}.</p>`}
</section>`;
  const needList = needs.length
    ? `<ul class="needs">${needs.map((c) => `<li><span class="who">${esc(c.who ?? c.title)}</span> <span class="what">${esc(c.title)}${c.channel ? ` · ${esc(c.channel)}` : ''}</span> ${chip('cs', c.status)}${testBadge(c)}</li>`).join('')}</ul>`
    : `<p class="empty">Nothing is waiting on you.</p>`;
  return `<ul class="kpis" aria-label="Key numbers">${kpis}</ul>
<div class="grid2">
<section class="panel" aria-labelledby="needs-h"><h2 id="needs-h">Needs you</h2>${needList}</section>
${revenue}
</div>
${latest ? `<section class="panel" aria-labelledby="funnel-h"><h2 id="funnel-h">This week's funnel <span class="muted">· week of ${esc(fmtDay(latest.week))}</span></h2>${funnel(latest)}</section>` : `<section class="panel"><h2>Weekly funnel</h2><p class="empty">No scorecard synced yet. The funnel shows up after the first Monday scorecard.</p></section>`}`;
}

/** The nine funnel stages as bars, scaled to the first stage's running total. */
export function funnel(c: Scorecard): string {
  const max = Math.max(1, ...FUNNEL.filter((f) => f.key !== 'revenue').map((f) => c.funnel[f.key].total ?? c.funnel[f.key].week ?? 0));
  return `<ol class="funnel">${FUNNEL.map((f) => {
    const v = c.funnel[f.key];
    const money = f.key === 'revenue';
    const tot = money ? fmtMoney(v.total) : fmtNum(v.total);
    const wk = money ? fmtMoney(v.week) : fmtNum(v.week);
    const w = money || v.total === null ? 0 : Math.round((v.total / max) * 100);
    return `<li><span class="f-label">${esc(f.label)}</span><span class="f-bar" aria-hidden="true"><span style="width:${w}%"></span></span><span class="f-num"><span class="sr-only">this week </span>${esc(wk)}<span class="f-sep"> / </span><span class="sr-only">total </span>${esc(tot)}</span></li>`;
  }).join('')}</ol><p class="muted legend">This week / running total. A question mark means the scorecard says unknown.</p>`;
}

// ---------- scorecards ----------

export function scorecards(s: DashboardSnapshot, st: ViewState): string {
  if (!s.scorecards.length) return `<p class="empty">No weekly scorecards synced yet. They come from the Monday scorecard, one file per week.</p>`;
  const cur = s.scorecards.find((c) => c.week === st.week) ?? s.scorecards[0];
  const weeks = `<label class="field"><span>Week</span><select id="week-select">${s.scorecards.map((c) => `<option value="${esc(c.week)}"${c.week === cur.week ? ' selected' : ''}>Week of ${esc(fmtDay(c.week))}</option>`).join('')}</select></label>`;
  const h = cur.hours;
  const hrs = h.used === null && h.planned === null ? 'Unknown' : `${fmtNum(h.used)} used of ${fmtNum(h.planned)} planned${h.max !== null ? `, ${h.max} max` : ''}`;
  const history = table('Weekly history', ['Week', 'Prospects', 'Outreach sent', 'Proposals', 'Clients', 'Revenue'], s.scorecards.map((c) => `<tr>${cell('Week', esc(fmtDay(c.week)))}${cell('Prospects', esc(fmtNum(c.funnel.prospects.week)))}${cell('Outreach sent', esc(fmtNum(c.funnel.sent.week)))}${cell('Proposals', esc(fmtNum(c.funnel.proposals.week)))}${cell('Clients', esc(fmtNum(c.funnel.clients.week)))}${cell('Revenue', esc(fmtMoney(c.funnel.revenue.total)))}</tr>`), '');
  return `<div class="toolbar">${weeks}</div>
<div class="grid2">
<section class="panel" aria-labelledby="sc-h"><h2 id="sc-h">Funnel</h2>${funnel(cur)}</section>
<section class="panel" aria-labelledby="sc2-h"><h2 id="sc2-h">The week</h2>
<dl class="facts"><dt>Hours</dt><dd>${esc(hrs)}</dd><dt>Blocker</dt><dd>${cur.blocker ? esc(cur.blocker) : 'None listed'}</dd><dt>Next action</dt><dd>${cur.next ? esc(cur.next) : 'None listed'}</dd></dl></section>
</div>
<section class="panel" aria-labelledby="hist-h"><h2 id="hist-h">History</h2>${history}</section>`;
}

// ---------- prospects ----------

function filterChips(name: string, all: readonly string[], counts: Map<string, number>, cur: string): string {
  const btn = (v: string, label: string, n: number) => `<button type="button" class="fchip" data-${name}="${esc(v)}" aria-pressed="${cur === v}">${esc(label)} <span class="n">${n}</span></button>`;
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return `<div class="chips" role="group" aria-label="Filter by status">${btn('', 'All', total)}${all.filter((s) => counts.get(s)).map((s) => btn(s, s, counts.get(s)!)).join('')}</div>`;
}
const countBy = <T>(xs: T[], k: (x: T) => string) => xs.reduce((m, x) => m.set(k(x), (m.get(k(x)) ?? 0) + 1), new Map<string, number>());

export function prospects(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.prospects, st.showTest);
  const q = st.query.trim().toLowerCase();
  const rows = base.filter((p) => (!st.prospectStatus || p.status === st.prospectStatus) && (!q || `${p.name} ${p.area ?? ''} ${p.note ?? ''} ${p.by ?? ''}`.toLowerCase().includes(q)));
  return `<div class="toolbar"><label class="field search"><span>Search</span><input id="q" type="search" value="${esc(st.query)}" placeholder="Name, area or note" autocomplete="off" /></label>${filterChips('pstatus', PROSPECT_STATUSES, countBy(base, (p) => p.status), st.prospectStatus)}</div>
<p class="count" aria-live="polite">${rows.length} of ${base.length} prospects</p>
${table('Prospects', ['Business', 'Area', 'Status', 'Found', 'By', 'Confidence', 'Note'], rows.map(prospectRow), base.length ? 'No prospects match.' : 'No prospects synced yet.')}`;
}
function prospectRow(p: Prospect): string {
  return `<tr>${cell('Business', `<strong>${esc(p.name)}</strong>${testBadge(p)}`, 'primary')}${cell('Area', p.area ? esc(p.area) : dash)}${cell('Status', chip('ps', p.status))}${cell('Found', esc(fmtDay(p.found)))}${cell('By', p.by ? esc(p.by) : dash)}${cell('Confidence', p.confidence ? esc(p.confidence) : dash)}${cell('Note', p.note ? esc(p.note) : dash)}</tr>`;
}

// ---------- communications ----------

export function communications(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.communications, st.showTest);
  const rows = base.filter((c) => !st.commStatus || c.status === st.commStatus);
  return `<div class="toolbar">${filterChips('cstatus', COMM_STATUSES, countBy(base, (c) => c.status), st.commStatus)}</div>
<p class="muted note">Statuses come from the files the bots write. Nothing is sent from this page, and only you send a client message.</p>
${table('Communications', ['To', 'Message', 'Channel', 'Status', 'Updated', 'By'], rows.map(commRow), base.length ? 'No messages with that status.' : 'No client messages synced yet.')}`;
}
function commRow(c: Communication): string {
  return `<tr>${cell('To', `<strong>${c.who ? esc(c.who) : 'Unknown'}</strong>${testBadge(c)}`, 'primary')}${cell('Message', esc(c.title))}${cell('Channel', c.channel ? esc(c.channel) : dash)}${cell('Status', chip('cs', c.status))}${cell('Updated', esc(fmtDay(c.updated)))}${cell('By', c.by ? esc(c.by) : dash)}</tr>`;
}

// ---------- projects ----------

export function projects(s: DashboardSnapshot, st: ViewState): string {
  const base = visible(s.projects, st.showTest);
  const order = (p: Project) => PROJECT_STAGES.indexOf(p.stage);
  const rows = [...base].sort((a, b) => order(a) - order(b) || (b.updated ?? '').localeCompare(a.updated ?? ''));
  return table('Projects and proposals', ['Project', 'Client', 'Stage', 'Value', 'Updated'], rows.map((p) => `<tr>${cell('Project', `<strong>${esc(p.title)}</strong>${testBadge(p)}`, 'primary')}${cell('Client', p.client ? esc(p.client) : dash)}${cell('Stage', chip('pj', p.stage))}${cell('Value', esc(fmtMoney(p.value)))}${cell('Updated', esc(fmtDay(p.updated)))}</tr>`), 'No projects or proposals synced yet.');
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
