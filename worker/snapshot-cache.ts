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

export interface SnapshotMeta { stale: true; savedAt: number; source: 'cache-api'|'kv' }
export interface StoredSnapshot { savedAt: number; data: Record<string, unknown>; source?: 'cache-api'|'kv'; checksum?: string }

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
  return { savedAt: v.savedAt, data: v.data, source: v.source, checksum: v.checksum };
}

/** Body served during quota: the last-good dashboard plus honest stale labeling. */
export function staleBody(snap: StoredSnapshot): Record<string, unknown> {
  const meta: SnapshotMeta = { stale: true, savedAt: snap.savedAt, source: snap.source ?? 'cache-api' };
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

export const SNAPSHOT_KV_KEY='dashboard:last-good:v1';
export interface SnapshotKvLike{get(key:string):Promise<string|null>;put(key:string,value:string,opts?:{expirationTtl?:number}):Promise<void>}
export async function checksum(text:string):Promise<string>{const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join('');}
export async function saveSnapshotKv(kv:SnapshotKvLike,data:Record<string,unknown>,now:number){const body=JSON.stringify(data);const stored={savedAt:now,data,source:'kv' as const,checksum:await checksum(body)};await kv.put(SNAPSHOT_KV_KEY,JSON.stringify(stored),{expirationTtl:Math.floor(SNAPSHOT_MAX_AGE_MS/1000)});return stored;}
export async function loadSnapshotKv(kv:SnapshotKvLike,now:number){const raw=await kv.get(SNAPSHOT_KV_KEY);if(!raw)return null;try{const snap=parseSnapshot(JSON.parse(raw),now);if(!snap)return null;const parsed=JSON.parse(raw);if(parsed.checksum&&parsed.checksum!==await checksum(JSON.stringify(snap.data)))return null;return {...snap,source:'kv' as const,checksum:parsed.checksum};}catch{return null;}}
export function validateBackup(raw:unknown,now:number){const snap=parseSnapshot(raw,now);if(!snap)return{ok:false,error:'invalid or expired backup'};const d=snap.data as any;return{ok:true,savedAt:snap.savedAt,counts:{prospects:d.snapshot?.prospects?.length??0,messages:d.snapshot?.communications?.length??0,jobs:d.jobs?.length??0,invoices:d.invoices?.length??0},restore:'dry-run only; Marco approval required'};}
