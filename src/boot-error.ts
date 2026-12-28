// 3.10.2: office boot failure truth. Dec 28 live check: office home showed
// "The office could not load" while Dashboard/health were fine and PR #74
// never touched office code. Two probable causes, now handled distinctly:
// (1) stale cached HTML pointing at a hashed chunk that no longer exists
// after a deploy (dynamic import 404) -> one cache-busting reload;
// (2) WebGL unavailable in the browser -> honest message + Dashboard link.
// Every failure reports kind + error name only (no message, no user data)
// to /api/client-error so health/logs are never blind again.
export type BootErrorKind = 'chunk' | 'webgl' | 'other';

export const BOOT_RETRY_KEY = 'vo-boot-retry';

const CHUNK_RE = /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|chunkloaderror|loading chunk .* failed/i;
const WEBGL_RE = /webgl|webglrenderer|error creating webgl context/i;

export function errorName(e: unknown): string {
  if (e instanceof Error && e.name) return e.name.slice(0, 64);
  return 'UnknownError';
}

export function classifyBootError(e: unknown): BootErrorKind {
  const name = e instanceof Error ? e.name : '';
  const msg = e instanceof Error ? e.message : String(e ?? '');
  if (name === 'WebGLUnavailableError' || WEBGL_RE.test(msg)) return 'webgl';
  if (name === 'ChunkLoadError' || CHUNK_RE.test(msg)) return 'chunk';
  return 'other';
}

export function bootErrorMessage(kind: BootErrorKind): string {
  if (kind === 'webgl') return 'The 3D office needs WebGL, which this browser could not start. The Dashboard still works.';
  if (kind === 'chunk') return 'The office files changed during an update and this tab has an old copy. Try again to load the fresh version.';
  return 'The office could not load. Try again.';
}

/** One automatic cache-busting reload per tab session for chunk skew. */
export function shouldRetryChunk(kind: BootErrorKind, alreadyRetried: boolean): boolean {
  return kind === 'chunk' && !alreadyRetried;
}

export function cacheBustUrl(href: string, now: number): string {
  const u = new URL(href);
  u.searchParams.set('vo-retry', String(now));
  return u.toString();
}

/** Fire-and-forget telemetry: kind + error name only, never message/data. */
export function reportBootError(kind: BootErrorKind, e: unknown): void {
  try {
    void fetch('/api/client-error', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind, name: errorName(e) }),
      keepalive: true,
    }).catch(() => undefined);
  } catch { /* telemetry must never break the error screen */ }
}
