// Phase 1: rate limits for the bot push endpoints, kept in the office Durable Object so
// they hold across every Worker instance. Fixed one-minute windows. Pure: the only import
// is the roster (itself import free) and the clock is passed in, so scripts/test-freshness.mjs runs it straight from node with
// an in-memory counter. Limits are documented in docs/CURRENT-STATE.md (Security).

import { TEAM, isActiveBot } from '../src/team.ts';

export interface Rule { key: string; max: number; windowMs: number }

export const WINDOW_MS = 60 * 1000;

/** Active bots on the roster, Marco left out. Count comes from src/team.ts. */
export const BOT_COUNT = TEAM.filter(isActiveBot).length;
const STATUS_PER_BOT = 30;
/**
 * POST /api/status: 30 a minute per bot. This is also what limits a leaked token: 30 per bot
 * id, so 30 times BOT_COUNT a minute at most across the active bots. There is no office-wide cap (Marco, Nov 2). The
 * last one, per bot x bots x 1.5, could never fire, and a flat 300 before it 429'd bots that
 * were under their own 30.
 * POST /api/usage: 10 a minute.
 * A bot sends a few statuses per task and one keepalive an hour, so a real bot never
 * gets near these. They only stop a loop or a leaked token from flooding the office.
 */
export const LIMITS = {
  statusPerBot: STATUS_PER_BOT,
  usage: 10,
} as const;

export function statusRules(botId: string): Rule[] {
  return [{ key: `status:${botId}`, max: LIMITS.statusPerBot, windowMs: WINDOW_MS }];
}
export const usageRules: Rule[] = [{ key: 'usage', max: LIMITS.usage, windowMs: WINDOW_MS }];
/** 1.8.0: POST /api/dashboard. A sync posts one snapshot a run; 6 a minute only stops a loop. */
export const DASHBOARD_PER_MIN = 6;
export const dashboardRules: Rule[] = [{ key: 'dashboard', max: DASHBOARD_PER_MIN, windowMs: WINDOW_MS }];

export interface Counter {
  /** hits so far for key in the window that starts at windowStart */
  get(key: string, windowStart: number): number;
  /** add one hit */
  bump(key: string, windowStart: number): void;
}

export type RateResult = { ok: true } | { ok: false; retryAfterS: number; key: string };

export const windowStart = (now: number, windowMs: number) => now - (now % windowMs);

/** Checks every rule first and only counts the hit when all of them pass. */
export function take(c: Counter, rules: Rule[], now: number): RateResult {
  for (const r of rules) {
    const w = windowStart(now, r.windowMs);
    if (c.get(r.key, w) >= r.max) return { ok: false, key: r.key, retryAfterS: Math.max(1, Math.ceil((w + r.windowMs - now) / 1000)) };
  }
  for (const r of rules) c.bump(r.key, windowStart(now, r.windowMs));
  return { ok: true };
}
/** 2.0: goal edits from the dashboard. 20 a minute only stops a stuck button or a loop. */
export const goalRules: Rule[] = [{ key: 'goal', max: 20, windowMs: WINDOW_MS }];
/** 2.1: taps and undo from the dashboard. 30 a minute only stops a stuck button or a loop. */
export const tapRules: Rule[] = [{ key: 'tap', max: 30, windowMs: WINDOW_MS }];
/** 2.1 (Levi P3): GET /api/followups, the same 6 a minute as the dashboard push. A daily routine needs one. */
export const followupsReadRules: Rule[] = [{ key: 'followups-read', max: DASHBOARD_PER_MIN, windowMs: WINDOW_MS }];
/** 2.1: follow-up rule edits, like the goal. */
export const followupRules: Rule[] = [{ key: 'followup-rule', max: 20, windowMs: WINDOW_MS }];
/** 2.2: board moves, edits, undo and deletes from the dashboard. 30 a minute, its own key. */
export const cardRules: Rule[] = [{ key: 'card', max: 30, windowMs: WINDOW_MS }];
/** 2.2: GET /api/board-changes, 6 a minute like /api/followups. */
export const boardReadRules: Rule[] = [{ key: 'board-read', max: DASHBOARD_PER_MIN, windowMs: WINDOW_MS }];
/** 2.2: POST /api/vitals, 10 a minute (one per page load is plenty). */
export const vitalsRules: Rule[] = [{ key: 'vitals', max: 10, windowMs: WINDOW_MS }];
/** 2.2: POST /api/dashboard/check from the sync script, 6 a minute. */
export const syncCheckRules: Rule[] = [{ key: 'sync-check', max: DASHBOARD_PER_MIN, windowMs: WINDOW_MS }];
/** 2.2: Marco's answers to sync asks and guard trips, like the goal. */
export const laneFeedRules = (laneId: string): Rule[] => [{ key: `lane-feed:${laneId}`, max: 30, windowMs: WINDOW_MS }];
export const syncDecideRules: Rule[] = [{ key: 'sync-decide', max: 20, windowMs: WINDOW_MS }];
