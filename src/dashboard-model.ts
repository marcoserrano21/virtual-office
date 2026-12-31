// 1.8.0: the dashboard's data model, shared by the Worker (validates every ingest), the
// dashboard page (renders it) and scripts/sync-dashboard.mjs (builds it from files on the
// box). Pure and import free, so plain `node` can load it with type stripping.
//
// What it holds: weekly scorecards, prospects, client communications and projects, as
// short structured rows, plus (2.0) the sanitized text of the files they came from, which the
// Worker stores apart from the rows and serves one at a time. What it never holds: email
// addresses, phone numbers, street addresses, keys, private links, or anything a bot made up. Every row comes
// from a file a bot or Marco actually wrote; anything unknown stays null and the page
// says "Unknown". The data lives in the office Durable Object, never in git.
// Full description: docs/CURRENT-STATE.md (Dashboard).

import { sanitizeBody, cleanAllowed, BODY_MAX_CHARS } from './dashboard-sanitize.ts';
import { cleanIntl, type Currency } from './intl.ts';

/** 2.0: version 2 adds detail bodies and the shelf. Version 1 snapshots are still accepted. */
export const DASHBOARD_VERSION = 2;
export const DASHBOARD_VERSIONS = [1, 2] as const;
/** Largest POST the Worker accepts, in bytes (rows plus bodies). */
export const DASHBOARD_MAX_BYTES = 2 * 1024 * 1024;
/** Largest rows-only snapshot (what GET /api/dashboard returns), in bytes. */
export const DASHBOARD_ROWS_MAX_BYTES = 256 * 1024;
/** Most detail bodies per snapshot. */
export const DASHBOARD_MAX_BODIES = 600;
/** Most rows per list. */
export const DASHBOARD_MAX_ROWS = 300;

/** Marco's client message states, in order. A draft is never counted as sent. */
export const COMM_STATUSES = ['Draft prepared', "Awaiting Marco's approval", 'Approved', 'Sent', 'Follow-up required'] as const;
/** 2.1: what a status reads as on the page. Files say "Follow-up required"; the page says "Follow-up needed" everywhere, the same words as the Log button. */
export const statusText = (s: string) => (s === 'Follow-up required' ? 'Follow-up needed' : s === "Awaiting Marco's approval" ? 'Needs your approval' : s); // 2.3 (spec 2.5): second person on screen
export type CommStatus = (typeof COMM_STATUSES)[number];

export const PROSPECT_STATUSES = ['New', 'In review', 'Recommended', 'Outreach drafted', 'Contacted', 'Replied', 'Proposal', 'Won', 'Not a fit', 'Dropped'] as const;
export type ProspectStatus = (typeof PROSPECT_STATUSES)[number];

export const PROJECT_STAGES = ['Scoping', 'Proposal', 'Proposal sent', 'Active', 'Delivered', 'Paused', 'Closed'] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const CONFIDENCE = ['low', 'low to medium', 'medium', 'medium to high', 'high'] as const;
export type Confidence = (typeof CONFIDENCE)[number];

/** The weekly scorecard funnel (docs: /workspace/strategy/weekly-scorecard-format.md). */
export const FUNNEL = [
  { key: 'prospects', label: 'Prospects identified' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'approved', label: 'Outreach you approved' },
  { key: 'sent', label: 'Outreach you sent' },
  { key: 'discovery', label: 'Discovery conversations' },
  { key: 'proposals', label: 'Proposals' },
  { key: 'clients', label: 'Clients acquired' },
  { key: 'delivered', label: 'Projects delivered' },
  { key: 'revenue', label: 'Revenue collected ($)' },
] as const;
export type FunnelKey = (typeof FUNNEL)[number]['key'];
/** The default stretch target, not a forecast. 2.0: Marco can edit it (see Goal). */
export const REVENUE_TARGET = 5000;
export const GOAL_DEFAULT_DATE = '2027-06-30';
export const GOAL_MAX = 1_000_000;

/** 2.0: the revenue goal. A stretch target Marco sets, never a forecast. Lives in the Durable Object. */
export interface Goal {
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  /** When Marco last changed it (ms), null while it is the default. */
  updatedAt: number | null;
  isDefault: boolean;
}
export const GOAL_DEFAULT: Goal = { amount: REVENUE_TARGET, date: GOAL_DEFAULT_DATE, updatedAt: null, isDefault: true };
export interface GoalChange { amount: number; date: string; at: number }

/** A real calendar day between 2000 and 2100. */
export function validDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 2000 && y <= 2100 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Validate a goal edit: a positive whole dollar amount up to GOAL_MAX and a real date. */
export function parseGoalInput(raw: unknown): Result<{ amount: number; date: string }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const r = raw as Record<string, unknown>;
  const a = typeof r.amount === 'string' && /^\s*\$?\s*[\d,]+\s*$/.test(r.amount) ? Number(r.amount.replace(/[\s$,]/g, '')) : r.amount;
  if (typeof a !== 'number' || !Number.isInteger(a) || a < 1 || a > GOAL_MAX) return { ok: false, error: `amount must be a whole number of dollars from 1 to ${GOAL_MAX.toLocaleString('en-US')}` };
  if (!validDay(r.date)) return { ok: false, error: 'date must be a real day, YYYY-MM-DD' };
  return { ok: true, value: { amount: a, date: r.date } };
}

export interface Count {
  week: number | null;
  total: number | null;
  /** 2.1: set by applyTaps when this stage counts Marco's taps from some week on. */
  tapped?: boolean;
  /** 2.1: this week's number is your taps (not the scorecard's). */
  weekTapped?: boolean;
  /** 2.1: the files' total before the taps was unknown, so the total counts the taps only. */
  partial?: boolean;
}
/** 2.0: where a row's detail text is found: "<kind>:<id>". */
export type ItemKind = 'prospect' | 'comm' | 'project' | 'scorecard' | 'file';
export const ITEM_KEY = /^(prospect|comm|project|scorecard|file):[a-z0-9][a-z0-9-]{0,79}$/;
export const itemKey = (kind: ItemKind, id: string) => `${kind}:${id}`;
export interface Scorecard {
  /** First day of the week, YYYY-MM-DD. */
  week: string;
  funnel: Record<FunnelKey, Count>;
  hours: { used: number | null; planned: number | null; max: number | null };
  blocker: string | null;
  next: string | null;
  source: string | null;
  /** 2.0: a sanitized body was synced for this row. */
  hasBody: boolean;
  /** 2.1: a week with taps but no scorecard file (added by applyTaps). */
  synthetic?: boolean;
  /** 2.1: hours.used is the sum of Marco's Hours taps for the week. */
  hoursTapped?: boolean;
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
  /** 3.3: optional website (https), contact person/route, and next step + due. */
  website?: string | null;
  contact?: string | null;
  country?: string | null; timezone?: string; currency?: Currency; language?: string;
  phoneCode?: string | null; addressCountry?: string | null; asyncNote?: string | null;
  nextStep?: string | null;
  nextStepDue?: string | null;
  /** A test or simulation row (shown with a Test label). */
  test: boolean;
  source: string | null;
  hasBody: boolean;
  /** 2.1: the state Marco tapped, when it won over the file (applyTaps). */
  logged?: 'sent' | 'followup' | 'replied' | null;
  /** 2.1: the file's own status when a tap won, so the row can say what the file says */
  fileStatus?: string | null;
  /** 2.2: the brief's browser check (scripts/verify-links.mjs), or null when the brief has none */
  check?: BriefCheck | null;
}
/**
 * 2.2: what the brief says about its browser check. `unverified`: the brief claims something is
 * broken without a passing "Checked in a browser" line. `blocked`: the check could not load the site.
 */
export const CHECK_STATES = ['checked', 'unverified', 'blocked'] as const;
export interface BriefCheck { state: (typeof CHECK_STATES)[number]; on: string | null; ctas: number | null; broken: number | null }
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
  hasBody: boolean;
  /** 2.1: the state Marco tapped, when it won over the file (applyTaps). */
  logged?: 'sent' | 'followup' | 'replied' | null;
  /** 2.1: the file's own status when a tap won, so the row can say what the file says */
  fileStatus?: string | null;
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
  hasBody: boolean;
  /** 2.1: the state Marco tapped, when it won over the file (applyTaps). */
  logged?: 'sent' | 'followup' | 'replied' | null;
  /** 2.1: the file's own status when a tap won, so the row can say what the file says */
  fileStatus?: string | null;
}
/** 2.0: a read-only file on the freelancer shelf (pitch package, scorecard format, payments plan...). */
export const SHELF_GROUPS = ['Pitch and pricing', 'Proposals and scope', 'Payments', 'Scorecards', 'Prospect briefs', 'Other'] as const;
export type ShelfGroup = (typeof SHELF_GROUPS)[number];
export interface ShelfItem {
  id: string;
  title: string;
  group: ShelfGroup;
  source: string | null;
  updated: string | null;
  test: boolean;
  hasBody: boolean;
}
/** 2.0: one sanitized detail text, stored by the Worker apart from the rows. */
export interface ItemBody {
  key: string;
  title: string;
  source: string | null;
  text: string;
  /** Allowed https links (the prospect's own site, the repo). Everything else is plain text. */
  links: string[];
}
/** GET /api/dashboard/item/<key> */
export interface ItemResponse { key: string; title: string; source: string | null; text: string; links: string[]; receivedAt: number }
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
  /** 2.0 */
  shelf: ShelfItem[];
}
/** What GET /api/dashboard returns. */
export interface DashboardResponse {
  now: number;
  /** 3.4.12 auto-sync: content revision + server clock for 5-minute leader-tab polling freshness. */
  revision?: string;
  /** 3.4.17: present only when served from the last-good snapshot during quota. */
  snapshotMeta?: { stale: true; savedAt: number; source: string };
  serverTime?: number;
  snapshot: DashboardSnapshot | null;
  receivedAt: number | null;
  /** 2.0: the editable revenue goal (default $5,000 by Jun 30, 2027). */
  goal: Goal;
  /** 2.1: Marco's taps (newest 2,000, undone ones included) and the follow-up rule. Older offices omit them. */
  taps?: import('./dashboard-taps.ts').Tap[];
  followup?: import('./dashboard-taps.ts').FollowupRule;
  /** 2.1 (Levi P2): live taps older than the list, summed in SQL; null when the list has them all */
  tapsOlder?: import('./dashboard-taps.ts').TapsOlder | null;
  /** 2.2: board moves and edits (newest 2,000, undone ones included) */
  cards?: import('./board.ts').CardOp[];
  /** 2.2: permanently deleted items a sync still lists (the owning bot should clean the files) */
  deleted?: { key: string; title: string; at: number }[];
  /** 2.2: the last 10 speed beacons per page */
  vitals?: Record<string, import('./vitals.ts').Vital[]>;
  /** 2.2: last post and check, and open sync asks and guard trips (Needs you) */
  sync?: { postAt: number | null; checkAt: number | null; todayAt?: number | null; externalAt?: number | null; open: SyncItem[] };
  /** 3.0.2: Marco's notes and agent research jobs by item key */
  notes?: Record<string, import('./item-note.ts').ItemNote>;
  research?: Record<string, import('./research.ts').ResearchJob>;
  proposals?: import('./proposal.ts').ProposalDraft[];
  /** 3.1 preview: sold sprints with tasks, deliverables, handoffs, events and invoices */
  jobs?: import('./job.ts').JobFull[];
  /** 3.1 preview: proposal agreements (draft/sent/accepted/void), newest first */
  agreements?: import('./agreement.ts').Agreement[];
  /** 3.1 preview: draft invoices waiting on Marco; approvals is the same list */
  approvalInvoices?: import('./job.ts').ApprovalInvoice[];
  approvals?: import('./job.ts').ApprovalInvoice[];
  /** 3.2: inbox snoozes/reviewed marks, notification reads, message sends, runner status */
  ops?: import('./ops.ts').OpsState;
  /** 3.2: minimal invoice facts for auto-scorecards and overdue notifications */
  invoices?: import('./ops.ts').InvoiceFact[];
  /** 3.3: live bot roster slice for global search (name/title/status only). 3.4: freshness-classified status + lastSeen. */
  bots?: { key: string; name: string; title: string; status: string; updatedAt: number | null; lastSeen?: string | null }[];
  /** 3.4.11: proper activity/content log entries (deleted excluded) + audit history. */
  activity?: import('./activity-log.ts').ActivityEntry[];
  activityAudit?: import('./activity-log.ts').ActivityAudit[];
  /** Live Ops lane feed entries (lanes that have reported), canonical order. */
  laneOps?: import('./lane-feed.ts').LaneFeedEntry[];
}
/** 2.2: one "data changed, OK to sync?" ask or one drop-guard trip. */
export interface SyncItem { id: number; kind: 'ask' | 'trip'; counts: Record<string, number>; prev: Record<string, number> | null; at: number; decision: 'ok' | 'no' | null }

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

/** A prospect website: https only, no credentials, no spaces. Null when absent or unsafe. */
export function cleanWebsite(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > 300 || /\s/.test(s)) return null;
  const withScheme = /^https:\/\//i.test(s) ? s : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/[^\s]*)?$/i.test(s) ? `https://${s}` : null;
  if (!withScheme) return null;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch { return null; }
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
    value: { week, funnel, hours: { used: num(h.used), planned: num(h.planned), max: num(h.max) }, blocker: cleanText(r.blocker, 200), next: cleanText(r.next, 200), source: cleanText(r.source, 100), hasBody: false },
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
    value: { id: id.value, name, area: cleanText(r.area, 80), status, found: date(r.found), by: cleanText(r.by, 40), note: cleanText(r.note, 500), confidence: oneOf(CONFIDENCE, r.confidence), website: cleanWebsite(r.website), contact: cleanText(r.contact, 80), nextStep: cleanText(r.nextStep, 160), nextStepDue: date(r.nextStepDue), ...cleanIntl(r), test: r.test === true, source: cleanText(r.source, 100), hasBody: false, ...briefCheck(r.check) },
  };
}

/** 2.2: an optional, validated check; anything malformed is dropped rather than guessed. */
function briefCheck(v: unknown): { check?: BriefCheck } {
  if (!isObj(v)) return {};
  const state = oneOf(CHECK_STATES, v.state);
  const n = (x: unknown) => (Number.isInteger(x) && (x as number) >= 0 && (x as number) < 10_000 ? (x as number) : null);
  return state ? { check: { state, on: date(v.on), ctas: n(v.ctas), broken: n(v.broken) } } : {};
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
    value: { id: id.value, title, who: cleanText(r.who, 80), channel: cleanText(r.channel, 40), status, updated: date(r.updated), by: cleanText(r.by, 40), test: r.test === true, source: cleanText(r.source, 100), hasBody: false },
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
    value: { id: id.value, title, client: cleanText(r.client, 80), stage, updated: date(r.updated), value: num(r.value), test: r.test === true, source: cleanText(r.source, 100), hasBody: false },
  };
}

function shelfItem(r: Record<string, unknown>, at: string): Result<ShelfItem> {
  const id = idOf(r, at);
  if (!id.ok) return id;
  const title = cleanText(r.title, 120);
  if (!title) return { ok: false, error: `${at}.title is required` };
  const group = oneOf(SHELF_GROUPS, r.group) ?? 'Other';
  return { ok: true, value: { id: id.value, title, group, source: cleanText(r.source, 100), updated: date(r.updated), test: r.test === true, hasBody: false } };
}

function bodies(raw: unknown): Result<ItemBody[]> {
  if (raw === undefined) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return { ok: false, error: 'bodies must be a list' };
  if (raw.length > DASHBOARD_MAX_BODIES) return { ok: false, error: `bodies has more than ${DASHBOARD_MAX_BODIES} items` };
  const out: ItemBody[] = [];
  const keys = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const b = raw[i];
    const at = `bodies[${i}]`;
    if (!isObj(b)) return { ok: false, error: `${at} must be an object` };
    if (typeof b.key !== 'string' || !ITEM_KEY.test(b.key)) return { ok: false, error: `${at}.key must look like comm:some-id` };
    if (keys.has(b.key)) return { ok: false, error: `${at} repeats key ${b.key}` };
    keys.add(b.key);
    const links = cleanAllowed(b.links);
    // sanitized again here, whatever the sync did
    const text = sanitizeBody(b.text, links, BODY_MAX_CHARS);
    if (!text) continue;
    out.push({ key: b.key, title: cleanText(b.title, 120) ?? b.key, source: cleanText(b.source, 100), text, links });
  }
  return { ok: true, value: out };
}

/** Validate and clean a snapshot. Anything unexpected is a clear error, never a silent guess. */
export function parseSnapshot(raw: unknown): Result<DashboardSnapshot> {
  const r = parseIngest(raw);
  return r.ok ? { ok: true, value: r.value.snapshot } : r;
}

/**
 * 2.0: validate a POST: the rows (version 1 or 2) and, for version 2, the detail bodies and the
 * shelf. Each row's hasBody says whether its body arrived. Bodies come back separately, so the
 * Worker stores them apart from the rows and the list payload stays small.
 */
export function parseIngest(raw: unknown): Result<{ snapshot: DashboardSnapshot; bodies: ItemBody[] }> {
  if (!isObj(raw)) return { ok: false, error: 'body must be a JSON object' };
  if (!(DASHBOARD_VERSIONS as readonly unknown[]).includes(raw.version)) return { ok: false, error: `version must be ${DASHBOARD_VERSIONS.join(' or ')}` };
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
  const shelf = list(raw.shelf, 'shelf', shelfItem);
  if (!shelf.ok) return shelf;
  const b = raw.version === 1 ? { ok: true as const, value: [] as ItemBody[] } : bodies(raw.bodies);
  if (!b.ok) return b;
  const have = new Set(b.value.map((x) => x.key));
  const mark = <T extends { hasBody: boolean }>(kind: ItemKind, rows: T[], id: (r: T) => string) => rows.map((r) => ({ ...r, hasBody: have.has(itemKey(kind, id(r))) }));
  return {
    ok: true,
    value: {
      snapshot: {
        version: DASHBOARD_VERSION,
        generatedAt,
        example: raw.example === true,
        // newest week first
        scorecards: mark('scorecard', scorecards.value, (c) => c.week).sort((a, b) => (a.week < b.week ? 1 : a.week > b.week ? -1 : 0)),
        prospects: mark('prospect', prospects.value, (p) => p.id),
        communications: mark('comm', communications.value, (c) => c.id),
        projects: mark('project', projects.value, (p) => p.id),
        shelf: mark('file', shelf.value, (f) => f.id),
      },
      bodies: b.value,
    },
  };
}

/** 2.0: a snapshot stored by 1.8.x (version 1) reads as version 2 with no bodies and no shelf. */
export function upgradeStored(s: DashboardSnapshot): DashboardSnapshot {
  const nb = <T>(xs: T[] | undefined) => (xs ?? []).map((x) => ({ hasBody: false, ...x }));
  return { ...s, version: DASHBOARD_VERSION, scorecards: nb(s.scorecards), prospects: nb(s.prospects), communications: nb(s.communications), projects: nb(s.projects), shelf: nb(s.shelf) };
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
