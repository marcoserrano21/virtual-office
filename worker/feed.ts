// Phase 1: the pure rules behind a status row's `since` and the Live badge, pulled out of
// the Durable Object so node can test them (scripts/test-freshness.mjs).
import { FEED_SILENCE_WARN_MS } from '../src/team.ts';
import { validTs } from '../src/freshness.ts';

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
  // Phase 1.1: a malformed row time is skipped, never taken as the newest push.
  const lastPush = bots.reduce<number | null>((mx, b) => (validTs(b.updatedAt) && (mx === null || b.updatedAt > mx) ? b.updatedAt : mx), null);
  const from = lastPush ?? watchingSince;
  const silentForMs = validTs(from) && validTs(now) ? Math.max(0, now - from) : Infinity;
  return { lastPush, silentForMs, healthy: lastPush !== null && silentForMs <= FEED_SILENCE_WARN_MS };
}

export interface FeedInputs {
  bots: { updatedAt: number | null }[];
  watchingSince: number;
  lastUsagePush: number | null;
  lastHeartbeat: number | null;
}
export interface FeedOut extends FeedHealth { lastUsagePush: number | null; lastHeartbeat: number | null; watchingSince: number }

/**
 * Phase 1.1: the whole `feed` object of a snapshot. Usage and heartbeat times go in and
 * come out under their own names, untouched, and play no part in lastPush or healthy.
 * Taking them as inputs lets the tests prove that with real values, not by reading source.
 */
export function feedOf(i: FeedInputs, now: number): FeedOut {
  const { lastPush, silentForMs, healthy } = feedHealth(i.bots, i.watchingSince, now);
  return { lastPush, lastUsagePush: i.lastUsagePush, lastHeartbeat: i.lastHeartbeat, watchingSince: i.watchingSince, silentForMs, healthy };
}
