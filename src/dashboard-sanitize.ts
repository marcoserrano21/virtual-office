// 2.0: the body sanitizer for dashboard detail text (briefs, drafts, proposals, scorecards,
// strategy files). Pure and import free: scripts/sync-dashboard.mjs runs it before a body
// leaves the box, and the Worker runs it again on ingest, so a bug or a hand-made POST can't
// slip private details through. Tested with fixtures in scripts/test-sanitize.mjs.
//
// What goes:
//   - any line that mentions a password, token or secret (the whole line)
//   - email addresses, phone numbers, street addresses, card-like numbers
//   - API keys and tokens (Stripe, GitHub, Slack, AWS, Google, JWTs, long hex or base64 runs)
//   - links, unless https to an allowed host (the prospect's own public site, or the repo).
//     Other links keep only their host as plain text: "[link: example.com]".
//   - control and invisible characters
// The result is plain text. The page escapes it and only turns allowed links into anchors.

export const REPO_LINK = 'https://github.com/marcoserrano21/virtual-office';
export const BODY_MAX_CHARS = 48_000;

const SECRET_LINE = /password|passwd|passcode|token|secret|api[_ -]?key|private[_ -]?key|bearer\s/i;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// US numbers (555-010-0199, (555) 010 0199, +1 555.010.0199) and international (+44 20 7946 0958)
const PHONE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\b\d{2,4}[\s.-])\d{3,4}[\s.-]\d{3,4}\b|\+\d{8,14}\b/g;
const STREET = /(?<![:\d.,$])\b\d{1,6}(?:-\d{1,4})?\s+(?:[NSEW]\.?\s+)?(?:[A-Z0-9][\w'-]*\s+){0,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl|Parkway|Pkwy|Highway|Hwy|Terrace|Ter|Circle|Cir|Trail|Trl|Square|Sq)\b\.?(?:,?\s*(?:Suite|Ste|Unit|Apt|#)\s*[\w-]+)?/g;
const POBOX = /\bP\.?\s?O\.?\s+Box\s+\d+\b/gi;
const CARD = /\b(?:\d[ -]?){12,18}\d\b/g;
const KEYS = [
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}\b/g,
  /\bwhsec_[A-Za-z0-9]{8,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  /\b[a-f0-9]{32,}\b/gi,
  /\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[A-Z])(?=[A-Za-z0-9+/_-]*[a-z])[A-Za-z0-9+/_-]{36,}={0,2}/g,
];
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>()"'`\]]+/gi;
const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

/** "https://www.Shop.com/x?y" -> "shop.com". */
export function hostOf(u: string): string | null {
  try {
    const url = new URL(/^www\./i.test(u) ? `https://${u}` : u);
    return url.hostname.toLowerCase().replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/**
 * Normalize the allowed link list: https only, no credentials, no query or hash, max 5.
 * Entries are origins plus an optional path prefix ("https://shop.com", REPO_LINK).
 */
export function cleanAllowed(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string' || raw.length > 200) continue;
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:' || u.username || u.password || u.port) continue;
      const host = u.hostname.toLowerCase();
      if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) continue;
      const path = u.pathname.replace(/\/+$/, '');
      const s = `https://${host}${path}`;
      if (!out.includes(s)) out.push(s);
    } catch { /* skip */ }
    if (out.length >= 5) break;
  }
  return out;
}

/** An allowed link: https, same host (www. ignored), under the allowed path prefix. Returns the clean URL (no query or hash). */
export function allowedLink(raw: string, allowed: string[]): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname;
  for (const a of allowed) {
    const al = new URL(a);
    const ah = al.hostname.replace(/^www\./, '');
    const ap = al.pathname.replace(/\/+$/, '');
    if (host === ah && (ap === '' || path === ap || path.startsWith(`${ap}/`))) return `https://${u.hostname.toLowerCase()}${path === '/' ? '' : path}`;
  }
  return null;
}

/** Strip every private detail from one body of text. Keeps line structure so markdown still reads. */
export function sanitizeBody(raw: unknown, allowed: string[] = [], max = BODY_MAX_CHARS): string | null {
  if (typeof raw !== 'string') return null;
  const allow = [...cleanAllowed(allowed), REPO_LINK];
  const lines = raw.replace(/\r\n?/g, '\n').replace(INVISIBLE, ' ').split('\n');
  const out: string[] = [];
  for (let line of lines) {
    if (SECRET_LINE.test(line)) { out.push('[line removed: private detail]'); continue; }
    // links first, so an email or number inside a URL is handled with the link
    const kept: string[] = [];
    line = line.replace(URL_RE, (m) => {
      const trimmed = m.replace(/[.,;:!?]+$/, '');
      const tail = m.slice(trimmed.length);
      const ok = /^https:\/\//i.test(trimmed) ? allowedLink(trimmed, allow) : null;
      if (ok) { kept.push(ok); return `\u0001${kept.length - 1}\u0001${tail}`; }
      const h = hostOf(trimmed);
      return `[link${h ? `: ${h}` : ''}]${tail}`;
    });
    line = line
      .replace(EMAIL, '[email]')
      .replace(POBOX, '[address]')
      .replace(STREET, '[address]')
      .replace(CARD, (m) => (m.replace(/\D/g, '').length >= 13 ? '[number]' : m));
    for (const re of KEYS) line = line.replace(re, '[key]');
    line = line.replace(PHONE, '[phone]');
    line = line.replace(/\u0001(\d+)\u0001/g, (_, i) => kept[Number(i)] ?? '[link]');
    out.push(line.replace(/[ \t]+$/g, ''));
  }
  let s = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!s) return null;
  if (s.length > max) s = `${s.slice(0, max - 40).trimEnd()}\n\n[cut: the file is longer than this]`;
  return s;
}
