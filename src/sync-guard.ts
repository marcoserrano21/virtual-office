// 2.2: auto-sync safety, shared by scripts/sync-dashboard.mjs and the Worker. Pure.
// - The drop guard: a sync that loses data must be confirmed by Marco (Needs you), never posted blind.
// - The stale rule: the dashboard warns when no sync check ran for 26 h on weekdays, 74 h across a weekend.
// - The snapshot hash ignores generatedAt, so an unchanged brief folder hashes the same every run.
import { weekday, etDay, addDays } from './dashboard-taps.ts';

export const GUARD_KINDS = ['prospects', 'communications', 'projects', 'scorecards'] as const;
export type GuardKind = (typeof GUARD_KINDS)[number];
export type Counts = Record<GuardKind, number>;
export interface Trip { kind: GuardKind; from: number; to: number }

/** More than 25% lost (when there were at least 4), or down to 0 from 3 or more. */
export const GUARD = { pct: 0.25, pctFrom: 4, zeroFrom: 3 } as const;

export const countsOf = (s: Record<GuardKind, unknown[]>): Counts => Object.fromEntries(GUARD_KINDS.map((k) => [k, s[k].length])) as Counts;
export function parseCounts(v: unknown): Counts | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return GUARD_KINDS.every((k) => Number.isInteger(o[k]) && (o[k] as number) >= 0 && (o[k] as number) <= 100_000) ? (Object.fromEntries(GUARD_KINDS.map((k) => [k, o[k]])) as Counts) : null;
}
/** "prospects=7,communications=5,projects=3,scorecards=3": what a confirm must name exactly. */
export const countsKey = (c: Counts) => GUARD_KINDS.map((k) => `${k}=${c[k]}`).join(',');

export function guardTrips(prev: Counts | null, next: Counts): Trip[] {
  if (!prev) return [];
  return GUARD_KINDS.filter((k) => {
    const a = prev[k], b = next[k];
    return (b === 0 && a >= GUARD.zeroFrom) || (a >= GUARD.pctFrom && a - b > a * GUARD.pct);
  }).map((k) => ({ kind: k, from: prev[k], to: next[k] }));
}
export const tripText = (t: Trip[]) => t.map((x) => `${x.kind} ${x.from} to ${x.to}`).join(', ');

export const STALE_H = { weekday: 26, weekend: 74 } as const;
/** Hours allowed since the last sync check: 74 when the gap touches a Saturday or Sunday (ET), else 26. */
export function staleLimitH(last: number, now: number): number {
  const end = etDay(now);
  for (let d = etDay(last), i = 0; d <= end && i < 30; d = addDays(d, 1), i++) if (weekday(d) === 0 || weekday(d) === 6) return STALE_H.weekend;
  return STALE_H.weekday;
}
export const isStale = (last: number | null, now: number) => last !== null && now - last > staleLimitH(last, now) * 3_600_000;

/** Key order never matters; generatedAt never counts. */
const canon = (v: unknown): string => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).filter((k) => k !== 'generatedAt').sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v ?? null);
export async function snapshotHash(snapshot: object, bodies: unknown[]): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canon({ snapshot, bodies })));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
