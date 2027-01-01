// Jan 1, 2027 (Marco): records must never silently go stale. The runner
// syncs every 10 minutes; anything older than 15 minutes is labeled stale
// in plain words everywhere it shows. Pure logic, no sends, ever.
export const RUNNER_CADENCE_MS = 10 * 60_000;
export const RECORDS_STALE_MS = 15 * 60_000;
export type SyncState = 'fresh' | 'stale' | 'never';
export interface SyncHealth { state: SyncState; ageMs: number | null; ageMin: number | null; label: string; runnerState: SyncState; runnerLabel: string }
const age = (now: number, at: number | null | undefined) => (at && at > 0 ? Math.max(0, now - at) : null);
export function syncHealth(now: number, syncAt: number | null | undefined, runnerAt: number | null | undefined): SyncHealth {
  const a = age(now, syncAt); const r = age(now, runnerAt);
  const state: SyncState = a === null ? 'never' : a > RECORDS_STALE_MS ? 'stale' : 'fresh';
  const runnerState: SyncState = r === null ? 'never' : r > RECORDS_STALE_MS ? 'stale' : 'fresh';
  const min = a === null ? null : Math.round(a / 60000);
  return {
    state, ageMs: a, ageMin: min, runnerState,
    label: state === 'never' ? 'Records not synced yet' : state === 'stale' ? `Records stale, ${min}m old, auto-sync overdue` : `Records ${min}m old`,
    runnerLabel: runnerState === 'never' ? 'Runner not scheduled' : runnerState === 'stale' ? `Runner quiet ${Math.round((r ?? 0) / 60000)}m, check schedule` : 'Runner checked in',
  };
}
