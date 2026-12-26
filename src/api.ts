import type { With } from './with';
import type { BotState } from './team';

export interface BotSnap { botId: string; state: BotState; line: string; updatedAt: number | null; stale: boolean; since?: number | null; with?: With | null }
export interface UsageSnap { percentLeft: number; resetsAt: number; readAt: number; receivedAt?: number }
export interface HistoryEvent { botId: string; state: BotState; from: BotState | null; line: string; at: number }
export interface TodaySummary { since: number; done: string[]; waiting: string[]; error: string[] }
export interface Snapshot {
  now: number;
  bots: BotSnap[];
  history: HistoryEvent[];
  today: TodaySummary;
  historySince: number | null;
  usage: UsageSnap | null;
  founding?: { total: number; claimed: number; open: number; label: string };
  /** Phase 1: lastPush is bot status pushes only (not usage, not the cron heartbeat) */
  feed: { lastPush: number | null; lastUsagePush?: number | null; lastHeartbeat: number | null; watchingSince: number | null; silentForMs: number | null; healthy: boolean };
}

export class AuthError extends Error {}
export class QuotaError extends Error {
  retryAt: number | null;
  constructor(retryAt: number | null) { super('quota_exceeded'); this.retryAt = retryAt; }
}

export async function fetchState(signal?: AbortSignal): Promise<Snapshot> {
  const res = await fetch('/api/state', { cache: 'no-store', credentials: 'same-origin', signal, headers: { accept: 'application/json' } });
  if (res.status === 401) throw new AuthError('signed out');
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string; retryAt?: number } | null;
    if (body?.error === 'quota_exceeded') throw new QuotaError(typeof body.retryAt === 'number' ? body.retryAt : null);
    throw new Error(`state ${res.status}`);
  }
  return (await res.json()) as Snapshot;
}
