import type { BotState } from './team';

export interface BotSnap { botId: string; state: BotState; line: string; updatedAt: number | null; stale: boolean }
export interface UsageSnap { percentLeft: number; resetsAt: number; readAt: number; receivedAt?: number }
export interface Snapshot {
  now: number;
  bots: BotSnap[];
  usage: UsageSnap | null;
  feed: { lastPush: number | null; lastHeartbeat: number | null; watchingSince: number | null; silentForMs: number | null; healthy: boolean };
}

export class AuthError extends Error {}

export async function fetchState(signal?: AbortSignal): Promise<Snapshot> {
  const res = await fetch('/api/state', { cache: 'no-store', credentials: 'same-origin', signal, headers: { accept: 'application/json' } });
  if (res.status === 401) throw new AuthError('signed out');
  if (!res.ok) throw new Error(`state ${res.status}`);
  return (await res.json()) as Snapshot;
}
