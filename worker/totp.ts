// 2.0: optional second factor for the dashboard step-up. RFC 6238 TOTP (HMAC-SHA1, 30 s
// steps, 6 digits by default) and one-time recovery codes, on Web Crypto only: no package,
// no paid service. Pure and import free, so node runs the RFC test vectors in
// scripts/test-auth.mjs.
//
// OFF unless the TOTP_SECRET wrangler secret exists (base32, from scripts/totp-setup.mjs run
// by Marco on his own machine). Recovery codes are never stored: TOTP_RECOVERY holds their
// SHA-256 hashes, comma separated, and the Durable Object remembers which hashes were used.
// Enrollment and recovery: docs/CURRENT-STATE.md (Security, Dashboard step-up).

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** RFC 4648 base32 to bytes. Spaces, dashes and padding are ignored; anything else is null. */
export function base32Decode(s: string): Uint8Array | null {
  const clean = s.toUpperCase().replace(/[\s=-]/g, '');
  if (!clean || /[^A-Z2-7]/.test(clean)) return null;
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const c of clean) {
    value = (value << 5) | B32.indexOf(c);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 0xff); bits -= 8; }
  }
  return new Uint8Array(out);
}

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export type TotpHash = 'SHA-1' | 'SHA-256' | 'SHA-512';

/** HOTP (RFC 4226) for one counter. */
export async function hotp(key: Uint8Array, counter: number, digits = 6, hash: TotpHash = 'SHA-1'): Promise<string> {
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) { msg[i] = c & 0xff; c = Math.floor(c / 256); }
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', k, msg));
  const off = mac[mac.length - 1] & 0x0f;
  const bin = ((mac[off] & 0x7f) << 24) | (mac[off + 1] << 16) | (mac[off + 2] << 8) | mac[off + 3];
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export const STEP_S = 30;
export const stepOf = (nowMs: number, step = STEP_S) => Math.floor(nowMs / 1000 / step);

/** The code for a time (RFC 6238). */
export async function totp(key: Uint8Array, nowMs: number, digits = 6, hash: TotpHash = 'SHA-1', step = STEP_S): Promise<string> {
  return hotp(key, stepOf(nowMs, step), digits, hash);
}

/**
 * Check a code against the current step and one step either side (clock skew). Returns the
 * matched step so the caller can refuse a replay (a step at or before the last one used), or
 * null. Every candidate is computed and compared, so timing does not reveal which step matched.
 */
export async function verifyTotp(key: Uint8Array, code: string, nowMs: number, lastUsedStep: number | null = null, digits = 6): Promise<number | null> {
  const c = code.replace(/\s/g, '');
  if (!new RegExp(`^\\d{${digits}}$`).test(c)) return null;
  const now = stepOf(nowMs);
  let hit: number | null = null;
  for (const s of [now - 1, now, now + 1]) {
    const want = await hotp(key, s, digits);
    let d = 0;
    for (let i = 0; i < digits; i++) d |= want.charCodeAt(i) ^ c.charCodeAt(i);
    if (d === 0 && hit === null) hit = s;
  }
  if (hit === null) return null;
  if (lastUsedStep !== null && hit <= lastUsedStep) return null;
  return hit;
}

/** Recovery codes look like "abcd-efgh-ijkl" (lowercase base32, 60 bits). Normalized before hashing. */
export function normalizeRecovery(code: string): string {
  return code.toLowerCase().replace(/[^a-z2-7]/g, '');
}

/** TOTP_RECOVERY: comma or newline separated SHA-256 hex hashes of the normalized codes. */
export function parseRecoveryHashes(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw.split(/[\s,]+/).map((h) => h.trim().toLowerCase()).filter((h) => /^[0-9a-f]{64}$/.test(h));
}

/** TOTP is on only when the secret decodes to at least 80 bits (RFC 4226 minimum is 128 recommended, 80 accepted). */
export function totpKey(secret: string | undefined): Uint8Array | null {
  if (!secret) return null;
  const k = base32Decode(secret);
  return k && k.length >= 10 ? k : null;
}
