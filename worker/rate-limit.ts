// Phase 1: rate limits for the bot push endpoints, kept in the office Durable Object so
// they hold across every Worker instance. Fixed one-minute windows. Pure: the only import
// is the roster (itself import free) and the clock is passed in, so scripts/test-freshness.mjs runs it straight from node with
// an in-memory counter. Limits are documented in docs/SECURITY.md.

import { TEAM } from '../src/team.ts';

export interface Rule { key: string; max: number; windowMs: number }

export const WINDOW_MS = 60 * 1000;

/** Bots on the roster, Marco left out. 26 today. */
export const BOT_COUNT = TEAM.filter((m) => !m.lead).length;
const STATUS_PER_BOT = 30;
/** Office cap headroom over every bot using its full allowance at once. */
export const OFFICE_HEADROOM = 1.5;

/**
 * POST /api/status: 30 a minute per bot is the real control, and it's what limits a leaked
 * token too (30 per bot id, so 780 a minute at most across all 26). The office cap is per
 * bot x bots x 1.5, from the roster (30 x 26 x 1.5 = 1,170 today). It used to be a flat 300,
 * which a busy minute across the team could hit, so a bot well under its own 30 got a 429.
 * As built it can't fire: all bots at full rate is 780, under 1,170, and it grows with the
 * roster. Dropping it or keeping it as a no-op backstop is open for Marco (ADR 0003).
 * POST /api/usage: 10 a minute.
 * A bot sends a few statuses per task and one keepalive an hour, so a real bot never
 * gets near these. They only stop a loop or a leaked token from flooding the office.
 */
export const LIMITS = {
  statusPerBot: STATUS_PER_BOT,
  statusAll: Math.ceil(BOT_COUNT * STATUS_PER_BOT * OFFICE_HEADROOM),
  usage: 10,
} as const;

export function statusRules(botId: string): Rule[] {
  return [
    { key: `status:${botId}`, max: LIMITS.statusPerBot, windowMs: WINDOW_MS },
    { key: 'status:*', max: LIMITS.statusAll, windowMs: WINDOW_MS },
  ];
}
export const usageRules: Rule[] = [{ key: 'usage', max: LIMITS.usage, windowMs: WINDOW_MS }];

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
