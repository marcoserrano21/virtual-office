// 2.1: one-tap logging. Pure: no DOM, no storage, the clock is passed in, so node tests it
// and both the Worker (validation, GET /api/followups) and the page (merge, charts) use it.
//
// A tap is a fact Marco logs on the Dashboard: Sent, Replied, Follow-up needed, Hours, Paid,
// plus Done and Snooze for a follow-up reminder. Taps live in the Durable Object (tap_log),
// apart from the synced snapshot, so a sync can never overwrite them. Undo marks a tap undone;
// nothing is deleted. The page merges taps over the file rows at read time (applyTaps).
import { isHoliday } from './audit-fixes.ts';
import { validDay, type Communication, type Count, type DashboardSnapshot, type FunnelKey, type Project, type Prospect, type Result, type Scorecard } from './dashboard-model.ts';

export const TAP_KINDS = ['sent', 'replied', 'followup', 'done', 'snooze', 'hours', 'paid', 'approved', 'changes'] as const;
export type TapKind = (typeof TAP_KINDS)[number];
/** The three status taps. Ranked by how far along they are (file statuses map onto the same scale). */
export const STATE_TAPS = ['sent', 'followup', 'replied'] as const;
export type LogState = (typeof STATE_TAPS)[number];
export const STATE_LABEL: Record<LogState, string> = { sent: 'Sent', followup: 'Follow-up needed', replied: 'Replied' };
const RANK: Record<LogState, number> = { sent: 1, followup: 2, replied: 3 };

/** Which taps each row kind takes. Proposals are projects (Scoping, Proposal, Proposal sent). */
export const TAPS_FOR: Record<'comm' | 'prospect' | 'project', readonly TapKind[]> = {
  comm: ['sent', 'replied', 'followup', 'done', 'snooze', 'approved', 'changes'],
  prospect: ['sent', 'replied', 'followup', 'done', 'snooze'],
  project: ['sent', 'replied', 'followup', 'done', 'snooze', 'hours', 'paid'],
};
export const PROPOSAL_STAGES = ['Scoping', 'Proposal', 'Proposal sent'] as const;
export const TAP_KEY = /^(comm|prospect|project):[a-z0-9][a-z0-9-]{0,79}$/;

export interface Tap {
  id: number;
  key: string;
  kind: TapKind;
  /** hours: { hours, week }; paid: { amount, date }; snooze: { until }; otherwise null */
  value: TapValue | null;
  at: number;
  undoneAt: number | null;
  /** 2.1: the item's title when it was tapped, so a tap on an item a later sync drops still has a name */
  title?: string | null;
}
export type TapValue = { hours: number; week: string } | { amount: number; date: string } | { until: string };

/**
 * 2.1 (Levi): the page keeps the newest taps for its lists (TAPS_READ_MAX). Everything older still
 * counts: the Worker sums it in SQL and sends it here. `before` is the oldest listed id; `status`
 * is the newest live tap of each status kind per item (all the merge and the reminder need);
 * hours and paid are per item and week or day; marks are Sent and Replied per item and hour.
 */
export interface TapsOlder {
  before: number;
  status: Tap[];
  hours: { key: string; week: string; hours: number }[];
  paid: { key: string; date: string; amount: number }[];
  marks: { key: string; kind: 'sent' | 'replied'; at: number }[];
}
/** How many taps the page lists (the drawer and orphans). Older taps still count via TapsOlder. */
export const TAPS_READ_MAX = 2000;
/** A client-made tap id: a repeat with the same id returns the first result (no double taps). */
export const CLIENT_ID = /^[A-Za-z0-9_-]{16,64}$/;
/**
 * Paid dates: today back to the same calendar day a year earlier, in ET (Levi recheck). Feb 29
 * goes back to Feb 28, since the year before has no Feb 29.
 */
export function yearBefore(d: string): string {
  const [y, m, dd] = d.split('-').map(Number);
  const leap = (n: number) => (n % 4 === 0 && n % 100 !== 0) || n % 400 === 0;
  const day = m === 2 && dd === 29 && !leap(y - 1) ? 28 : dd;
  return `${String(y - 1).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
/** The earliest Paid date for an ET day (the page's date field min, and the Worker's check). */
export const paidEarliest = (today: string) => yearBefore(today);

/** The editable follow-up rule: business days after Sent with no Replied. Open question 1: 5. */
export const FOLLOWUP_DEFAULT_DAYS = 5;
export const FOLLOWUP_MIN = 1;
export const FOLLOWUP_MAX = 30;
export interface FollowupRule { days: number; updatedAt: number | null; isDefault: boolean }
export const FOLLOWUP_DEFAULT: FollowupRule = { days: FOLLOWUP_DEFAULT_DAYS, updatedAt: null, isDefault: true };
/** Snooze length in calendar days. */
export const SNOOZE_DAYS = 3;
/** Hours can be logged for this week and up to 8 weeks back (open question 6). */
export const HOURS_WEEKS_BACK = 8;
export const HOURS_STEP = 0.25;
export const HOURS_MAX = 80;
export const PAID_MAX = 1_000_000;
/** How long the page offers Undo in its toast (open question 8). The drawer offers it any time. */
export const UNDO_TOAST_MS = 10_000;
/** Who drafts follow-ups for Marco to approve (open question 3, corrected: Yor keeps follow-ups). */
export const FOLLOWUP_OWNER = { key: 'yor', name: 'Yor' } as const;

// ---------- ET calendar helpers ----------
const ET = 'America/New_York';
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: ET, year: 'numeric', month: '2-digit', day: '2-digit' });
/** YYYY-MM-DD of an instant in ET. */
export const etDay = (ms: number): string => dayFmt.format(ms);
const toUtc = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fromUtc(toUtc(d) + n * 86_400_000);
/** 0 Sunday .. 6 Saturday, for a calendar day. */
export const weekday = (d: string) => new Date(toUtc(d)).getUTCDay();
/** The Monday that starts the week of a calendar day (scorecard weeks start Monday). */
export const weekOf = (d: string) => addDays(d, -((weekday(d) + 6) % 7));
/** Whole calendar days from a to b. */
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
/** n business days (Mon to Fri, US holidays skipped) after day d. */
export function addBusinessDays(d: string, n: number): string {
  let cur = d, left = n;
  while (left > 0) { cur = addDays(cur, 1); const w = weekday(cur); if (w !== 0 && w !== 6 && !isHoliday(cur)) left--; }
  return cur;
}
/** Business days from a (exclusive) to b (inclusive); 0 when b is not after a. */
export function businessDaysBetween(a: string, b: string): number {
  let n = 0;
  for (let cur = addDays(a, 1); cur <= b; cur = addDays(cur, 1)) { const w = weekday(cur); if (w !== 0 && w !== 6 && !isHoliday(cur)) n++; }
  return n;
}

// ---------- validation (the Worker and the page share it) ----------
export interface TapInput { key: string; kind: TapKind; value: TapValue | null; clientId: string | null }

/**
 * Check a tap from the page. `now` sets "today" in ET, for the hours window and Paid dates.
 * Snooze takes no input; the Worker sets its end (today + 3 days).
 */
export function parseTapInput(raw: unknown, now: number): Result<TapInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const r = raw as Record<string, unknown>;
  if (typeof r.key !== 'string' || !TAP_KEY.test(r.key)) return { ok: false, error: 'key must be comm:, prospect: or project: plus an id' };
  if (typeof r.kind !== 'string' || !(TAP_KINDS as readonly string[]).includes(r.kind)) return { ok: false, error: `kind must be one of ${TAP_KINDS.join(', ')}` };
  const kind = r.kind as TapKind;
  const rowKind = r.key.slice(0, r.key.indexOf(':')) as keyof typeof TAPS_FOR;
  if (!TAPS_FOR[rowKind].includes(kind)) return { ok: false, error: `${kind} is not a tap for a ${rowKind === 'comm' ? 'message' : rowKind}` };
  if (r.clientId !== undefined && (typeof r.clientId !== 'string' || !CLIENT_ID.test(r.clientId))) return { ok: false, error: 'clientId must be 16 to 64 letters, digits, - or _' };
  const clientId = typeof r.clientId === 'string' ? r.clientId : null;
  const today = etDay(now);
  if (kind === 'hours') {
    const h = typeof r.hours === 'string' ? Number(r.hours) : r.hours;
    if (typeof h !== 'number' || !Number.isFinite(h) || h <= 0 || h > HOURS_MAX || Math.abs(h / HOURS_STEP - Math.round(h / HOURS_STEP)) > 1e-9) return { ok: false, error: `hours must be 0.25 to ${HOURS_MAX}, in quarter hours` };
    const thisWeek = weekOf(today);
    const week = r.week === undefined ? thisWeek : r.week;
    if (!validDay(week) || weekOf(week) !== week) return { ok: false, error: 'week must be a Monday, YYYY-MM-DD' };
    if (week > thisWeek || week < addDays(thisWeek, -7 * HOURS_WEEKS_BACK)) return { ok: false, error: `week must be this week or up to ${HOURS_WEEKS_BACK} weeks back` };
    return { ok: true, value: { key: r.key, kind, value: { hours: Math.round(h * 100) / 100, week }, clientId } };
  }
  if (kind === 'paid') {
    const a = typeof r.amount === 'string' && /^\s*\$?\s*[\d,]+\s*$/.test(r.amount) ? Number(r.amount.replace(/[\s$,]/g, '')) : r.amount;
    if (typeof a !== 'number' || !Number.isInteger(a) || a < 1 || a > PAID_MAX) return { ok: false, error: 'amount must be a whole number of dollars from 1 to 1,000,000' };
    const date = r.date === undefined ? today : r.date;
    if (!validDay(date)) return { ok: false, error: 'date must be a real day, YYYY-MM-DD' };
    if (date > today) return { ok: false, error: 'date cannot be in the future' };
    if (date < paidEarliest(today)) return { ok: false, error: 'date must be within the last 12 months' };
    return { ok: true, value: { key: r.key, kind, value: { amount: a, date }, clientId } };
  }
  if (kind === 'snooze') return { ok: true, value: { key: r.key, kind, value: { until: addDays(today, SNOOZE_DAYS) }, clientId } };
  return { ok: true, value: { key: r.key, kind, value: null, clientId } };
}

export function parseFollowupInput(raw: unknown): Result<{ days: number }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const d = typeof (raw as Record<string, unknown>).days === 'string' ? Number((raw as Record<string, string>).days) : (raw as Record<string, unknown>).days;
  if (typeof d !== 'number' || !Number.isInteger(d) || d < FOLLOWUP_MIN || d > FOLLOWUP_MAX) return { ok: false, error: `days must be a whole number from ${FOLLOWUP_MIN} to ${FOLLOWUP_MAX}` };
  return { ok: true, value: { days: d } };
}

// ---------- merging taps over file rows ----------

/** Where a file status sits on the Sent, Follow-up, Replied scale (0 = not sent yet). */
export function fileRank(kind: 'comm' | 'prospect' | 'project', status: string): number {
  if (kind === 'comm') return status === 'Sent' ? 1 : status === 'Follow-up required' ? 2 : 0;
  if (kind === 'prospect') return status === 'Contacted' ? 1 : ['Replied', 'Proposal', 'Won'].includes(status) ? 3 : 0;
  return status === 'Proposal sent' ? 1 : ['Active', 'Delivered', 'Closed'].includes(status) ? 3 : 0;
}

export interface ItemLog {
  key: string;
  /** what the merged row shows: the tapped state, or null when the file wins or nothing was tapped */
  state: LogState | null;
  /** the newest live status tap, even when the file won (the drawer shows both) */
  tapped: { state: LogState; at: number; id: number } | null;
  /** true when the file moved further along after the tap (merge rule 3) */
  fileWins: boolean;
  /** first live Sent tap after the latest Done, for the reminder */
  sentAt: number | null;
  /** 3.3: Marco's latest approval decision on a message draft, if any. */
  approval: { kind: 'approved' | 'changes'; at: number; id: number } | null;
  doneAfter: boolean;
  snoozedUntil: string | null;
  hours: { hours: number; week: string; at: number; id: number }[];
  paid: { amount: number; date: string; at: number; id: number }[];
}

const live = (taps: Tap[]) => taps.filter((t) => t.undoneAt === null).sort((a, b) => a.at - b.at || a.id - b.id);

/**
 * One item's taps merged with its file row.
 * 1. Start from the file status. 2. A tap newer than the file row's updated day wins.
 * 3. If the file is newer AND further along, the file wins (the drawer shows both).
 * 4. Hours and Paid only add up. 5. Taps on items missing from the sync stay (orphans).
 */
export function itemLog(key: string, taps: Tap[], file: { rank: number; updated: string | null } | null, older?: TapsOlder | null): ItemLog {
  const mine = live(taps.filter((t) => t.key === key));
  const status = mine.filter((t) => (STATE_TAPS as readonly string[]).includes(t.kind));
  const last = status[status.length - 1] ?? null;
  const tapped = last ? { state: last.kind as LogState, at: last.at, id: last.id } : null;
  let fileWins = false;
  if (tapped && file && file.updated && file.updated > etDay(tapped.at) && file.rank > RANK[tapped.state]) fileWins = true;
  // the reminder clock: the latest Sent, unless something after it (Replied, Done) settled it
  let sentAt: number | null = null, doneAfter = false, snoozedUntil: string | null = null;
  let approval: ItemLog['approval'] = null;
  for (const t of mine) {
    if (t.kind === 'approved' || t.kind === 'changes') approval = { kind: t.kind, at: t.at, id: t.id };
    if (t.kind === 'sent') { sentAt = t.at; doneAfter = false; snoozedUntil = null; }
    else if (t.kind === 'followup') { doneAfter = false; snoozedUntil = null; }
    else if (t.kind === 'done' || t.kind === 'replied') doneAfter = true;
    else if (t.kind === 'snooze') snoozedUntil = (t.value as { until: string }).until;
  }
  return {
    key, state: tapped && !fileWins ? tapped.state : null, tapped, fileWins, sentAt, approval, doneAfter, snoozedUntil,
    // older taps arrive summed (id 0): they count, but they are not in the list to undo
    hours: [...(older?.hours.filter((h) => h.key === key).map((h) => ({ hours: h.hours, week: h.week, at: 0, id: 0 })) ?? []),
      ...mine.filter((t) => t.kind === 'hours').map((t) => ({ ...(t.value as { hours: number; week: string }), at: t.at, id: t.id }))],
    paid: [...(older?.paid.filter((p) => p.key === key).map((p) => ({ amount: p.amount, date: p.date, at: 0, id: 0 })) ?? []),
      ...mine.filter((t) => t.kind === 'paid').map((t) => ({ ...(t.value as { amount: number; date: string }), at: t.at, id: t.id }))],
  };
}

export interface FollowupDue {
  key: string;
  kind: 'comm' | 'prospect' | 'project';
  title: string;
  who: string | null;
  /** no_reply: Sent N business days ago with no Replied; marked: Marco tapped Follow-up needed */
  reason: 'no_reply' | 'marked';
  sentDay: string | null;
  dueDay: string;
  daysOverdue: number;
  test: boolean;
}

export interface Applied {
  /** the snapshot with taps merged in: statuses, plus scorecards with tapped funnel, hours and revenue */
  snapshot: DashboardSnapshot;
  logs: Map<string, ItemLog>;
  due: FollowupDue[];
  /** taps on items that are not in the latest sync (merge rule 5) */
  orphans: ItemLog[];
  /** sum of every live Paid tap, null when there are none */
  paidTotal: number | null;
}

type Row = { kind: 'comm'; row: Communication } | { kind: 'prospect'; row: Prospect } | { kind: 'project'; row: Project };
function rowsOf(s: DashboardSnapshot): Map<string, Row> {
  const m = new Map<string, Row>();
  for (const c of s.communications) m.set(`comm:${c.id}`, { kind: 'comm', row: c });
  for (const p of s.prospects) m.set(`prospect:${p.id}`, { kind: 'prospect', row: p });
  for (const p of s.projects) m.set(`project:${p.id}`, { kind: 'project', row: p });
  return m;
}
const rowStatus = (r: Row) => (r.kind === 'project' ? r.row.stage : r.row.status);
const rowTitle = (r: Row) => (r.kind === 'comm' ? r.row.title : r.kind === 'prospect' ? r.row.name : r.row.title);
const rowWho = (r: Row) => (r.kind === 'comm' ? r.row.who : r.kind === 'prospect' ? r.row.name : r.row.client);

/** The file status a tapped state stands for, per row kind (null keeps the file's own). */
function tappedStatus(r: Row, state: LogState): string | null {
  if (r.kind === 'comm') return state === 'followup' ? 'Follow-up required' : 'Sent';
  if (r.kind === 'prospect') {
    if (state === 'replied') return ['New', 'In review', 'Recommended', 'Outreach drafted', 'Contacted'].includes(r.row.status) ? 'Replied' : null;
    return ['New', 'In review', 'Recommended', 'Outreach drafted'].includes(r.row.status) ? 'Contacted' : null;
  }
  return state === 'sent' && (PROPOSAL_STAGES as readonly string[]).includes(r.row.stage) ? 'Proposal sent' : null;
}

const blankCount = (): Count => ({ week: null, total: null });
const blankCard = (week: string): Scorecard => ({
  week, hours: { used: null, planned: null, max: null }, blocker: null, next: null, source: null, hasBody: false,
  funnel: { prospects: blankCount(), qualified: blankCount(), approved: blankCount(), sent: blankCount(), discovery: blankCount(), proposals: blankCount(), clients: blankCount(), delivered: blankCount(), revenue: blankCount() },
});

/** Per week tallies from taps, for the funnel stages taps can know. */
export function weeklyTallies(logs: ItemLog[], taps: Tap[], marks: TapsOlder['marks'] = []) {
  const by = new Map<FunnelKey | 'hours', Map<string, number>>();
  const add = (k: FunnelKey | 'hours', week: string, n: number) => { const m = by.get(k) ?? new Map(); m.set(week, (m.get(week) ?? 0) + n); by.set(k, m); };
  const liveTaps = [...marks.map((m) => ({ id: 0, key: m.key, kind: m.kind as TapKind, value: null, at: m.at, undoneAt: null })), ...live(taps)];
  // Sent and Replied: each item counts once per week (a repeated tap the same week is one)
  const seen = new Set<string>();
  for (const t of liveTaps) {
    if (t.kind !== 'sent' && t.kind !== 'replied') continue;
    const isProject = t.key.startsWith('project:');
    const stage: FunnelKey = t.kind === 'replied' ? 'discovery' : isProject ? 'proposals' : 'sent';
    const week = weekOf(etDay(t.at));
    const id = `${stage}|${t.key}|${week}`;
    if (seen.has(id)) continue;
    seen.add(id);
    add(stage, week, 1);
  }
  for (const l of logs) {
    for (const h of l.hours) add('hours', h.week, h.hours);
    for (const p of l.paid) add('revenue', weekOf(p.date), p.amount);
  }
  return by;
}

/** First Paid per client counts once toward Clients acquired (open question 7). */
function clientTallies(logs: ItemLog[], rows: Map<string, Row>): Map<string, number> {
  const first = new Map<string, string>(); // client -> earliest paid date
  for (const l of logs) {
    const r = rows.get(l.key);
    const client = ((r && rowWho(r)) || l.key).trim().toLowerCase();
    for (const p of l.paid) { const cur = first.get(client); if (!cur || p.date < cur) first.set(client, p.date); }
  }
  const m = new Map<string, number>();
  for (const d of first.values()) { const w = weekOf(d); m.set(w, (m.get(w) ?? 0) + 1); }
  return m;
}

/**
 * Blend one funnel stage. Before the first week with taps for it, the scorecards stand as
 * written. From that week on, a week with taps uses the taps and a week without uses the file's
 * own week value, never both; the running total is the files' total before the first tapped week
 * plus those week values. When something in that chain is unknown, the count says partial.
 */
function blendStage(cards: Scorecard[], key: FunnelKey, tally: Map<string, number> | undefined) {
  if (!tally || !tally.size) return;
  const first = [...tally.keys()].sort()[0];
  const asc = [...cards].sort((a, b) => (a.week < b.week ? -1 : 1));
  const before = asc.filter((c) => c.week < first).pop();
  const baseline = before ? before.funnel[key].total : null;
  let run = 0, gap = baseline === null && !!before;
  for (const c of asc) {
    if (c.week < first) continue;
    const cnt = c.funnel[key];
    if (tally.has(c.week)) {
      cnt.week = Math.round(tally.get(c.week)! * 100) / 100;
      cnt.weekTapped = true;
      run += cnt.week;
    } else if (cnt.week !== null) run += cnt.week; // a week with no taps: the file's own week value
    else if (!c.synthetic) gap = true; // the file says this week is unknown
    cnt.total = Math.round(((baseline ?? 0) + run) * 100) / 100;
    cnt.tapped = true;
    cnt.partial = gap;
  }
}

/** Merge taps into a snapshot. `now` is for due dates; `rule` is the follow-up rule. */
export function applyTaps(s: DashboardSnapshot, listed: Tap[], now: number, rule: FollowupRule = FOLLOWUP_DEFAULT, older: TapsOlder | null = null): Applied {
  const rows = rowsOf(s);
  // the listed taps, plus the newest status taps from before the list (Levi: nothing old is lost)
  const seenIds = new Set(listed.map((t) => t.id));
  const taps = [...(older?.status.filter((t) => !seenIds.has(t.id)) ?? []), ...listed];
  const keys = new Set([...taps.map((t) => t.key), ...(older ? [...older.hours, ...older.paid, ...older.marks].map((x) => x.key) : [])]);
  const logs = new Map<string, ItemLog>();
  for (const key of keys) {
    const r = rows.get(key) ?? null;
    logs.set(key, itemLog(key, taps, r ? { rank: fileRank(r.kind, rowStatus(r)), updated: r.kind === 'prospect' ? r.row.found : r.row.updated } : null, older));
  }
  const patch = <T extends { id: string }>(kind: 'comm' | 'prospect' | 'project', xs: T[], apply: (x: T, st: string) => T) => xs.map((x) => {
    const l = logs.get(`${kind}:${x.id}`);
    const r = rows.get(`${kind}:${x.id}`)!;
    const out = { ...x, logged: l?.state ?? null };
    if (!l?.state) return out;
    const file = rowStatus(r);
    const stt = tappedStatus(r, l.state);
    return stt ? { ...apply(out, stt), logged: l.state, fileStatus: file } : { ...out, fileStatus: file };
  });
  const communications = patch('comm', s.communications, (c, st) => ({ ...c, status: st as Communication['status'] })).map((c) => {
    // 3.3: an approval decision wins over an awaiting/draft file status until
    // the file is updated after the decision (a revised draft asks again).
    const l = logs.get(`comm:${c.id}`);
    if (!l?.approval || l.state) return c;
    if (c.updated && c.updated > etDay(l.approval.at)) return c;
    if (c.status !== "Awaiting Marco's approval" && c.status !== 'Draft prepared') return c;
    return { ...c, status: (l.approval.kind === 'approved' ? 'Approved' : 'Draft prepared') as Communication['status'], fileStatus: c.status };
  });
  const prospects = patch('prospect', s.prospects, (p, st) => ({ ...p, status: st as Prospect['status'] }));
  const projects = patch('project', s.projects, (p, st) => ({ ...p, stage: st as Project['stage'] }));

  // scorecards: copy deep enough to edit counts, add a row for any tapped week the files lack
  const allLogs = [...logs.values()];
  const tallies = weeklyTallies(allLogs, taps, older?.marks ?? []);
  const clients = clientTallies(allLogs, rows);
  if (clients.size) tallies.set('clients', clients);
  const weeks = new Set<string>();
  for (const m of tallies.values()) for (const w of m.keys()) weeks.add(w);
  const cards: Scorecard[] = s.scorecards.map((c) => ({ ...c, hours: { ...c.hours }, funnel: Object.fromEntries(Object.entries(c.funnel).map(([k, v]) => [k, { ...v }])) as Scorecard['funnel'] }));
  for (const w of weeks) if (!cards.some((c) => c.week === w)) cards.push({ ...blankCard(w), synthetic: true } as Scorecard);
  for (const k of ['sent', 'discovery', 'proposals', 'clients', 'revenue'] as FunnelKey[]) blendStage(cards, k, tallies.get(k));
  const hrs = tallies.get('hours');
  if (hrs) for (const c of cards) if (hrs.has(c.week)) { c.hours.used = Math.round(hrs.get(c.week)! * 100) / 100; (c as Scorecard & { hoursTapped?: boolean }).hoursTapped = true; }
  cards.sort((a, b) => (a.week < b.week ? 1 : a.week > b.week ? -1 : 0));
  // A week with taps but no scorecard file yet: stages with no taps keep the last known running
  // total (nothing new was recorded), with the week itself unknown. Oldest first, so it chains.
  for (let i = cards.length - 1; i >= 0; i--) {
    const c = cards[i];
    if (!c.synthetic) continue;
    const older = cards[i + 1];
    if (!older) continue;
    for (const k of Object.keys(c.funnel) as FunnelKey[]) if (!c.funnel[k].tapped && c.funnel[k].total === null) c.funnel[k].total = older.funnel[k].total;
  }

  // follow-ups due
  const today = etDay(now);
  const due: FollowupDue[] = [];
  for (const l of allLogs) {
    const r = rows.get(l.key);
    if (!r || l.fileWins || l.doneAfter) continue;
    if (l.snoozedUntil && today < l.snoozedUntil) continue;
    const base = { key: l.key, kind: r.kind, title: rowTitle(r), who: rowWho(r), test: r.row.test };
    if (l.state === 'followup') {
      const at = l.tapped!.at;
      due.push({ ...base, reason: 'marked', sentDay: l.sentAt ? etDay(l.sentAt) : null, dueDay: etDay(at), daysOverdue: businessDaysBetween(etDay(at), today) });
    } else if (l.state === 'sent' && l.sentAt !== null) {
      const sentDay = etDay(l.sentAt);
      const dueDay = addBusinessDays(sentDay, rule.days);
      if (today >= dueDay) due.push({ ...base, reason: 'no_reply', sentDay, dueDay, daysOverdue: businessDaysBetween(dueDay, today) });
    }
  }
  due.sort((a, b) => b.daysOverdue - a.daysOverdue || a.dueDay.localeCompare(b.dueDay) || a.key.localeCompare(b.key));
  const paid = allLogs.flatMap((l) => l.paid);
  return {
    snapshot: { ...s, communications, prospects, projects, scorecards: cards },
    logs, due,
    orphans: allLogs.filter((l) => !rows.has(l.key)),
    paidTotal: paid.length ? paid.reduce((a, p) => a + p.amount, 0) : null,
  };
}

/** GET /api/followups: what the bots may read. Titles and names only, never text bodies. */
export function followupsPayload(due: FollowupDue[], rule: FollowupRule, now: number) {
  return {
    now,
    rule: { businessDays: rule.days, isDefault: rule.isDefault },
    owner: FOLLOWUP_OWNER,
    note: 'Draft a follow-up for Marco to approve. Never send anything to a client.',
    due: due.filter((d) => !d.test).map((d) => ({ key: d.key, kind: d.kind, title: d.title, who: d.who, reason: d.reason, sentDay: d.sentDay, dueDay: d.dueDay, daysOverdue: d.daysOverdue })),
  };
}
