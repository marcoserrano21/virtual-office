// Auto-sync: pure freshness, conflict, backoff and quota-circuit logic shared by
// Dashboard, Invoicing, Office and tests. Normal polling is 5 minutes from one
// visible leader tab per surface; failures back off instead of hammering the
// single Durable Object (3.4.16 quota fix, Marco Dec 24: 5m, not 60s).
export const POLL_MS = 300_000;
export const STALE_MS = 330_000;
/** @deprecated Kept for old imports; failures now use BACKOFF_MS, never a faster retry. */
export const RETRY_MS = 300_000;
export const BACKOFF_MS = [300_000, 600_000, 900_000] as const;
export const QUOTA_CIRCUIT_KEY = 'vo-quota-circuit-until';
export const DASHBOARD_STALE_KEY = 'vo-dashboard-last-good';
export const INVOICING_STALE_KEY = 'vo-invoicing-last-good';

export type FreshState = 'live' | 'updating' | 'update-ready' | 'stale' | 'offline' | 'unknown' | 'paused';
export interface FreshInput {
  lastCheckedAt: number | null;
  now: number;
  online: boolean;
  pendingUpdate?: boolean;
  updating?: boolean;
  failed?: boolean;
  pausedUntil?: number | null;
}
export function freshState(i: FreshInput): FreshState {
  if (!i.online) return 'offline';
  if (i.pausedUntil && i.pausedUntil > i.now) return 'paused';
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
    case 'paused': return 'Live feed paused · storage quota resets at midnight UTC';
    case 'updating': return 'Updating…';
    case 'update-ready': return 'Update ready · finish editing and it applies automatically';
    case 'stale': return `Stale${age !== null ? ` · checked ${age}s ago` : ''} · retrying with backoff`;
    case 'unknown': return 'Checking for updates…';
    default: return `Live · checked ${age ?? 0}s ago · auto-sync 5m`;
  }
}

/**
 * Next poll delay. `failures` is the consecutive-failure count (0 = healthy).
 * Schedule: 5m, 10m, then 15m cap. `jitter` is a 0..1 fraction of the
 * delay added on top, so tabs that failed together do not retry in lockstep.
 * Boolean input is accepted for older callers (true = first failure).
 */
export function nextDelay(failures: boolean | number = 0, jitter = 0): number {
  const n = typeof failures === 'boolean' ? (failures ? 1 : 0) : Math.max(0, Math.floor(failures));
  if (n === 0) return POLL_MS;
  const base = BACKOFF_MS[Math.min(n - 1, BACKOFF_MS.length - 1)];
  const j = Number.isFinite(jitter) ? Math.min(1, Math.max(0, jitter)) : 0;
  return Math.round(base + base * 0.2 * j);
}

/** Cloudflare Durable Objects free-tier quota errors (rows read/written). */
export function isQuotaErrorText(text: unknown): boolean {
  return typeof text === 'string' && /exceeded allowed rows (read|written) in durable objects/i.test(text);
}
export function isQuotaBody(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const b = body as Record<string, unknown>;
  return b.error === 'quota_exceeded' || isQuotaErrorText(b.detail) || isQuotaErrorText(b.error);
}
/** Free-tier rows reset at 00:00 UTC (7:00 PM EST / 8:00 PM EDT). */
export function quotaRetryAt(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}
export function quotaRetryFromBody(body: unknown, now: number): number {
  if (body && typeof body === 'object') {
    const retryAt = (body as Record<string, unknown>).retryAt;
    if (typeof retryAt === 'number' && retryAt > now && retryAt - now <= 25 * 60 * 60 * 1000) return retryAt;
  }
  return quotaRetryAt(now);
}
export const QUOTA_MESSAGE = 'Storage quota reached. Live feed paused until it resets at midnight UTC. Showing last saved data.';
export const QUOTA_WRITE_MESSAGE = 'Storage quota reached, so this did not save. It resets at midnight UTC. Try again after that.';

export interface CircuitStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
/** Read the shared quota circuit. Expired or unreadable values clear themselves. */
export function readQuotaCircuit(storage: CircuitStorage | null | undefined, now: number): number | null {
  if (!storage) return null;
  try {
    const until = Number(storage.getItem(QUOTA_CIRCUIT_KEY));
    if (Number.isFinite(until) && until > now) return until;
    if (until) storage.removeItem(QUOTA_CIRCUIT_KEY);
  } catch { /* private mode */ }
  return null;
}
export function openQuotaCircuit(storage: CircuitStorage | null | undefined, until: number): void {
  try { storage?.setItem(QUOTA_CIRCUIT_KEY, String(until)); } catch { /* private mode */ }
}
export function clearQuotaCircuit(storage: CircuitStorage | null | undefined): void {
  try { storage?.removeItem(QUOTA_CIRCUIT_KEY); } catch { /* private mode */ }
}

export interface StaleCache<T> { savedAt: number; data: T }
/** Parse a last-good payload cache. Anything malformed or older than maxAge is ignored. */
export function parseStaleCache<T>(raw: string | null, now: number, maxAgeMs = 24 * 60 * 60 * 1000): StaleCache<T> | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<StaleCache<T>>;
    if (typeof v.savedAt !== 'number' || !Number.isFinite(v.savedAt)) return null;
    if (v.savedAt > now || now - v.savedAt > maxAgeMs) return null;
    if (!v.data || typeof v.data !== 'object') return null;
    return { savedAt: v.savedAt, data: v.data };
  } catch { return null; }
}
export function readStaleCache<T>(storage: CircuitStorage | null | undefined, key: string, now: number): StaleCache<T> | null {
  try { return parseStaleCache<T>(storage?.getItem(key) ?? null, now, 7 * 24 * 60 * 60 * 1000); } catch { return null; }
}
export function writeStaleCache(storage: CircuitStorage | null | undefined, key: string, data: unknown, now: number): void {
  try { storage?.setItem(key, JSON.stringify({ savedAt: now, data })); } catch { /* quota/private mode: stale cache is best-effort */ }
}

/** Leader-tab election: one visible tab per surface polls; others only watch the lease. */
export const LEADER_TTL_MS = 75_000;
export const LEADER_CHECK_MS = 15_000;
export interface LeaderLease { id: string; until: number }
export function parseLeaderLease(raw: string | null): LeaderLease | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<LeaderLease>;
    return typeof v.id === 'string' && v.id && typeof v.until === 'number' && Number.isFinite(v.until)
      ? { id: v.id, until: v.until } : null;
  } catch { return null; }
}
/**
 * Claim or renew the lease for `id`. Returns true only if this tab is leader.
 * A live lease held by another tab is never stolen; an expired lease is claimed.
 * The write is read back so a same-moment race resolves to the stored winner.
 */
export function claimLeadership(
  storage: CircuitStorage | null | undefined, key: string, id: string, now: number, ttlMs = LEADER_TTL_MS,
): boolean {
  if (!storage) return true; // no storage: single-tab assumption, polling must not die
  try {
    const current = parseLeaderLease(storage.getItem(key));
    if (current && current.id !== id && current.until > now) return false;
    storage.setItem(key, JSON.stringify({ id, until: now + ttlMs }));
    return parseLeaderLease(storage.getItem(key))?.id === id;
  } catch { return true; }
}
export function releaseLeadership(storage: CircuitStorage | null | undefined, key: string, id: string): void {
  try {
    if (parseLeaderLease(storage?.getItem(key) ?? null)?.id === id) storage?.removeItem(key);
  } catch { /* private mode */ }
}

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
