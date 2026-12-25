// Phase 1: the pure parts of what the HUD shows about statuses. Filter chips and their
// counts, the summary line, the alerts-bell count and the server clock offset. No DOM and
// no Three.js, so node runs the unit tests straight from this file (scripts/test-status-view.mjs).
import { waitingQueue, validTs, type FreshKind, type Queued, type StatusLike } from './freshness.ts';
import { formatET } from './time.ts';

/**
 * Phase 1.1: what this page knows about the office feed, four distinct states.
 * - unknown: nothing has loaded yet and no fetch has failed yet (first load running).
 * - error: a fetch failed and nothing has ever loaded, so there is no state to show.
 * - stale: the latest fetch failed, but an earlier one worked; the page shows that last known state.
 * - ok: the latest fetch worked.
 */
export type FeedState = 'unknown' | 'error' | 'stale' | 'ok';

/** True when there is real state to show: a snapshot arrived at some point, or this is the demo. */
export const feedKnown = (feed: FeedState, demo: boolean) => demo || feed === 'ok' || feed === 'stale';

/** The fetch record. lastOkAt is when /api/state last answered OK, on the office clock. */
export interface FetchStatus { feed: FeedState; lastOkAt: number | null; lastFailAt: number | null }
export const FETCH_START: FetchStatus = { feed: 'unknown', lastOkAt: null, lastFailAt: null };

/** The next fetch record after one poll. Pure, so the poll sequence is testable. */
export function onFetch(prev: FetchStatus, ok: boolean, at: number): FetchStatus {
  if (ok) return { feed: 'ok', lastOkAt: at, lastFailAt: prev.lastFailAt };
  return { feed: prev.lastOkAt == null ? 'error' : 'stale', lastOkAt: prev.lastOkAt, lastFailAt: at };
}

/** The status words while there is nothing to show, or null when there is. */
export function feedWords(feed: FeedState, demo: boolean): string | null {
  if (demo) return null;
  if (feed === 'error') return 'Not loaded yet';
  if (feed === 'unknown') return 'Loading';
  return null;
}

// ---------- clock ----------
// Ages are worked out against the server's clock, not the browser's. A laptop that runs a
// few minutes fast or slow would otherwise show wrong ages and flip stale or waiting flags
// early or late. Each snapshot carries the server's `now`; the offset is that minus our clock.
let skewMs = 0;

/** serverNow minus localNow, or 0 when serverNow is not a usable number. */
export function skewOf(serverNow: unknown, localNow: number): number {
  return typeof serverNow === 'number' && Number.isFinite(serverNow) ? serverNow - localNow : 0;
}
export function setServerClock(serverNow: unknown, localNow = Date.now()) { skewMs = skewOf(serverNow, localNow); }
export const clockSkew = () => skewMs;
/** The office's idea of now: the browser clock plus the last known offset. */
export const officeNow = (local = Date.now()) => local + skewMs;
/** How long ago `at` was. A timestamp in the future counts as just now, never negative. */
/** Phase 1.1: 0 when either time is not a real timestamp, so a bad time never reads as an age. */
export const ageOf = (now: number, at: number) => (validTs(now) && validTs(at) ? Math.max(0, now - at) : 0);

/** "just now", "5 min ago", "3 hr ago", "2 days ago". */
export function relTime(ms: number | null, now: number) {
  if (ms == null) return 'No update yet';
  if (!validTs(ms) || !validTs(now)) return 'time unknown';
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return `${Math.round(h / 24)} days ago`;
}

// ---------- filters ----------
/**
 * Filter chips, by what a status means now (freshOf().kind), not the raw state. A working
 * bot gone stale is still under Working (its label says no update in 2+ hr). Done today and
 * done before today sit under Idle. Never pushed and quiet for 7+ days get their own chip.
 */
export type Filter = 'working' | 'waiting' | 'blocked' | 'error' | 'idle' | 'none';
export const FILTERS: readonly Filter[] = ['working', 'waiting', 'blocked', 'error', 'idle', 'none'];

export function filterOfKind(k: FreshKind): Filter {
  switch (k) {
    case 'working': case 'stale': return 'working';
    case 'waiting': return 'waiting';
    case 'blocked': return 'blocked';
    case 'error': return 'error';
    case 'done': case 'history': case 'idle': return 'idle';
    default: return 'none'; // none, quiet
  }
}

/** Chip counts, or null when nothing is known yet (the load failed or is still running). */
export function filterCounts(kinds: FreshKind[], known: boolean): Record<Filter, number> | null {
  if (!known) return null;
  const c: Record<Filter, number> = { working: 0, waiting: 0, blocked: 0, error: 0, idle: 0, none: 0 };
  for (const k of kinds) c[filterOfKind(k)]++;
  return c;
}

// ---------- summary line ----------
/** "8 bots · 1 stuck · 2 waiting on you · ...". kinds are the bots' kinds, Marco left out. */
export function summaryLine(totalBots: number, kinds: FreshKind[], feed: FeedState, demo: boolean, lastOkAt: number | null = null): string {
  const total = `${totalBots} bots`;
  if (!demo && feed === 'error') return `${total} · Can't reach the office feed. Nothing has loaded yet. Retrying.`;
  if (!demo && feed === 'unknown') return `${total} · Connecting to the office feed…`;
  // stale: the counts below are the last known state, and the line says so first.
  const lead = !demo && feed === 'stale' ? `Can't reach the office feed. Last known state${lastOkAt != null ? ` from ${formatET(lastOkAt, false)}` : ''} · ` : '';
  // "Just finished" is today (ET) only, and bots that never pushed or went quiet for a
  // week are counted apart, never as idle.
  const c = { working: 0, waiting: 0, blocked: 0, error: 0, done: 0, idle: 0, quiet: 0, unknown: 0, none: 0 };
  for (const k of kinds) {
    if (k === 'working' || k === 'stale') c.working++;
    else if (k === 'history') c.idle++;
    else c[k]++;
  }
  const parts: string[] = [];
  if (c.error) parts.push(`${c.error} stuck`);
  if (c.waiting) parts.push(`${c.waiting} waiting on you`);
  if (c.blocked) parts.push(`${c.blocked} blocked`);
  if (c.working) parts.push(`${c.working} working`);
  if (c.done) parts.push(`${c.done} just finished`);
  if (c.idle) parts.push(`${c.idle} idle`);
  if (c.quiet) parts.push(`${c.quiet} no recent update`);
  if (c.unknown) parts.push(`${c.unknown} update time unknown`);
  if (c.none) parts.push(`${c.none} no update yet`);
  return `${total} · ${lead}` + parts.join(' · ');
}

// ---------- bot card ----------
export interface CardText { updated: string; note: string }
/**
 * The card's "Last update" line and note. Only what the bot pushed: its line, or "No note."
 * A bot that never pushed says so, and a feed with nothing loaded says that instead.
 * 1.7.0: scenery bots are left out of the operational feed on purpose, so their card never
 * claims they "never sent a status" (some did, before consolidation); it says why there is none.
 */
export const SCENERY_CARD_TEXT: CardText = { updated: 'No operational status (scenery)', note: 'No operational status.' };
export function cardText(v: { feed: FeedState; demo: boolean; updatedAt: number | null; line: string; now: number; scenery?: boolean }): CardText {
  if (!feedKnown(v.feed, v.demo)) {
    return v.feed === 'error'
      ? { updated: "Can't reach the office feed. Nothing has loaded yet.", note: 'Not loaded yet.' }
      : { updated: 'Loading the feed', note: 'Loading.' };
  }
  if (v.scenery) return SCENERY_CARD_TEXT;
  if (v.updatedAt === null) return { updated: 'This bot has never sent a status', note: 'No update yet.' };
  if (!validTs(v.updatedAt)) return { updated: 'Last update time unknown', note: v.line || 'No note.' };
  return { updated: `Last update ${relTime(v.updatedAt, v.now)}, ${formatET(v.updatedAt)}`, note: v.line || 'No note.' };
}

// ---------- needs you ----------
export interface NeedsRow extends StatusLike { botId: string }
export interface NeedsError { botId: string; since: number; ageMs: number }
export interface Needs { errors: NeedsError[]; queue: Queued[]; label: string }

/**
 * Who needs Marco. Errors first, newest first (they stay until a newer status replaces
 * them), then waiting oldest first. Ties go by botId so the order never jumps between
 * polls. Empty when nothing is known yet.
 */
export function needsOf(rows: NeedsRow[], now: number, known: boolean): Needs {
  if (!known) return { errors: [], queue: [], label: '' };
  const errors = rows
    .filter((r) => r.state === 'error' && validTs(r.updatedAt))
    .map((r) => { const since = validTs(r.since) ? r.since : r.updatedAt!; return { botId: r.botId, since, ageMs: ageOf(now, since) }; })
    .sort((p, q) => q.since - p.since || (p.botId < q.botId ? -1 : p.botId > q.botId ? 1 : 0));
  const queue = waitingQueue(rows, now);
  const label = !errors.length && !queue.length ? ''
    : queue.length && errors.length ? 'Needs you:'
    : queue.length ? `Waiting on you (${queue.length}), oldest first:` : 'Stuck:';
  return { errors, queue, label };
}

// ---------- Marco is not a bot ----------
interface LeadFilterable {
  bots: { botId: string }[];
  history?: { botId: string }[] | null;
  today?: { done: string[]; waiting: string[]; error: string[] } | null;
}
/**
 * Drops the lead's ids from everything a snapshot says about statuses: the bot rows (so
 * chips, summary counts, the alerts count and the Live check never see him), the history
 * feed and today's done, waiting and error lists. Read side only; nothing stored changes.
 * The Worker already leaves him out; this keeps an old row from ever showing if it didn't.
 */
export function withoutLeads<T extends LeadFilterable>(snap: T, leads: ReadonlySet<string>): T {
  const keep = (id: string) => !leads.has(id);
  return {
    ...snap,
    bots: snap.bots.filter((b) => keep(b.botId)),
    history: snap.history ? snap.history.filter((h) => keep(h.botId)) : snap.history,
    today: snap.today ? { ...snap.today, done: snap.today.done.filter(keep), waiting: snap.today.waiting.filter(keep), error: snap.today.error.filter(keep) } : snap.today,
  };
}

// ---------- feed pill ----------
/**
 * What the snapshot says about the feed. Only lastPush (the newest bot status row) and
 * healthy speak to whether bots are talking. lastHeartbeat and lastUsagePush are listed so
 * callers can pass the whole object, but they are never read here: the cron heartbeat and a
 * usage reading prove the worker is up, not that any bot pushed.
 */
export interface FeedInfo {
  lastPush: number | null;
  healthy: boolean;
  watchingSince: number | null;
  lastHeartbeat?: number | null;
  lastUsagePush?: number | null;
}
export interface PillView { cls: 'live' | 'quiet' | 'off' | 'unknown'; msg: string; short: string }

const clockET = (ms: number) => formatET(ms, false).replace(/ ET$/, '');
/** "Last fetched 3:12 PM ET": when this page last got a good answer from /api/state. */
export const fetchedLabel = (lastOkAt: number | null, now: number) =>
  !validTs(lastOkAt) ? '' : `Last fetched ${formatET(lastOkAt, ageOf(now, lastOkAt) > 20 * 3600000)}`;

/**
 * The feed pill. `lastOkAt` is when this page last fetched the state successfully (the
 * office clock). It is a separate fact from lastPush: a good fetch says the page is up to
 * date, not that any bot is fresh.
 */
export function pillView(feed: FeedInfo | null, fetch: FetchStatus, now: number): PillView {
  const { lastOkAt } = fetch;
  if (fetch.feed === 'error') {
    return { cls: 'off', msg: "Can't reach the feed. Nothing has loaded yet. Retrying.", short: 'Feed offline' };
  }
  if (fetch.feed === 'stale') {
    const from = validTs(lastOkAt) ? ` from ${formatET(lastOkAt, ageOf(now, lastOkAt) > 20 * 3600000)}` : '';
    return { cls: 'off', msg: `Can't reach the feed. Showing last known state${from}.`, short: 'Feed offline' };
  }
  if (fetch.feed === 'unknown' || !feed) return { cls: 'unknown', msg: 'Checking the feed…', short: 'Checking…' };
  const fetched = fetchedLabel(lastOkAt, now);
  // Phase 1.1: a malformed lastPush or watchingSince counts as no time at all, never as live.
  const last = validTs(feed.lastPush) ? feed.lastPush : null;
  const tail = fetched ? `. ${fetched}.` : '';
  if (feed.healthy && last) {
    const m = Math.floor(ageOf(now, last) / 60000);
    return {
      cls: 'live',
      msg: (m < 1 ? 'Live, last update just now' : `Live, last update ${m}m ago`) + tail,
      short: m < 1 ? 'Live, just now' : `Live, ${m}m ago`,
    };
  }
  const since = last ?? (validTs(feed.watchingSince) ? feed.watchingSince : null);
  return {
    cls: 'quiet',
    msg: (since ? `Feed quiet since ${formatET(since, ageOf(now, since) > 20 * 3600000)}` : 'Feed quiet, nothing heard yet') + tail,
    short: since ? `Quiet since ${clockET(since)}` : 'Feed quiet',
  };
}
