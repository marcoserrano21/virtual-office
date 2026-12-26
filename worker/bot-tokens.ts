// 2.0: optional per-bot tokens, backward compatible with the shared STATUS_TOKEN.
//
// BOT_TOKENS (wrangler secret, optional): one "<botId>=<token>" pair per line or comma.
// Tokens must be at least 32 characters. A per-bot token may push status ONLY for its own
// bot id, push usage, and read /api/waiting. It can never push the dashboard (that stays on
// the shared token used by scripts/sync-dashboard.mjs).
// REQUIRE_BOT_TOKENS="1" (optional var) turns the shared token off for /api/status once every
// active bot has its own token. Until then the shared token keeps working exactly as before.
// Rollout steps (need Marco's OK): docs/CURRENT-STATE.md (Security, Per-bot tokens).

import { safeEqual } from './crypto';

export type Bearer = { kind: 'shared' } | { kind: 'bot'; botId: string } | null;

export function parseBotTokens(raw: string | undefined): { botId: string; token: string }[] {
  if (!raw) return [];
  const out: { botId: string; token: string }[] = [];
  for (const part of raw.split(/[\n,]+/)) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const botId = part.slice(0, i).trim();
    const token = part.slice(i + 1).trim();
    if (/^[0-9a-f-]{36}$/.test(botId) && token.length >= 32 && !out.some(x=>x.botId===botId||x.token===token)) out.push({ botId, token });
  }
  return out;
}

/**
 * Who the bearer is. Every configured token is compared (constant time each, no early exit),
 * so the response time does not say which one matched or how many exist.
 */
export async function identifyBearer(header: string | null, shared: string | undefined, botTokensRaw: string | undefined): Promise<Bearer> {
  const m = /^Bearer\s+(.+)$/i.exec(header ?? '');
  if (!m) return null;
  const given = m[1].trim();
  if (!given) return null;
  let found: Bearer = null;
  if (shared && (await safeEqual(given, shared))) found = { kind: 'shared' };
  for (const t of parseBotTokens(botTokensRaw)) {
    if ((await safeEqual(given, t.token)) && !found) found = { kind: 'bot', botId: t.botId };
  }
  return found;
}

/**
 * 2.1 (Levi P3): GET /api/followups is for the shared token and the follow-up owner's own token.
 * With no owner in the roster (renamed or removed), only the shared token reads it.
 */
export function canReadFollowups(who: Bearer, ownerBotId: string | null): 'ok' | 'unauthorized' | 'forbidden' {
  return canReadAs(who, [ownerBotId]);
}
/**
 * 2.2: the same rule for any bearer read with named owners (GET /api/board-changes: Yor and
 * Kurapika). A null owner (renamed or removed from the roster) never matches, so the Worker still
 * loads and only the shared token reads.
 */
export function canReadAs(who: Bearer, ownerBotIds: readonly (string | null)[]): 'ok' | 'unauthorized' | 'forbidden' {
  if (!who) return 'unauthorized';
  if (who.kind === 'shared') return 'ok';
  return ownerBotIds.some((id) => id !== null && id === who.botId) ? 'ok' : 'forbidden';
}
/** The follow-up owner's bot id from the roster, or null when nobody has that key (never throws). */
export const ownerBotIdOf = (team: readonly { key: string; botId: string }[], key: string): string | null => team.find((m) => m.key === key)?.botId ?? null;
