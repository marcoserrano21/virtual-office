// 1.8.0: the dashboard's data model, shared by the Worker (validates every ingest), the
// dashboard page (renders it) and scripts/sync-dashboard.mjs (builds it from files on the
// box). Pure and import free, so plain `node` can load it with type stripping.
//
// What it holds: weekly scorecards, prospects, client communications and projects, as
// short structured rows. What it never holds: message bodies, email addresses, phone
// numbers, links, prices quoted to clients, or anything a bot made up. Every row comes
// from a file a bot or Marco actually wrote; anything unknown stays null and the page
// says "Unknown". The data lives in the office Durable Object, never in git.
// Full description: docs/CURRENT-STATE.md (Dashboard).

export const DASHBOARD_VERSION = 1;
/** Largest snapshot the Worker accepts, in bytes. */
export const DASHBOARD_MAX_BYTES = 256 * 1024;
/** Most rows per list. */
export const DASHBOARD_MAX_ROWS = 300;

/** Marco's client message states, in order. A draft is never counted as sent. */
export const COMM_STATUSES = ['Draft prepared', "Awaiting Marco's approval", 'Approved', 'Sent', 'Follow-up required'] as const;
export type CommStatus = (typeof COMM_STATUSES)[number];

export const PROSPECT_STATUSES = ['New', 'In review', 'Recommended', 'Outreach drafted', 'Contacted', 'Not a fit', 'Dropped'] as const;
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];

export const PROJECT_STAGES = ['Scoping', 'Proposal', 'Proposal sent', 'Active', 'Delivered', 'Paused', 'Closed'] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const CONFIDENCE = ['low', 'low to medium', 'medium', 'medium to high', 'high'] as const;
export type Confidence = (typeof CONFIDENCE)[number];

/** The weekly scorecard funnel (docs: /workspace/strategy/weekly-scorecard-format.md). */
export const FUNNEL = [
  { key: 'prospects', label: 'Prospects identified' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'approved', label: 'Outreach approved by Marco' },
  { key: 'sent', label: 'Outreach sent by Marco' },
  { key: 'discovery', label: 'Discovery conversations' },
  { key: 'proposals', label: 'Proposals' },
  { key: 'clients', label: 'Clients acquired' },
  { key: 'delivered', label: 'Projects delivered' },
  { key: 'revenue', label: 'Revenue collected ($)' },
] as const;
export type FunnelKey = (typeof FUNNEL)[number]['key'];
/** The stretch target, not a forecast. */
export const REVENUE_TARGET = 5000;

export interface Count { week: number | null; total: number | null }
export interface Scorecard {
  /** First day of the week, YYYY-MM-DD. */
  week: string;
  funnel: Record<FunnelKey, Count>;
  hours: { used: number | null; planned: number | null; max: number | null };
  blocker: string | null;
  next: string | null;
  source: string | null;
}
export interface Prospect {
  id: string;
  name: string;
  area: string | null;
  status: ProspectStatus;
  /** Day it was found or briefed, YYYY-MM-DD. */
  found: string | null;
  by: string | null;
  note: string | null;
  confidence: Confidence | null;
  /** A test or simulation row (shown with a Test label). */
  test: boolean;
  source: string | null;
}
export interface Communication {
  id: string;
  title: string;
  /** Who it is for (business name), never an address. */
  who: string | null;
  channel: string | null;
  status: CommStatus;
  updated: string | null;
  by: string | null;
  test: boolean;
  source: string | null;
}
export interface Project {
  id: string;
  title: string;
  client: string | null;
  stage: ProjectStage;
  updated: string | null;
  /** Collected or agreed value in USD, only when a real record says so. Usually null. */
  value: number | null;
  test: boolean;
  source: string | null;
}
export interface DashboardSnapshot {
  version: typeof DASHBOARD_VERSION;
  /** When the sync built it (ms). */
  generatedAt: number;
  /** True for labeled example fixtures. The page shows "Example data" the whole time. */
  example: boolean;
  scorecards: Scorecard[];
  prospects: Prospect[];
  communications: Communication[];
  projects: Project[];
}
/** What GET /api/dashboard returns. */
export interface DashboardResponse {
  now: number;
  snapshot: DashboardSnapshot | null;
  receivedAt: number | null;
}

// ---------- validation ----------

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9][a-z0-9-]{0,79}$/;

/**
 * Short plain text: no control characters, links, email addresses or phone numbers, one
 * line, trimmed to max. The same idea as the status line rule, with a longer limit.
 */
export function cleanText(raw: unknown, max: number): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return null;
  let s = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[link]')
    .replace(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, '[email]')
    .replace(/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, '[phone]')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return null;
  if (s.length > max) s = s.slice(0, max - 1).trimEnd() + '…';
  return s;
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v * 100) / 100 : null);
const date = (v: unknown): string | null => (typeof v === 'string' && DATE.test(v) ? v : null);
function oneOf<T extends string>(list: readonly T[], v: unknown): T | null {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null;
}
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function list<T>(raw: unknown, path: string, row: (r: Record<string, unknown>, at: string) => Result<T>): Result<T[]> {
  if (raw === undefined) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return { ok: false, error: `${path} must be a list` };
  if (raw.length > DASHBOARD_MAX_ROWS) return { ok: false, error: `${path} has more than ${DASHBOARD_MAX_ROWS} rows` };
  const out: T[] = [];
  const ids = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    const at = `${path}[${i}]`;
    if (!isObj(r)) return { ok: false, error: `${at} must be an object` };
    const v = row(r, at);
    if (!v.ok) return v;
    const id = (v.value as { id?: string; week?: string }).id ?? (v.value as { week?: string }).week;
    if (id) {
      if (ids.has(id)) return { ok: false, error: `${at} repeats id ${id}` };
      ids.add(id);
    }
    out.push(v.value);
  }
  return { ok: true, value: out };
}

function idOf(r: Record<string, unknown>, at: string): Result<string> {
  return typeof r.id === 'string' && ID.test(r.id) ? { ok: true, value: r.id } : { ok: false, error: `${at}.id must be lowercase letters, digits and dashes` };
}

function scorecard(r: Record<string, unknown>, at: string): Result<Scorecard> {
  const week = date(r.week);
  if (!week) return { ok: false, error: `${at}.week must be YYYY-MM-DD` };
  const f = isObj(r.funnel) ? r.funnel : {};
  const funnel = {} as Record<FunnelKey, Count>;
  for (const { key } of FUNNEL) {
    const c = isObj(f[key]) ? (f[key] as Record<string, unknown>) : {};
    funnel[key] = { week: num(c.week), total: num(c.total) };
  }
  const h = isObj(r.hours) ? r.hours : {};
  return {
    ok: true,
    value: { week, funnel, hours: { used: num(h.used), planned: num(h.planned), max: num(h.max) }, blocker: cleanText(r.blocker, 200), next: cleanText(r.next, 200), source: cleanText(r.source, 100) },
  };
}

function prospect(r: Record<string, unknown>, at: string): Result<Prospect> {
  const id = idOf(r, at);
  if (!id.ok) return id;
  const name = cleanText(r.name, 80);
  if (!name) return { ok: false, error: `${at}.name is required` };
  const status = oneOf(PROSPECT_STATUSES, r.status);
  if (!status) return { ok: false, error: `${at}.status must be one of ${PROSPECT_STATUSES.join(', ')}` };
  return {
    ok: true,
    value: { id: id.value, name, area: cleanText(r.area, 80), status, found: date(r.found), by: cleanText(r.by, 40), note: cleanText(r.note, 200), confidence: oneOf(CONFIDENCE, r.confidence), test: r.test === true, source: cleanText(r.source, 100) },
  };
}

function communication(r: Record<string, unknown>, at: string): Result<Communication> {
  const id = idOf(r, at);
  if (!id.ok) return id;
  const title = cleanText(r.title, 120);
  if (!title) return { ok: false, error: `${at}.title is required` };
  const status = oneOf(COMM_STATUSES, r.status);
  if (!status) return { ok: false, error: `${at}.status must be one of ${COMM_STATUSES.join(', ')}` };
  return {
    ok: true,
    value: { id: id.value, title, who: cleanText(r.who, 80), channel: cleanText(r.channel, 40), status, updated: date(r.updated), by: cleanText(r.by, 40), test: r.test === true, source: cleanText(r.source, 100) },
  };
}

function project(r: Record<string, unknown>, at: string): Result<Project> {
  const id = idOf(r, at);
  if (!id.ok) return id;
  const title = cleanText(r.title, 120);
  if (!title) return { ok: false, error: `${at}.title is required` };
  const stage = oneOf(PROJECT_STAGES, r.stage);
  if (!stage) return { ok: false, error: `${at}.stage must be one of ${PROJECT_STAGES.join(', ')}` };
  return {
    ok: true,
    value: { id: id.value, title, client: cleanText(r.client, 80), stage, updated: date(r.updated), value: num(r.value), test: r.test === true, source: cleanText(r.source, 100) },
  };
}

/** Validate and clean a snapshot. Anything unexpected is a clear error, never a silent guess. */
export function parseSnapshot(raw: unknown): Result<DashboardSnapshot> {
  if (!isObj(raw)) return { ok: false, error: 'body must be a JSON object' };
  if (raw.version !== DASHBOARD_VERSION) return { ok: false, error: `version must be ${DASHBOARD_VERSION}` };
  const generatedAt = typeof raw.generatedAt === 'number' && Number.isFinite(raw.generatedAt) && raw.generatedAt > 0 ? raw.generatedAt : null;
  if (generatedAt === null) return { ok: false, error: 'generatedAt must be a time in ms' };
  const scorecards = list(raw.scorecards, 'scorecards', scorecard);
  if (!scorecards.ok) return scorecards;
  const prospects = list(raw.prospects, 'prospects', prospect);
  if (!prospects.ok) return prospects;
  const communications = list(raw.communications, 'communications', communication);
  if (!communications.ok) return communications;
  const projects = list(raw.projects, 'projects', project);
  if (!projects.ok) return projects;
  return {
    ok: true,
    value: {
      version: DASHBOARD_VERSION,
      generatedAt,
      example: raw.example === true,
      // newest week first
      scorecards: scorecards.value.sort((a, b) => (a.week < b.week ? 1 : a.week > b.week ? -1 : 0)),
      prospects: prospects.value,
      communications: communications.value,
      projects: projects.value,
    },
  };
}

/** Counts the overview shows. Pure, from the snapshot only. */
export function summarize(s: DashboardSnapshot) {
  const live = <T extends { test: boolean }>(xs: T[]) => xs.filter((x) => !x.test);
  const comms = live(s.communications);
  const latest = s.scorecards[0] ?? null;
  return {
    prospectsTracked: live(s.prospects).filter((p) => p.status !== 'Dropped' && p.status !== 'Not a fit').length,
    awaiting: comms.filter((c) => c.status === "Awaiting Marco's approval").length,
    approvedNotSent: comms.filter((c) => c.status === 'Approved').length,
    sent: comms.filter((c) => c.status === 'Sent').length,
    followUps: comms.filter((c) => c.status === 'Follow-up required').length,
    openProjects: live(s.projects).filter((p) => p.stage !== 'Delivered' && p.stage !== 'Closed').length,
    /** From the newest scorecard only; null means unknown. */
    revenue: latest ? latest.funnel.revenue.total : null,
    latestWeek: latest?.week ?? null,
  };
}
