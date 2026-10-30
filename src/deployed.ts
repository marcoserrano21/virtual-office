// Reads the deploy stamp baked in at build time. Older builds stamped an ISO string,
// newer ones stamp epoch ms. Accept either, and never throw on junk.

/** Epoch ms for a deploy stamp, or null when it is missing or unreadable. */
export function parseDeployedAt(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? raw : null;
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    // 10 digits is epoch seconds, 13 is epoch ms
    const ms = s.length <= 10 ? n * 1000 : n;
    return Number.isFinite(ms) && ms > 0 ? ms : null;
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : null;
}
