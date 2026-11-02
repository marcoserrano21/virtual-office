/**
 * Post-login redirect target. Only same-origin paths are allowed.
 * Control chars (\x00-\x1f, \x7f) and backslashes are rejected outright:
 * browsers strip tabs/newlines when parsing URLs (so "/\t/evil" became "//evil"),
 * and a raw newline would make the Location header throw.
 * The result is re-parsed against our origin and rebuilt from pathname + search,
 * so anything that resolves elsewhere (or normalizes to "//host") falls back to "/".
 * Same logic as the preview gate fix (slop-check c1eddab).
 */
export function safeNext(n: unknown, origin: string): string {
  if (typeof n !== 'string' || n.length === 0 || n.length > 2048) return '/';
  if (/[\x00-\x1f\x7f\\]/.test(n)) return '/';
  if (!n.startsWith('/') || n.startsWith('//')) return '/';
  let u: URL;
  try {
    u = new URL(n, origin);
  } catch {
    return '/';
  }
  if (u.origin !== origin) return '/';
  const out = u.pathname + u.search;
  // Dot-segment normalization can turn "/.//evil" into "//evil": never emit a protocol-relative path.
  if (!out.startsWith('/') || out.startsWith('//')) return '/';
  return out;
}
