// Phase 1: the pure rules behind a status row's `since` and the Live badge, pulled out of
// the Durable Object so node can test them (scripts/test-freshness.mjs).
import { FEED_SILENCE_WARN_MS } from '../src/team.ts';

export interface PrevRow { state: string; since_: number | null; updated_at: number }

/**
 * When the bot's current state began. The same state again keeps the old start (a waiting
 * keepalive must not reset the wait). A new state starts now. Rows from before since_
 * existed have it null, so they fall back to their last update.
 */
export function nextSince(prev: PrevRow | undefined, state: string, now: number): number {
  return prev && prev.state === state ? prev.since_ ?? prev.updated_at : now;
}

/** A stored row's since, with the same null fallback. */
export const rowSince = (r: { since_: number | null; updated_at: number }) => r.since_ ?? r.updated_at;

export interface FeedHealth { lastPush: number | null; silentForMs: number; healthy: boolean }

/**
 * Live means a bot pushed a status within FEED_SILENCE_WARN_MS (2h, inclusive, the same
 * line the stale rule uses). Only bot status rows count: Marco never has one, and usage
 * readings and the cron heartbeat prove the worker is up, not that a bot is talking, so
 * they are not inputs here at all. Before any push, silence counts from watchingSince.
 */
export function feedHealth(bots: { updatedAt: number | null }[], watchingSince: number, now: number): FeedHealth {
  const lastPush = bots.reduce<number | null>((mx, b) => (b.updatedAt !== null && (mx === null || b.updatedAt > mx) ? b.updatedAt : mx), null);
  const silentForMs = Math.max(0, now - (lastPush ?? watchingSince));
  return { lastPush, silentForMs, healthy: lastPush !== null && silentForMs <= FEED_SILENCE_WARN_MS };
}
