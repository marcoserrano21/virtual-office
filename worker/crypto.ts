const enc = new TextEncoder();

export function b64url(bytes: ArrayBuffer | Uint8Array): string {
  let s = '';
  for (const b of bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array | null {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmacKey(secret: string) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** Constant-time string compare (hash both sides so lengths match). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  return timingSafeEqual(new Uint8Array(ha), new Uint8Array(hb));
}

/** Workers have crypto.subtle.timingSafeEqual; node (unit tests) does not, so fall back to a constant-time loop. */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  const sub = crypto.subtle as SubtleCrypto & { timingSafeEqual?: (a: ArrayBufferView, b: ArrayBufferView) => boolean };
  if (typeof sub.timingSafeEqual === 'function') return a.length === b.length && sub.timingSafeEqual(a, b);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export async function sha256Hex(s: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const SESSION_COOKIE = 'vo_session';
export const SESSION_TTL_S = 7 * 24 * 60 * 60;
/** 2.0: the dashboard step-up cookie. Its own name and payload prefix, so the office cookie can never pass for it. */
export const DASH_COOKIE = 'vo_dash';
export const DASH_TTL_S = 8 * 60 * 60;

export type SessionKind = 'site' | 'dash';
const PREFIX: Record<SessionKind, string> = { site: 'v2', dash: 'd2' };

/**
 * Session tokens.
 *   site (2.0): v2.<expiresAtSeconds>.<sessionVersion>.<hmac>   7 days
 *   dash (2.0): d2.<expiresAtSeconds>.<sessionVersion>.<hmac>   8 hours, only from the dashboard step-up
 *   site (1.x): v1.<expiresAtSeconds>.<hmac>                    still accepted while the session version is 1,
 *               so a deploy does not sign anyone out; the first "Log out everywhere" retires every v1 cookie.
 * The session version lives in the Durable Object. Bumping it invalidates every cookie signed before.
 */
export async function signSession(secret: string, nowMs: number, version = 1, kind: SessionKind = 'site'): Promise<string> {
  const ttl = kind === 'dash' ? DASH_TTL_S : SESSION_TTL_S;
  const exp = Math.floor(nowMs / 1000) + ttl;
  const payload = `${PREFIX[kind]}.${exp}.${version}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(payload));
  return `${payload}.${b64url(sig)}`;
}

/** Legacy 1.x signer, kept only so tests can prove old cookies keep working until a revoke. */
export async function signLegacySession(secret: string, nowMs: number): Promise<string> {
  const payload = `v1.${Math.floor(nowMs / 1000) + SESSION_TTL_S}`;
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(payload));
  return `${payload}.${b64url(sig)}`;
}

/** The version a valid, unexpired token was signed with, or null. v1 tokens report version 1. */
export async function sessionVersionOf(secret: string, token: string | undefined, nowMs: number, kind: SessionKind = 'site'): Promise<number | null> {
  if (!token || token.length > 200) return null;
  const parts = token.split('.');
  let payload: string, sigPart: string, version: number;
  if (kind === 'site' && parts.length === 3 && parts[0] === 'v1') {
    payload = `v1.${parts[1]}`; sigPart = parts[2]; version = 1;
  } else if (parts.length === 4 && parts[0] === PREFIX[kind]) {
    version = Number(parts[2]);
    if (!Number.isInteger(version) || version < 1) return null;
    payload = `${parts[0]}.${parts[1]}.${parts[2]}`; sigPart = parts[3];
  } else return null;
  const exp = Number(parts[1]);
  if (!Number.isInteger(exp) || exp * 1000 < nowMs) return null;
  const sig = fromB64url(sigPart);
  if (!sig) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), sig, enc.encode(payload));
  return ok ? version : null;
}

/** True when the token is valid, unexpired and signed with the current session version. */
export async function verifySession(secret: string, token: string | undefined, nowMs: number, currentVersion = 1, kind: SessionKind = 'site'): Promise<boolean> {
  const v = await sessionVersionOf(secret, token, nowMs, kind);
  return v !== null && v === currentVersion;
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

export function randomNonce(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return b64url(b.buffer);
}
