/**
 * 3.4.17: last-good dashboard snapshot outside the Durable Object.
 *
 * Why Cache API first: $0, no provisioning, no new binding, deployable today.
 * Tradeoff (docs/SNAPSHOT.md): per-colo and best-effort eviction, so it is a
 * visibility net, not the system of record. KV is the durable upgrade once a
 * namespace exists; R2 is heavier than one JSON document needs.
 * The internal key host never routes publicly; the Worker only reads it after
 * verifying both session cookies, and responses stay private/no-store.
 */
export const SNAPSHOT_KEY = 'https://snapshot.virtual-office.internal/dashboard-v1';
export const SNAPSHOT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface SnapshotMeta { stale: true; savedAt: number; source: 'cache-api' }
export interface StoredSnapshot { savedAt: number; data: Record<string, unknown> }

export interface SnapshotCacheLike {
  match(key: string): Promise<Response | undefined>;
  put(key: string, res: Response): Promise<void>;
}

export function wrapSnapshot(data: Record<string, unknown>, savedAt: number): StoredSnapshot {
  return { savedAt, data };
}

export function parseSnapshot(raw: unknown, now: number): StoredSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Partial<StoredSnapshot>;
  if (typeof v.savedAt !== 'number' || !Number.isFinite(v.savedAt)) return null;
  if (v.savedAt > now || now - v.savedAt > SNAPSHOT_MAX_AGE_MS) return null;
  if (!v.data || typeof v.data !== 'object' || Array.isArray(v.data)) return null;
  return { savedAt: v.savedAt, data: v.data };
}

/** Body served during quota: the last-good dashboard plus honest stale labeling. */
export function staleBody(snap: StoredSnapshot): Record<string, unknown> {
  const meta: SnapshotMeta = { stale: true, savedAt: snap.savedAt, source: 'cache-api' };
  return { ...snap.data, snapshotMeta: meta };
}

export async function saveSnapshot(cache: SnapshotCacheLike, data: Record<string, unknown>, now: number): Promise<void> {
  const body = JSON.stringify(wrapSnapshot(data, now));
  await cache.put(SNAPSHOT_KEY, new Response(body, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      // Cache API only stores cacheable responses; this header applies to the
      // internal key copy, never to the private response sent to the browser.
      'cache-control': `public, max-age=${Math.floor(SNAPSHOT_MAX_AGE_MS / 1000)}`,
    },
  }));
}

export async function loadSnapshot(cache: SnapshotCacheLike, now: number): Promise<StoredSnapshot | null> {
  const hit = await cache.match(SNAPSHOT_KEY);
  if (!hit) return null;
  try { return parseSnapshot(await hit.json(), now); } catch { return null; }
}

/** The real Cache API store, or null where unavailable (local tests). */
export function defaultSnapshotCache(): SnapshotCacheLike | null {
  const c = (globalThis as { caches?: { default?: SnapshotCacheLike } }).caches;
  return c?.default ?? null;
}
