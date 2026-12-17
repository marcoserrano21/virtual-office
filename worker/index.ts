import { BOT_IDS, ACTIVE_BOT_IDS, BOT_STATES, LEAD_IDS, LINE_MAX, ROSTER, TEAM, type BotState } from '../src/team';
import { parseWith, formatWith, withStateError } from '../src/with';
import { statusRules, usageRules, dashboardRules, goalRules, tapRules, followupRules, followupsReadRules, cardRules, boardReadRules, syncCheckRules, syncDecideRules, type RateResult } from './rate-limit';
import { parseCardInput } from '../src/board';
import { parseProspectInput } from '../src/manual-prospect';
import { countsKey, countsOf, parseCounts, snapshotHash, tripText } from '../src/sync-guard';
import { applyTaps, FOLLOWUP_OWNER, followupsPayload, parseFollowupInput, parseTapInput } from '../src/dashboard-taps';
import { parseIngest, parseGoalInput, DASHBOARD_MAX_BYTES, DASHBOARD_ROWS_MAX_BYTES, ITEM_KEY } from '../src/dashboard-model';
import { DASH_COOKIE, DASH_TTL_S, SESSION_COOKIE, SESSION_TTL_S, randomNonce, readCookie, safeEqual, sha256Hex, signSession, verifySession } from './crypto';
import { canReadAs, canReadFollowups, identifyBearer, ownerBotIdOf, type Bearer } from './bot-tokens';
import { normalizeRecovery, parseRecoveryHashes, totpKey, verifyTotp } from './totp';
import type { Env } from './env';
import { loginPage } from './login-page';
import { safeNext } from './safe-next';

export { OfficeState } from './office-state';

const MAX_BODY = 2048;
const MAX_FORM_BODY = 4096;

const BASE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
};

const PUBLIC_ICONS = new Set(['/favicon.svg', '/favicon.ico', '/favicon-32x32.png', '/apple-touch-icon.png']);
const APP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

function withHeaders(res: Response, extra: Record<string, string> = {}): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries({ ...BASE_HEADERS, ...extra })) out.headers.set(k, v);
  // Browsers ignore HSTS on plain http (local dev), so it is safe to always send.
  out.headers.set('Strict-Transport-Security', 'max-age=31536000');
  return out;
}

function json(data: unknown, status = 200): Response {
  return withHeaders(
    new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } }),
    { 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" },
  );
}

/** Phase 1: GET-only endpoints. */
const READ_PATHS = new Set(['/api/waiting', '/api/state']);

/**
 * Phase 1: the waiting list differs by who asks (session or bearer), so no shared cache
 * may keep it, and any cache that does must key on both credentials.
 */
async function waitingResponse(env: Env): Promise<Response> {
  return withHeaders(json(await office(env).waiting(Date.now())), { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' });
}

function office(env: Env) {
  return env.OFFICE.get(env.OFFICE.idFromName('office'));
}

/** Clean a status line: printable text only, no links or emails, max 60 chars. */
export function cleanLine(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let s = raw
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '[link]')
    .replace(/\S+@\S+\.\S+/g, '[email]')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > LINE_MAX) s = s.slice(0, LINE_MAX).trimEnd();
  return s;
}

function toMs(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v; // seconds or ms
  if (typeof v === 'string' && v.trim()) {
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

type ReadTextResult = { ok: true; text: string } | { ok: false; tooLarge: true };

/** Stream-read a request body with a strict byte cap without buffering oversized payloads. */
async function readTextCapped(req: Request, max: number): Promise<ReadTextResult> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (Number.isFinite(len) && len > max) return { ok: false, tooLarge: true };
  if (!req.body) return { ok: true, text: '' };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let over = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > max) {
        if (!over) { over = true; chunks.length = 0; }
        continue;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (over) return { ok: false, tooLarge: true };
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return { ok: true, text: new TextDecoder().decode(out) };
}

async function readJson(req: Request, max = MAX_BODY): Promise<Response | Record<string, unknown>> {
  const raw = await readTextCapped(req, max);
  if (!raw.ok) return json({ error: `body must be under ${max} bytes` }, 413);
  try {
    const v = JSON.parse(raw.text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : json({ error: `body must be a JSON object under ${max} bytes` }, 400);
  } catch {
    return json({ error: `body must be a JSON object under ${max} bytes` }, 400);
  }
}

/** 2.0: who the bearer token belongs to: the shared STATUS_TOKEN, one bot's own token, or nobody. */
function bearerOf(req: Request, env: Env): Promise<Bearer> {
  return identifyBearer(req.headers.get('authorization'), env.STATUS_TOKEN, env.BOT_TOKENS);
}
async function bearerOk(req: Request, env: Env): Promise<boolean> {
  return (await bearerOf(req, env)) !== null;
}

function cookieHeader(value: string, maxAge: number, secure: boolean, name = SESSION_COOKIE): string {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

type LoginRender = { error?: string; next?: string; mode?: 'site' | 'dash'; totp?: boolean; notice?: string };
function renderLogin(status: number, o: LoginRender = {}): Response {
  const nonce = randomNonce();
  return withHeaders(new Response(loginPage({ nonce, ...o }), { status, headers: { 'content-type': 'text/html; charset=utf-8' } }), {
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  });
}

// ---------- 2.0: session version ----------
// Every page and API request reads the session version from the Durable Object, so
// "Log out everywhere" works on the next request. Hashed static files (/assets/*, code only,
// no data) may use a copy up to 30 s old, so an office load costs one Durable Object read
// for the version, not one per file.
const VERSION_CACHE_MS = 30_000;
let versionCache: { v: number; at: number } | null = null;
async function sessionVersion(env: Env, allowCached: boolean): Promise<number> {
  const now = Date.now();
  if (allowCached && versionCache && now - versionCache.at < VERSION_CACHE_MS) return versionCache.v;
  const v = await office(env).sessionVersion();
  versionCache = { v, at: now };
  return v;
}

/** Same-origin POSTs only. A missing Origin is refused too for the account actions. */
function sameOrigin(req: Request, url: URL, requireHeader = false): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return !requireHeader;
  return origin === url.origin;
}

const totpOn = (env: Env) => totpKey(env.TOTP_SECRET) !== null;
const HASH_RE = /^[a-z0-9:_-]{1,120}$/;
const DASH_PATHS = new Set(['/dashboard', '/dashboard/', '/dashboard.html']);

async function handleLogin(req: Request, env: Env, url: URL): Promise<Response> {
  if (req.method === 'GET') {
    const notice = url.searchParams.get('out') === 'everywhere' ? 'Signed out on every device. Sign in again here.' : undefined;
    return renderLogin(200, { next: safeNext(url.searchParams.get('next'), url.origin), notice });
  }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!sameOrigin(req, url)) return renderLogin(403, { error: 'That request came from somewhere else.' });
  const ip = req.headers.get('cf-connecting-ip') ?? 'local';
  const now = Date.now();
  const stub = office(env);
  if (!(await stub.loginAllowed(ip, now))) return renderLogin(429, { error: 'Too many tries. Give it 15 minutes.' });
  const raw = await readTextCapped(req, MAX_FORM_BODY);
  if (!raw.ok) return renderLogin(413, { error: 'Request too large.' });
  const form = new URLSearchParams(raw.text);
  const pw = form.get('password');
  const next = safeNext(form.get('next'), url.origin);
  if (typeof pw !== 'string' || !(await safeEqual(pw, env.SITE_PASSWORD!))) {
    await stub.loginFailed(ip, now);
    return renderLogin(401, { error: 'Wrong password.', next });
  }
  const version = await stub.loginSucceeded(ip);
  const token = await signSession(env.SESSION_SECRET!, now, version);
  return withHeaders(new Response(null, { status: 303, headers: { Location: next, 'Set-Cookie': cookieHeader(token, SESSION_TTL_S, url.protocol === 'https:') } }), {
    'Cache-Control': 'no-store',
  });
}

/**
 * 2.0: the dashboard step-up. The site cookie gets you into the office for 7 days; the
 * dashboard asks for the password again (plus an authenticator or recovery code when
 * TOTP_SECRET is set) and then stays unlocked for 8 hours with its own cookie. Shares the
 * login lockout (10 failures per IP in 15 minutes).
 */
async function handleUnlock(req: Request, env: Env, url: URL, version: number): Promise<Response> {
  const totp = totpOn(env);
  if (req.method === 'GET') return renderLogin(200, { mode: 'dash', totp });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!sameOrigin(req, url)) return renderLogin(403, { mode: 'dash', totp, error: 'That request came from somewhere else.' });
  const ip = req.headers.get('cf-connecting-ip') ?? 'local';
  const now = Date.now();
  const stub = office(env);
  if (!(await stub.loginAllowed(ip, now))) return renderLogin(429, { mode: 'dash', totp, error: 'Too many tries. Give it 15 minutes.' });
  const raw = await readTextCapped(req, MAX_FORM_BODY);
  if (!raw.ok) return renderLogin(413, { mode: 'dash', totp, error: 'Request too large.' });
  const form = new URLSearchParams(raw.text);
  const pw = form.get('password');
  const code = form.get('code');
  const h = form.get('h');
  const fail = async (msg: string) => { await stub.loginFailed(ip, now); return renderLogin(401, { mode: 'dash', totp, error: msg }); };
  if (typeof pw !== 'string' || !(await safeEqual(pw, env.SITE_PASSWORD!))) return fail(totp ? 'Wrong password or code.' : 'Wrong password.');
  if (totp) {
    const c = typeof code === 'string' ? code.trim() : '';
    let ok = false;
    if (/^\d{6}$/.test(c.replace(/\s/g, ''))) {
      const step = await verifyTotp(totpKey(env.TOTP_SECRET)!, c, now, await stub.lastTotpStep());
      ok = step !== null && (await stub.useTotpStep(step));
    } else if (c) {
      const hash = await sha256Hex(normalizeRecovery(c));
      const known = parseRecoveryHashes(env.TOTP_RECOVERY);
      let match = false;
      for (const k of known) if (await safeEqual(hash, k)) match = true;
      ok = match && (await stub.useRecoveryHash(hash, now));
    }
    if (!ok) return fail('Wrong password or code.');
  }
  await stub.loginSucceeded(ip);
  const token = await signSession(env.SESSION_SECRET!, now, version, 'dash');
  const hash = typeof h === 'string' && HASH_RE.test(h) ? `#${h}` : '';
  return withHeaders(new Response(null, { status: 303, headers: { Location: `/dashboard${hash}`, 'Set-Cookie': cookieHeader(token, DASH_TTL_S, url.protocol === 'https:', DASH_COOKIE) } }), {
    'Cache-Control': 'no-store',
  });
}

function clearCookies(url: URL): Headers {
  const h = new Headers();
  const secure = url.protocol === 'https:';
  h.append('Set-Cookie', cookieHeader('', 0, secure));
  h.append('Set-Cookie', cookieHeader('', 0, secure, DASH_COOKIE));
  return h;
}

/**
 * Yor's bot id, from the roster: the follow-up owner (FOLLOWUP_OWNER). Null if Yor is renamed or
 * removed, and then only the shared token reads /api/followups; the Worker still loads.
 */
const FOLLOWUP_OWNER_BOT_ID = ownerBotIdOf(TEAM, FOLLOWUP_OWNER.key);

const TAP_UNDO = /^\/api\/dashboard\/tap\/([1-9]\d{0,15})\/undo$/;
const TAP_DELETE = /^\/api\/dashboard\/tap\/([1-9]\d{0,15})\/delete$/;
// 2.2: board routes (step-up, Origin, JSON, rate limit first), Marco's sync answers, and who reads board changes
const CARD_UNDO = /^\/api\/dashboard\/card\/([1-9]\d{0,15})\/undo$/;
const SYNC_DECIDE = /^\/api\/dashboard\/sync\/([1-9]\d{0,15})$/;
/** Yor (follow-ups) and Kurapika (prospect briefs) may read board changes with their own tokens. */
const BOARD_READER_IDS = [FOLLOWUP_OWNER_BOT_ID, ownerBotIdOf(TEAM, 'kurapika')];

/** Same-origin JSON writes from the page: Origin header required, JSON content type, small body. */
async function pageJson(req: Request, url: URL, max = MAX_BODY): Promise<Response | Record<string, unknown>> {
  if (!sameOrigin(req, url, true)) return json({ error: 'that request came from somewhere else' }, 403);
  if (!(req.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) return json({ error: 'content-type must be application/json' }, 415);
  return readJson(req, max);
}

/** 2.1: GET /api/followups. Merged on the server with the same code the page uses. */
async function followupsResponse(env: Env): Promise<Response> {
  const now = Date.now();
  const r = await office(env).followupInputs(followupsReadRules, now);
  if (!r.ok) return limited(r);
  const rule = r.rule!;
  const due = r.snapshot ? applyTaps(r.snapshot, r.taps ?? [], now, rule, r.tapsOlder ?? null).due : [];
  return withHeaders(json(followupsPayload(due, rule, now)), { 'Cache-Control': 'private, no-store', Vary: 'Authorization' });
}

function limited(r: RateResult): Response {
  const res = json({ error: `too many pushes, try again in ${r.ok ? 1 : r.retryAfterS}s` }, 429);
  res.headers.set('Retry-After', String(r.ok ? 1 : r.retryAfterS));
  return res;
}

async function handleStatusPush(req: Request, env: Env): Promise<Response> {
  const who = await bearerOf(req, env);
  if (!who) return json({ error: 'unauthorized' }, 401);
  // 2.0: once every bot has its own token, REQUIRE_BOT_TOKENS=1 retires the shared one here.
  if (who.kind === 'shared' && env.REQUIRE_BOT_TOKENS === '1') return json({ error: 'use your own bot token', code: 'BOT_TOKEN_REQUIRED' }, 401);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const botId = body.botId;
  const state = body.state;
  // Phase 1: Marco is a person, not a bot. His status is never pushed, so nothing can fake it.
  if (typeof botId === 'string' && LEAD_IDS.has(botId)) return json({ error: 'marco is the human lead, not a bot. Only bots push a status.' }, 403);
  if (typeof botId !== 'string' || !BOT_IDS.has(botId)) return json({ error: 'unknown botId' }, 400);
  if (!ACTIVE_BOT_IDS.has(botId)) return json({ error: 'scenery bots cannot push operational status', code: 'SCENERY_BOT' }, 403);
  // 2.0: a bot's own token only ever speaks for that bot.
  if (who.kind === 'bot' && who.botId !== botId) return json({ error: 'this token belongs to another bot', code: 'WRONG_BOT' }, 403);
  if (typeof state !== 'string' || !BOT_STATES.includes(state as BotState)) return json({ error: `state must be one of ${BOT_STATES.join(', ')}` }, 400);
  const line = cleanLine(body.line);
  // 1.5.0: optional `with` (meeting or handoff, Phase 1 adds blockedOn). Validated against the roster; no free text.
  const w = parseWith(body.with, botId, ROSTER);
  if (!w.ok) return json({ error: w.error }, 400);
  const mismatch = withStateError(state, w.value);
  if (mismatch) return json({ error: mismatch }, 400);
  const now = Date.now();
  const r = await office(env).pushStatus(statusRules(botId), botId, state as BotState, line, now, w.value);
  if (!r.ok) return limited(r);
  return json({ ok: true, botId, state, line, with: formatWith(w.value), updatedAt: now });
}

async function handleUsagePush(req: Request, env: Env): Promise<Response> {
  if (!(await bearerOk(req, env))) return json({ error: 'unauthorized' }, 401);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const pct = typeof body.percentLeft === 'number' ? body.percentLeft : Number.NaN;
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return json({ error: 'percentLeft must be a number 0 to 100' }, 400);
  const resetsAt = toMs(body.resetsAt);
  if (resetsAt === null) return json({ error: 'resetsAt must be an ISO date or epoch time' }, 400);
  const now = Date.now();
  const readAt = body.readAt === undefined ? now : toMs(body.readAt);
  if (readAt === null) return json({ error: 'readAt must be an ISO date or epoch time' }, 400);
  const reading = { percentLeft: Math.round(pct * 10) / 10, resetsAt, readAt };
  const r = await office(env).pushUsage(usageRules, reading, now);
  if (!r.ok) return limited(r);
  return json({ ok: true, ...reading });
}

/**
 * 1.8.0: POST /api/dashboard. Same bearer token as the status push. The body is a whole
 * dashboard snapshot, validated and cleaned by src/dashboard-model.ts, and it replaces the
 * previous one. Nothing is merged, so a sync is always the full truth. 2.0: up to 2 MB with
 * the detail texts (bodies, sanitized again here), and the rows alone stay under 256 KB.
 */
async function handleDashboardPush(req: Request, env: Env): Promise<Response> {
  // 2.0: only the shared token (the sync script) may replace the dashboard, never a bot's own token.
  if ((await bearerOf(req, env))?.kind !== 'shared') return json({ error: 'unauthorized' }, 401);
  if (!(req.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) return json({ error: 'content-type must be application/json' }, 415);
  const rawText = await readTextCapped(req, DASHBOARD_MAX_BYTES);
  if (!rawText.ok) return json({ error: `body must be under ${DASHBOARD_MAX_BYTES / 1024} KB` }, 413);
  let raw: unknown;
  try { raw = JSON.parse(rawText.text); } catch { return json({ error: 'body must be JSON' }, 400); }
  const ing = parseIngest(raw);
  if (!ing.ok) return json({ error: ing.error }, 400);
  const v = ing.value.snapshot;
  // 2.0: the rows the page loads stay small; bodies are stored apart and loaded one at a time.
  if (new TextEncoder().encode(JSON.stringify(v)).length > DASHBOARD_ROWS_MAX_BYTES) return json({ error: `rows must be under ${DASHBOARD_ROWS_MAX_BYTES / 1024} KB without bodies` }, 413);
  const now = Date.now();
  // 2.2: the hash of what was posted (generatedAt aside) lets the sync script skip unchanged runs.
  const hash = await snapshotHash(v, ing.value.bodies);
  const r = await office(env).pushDashboard(dashboardRules, v, now, ing.value.bodies, hash, req.headers.get('x-sync-confirm'));
  if (!r.ok) return limited(r);
  if (r.trips) return json({ error: 'shrink_guard', detail: `this sync drops ${tripText(r.trips)}. It waits in Needs you for Marco to confirm, then post again with x-sync-confirm.`, trips: r.trips, confirm: countsKey(countsOf(v)), trip: r.trip?.id, decision: r.trip?.decision ?? null }, 409);
  return json({ ok: true, receivedAt: now, hash, counts: { scorecards: v.scorecards.length, prospects: v.prospects.length, communications: v.communications.length, projects: v.projects.length, shelf: v.shelf.length, bodies: ing.value.bodies.length }, example: v.example });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    // Fail closed if secrets are missing.
    if (!env.SITE_PASSWORD || !env.SESSION_SECRET) {
      return new Response('Office not configured yet (missing secrets).', { status: 503, headers: BASE_HEADERS });
    }

    // Public: fonts used by the login page, and the bot push endpoints (bearer auth).
    if (path === '/robots.txt') {
      // Private office, nothing to index. The demo is shared by link, not search.
      return withHeaders(new Response('User-agent: *\nDisallow: /\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } }), { 'Cache-Control': 'public, max-age=86400' });
    }
    // Public: the favicons and brand mark, so the login page and browser tabs show them before sign-in.
    if (PUBLIC_ICONS.has(path) || path.startsWith('/brand/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: BASE_HEADERS });
      const res = await env.ASSETS.fetch(req);
      return withHeaders(res, { 'Cache-Control': 'public, max-age=86400' });
    }
    if (path.startsWith('/fonts/')) {
      const res = await env.ASSETS.fetch(req);
      return withHeaders(res, { 'Cache-Control': 'public, max-age=31536000, immutable' });
    }
    // Public sample-data demo. Its bundle has no real bot ids and it never calls the API.
    if (path === '/demo' || path.startsWith('/demo/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: BASE_HEADERS });
      const res = await env.ASSETS.fetch(req);
      return withHeaders(res, {
        'Content-Security-Policy': APP_CSP,
        'Cache-Control': path.startsWith('/demo/assets/') ? 'public, max-age=31536000, immutable' : 'no-store',
      });
    }
    // Phase 1: the read endpoints only answer GET. Anything else is a 405 that says so.
    if (READ_PATHS.has(path) && req.method !== 'GET') {
      return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
    }
    if (path === '/api/status' && req.method === 'POST') return handleStatusPush(req, env);
    // 1.8.0: the dashboard takes a POST from the sync (bearer) and a GET from the page (session).
    if (path === '/api/dashboard' && req.method !== 'GET' && req.method !== 'POST') {
      return withHeaders(json({ error: 'method not allowed, use GET or POST' }, 405), { Allow: 'GET, POST' });
    }
    if (path === '/api/dashboard' && req.method === 'POST') return handleDashboardPush(req, env);
    // Phase 1: read-only list of bots waiting on Marco, oldest first. A session or the
    // STATUS_TOKEN bearer works, so a routine can read it without a browser.
    if (path === '/api/waiting' && req.method === 'GET' && (await bearerOk(req, env))) {
      return waitingResponse(env);
    }
    // 2.1: follow-ups due, for the bots and a routine (bearer only, read only, no text bodies).
    if (path === '/api/followups') {
      if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
      // Levi P3: the shared token or Yor's own token (Yor drafts follow-ups); other bot tokens get 403.
      const can = canReadFollowups(await bearerOf(req, env), FOLLOWUP_OWNER_BOT_ID);
      if (can === 'unauthorized') return json({ error: 'unauthorized' }, 401);
      if (can === 'forbidden') return json({ error: 'only the shared token or Yor can read follow-ups', code: 'NOT_FOLLOWUP_OWNER' }, 403);
      return followupsResponse(env);
    }
    // 2.2: board changes for the owning bots (bearer only, read only, keys and titles, no bodies).
    if (path === '/api/board-changes') {
      if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
      const can = canReadAs(await bearerOf(req, env), BOARD_READER_IDS);
      if (can === 'unauthorized') return json({ error: 'unauthorized' }, 401);
      if (can === 'forbidden') return json({ error: 'only the shared token, Yor or Kurapika can read board changes', code: 'NOT_BOARD_READER' }, 403);
      const r = await office(env).boardChanges(boardReadRules, Date.now());
      if (!r.ok) return limited(r);
      return withHeaders(json(r.changes), { 'Cache-Control': 'private, no-store', Vary: 'Authorization' });
    }
    // 2.2: the sync script's check (shared token only): "unchanged", or the open "OK to sync?" ask.
    if (path === '/api/dashboard/check') {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      if ((await bearerOf(req, env))?.kind !== 'shared') return json({ error: 'unauthorized' }, 401);
      const body = await readJson(req);
      if (body instanceof Response) return body;
      const counts = parseCounts(body.counts);
      if (typeof body.hash !== 'string' || !/^[0-9a-f]{64}$/.test(body.hash) || !counts) return json({ error: 'hash (sha-256 hex) and counts are required' }, 400);
      const r = await office(env).syncCheck(syncCheckRules, body.hash, counts, Date.now());
      if (!r.ok) return limited(r);
      return json(r.changed ? { changed: true, ask: { id: r.ask!.id, decision: r.ask!.decision }, trips: r.trips, tripConfirmed: r.tripOk, confirm: countsKey(counts) } : { changed: false });
    }
    if (path === '/api/usage' && req.method === 'POST') return handleUsagePush(req, env);
    if (path === '/login') return handleLogin(req, env, url);
    if (path === '/logout') {
      if (req.method !== 'POST') return withHeaders(new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } }), { 'Cache-Control': 'no-store' });
      if (!sameOrigin(req, url, true)) return withHeaders(new Response('That request came from somewhere else.', { status: 403 }), { 'Cache-Control': 'no-store' });
      // 2.0: clears the dashboard step-up cookie too.
      const h = clearCookies(url);
      h.set('Location', '/login');
      return withHeaders(new Response(null, { status: 303, headers: h }), { 'Cache-Control': 'no-store' });
    }

    // Everything else needs a valid session, signed with the current session version (2.0).
    const now = Date.now();
    const version = await sessionVersion(env, path.startsWith('/assets/'));
    const authed = await verifySession(env.SESSION_SECRET, readCookie(req, SESSION_COOKIE), now, version);
    if (!authed) {
      if (path.startsWith('/api/')) return json({ error: 'unauthorized' }, 401);
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Unauthorized', { status: 401 });
      const target = DASH_PATHS.has(path) || path.startsWith('/dashboard/') ? '/dashboard' : path;
      const next = target === '/' && !url.search ? '' : `?next=${encodeURIComponent(target + (DASH_PATHS.has(path) ? '' : url.search))}`;
      return withHeaders(new Response(null, { status: 302, headers: { Location: `/login${next}` } }), { 'Cache-Control': 'no-store' });
    }

    // 2.0: "Log out everywhere". Same-origin POST from a signed-in page. Bumps the session
    // version, so every cookie on every device stops working, then signs this one out.
    if (path === '/logout/everywhere') {
      if (req.method !== 'POST') return withHeaders(new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } }));
      if (!sameOrigin(req, url, true)) return withHeaders(new Response('That request came from somewhere else.', { status: 403 }));
      versionCache = { v: await office(env).revokeSessions(now), at: now };
      const h = clearCookies(url);
      h.set('Location', '/login?out=everywhere');
      return withHeaders(new Response(null, { status: 303, headers: h }), { 'Cache-Control': 'no-store' });
    }
    if (path === '/dashboard/unlock') return handleUnlock(req, env, url, version);
    if (path === '/dashboard/lock') {
      if (req.method !== 'POST') return withHeaders(new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } }));
      if (!sameOrigin(req, url, true)) return withHeaders(new Response('That request came from somewhere else.', { status: 403 }));
      return withHeaders(new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': cookieHeader('', 0, url.protocol === 'https:', DASH_COOKIE) } }), { 'Cache-Control': 'no-store' });
    }
    // 2.3: both speed beacons were removed; keep the route behind session auth and answer 410 Gone.
    if (path === '/api/vitals') {
      return json({ error: 'gone', detail: 'speed beacon was removed in 2.3' }, 410);
    }
    // 2.0: the dashboard page and its data need the step-up cookie as well (8 hours).
    const dashApi = path === '/api/dashboard' || path.startsWith('/api/dashboard/');
    if (DASH_PATHS.has(path) || dashApi) {
      const unlocked = await verifySession(env.SESSION_SECRET, readCookie(req, DASH_COOKIE), now, version, 'dash');
      if (!unlocked) {
        if (dashApi) return json({ error: 'step_up', detail: 'unlock the dashboard first' }, 401);
        return withHeaders(new Response(null, { status: 302, headers: { Location: '/dashboard/unlock' } }), { 'Cache-Control': 'no-store' });
      }
    }

    if (path === '/api/waiting' && req.method === 'GET') {
      return waitingResponse(env);
    }
    if (path === '/api/state' && req.method === 'GET') {
      return json(await office(env).snapshot(Date.now()));
    }
    if (path === '/api/dashboard' && req.method === 'GET') {
      return withHeaders(json(await office(env).dashboard(Date.now())), { 'Cache-Control': 'private, no-store' });
    }
    // 2.0: one item's sanitized text, loaded when its drawer opens.
    if (path.startsWith('/api/dashboard/item/')) {
      if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
      let key = '';
      try { key = decodeURIComponent(path.slice('/api/dashboard/item/'.length)); } catch { /* bad escape */ }
      if (!ITEM_KEY.test(key)) return json({ error: 'bad key' }, 400);
      const item = await office(env).dashboardItem(key);
      if (!item) return json({ error: 'no_body', detail: 'no text was synced for this item' }, 404);
      return withHeaders(json(item), { 'Cache-Control': 'private, no-store' });
    }
    // 2.0: the revenue goal. GET reads it with its change log; PUT sets it (same-origin JSON).
    if (path === '/api/dashboard/goal') {
      if (req.method === 'GET') return withHeaders(json(await office(env).goal()), { 'Cache-Control': 'private, no-store' });
      if (req.method !== 'PUT') return withHeaders(json({ error: 'method not allowed, use GET or PUT' }, 405), { Allow: 'GET, PUT' });
      const body = await pageJson(req, url);
      if (body instanceof Response) return body;
      const g = parseGoalInput(body);
      if (!g.ok) return json({ error: g.error }, 400);
      const r = await office(env).setGoal(goalRules, g.value.amount, g.value.date, now);
      if (!r.ok) return limited(r);
      return json({ ok: true, goal: r.goal });
    }
    // 2.1: one-tap logging. Same rules as the goal: step-up (checked above), same-origin with an
    // Origin header, JSON only, small bodies, a rate limit. Only the page can tap; no token can.
    if (path === '/api/dashboard/tap' || TAP_UNDO.test(path) || TAP_DELETE.test(path) || path === '/api/dashboard/followup-rule') {
      const isRule = path === '/api/dashboard/followup-rule';
      if (isRule && req.method === 'GET') return withHeaders(json(await office(env).followupRule()), { 'Cache-Control': 'private, no-store' });
      const allowed = isRule ? 'GET, PUT' : 'POST';
      if (req.method !== (isRule ? 'PUT' : 'POST')) return withHeaders(json({ error: `method not allowed, use ${allowed}` }, 405), { Allow: allowed });
      const body = await pageJson(req, url);
      if (body instanceof Response) return body;
      if (isRule) {
        const f = parseFollowupInput(body);
        if (!f.ok) return json({ error: f.error }, 400);
        const r = await office(env).setFollowupRule(followupRules, f.value.days, now);
        if (!r.ok) return limited(r);
        return json({ ok: true, rule: r.rule });
      }
      const tapDel = path.match(TAP_DELETE);
      if (tapDel) {
        const r = await office(env).deleteTap(tapRules, Number(tapDel[1]), now);
        if (!r.ok) return limited(r);
        if (r.missing) return json({ error: 'no such log entry' }, 404);
        return json({ ok: true, deleted: r.tap });
      }
      const undo = path.match(TAP_UNDO);
      if (undo) {
        const r = await office(env).undoTap(tapRules, Number(undo[1]), now);
        if (!r.ok) return limited(r);
        if (r.missing) return json({ error: 'no such tap' }, 404);
        return json({ ok: true, tap: r.tap });
      }
      const p = parseTapInput(body, now);
      if (!p.ok) return json({ error: p.error }, 400);
      const r = await office(env).addTap(tapRules, p.value, now);
      if (!r.ok) return limited(r);
      if (r.conflict) return json({ error: 'that clientId was already used for a different tap' }, 409);
      if (r.missing) return json({ error: 'that item is not in the latest sync' }, 404);
      return json({ ok: true, tap: r.tap, ...(r.duplicate ? { duplicate: true } : {}) });
    }
    // 2.2: the board. Same rules as taps: step-up (checked above), Origin, JSON, small bodies, the
    // rate limit first, client ids (a retry returns the first result, a reuse is 409). No token can write.
    const cardUndo = path.match(CARD_UNDO), syncDecide = path.match(SYNC_DECIDE);
    if (path === '/api/dashboard/card' || path === '/api/dashboard/card/delete' || path === '/api/dashboard/prospect' || cardUndo || syncDecide) {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const body = await pageJson(req, url);
      if (body instanceof Response) return body;
      if (syncDecide) {
        if (body.decision !== 'ok' && body.decision !== 'no') return json({ error: 'decision must be ok or no' }, 400);
        const r = await office(env).decideSync(syncDecideRules, Number(syncDecide[1]), body.decision, now);
        if (!r.ok) return limited(r);
        if (!r.ask || r.ask.closedAt !== null) return json({ error: 'no open sync item with that id' }, 404);
        return json({ ok: true, item: r.ask });
      }
      if (cardUndo) {
        const r = await office(env).undoCard(cardRules, Number(cardUndo[1]), now);
        if (!r.ok) return limited(r);
        if (r.missing) return json({ error: 'no such change' }, 404);
        return json({ ok: true, op: r.op });
      }
      if (path === '/api/dashboard/card/delete') {
        if (typeof body.key !== 'string' || !/^(prospect|project|comm):[a-z0-9][a-z0-9-]{0,79}$/.test(body.key)) return json({ error: 'key must be prospect:, project: or comm: plus an id' }, 400);
        if (typeof body.name !== 'string' || !body.name || body.name.length > 200) return json({ error: 'name must be the name the confirm dialog showed' }, 400);
        if (body.clientId !== undefined && (typeof body.clientId !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(body.clientId))) return json({ error: 'clientId must be 16 to 64 letters, digits, - or _' }, 400);
        const r = await office(env).deleteCard(cardRules, body.key, body.name, typeof body.clientId === 'string' ? body.clientId : null, now);
        if (!r.ok) return limited(r);
        if (r.conflict) return json({ error: 'that clientId was already used for something else' }, 409);
        if (r.missing) return json({ error: 'that item is not in the latest sync, or was already deleted' }, 404);
        if (r.wrongName) return json({ error: 'the name does not match that item' }, 409);
        return json({ ok: true, deleted: r.deleted, ...(r.duplicate ? { duplicate: true } : {}) });
      }
      if (path === '/api/dashboard/prospect') {
        const p = parseProspectInput(body, now);
        if (!p.ok) return json({ error: p.error }, 400);
        const r = await office(env).addProspect(cardRules, p.value, now);
        if (!r.ok) return limited(r);
        if (r.conflict) return json({ error: 'that clientId was already used for a different prospect' }, 409);
        if (r.duplicateName) return json({ error: `a prospect named ${r.duplicateName} already exists`, duplicateName: r.duplicateName }, 409);
        return json({ ok: true, prospect: r.prospect, ...(r.duplicate ? { duplicate: true } : {}) });
      }
      const p = parseCardInput(body);
      if (!p.ok) return json({ error: p.error }, 400);
      const r = await office(env).addCard(cardRules, p.value, now);
      if (!r.ok) return limited(r);
      if (r.conflict) return json({ error: 'that clientId was already used for a different change' }, 409);
      if (r.missing) return json({ error: 'that item is not in the latest sync' }, 404);
      if (r.nothing) return json({ error: 'nothing to resolve on that item' }, 409);
      return json({ ok: true, op: r.op, ...(r.duplicate ? { duplicate: true } : {}) });
    }
    if (path.startsWith('/api/')) return json({ error: 'not found' }, 404);

    const res = await env.ASSETS.fetch(req);
    const isHashed = path.startsWith('/assets/');
    return withHeaders(res, {
      'Content-Security-Policy': APP_CSP,
      'Cache-Control': isHashed ? 'private, max-age=31536000, immutable' : 'no-store',
    });
  },

  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    await office(env).heartbeat(Date.now());
  },
} satisfies ExportedHandler<Env>;
