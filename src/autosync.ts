// 3.4.12 auto-sync: pure freshness/conflict logic shared by dashboard, invoicing, tests.
// Target: visible data never stale >60s. Poll revision every 30s; full fetch only on change.
export const POLL_MS = 30_000;
export const STALE_MS = 60_000;
export const RETRY_MS = 15_000;
export type FreshState = 'live' | 'updating' | 'update-ready' | 'stale' | 'offline' | 'unknown';
export interface FreshInput { lastCheckedAt: number | null; now: number; online: boolean; pendingUpdate?: boolean; updating?: boolean; failed?: boolean }
export function freshState(i: FreshInput): FreshState {
  if (!i.online) return 'offline';
  if (i.updating) return 'updating';
  if (i.pendingUpdate) return 'update-ready';
  if (i.lastCheckedAt === null) return 'unknown';
  if (i.failed || i.now - i.lastCheckedAt > STALE_MS) return 'stale';
  return 'live';
}
export function freshLabel(i: FreshInput): string {
  const s = freshState(i);
  const age = i.lastCheckedAt === null ? null : Math.max(0, Math.round((i.now - i.lastCheckedAt) / 1000));
  switch (s) {
    case 'offline': return `Offline${age !== null ? ` · last checked ${age}s ago` : ''} · edits queue on this device`;
    case 'updating': return 'Updating…';
    case 'update-ready': return 'Update ready · finish editing and it applies automatically';
    case 'stale': return `Stale${age !== null ? ` · checked ${age}s ago` : ''} · retrying`;
    case 'unknown': return 'Checking for updates…';
    default: return `Live · checked ${age ?? 0}s ago · auto-sync 30s`;
  }
}
/** Next poll delay: 30s normal, 15s retry after failure (stays inside 60s stale budget). */
export const nextDelay = (failed: boolean) => (failed ? RETRY_MS : POLL_MS);
/**
 * Conflict resolution (queue audit):
 * - Server (Durable Object SQLite) is single writer / source of truth; revision is content hash.
 * - Local unsaved edit wins on screen: incoming revision is deferred, never clobbers typing/dialog.
 * - On save, server validates (duplicate, typed-confirm, placeholder, status guards); 409 = show
 *   server version, keep local draft text for copy, never silent overwrite.
 * - Approvals are idempotent status transitions; a second approve of an approved item is a no-op
 *   success, never a duplicate send/invoice. Nothing auto-sends from sync.
 * - Deletes are tombstones; a stale tab editing a tombstoned record gets a clear error, no resurrect.
 */
export type ConflictAction = 'apply' | 'defer-editing' | 'noop-same-revision';
export function conflictAction(localRevision: string | null, serverRevision: string | null, editing: boolean): ConflictAction {
  if (!serverRevision || serverRevision === localRevision) return 'noop-same-revision';
  return editing ? 'defer-editing' : 'apply';
}
/** Deterministic content revision (FNV-1a over JSON minus volatile fields). */
export function revisionOf(payload: unknown): string {
  const seen = JSON.stringify(payload, (k, v) => (k === 'now' || k === 'serverTime' || k === 'revision' || k === 'lastSeen' ? undefined : v)) ?? '';
  let h = 0x811c9dc5;
  for (let i = 0; i < seen.length; i++) { h ^= seen.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `r${h.toString(16)}-${seen.length}`;
}
