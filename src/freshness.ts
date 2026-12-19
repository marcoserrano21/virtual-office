// Phase 1 (status freshness and trust). How old a bot's status is, and what that means.
// Pure on purpose: no imports, and the clock is always passed in, so node can run the
// unit tests straight from this file (scripts/test-freshness.mjs) and the worker and the
// browser agree on every threshold. See docs/decisions/0003-status-freshness.md.

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** working with no push for this long shows as stale. Bots resend working about once an hour. */
export const STALE_WORKING_MS = 2 * HOUR;
/** 3.4: working with no push past 24h demotes out of Working to No update / quiet, with last-seen age. */
export const DEMOTE_WORKING_MS = 24 * HOUR;
/** waiting longer than this gets flagged in the banner and the list. */
export const WAITING_FLAG_MS = 4 * HOUR;
/** waiting longer than this turns red. */
export const WAITING_RED_MS = 24 * HOUR;
/** no push at all for longer than this shows "No recent update" (any state but error; Marco, Nov 2). */
export const NO_RECENT_MS = 7 * DAY;

/**
 * What a status means right now.
 *   none     never pushed anything ("No update yet")
 *   working  working, pushed in the last 2h
 *   stale    working, but no push in 2h
 *   waiting  waiting on Marco (level 0 fresh, 1 flagged past 4h, 2 red past 24h)
 *   blocked  blocked on another bot
 *   error    hit a problem. Urgent at once, and stays until a newer status replaces it
 *   done     finished today (America/New_York day)
 *   history  finished before today, now just history
 *   idle     idle
 *   quiet    working, waiting, done, idle or blocked with no push in 7 days ("No recent update").
 *            A waiting bot that went that quiet also leaves the waiting queue. Error stays exempt.
 */
export type FreshKind = 'none' | 'unknown' | 'working' | 'stale' | 'waiting' | 'blocked' | 'error' | 'done' | 'history' | 'idle' | 'quiet';

export interface StatusLike {
  state: string;
  /** last push from this bot, ms. null when it never pushed. */
  updatedAt: number | null;
  /** when the current state began, ms. Falls back to updatedAt. */
  since?: number | null;
}

export interface Freshness {
  kind: FreshKind;
  /** ms in the current state (for waiting, error, done and blocked), else ms since the last push */
  ageMs: number | null;
  /** waiting only: 0 fresh, 1 flagged (past 4h), 2 red (past 24h) */
  level: 0 | 1 | 2;
}

/** dayStart is midnight America/New_York for `now` (callers pass etMidnight(now)). */
/**
 * Phase 1.1: a usable epoch-ms timestamp. NaN, Infinity, strings, negatives, zero, missing
 * values and anything past the Date range are not. Anything that fails this makes the
 * status's kind 'unknown': never fresh, never working, never in the waiting queue.
 */
export function validTs(x: unknown): x is number {
  return typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 8.64e15;
}

const UNKNOWN: Freshness = { kind: 'unknown', ageMs: null, level: 0 };

export function classify(s: StatusLike, now: number, dayStart: number): Freshness {
  // null is the server's "this bot never pushed". Anything else that isn't a real time
  // (undefined, NaN, a string, Infinity, a negative number) is unknown, not a fresh status.
  if (s.updatedAt === null) return { kind: 'none', ageMs: null, level: 0 };
  if (!validTs(s.updatedAt) || !validTs(now)) return UNKNOWN;
  // A bad since falls back to the push time, the same as a row from before since existed.
  const since = validTs(s.since) ? s.since : s.updatedAt;
  const inState = Math.max(0, now - since);
  const sincePush = Math.max(0, now - s.updatedAt);
  if (s.state === 'error') return { kind: 'error', ageMs: inState, level: 0 };
  if (sincePush > NO_RECENT_MS) return { kind: 'quiet', ageMs: sincePush, level: 0 };
  if (s.state === 'waiting') return { kind: 'waiting', ageMs: inState, level: waitingLevel(inState) };
  if (s.state === 'working') return { kind: sincePush > DEMOTE_WORKING_MS ? 'quiet' : sincePush > STALE_WORKING_MS ? 'stale' : 'working', ageMs: sincePush, level: 0 };
  if (s.state === 'done') return validTs(dayStart) ? { kind: since >= dayStart ? 'done' : 'history', ageMs: inState, level: 0 } : UNKNOWN;
  if (s.state === 'blocked') return { kind: 'blocked', ageMs: inState, level: 0 };
  return { kind: 'idle', ageMs: sincePush, level: 0 };
}

/** Strictly past each line, like the stale and 7 day rules: exactly 4h is not flagged yet. */
export function waitingLevel(ms: number): 0 | 1 | 2 {
  return ms > WAITING_RED_MS ? 2 : ms > WAITING_FLAG_MS ? 1 : 0;
}

/** Short age: "just now", "12 min", "3 hr", "2 days". Floors, so 3h59m reads "3 hr". */
export function ageLabel(ms: number | null): string {
  if (ms == null || typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) return '';
  if (ms < MIN) return 'just now';
  if (ms < HOUR) return `${Math.floor(ms / MIN)} min`;
  if (ms < 2 * DAY) return `${Math.floor(ms / HOUR)} hr`;
  return `${Math.floor(ms / DAY)} days`;
}

/** "3 hr ago", "just now". */
export function agoLabel(ms: number | null): string {
  const a = ageLabel(ms);
  return !a || a === 'just now' ? a : `${a} ago`;
}

export interface Queued { botId: string; since: number; ageMs: number; level: 0 | 1 | 2 }

/** Bots waiting on Marco, oldest first. A waiting bot with no push in 7 days is "No recent
 *  update" instead (Marco, Nov 2), so it drops out of here, like it does in classify. */
export function waitingQueue(bots: (StatusLike & { botId: string })[], now: number): Queued[] {
  return bots
    .filter((b) => b.state === 'waiting' && validTs(b.updatedAt) && validTs(now) && now - b.updatedAt <= NO_RECENT_MS)
    .map((b) => {
      const since = validTs(b.since) ? b.since : b.updatedAt!;
      const ageMs = Math.max(0, now - since);
      return { botId: b.botId, since, ageMs, level: waitingLevel(ageMs) };
    })
    .sort((a, b) => a.since - b.since || (a.botId < b.botId ? -1 : a.botId > b.botId ? 1 : 0));
}

/**
 * List order: errors first (newest first, they stay on top until replaced), then waiting
 * oldest first, then blocked, stale, working, done today, and everything quiet last.
 */
const RANK: Record<FreshKind, number> = { error: 0, waiting: 1, blocked: 2, stale: 3, working: 4, done: 5, history: 6, idle: 7, quiet: 8, unknown: 9, none: 10 };
export function urgencyCompare(a: { f: Freshness; since: number; botId?: string }, b: { f: Freshness; since: number; botId?: string }): number {
  const r = RANK[a.f.kind] - RANK[b.f.kind];
  if (r) return r;
  const t = a.f.kind === 'waiting' ? a.since - b.since : b.since - a.since; // waiting oldest first, the rest newest first
  if (t) return t;
  // Same kind, same second: botId keeps the order the same on every poll and every screen.
  const x = a.botId ?? '', y = b.botId ?? '';
  return x < y ? -1 : x > y ? 1 : 0;
}
