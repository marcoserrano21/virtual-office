// Phase 1: rate limits for the bot push endpoints, kept in the office Durable Object so
// they hold across every Worker instance. Fixed one-minute windows. Pure: no imports and
// the clock is passed in, so scripts/test-freshness.mjs runs it straight from node with
// an in-memory counter. Limits are documented in docs/SECURITY.md.

export interface Rule { key: string; max: number; windowMs: number }

export const WINDOW_MS = 60 * 1000;

/**
 * POST /api/status: 30 a minute per bot, 300 a minute for the whole office.
 * POST /api/usage: 10 a minute.
 * A bot sends a few statuses per task and one keepalive an hour, so a real bot never
 * gets near these. They only stop a loop or a leaked token from flooding the office.
 */
export const LIMITS = {
  statusPerBot: 30,
  statusAll: 300,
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
