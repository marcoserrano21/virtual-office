import { BOT_IDS, ACTIVE_BOT_IDS, ACTIVE_TEAM, BOT_STATES, LEAD_IDS, LINE_MAX, ROSTER, TEAM, type BotState } from '../src/team';
import { parseHeartbeat, parseOpsInput, parseSendInput } from '../src/ops';
import { parseActivityInput } from '../src/activity-log';
import { parseWith, formatWith, withStateError } from '../src/with';
import { statusRules, usageRules, dashboardRules, goalRules, tapRules, followupRules, followupsReadRules, cardRules, boardReadRules, syncCheckRules, syncDecideRules, laneFeedRules, type RateResult } from './rate-limit';
import { parseCardInput } from '../src/board';
import { parseProspectInput } from '../src/manual-prospect';
import { NOTE_BODY_MAX_BYTES, parseNoteInput } from '../src/item-note';
import { parseResearchComplete, parseResearchFail } from '../src/research';
import { cleanIntl } from '../src/intl';
import { parseInvoiceInput, parseInvoiceEditInput, parseInvoiceDeleteInput, parseStatusInput } from '../src/invoicing-model';
import { parseProposalInput, PROPOSAL_STATUSES, type ProposalStatus } from '../src/proposal';
import { parseAgreementInput, parseAgreementStatusInput } from '../src/agreement';
import {
  parseJobInput, parseJobProspectLink, parseTaskInput, parseDeliverableInput, parseHandoffInput, parseGa4Input,
  JOB_STATUSES, DELIVERABLE_STATUSES, HANDOFF_STATUSES,
  type JobStatus, type DeliverableStatus, type HandoffStatus, type InvoiceKind,
} from '../src/job';
import { countsKey, countsOf, parseCounts, snapshotHash, tripText } from '../src/sync-guard';
import { applyTaps, FOLLOWUP_OWNER, followupsPayload, parseFollowupInput, parseTapInput } from '../src/dashboard-taps';
import { parseIngest, parseGoalInput, DASHBOARD_MAX_BYTES, DASHBOARD_ROWS_MAX_BYTES, ITEM_KEY } from '../src/dashboard-model';
import { DASH_COOKIE, DASH_TTL_S, SESSION_COOKIE, SESSION_TTL_S, randomNonce, readCookie, safeEqual, sha256Hex, signSession, verifySession, sessionVersionOf } from './crypto';
import { canReadAs, canReadFollowups, identifyBearer, ownerBotIdOf, parseBotTokens, type Bearer } from './bot-tokens';
import { normalizeRecovery, parseRecoveryHashes, totpKey, verifyTotp } from './totp';
import type { Env } from './env';
import { loginPage } from './login-page';
import { safeNext } from './safe-next';
import { isQuotaErrorText, quotaRetryAt } from '../src/autosync';
import { defaultSnapshotCache, loadSnapshot, loadSnapshotKv, saveSnapshot, saveSnapshotKv, staleBody, validateBackup } from './snapshot-cache';
import { activationReadiness, crmStorageMode, isSignalMember, parseStripeEvent, verifyStripeSignature } from './crm-store';
import { verifyApplicationSignature } from './applications-store';
import { parseLaneFeed } from '../src/lane-feed';
import { isApplicationStatus, validateApplicationIntake, type ApplicationStatus } from '../src/applications';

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

/**
 * 3.4.16: once the Durable Object reports the free-tier rows quota, this isolate
 * stops calling it until the midnight-UTC reset. Every extra call would fail the
 * same way and keep the constructor/migration path hot. Other isolates learn the
 * same way on their first quota error. /api/health stays reachable for diagnosis.
 */
let quotaUntil = 0;
function quotaResponse(now = Date.now()): Response {
  const retryAt = quotaUntil > now ? quotaUntil : quotaRetryAt(now);
  return withHeaders(json({
    error: 'quota_exceeded',
    detail: 'Storage quota reached. Live data pauses until the free-tier reset at midnight UTC.',
    retryAt,
  }, 503), { 'Cache-Control': 'no-store', 'Retry-After': String(Math.max(1, Math.ceil((retryAt - now) / 1000))) });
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
const INV_PATHS = new Set(['/invoicing', '/invoicing/', '/invoicing.html']);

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


/**
 * Live Ops lane feed. POST /api/lane-feed: a lane reports its real task,
 * status, receipt, preview, next gate, skills/rules/checklist. Shared
 * STATUS_TOKEN only (same trust as the dashboard sync; per-bot tokens are
 * scoped to their own bot status and cannot speak for a lane). The server
 * stamps updatedAt, so freshness cannot be faked. GET reads the feed back
 * with the same token; the dashboard gets it inside /api/dashboard.
 */
async function handleLaneFeed(req: Request, env: Env): Promise<Response> {
  if ((await bearerOf(req, env))?.kind !== 'shared') return json({ error: 'unauthorized' }, 401);
  if (req.method === 'GET') {
    return withHeaders(json({ ok: true, lanes: await office(env).laneFeed(), now: Date.now() }),
      { 'Cache-Control': 'private, no-store', Vary: 'Authorization' });
  }
  if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use GET or POST' }, 405), { Allow: 'GET, POST' });
  if (!(req.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) return json({ error: 'content-type must be application/json' }, 415);
  const body = await readJson(req, 16 * 1024);
  if (body instanceof Response) return body;
  const now = Date.now();
  const parsed = parseLaneFeed(body, now);
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  const r = await office(env).pushLaneFeed(laneFeedRules(parsed.value.id), parsed.value, now);
  if (!r.ok) return limited(r);
  return json({ ok: true, entry: r.entry });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try { return await handleFetch(req, env, ctx); }
    catch (err) {
      // Controlled 500 + log line instead of Cloudflare Error 1101 (uncaught exception).
      const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      console.error(JSON.stringify({event:'fetch_failed',method:req.method,path:new URL(req.url).pathname,error:message,at:new Date().toISOString()}));
      if (isQuotaErrorText(message)) {
        quotaUntil = quotaRetryAt(Date.now());
        const qpath = new URL(req.url).pathname;
        if (req.method === 'GET' && (qpath === '/api/dashboard' || qpath === '/api/dashboard/backup')) {
          const snap = await snapshotResponse(req, env, qpath === '/api/dashboard/backup').catch(() => null);
          if (snap) return snap;
        }
        if (qpath.startsWith('/api/')) return quotaResponse();
        return withHeaders(new Response('Storage quota reached. Live data pauses until the free-tier reset at midnight UTC.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } }), { 'Cache-Control': 'no-store' });
      }
      const api = new URL(req.url).pathname.startsWith('/api/');
      return withHeaders(new Response(api ? JSON.stringify({ error: 'server_error', detail: 'Something broke on the server. Try again in a minute.' }) : 'Something broke on the server. Try again in a minute.', { status: 500, headers: { 'content-type': api ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8' } }), { 'Cache-Control': 'no-store' });
    }
  },
  async scheduled(_event: ScheduledController, env: Env): Promise<void> {
    if (Date.now() < quotaUntil) return; // quota circuit open: do not touch the DO
    try { await office(env).heartbeat(Date.now()); }
    catch (err) { if (isQuotaErrorText(err instanceof Error ? err.message : String(err))) quotaUntil = quotaRetryAt(Date.now()); else throw err; }
  },
} satisfies ExportedHandler<Env>;

/** 3.4.17: serve the last-good snapshot without touching the DO. Auth is the
 * signed cookies alone (site + dash step-up, same session version): the DO
 * version check is exactly what quota blocks, and a revoked cookie still
 * expires on its own TTL. Read-only data, stale-labeled, never writes. */
async function snapshotResponse(req: Request, env: Env, download: boolean): Promise<Response | null> {
  if (!env.SESSION_SECRET) return null;
  const now = Date.now();
  const [siteV, dashV] = await Promise.all([
    sessionVersionOf(env.SESSION_SECRET, readCookie(req, SESSION_COOKIE), now, 'site'),
    sessionVersionOf(env.SESSION_SECRET, readCookie(req, DASH_COOKIE), now, 'dash'),
  ]);
  if (siteV === null || dashV === null || siteV !== dashV) return json({ error: 'unauthorized' }, 401);
  const kvSnap = env.SNAPSHOT_KV ? await loadSnapshotKv(env.SNAPSHOT_KV, now).catch(() => null) : null;
  const cache = defaultSnapshotCache();
  const snap = kvSnap ?? (cache ? await loadSnapshot(cache, now).catch(() => null) : null);
  if (!snap) return null;
  const body = staleBody(snap);
  const headers: Record<string, string> = {
    'Cache-Control': 'private, no-store', Vary: 'Cookie',
    'X-VO-Snapshot': 'stale', 'X-VO-Snapshot-Saved-At': new Date(snap.savedAt).toISOString(),
  };
  if (download) headers['Content-Disposition'] = `attachment; filename="virtual-office-backup-${new Date(snap.savedAt).toISOString().slice(0, 10)}.json"`;
  return withHeaders(json(body), headers);
}

/** 3.9.1: activation readiness. Booleans and counts only, never values. */
function activationOf(env: Env, crmCounts: Record<string, number>, signal: { messages: number; pinned: number; attachments: number; attachmentsBlocked: number }, runnerLastHeartbeatAt: number | null) {
  return activationReadiness({
    kvConfigured: !!env.SNAPSHOT_KV,
    signalKvConfigured: !!env.SIGNAL_ATTACHMENTS_KV,
    signalR2Configured: !!env.SIGNAL_ATTACHMENTS_R2,
    botTokensConfigured: parseBotTokens(env.BOT_TOKENS).length,
    botTokensTotal: ACTIVE_TEAM.length,
    requireBotTokens: env.REQUIRE_BOT_TOKENS === '1',
    stripeWebhookConfigured: !!env.STRIPE_WEBHOOK_SECRET,
    crmMode: crmStorageMode(env.CRM_STORAGE_MODE),
    crmCounts, signal, runnerLastHeartbeatAt,
  });
}
const emptySignalCounts = { messages: 0, pinned: 0, attachments: 0, attachmentsBlocked: 0 };

/**
 * 3.9.1 Signal Room routes. Marco posts/reads as marco from his session
 * only; Iggy/Killua post/read through the shared runner credential and
 * can never impersonate Marco. No polling is added anywhere: reads
 * happen when a member opens the room.
 */
async function handleSignal(req: Request, env: Env, url: URL, actor: 'session' | 'bearer'): Promise<Response> {
  const path = url.pathname;
  const now = Date.now();
  if (path === '/api/signal/messages' && req.method === 'GET') {
    const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') ?? 200) || 200));
    return withHeaders(json(await office(env).signalList(limit)), { 'Cache-Control': 'private, no-store' });
  }
  if (path === '/api/signal/messages' && req.method === 'POST') {
    const body = actor === 'session' ? await pageJson(req, url, 16 * 1024) : await readJson(req, 16 * 1024);
    if (body instanceof Response) return body;
    const from = actor === 'session' ? 'marco' : body.from;
    if (actor === 'session' && body.from !== undefined && body.from !== 'marco') {
      return json({ error: 'a session post is always from marco' }, 403);
    }
    if (!isSignalMember(from) || (actor === 'bearer' && from === 'marco')) {
      return json({ error: 'from must be iggy or killua for the runner credential' }, 400);
    }
    if (typeof body.clientId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(body.clientId)) {
      return json({ error: 'clientId (8-80 chars) is required for idempotent posting' }, 400);
    }
    if (typeof body.body !== 'string' || body.body.length > 2000) return json({ error: 'body must be text of at most 2000 characters' }, 400);
    const rawAtt = body.attachments === undefined ? [] : body.attachments;
    if (!Array.isArray(rawAtt) || rawAtt.length > 10) return json({ error: 'attachments must be a list of at most 10' }, 400);
    const attachments: { name: string; sizeKb: number }[] = [];
    for (const a of rawAtt) {
      if (!a || typeof a !== 'object') return json({ error: 'attachment must be an object' }, 400);
      const o = a as Record<string, unknown>;
      const sizeKb = typeof o.sizeKb === 'number' ? o.sizeKb
        : typeof o.sizeBytes === 'number' ? Math.ceil(o.sizeBytes / 1024) : Number.NaN;
      if (typeof o.name !== 'string' || !Number.isFinite(sizeKb)) return json({ error: 'attachment needs name and sizeKb (or sizeBytes)' }, 400);
      attachments.push({ name: o.name, sizeKb });
    }
    const r = await office(env).signalPost({ clientId: body.clientId, from, body: body.body, attachments }, now);
    if (!r.ok) return json({ error: r.error }, r.conflict ? 409 : 400);
    return json({ ok: true, duplicate: r.duplicate, message: r.message }, r.duplicate ? 200 : 201);
  }
  if (path === '/api/signal/read' && req.method === 'POST') {
    const body = actor === 'session' ? await pageJson(req, url) : await readJson(req);
    if (body instanceof Response) return body;
    const member = actor === 'session' ? 'marco' : body.member;
    if (!isSignalMember(member) || (actor === 'bearer' && member === 'marco')) {
      return json({ error: 'member must be iggy or killua for the runner credential' }, 400);
    }
    const messageId = body.messageId === undefined ? undefined : body.messageId;
    if (messageId !== undefined && (typeof messageId !== 'string' || messageId.length > 120)) return json({ error: 'messageId must be text' }, 400);
    return json({ ok: true, ...(await office(env).signalRead(member, now, messageId)) });
  }
  const pin = path.match(/^\/api\/signal\/messages\/([A-Za-z0-9_-]{1,120})\/pin$/);
  if (pin && req.method === 'POST') {
    const body = actor === 'session' ? await pageJson(req, url) : await readJson(req);
    if (body instanceof Response) return body;
    if (body.pinned !== undefined && typeof body.pinned !== 'boolean') return json({ error: 'pinned must be true or false' }, 400);
    const message = await office(env).signalPin(pin[1], body.pinned as boolean | undefined, now);
    if (!message) return json({ error: 'no such message' }, 404);
    return json({ ok: true, message });
  }
  const attMatch = path.match(/^\/api\/signal\/attachments\/([A-Za-z0-9_-]{1,140})$/);
  if (attMatch && req.method === 'GET') {
    const att = await office(env).signalAttachment(attMatch[1]);
    if (!att) return json({ error: 'no such attachment' }, 404);
    const safeName = att.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120) || 'attachment';
    const dlHeaders = {
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (att.storageKey) {
      if (env.SIGNAL_ATTACHMENTS_R2) {
        const obj = await env.SIGNAL_ATTACHMENTS_R2.get(att.storageKey);
        if (obj) return withHeaders(new Response(obj.body, { headers: { 'Content-Type': obj.httpMetadata?.contentType ?? 'application/octet-stream' } }), dlHeaders);
      }
      if (env.SIGNAL_ATTACHMENTS_KV) {
        const buf = await env.SIGNAL_ATTACHMENTS_KV.get(att.storageKey, 'arrayBuffer');
        if (buf) return withHeaders(new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } }), dlHeaders);
      }
    }
    const reason = !env.SIGNAL_ATTACHMENTS_R2 && !env.SIGNAL_ATTACHMENTS_KV
      ? 'Attachment storage is not bound yet (R2/KV activation pending).'
      : att.storageKey
        ? 'Attachment storage key is recorded, but the binary object is missing from storage.'
        : 'Attachment metadata is saved; binary upload is not wired yet.';
    return withHeaders(json({
      ok: false, id: att.id, name: att.name, storageStatus: att.storageStatus,
      reason,
    }, 501), { 'Cache-Control': 'private, no-store' });
  }
  return json({ error: 'not found' }, 404);
}

async function handleFetch(req: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    // 3.4.16: the PWA manifest is public static JSON. It must never sit behind
    // session/DO checks: during the quota outage it returned a 500 text body and
    // the browser reported a manifest syntax error at line 1.
    if (path === '/manifest.webmanifest') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: BASE_HEADERS });
      const res = await env.ASSETS.fetch(req);
      return withHeaders(res, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
    }
    // 3.10.2: office boot-error telemetry. Kind + error name only, both
    // whitelist-validated; no message, no user data, no DO touch. Logged
    // structured and kept in KV (7d) so /api/health shows the last one.
    // Before quota/secrets gates so a broken boot is never blind.
    if (path === '/api/client-error') {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const raw = await readTextCapped(req, 512);
      if (!raw.ok) return json({ error: 'body too large' }, 413);
      let parsed: { kind?: unknown; name?: unknown } = {};
      try { parsed = JSON.parse(raw.text) as typeof parsed; } catch { return json({ error: 'invalid_json' }, 400); }
      const kind = parsed.kind === 'chunk' || parsed.kind === 'webgl' || parsed.kind === 'other' ? parsed.kind : null;
      const name = typeof parsed.name === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(parsed.name) ? parsed.name : null;
      if (!kind || !name) return json({ error: 'validation_failed' }, 400);
      const at = Date.now();
      console.error(JSON.stringify({ event: 'client_boot_error', kind, name, at: new Date(at).toISOString() }));
      if (env.SNAPSHOT_KV) {
        await env.SNAPSHOT_KV.put('client-boot-error', JSON.stringify({ kind, name, at }), { expirationTtl: 604800 }).catch(() => undefined);
      }
      return new Response(null, { status: 204, headers: BASE_HEADERS });
    }
    // Quota circuit: answer API calls without touching the Durable Object.
    // 3.4.17: dashboard reads and the backup export serve the last-good
    // snapshot (stale-labeled) instead, so existing data never disappears.
    if (path.startsWith('/api/') && path !== '/api/health' && Date.now() < quotaUntil) {
      if (req.method === 'GET' && (path === '/api/dashboard' || path === '/api/dashboard/backup')) {
        const snap = await snapshotResponse(req, env, path === '/api/dashboard/backup');
        if (snap) return snap;
      }
      return quotaResponse();
    }

    // Fail closed if secrets are missing.
    if (!env.SITE_PASSWORD || !env.SESSION_SECRET) {
      return new Response('Office not configured yet (missing secrets).', { status: 503, headers: BASE_HEADERS });
    }

    // 3.4.15: public storage health probe (counts + error strings only, no
    // record data or secrets) so an outage is diagnosable without log access.
    if (path === '/api/health') {
      if (req.method !== 'GET') return json({ error: 'method not allowed, use GET' }, 405);
      try { const h=await office(env).health() as Record<string,unknown>;
        const activation=activationOf(env,
          (h.crmCounts && typeof h.crmCounts==='object' ? h.crmCounts : {}) as Record<string,number>,
          (h.signalCounts && typeof h.signalCounts==='object' ? h.signalCounts : emptySignalCounts) as typeof emptySignalCounts,
          typeof h.runnerLastHeartbeatAt==='number' ? h.runnerLastHeartbeatAt : null);
        let lastClientBootError: unknown = null;
        if (env.SNAPSHOT_KV) {
          try { const v = await env.SNAPSHOT_KV.get('client-boot-error'); if (v) lastClientBootError = JSON.parse(v); } catch { lastClientBootError = null; }
        }
        return withHeaders(json({...h,kvConfigured:!!env.SNAPSHOT_KV,lastClientBootError,botTokensConfigured:parseBotTokens(env.BOT_TOKENS).length,botTokensTotal:ACTIVE_TEAM.length,requireBotTokens:env.REQUIRE_BOT_TOKENS==='1',activation}), { 'Cache-Control': 'no-store' }); }
      catch (err) { return withHeaders(json({ ok: false, error: err instanceof Error ? `${err.name}: ${err.message}` : String(err) }, 500), { 'Cache-Control': 'no-store' }); }
    }
    // Public: fonts used by the login page, and the bot push endpoints (bearer auth).
    // Applications intake (HMAC SHA-256 signed by portfolio Netlify Function).
    // Absent secret = 503 honest, accepts nothing unsigned. Never logs bodies or secrets.
    if (path === '/api/applications/intake') {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      if (!env.APPLICATIONS_INTAKE_SECRET) {
        return json({ configured: false, error: 'applications_intake_not_configured' }, 503);
      }
      const raw = await readTextCapped(req, 32 * 1024);
      if (!raw.ok) return json({ error: 'body too large' }, 413);
      const valid = await verifyApplicationSignature(raw.text, req.headers.get('x-apply-signature'), env.APPLICATIONS_INTAKE_SECRET, Date.now());
      if (!valid) return json({ error: 'invalid_signature' }, 401);
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw.text);
      } catch {
        return json({ error: 'invalid_json' }, 400);
      }
      const checked = validateApplicationIntake(parsed);
      if (!checked.ok) return json({ error: 'validation_failed', detail: checked.error }, 400);
      const r = await office(env).intakeApplication(checked.value, Date.now());
      return json({
        ok: true,
        id: r.record.id,
        status: r.record.status,
        duplicate: r.duplicate,
        duplicateOf: r.record.duplicateOf,
      }, r.duplicate ? 200 : 201);
    }
    // 3.9.1: Stripe webhook. Raw body HMAC verification only; with no
    // signing secret configured it answers 503 and accepts nothing.
    // The body and signature are never logged.
    if (path === '/api/stripe/webhook') {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      if (!env.STRIPE_WEBHOOK_SECRET) return json({ configured: false, error: 'stripe webhook is not configured' }, 503);
      const raw = await readTextCapped(req, 256 * 1024);
      if (!raw.ok) return json({ error: 'body too large' }, 413);
      const valid = await verifyStripeSignature(raw.text, req.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET, Date.now());
      if (!valid) return json({ error: 'invalid signature' }, 400);
      const ev = parseStripeEvent(raw.text);
      if (!ev) return json({ error: 'unrecognized event shape' }, 400);
      const r = await office(env).stripeWebhook(ev, Date.now());
      return json({ received: true, duplicate: r.duplicate, matched: r.matched, companyId: r.companyId });
    }
    // 3.9.1: public client portal read. The credential in the path opens
    // exactly one company summary or one generic 404. Never logged.
    if (path.startsWith('/api/portal/')) {
      if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
      let credential = '';
      try { credential = decodeURIComponent(path.slice('/api/portal/'.length)); } catch { credential = ''; }
      const summary = credential && !credential.includes('/') ? await office(env).portalRead(credential, Date.now()) : null;
      if (!summary) return withHeaders(json({ error: 'not found' }, 404), { 'Referrer-Policy': 'no-referrer' });
      return withHeaders(json({ ok: true, portal: summary }), { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
    }
    // 3.9.1: Signal Room for Iggy/Killua via the shared runner credential.
    // Without an Authorization header it falls through to Marco's session.
    if (path.startsWith('/api/signal/') && req.headers.get('authorization')) {
      if ((await bearerOf(req, env))?.kind !== 'shared') return json({ error: 'unauthorized' }, 401);
      return handleSignal(req, env, url, 'bearer');
    }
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
    // 3.2: public sample ops tour. Fictional data baked into the demo build;
    // it never calls the API and carries no auth data. Same CSP/noindex as /demo.
    if (path === '/demo-ops' || path === '/demo-ops/' || path === '/demo-ops.html') {
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: BASE_HEADERS });
      const assetUrl = new URL('/demo/demo-ops.html', url.origin);
      const res = await env.ASSETS.fetch(new Request(assetUrl, { method: req.method }));
      return withHeaders(res, { 'Content-Security-Policy': APP_CSP, 'Cache-Control': 'no-store' });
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
    if (path === '/api/lane-feed') return handleLaneFeed(req, env);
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

    if (path === '/api/automation/alerts' || path === '/api/automation/alerts/ack') {
      if ((await bearerOf(req, env))?.kind !== 'shared') return json({ error: 'unauthorized' }, 401);
      if (path.endsWith('/ack')) {
        if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
        const body = await readJson(req); if (body instanceof Response) return body;
        if (typeof body.id !== 'string' || body.id.length > 120) return json({ error: 'id required' }, 400);
        return json({ ok: true, automation: await office(env).ackAutomation(body.id, Date.now()) });
      }
      if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
      const automation = await office(env).automationAlerts();
      return withHeaders(json({ automation, alerts: automation.alerts.filter((a) => !a.ackedAt) }), { 'Cache-Control': 'private, no-store', Vary: 'Authorization' });
    }
    if (path === '/api/research/queue' || /^\/api\/research\/\d+\/(claim|complete|fail)$/.test(path)) {
      if ((await bearerOf(req, env))?.kind !== 'shared') return json({ error: 'unauthorized' }, 401);
      if (path === '/api/research/queue') {
        if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
        const r = await office(env).researchQueue(cardRules);
        if (!r.ok) return limited(r);
        return withHeaders(json({ jobs: r.jobs }), { 'Cache-Control': 'private, no-store', Vary: 'Authorization' });
      }
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const m = path.match(/^\/api\/research\/(\d+)\/(claim|complete|fail)$/)!;
      const id = Number(m[1]), now2 = Date.now();
      if (m[2] === 'claim') { const r = await office(env).researchClaim(cardRules, id, now2); if (!r.ok) return limited(r); if ('missing' in r) return json({ error: 'job is not pending' }, 409); return json({ ok: true, job: r.job }); }
      const body = await readJson(req); if (body instanceof Response) return body;
      if (m[2] === 'fail') { const f = parseResearchFail(body); if (!f.ok) return json({ error: f.error }, 400); const r = await office(env).researchFail(cardRules, id, f.value.error, now2); if (!r.ok) return limited(r); if ('missing' in r) return json({ error: 'job is not researching' }, 409); return json({ ok: true, job: r.job }); }
      const c = parseResearchComplete(body, 'Research brief'); if (!c.ok) return json({ error: c.error }, 400);
      const r = await office(env).researchComplete(cardRules, id, c.value, now2); if (!r.ok) return limited(r); if ('missing' in r) return json({ error: 'job is not researching' }, 409); return json({ ok: true, job: r.job });
    }
    // 3.1 preview: agent job routes, shared STATUS_TOKEN only (like research). Agents
    // read jobs, claim/complete/block tasks, and submit deliverables as Drafts for
    // Marco to approve. No agent route approves, sends, invoices or hands off.
    if (path === '/api/agent/heartbeat') {
      if ((await bearerOf(req, env))?.kind !== 'shared') return json({ error: 'unauthorized' }, 401);
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const body = await readJson(req); if (body instanceof Response) return body;
      const beat = parseHeartbeat(body); if (!beat.ok) return json({ error: beat.error }, 400);
      const r = await office(env).runnerHeartbeat(cardRules, beat.value, Date.now());
      if (!r.ok) return limited(r);
      return json({ ok: true, runner: r.runner });
    }
    if (path === '/api/agent/jobs' || /^\/api\/agent\/job\/\d+\/(task\/\d+\/(claim|complete|block)|deliverable)$/.test(path)) {
      if ((await bearerOf(req, env))?.kind !== 'shared') return json({ error: 'unauthorized' }, 401);
      if (path === '/api/agent/jobs') {
        if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
        const r = await office(env).agentJobs(cardRules, Date.now());
        if (!r.ok) return limited(r);
        return withHeaders(json({ jobs: r.jobs }), { 'Cache-Control': 'private, no-store', Vary: 'Authorization' });
      }
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const now2 = Date.now();
      const dm = path.match(/^\/api\/agent\/job\/(\d+)\/deliverable$/);
      if (dm) {
        const body = await readJson(req, 32768); if (body instanceof Response) return body;
        const p = parseDeliverableInput(body); if (!p.ok) return json({ error: p.error }, 400);
        const r = await office(env).agentJobDeliverable(cardRules, Number(dm[1]), p.value, now2);
        if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, deliverable: r.deliverable, job: r.job });
      }
      const tm = path.match(/^\/api\/agent\/job\/(\d+)\/task\/(\d+)\/(claim|complete|block)$/)!;
      let note: string | null = null;
      const raw = await readTextCapped(req, 4096);
      if (!raw.ok) return json({ error: 'body must be under 4096 bytes' }, 413);
      if (raw.text.trim()) {
        let body: unknown;
        try { body = JSON.parse(raw.text); } catch { return json({ error: 'body must be a JSON object' }, 400); }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'body must be a JSON object' }, 400);
        const b = body as Record<string, unknown>;
        for (const k of Object.keys(b)) if (k !== 'note') return json({ error: `unknown field: ${k}` }, 400);
        if (b.note !== undefined && b.note !== null) {
          if (typeof b.note !== 'string' || b.note.length > 1000) return json({ error: 'note must be text of at most 1000 characters' }, 400);
          note = b.note.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, ' ').trim() || null;
        }
      }
      const r = await office(env).agentJobTask(cardRules, Number(tm[1]), Number(tm[2]), tm[3] as 'claim' | 'complete' | 'block', note, now2);
      if (!r.ok) return limited(r);
      if ('missing' in r) return json({ error: 'no such job or task' }, 404);
      if ('error' in r) return json({ error: r.error }, 409);
      return json({ ok: true, task: r.task, job: r.job });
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
    const sessionCookie = readCookie(req, SESSION_COOKIE);
    // 3.4.13: no cookie = definitely signed out; redirect without touching the DO,
    // so a busy/resetting DO cannot 1101 the homepage/dashboard sign-in path.
    const version = sessionCookie ? await sessionVersion(env, path.startsWith('/assets/')) : 1;
    const authed = sessionCookie ? await verifySession(env.SESSION_SECRET, sessionCookie, now, version) : false;
    if (!authed) {
      if (path.startsWith('/api/')) return json({ error: 'unauthorized' }, 401);
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Unauthorized', { status: 401 });
      const target = DASH_PATHS.has(path) || path.startsWith('/dashboard/') ? '/dashboard' : INV_PATHS.has(path) ? '/invoicing' : path;
      const next = target === '/' && !url.search ? '' : `?next=${encodeURIComponent(target + (DASH_PATHS.has(path) || INV_PATHS.has(path) ? '' : url.search))}`;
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
    const dashApi = path === '/api/dashboard' || path.startsWith('/api/dashboard/') || path.startsWith('/api/crm/') || path.startsWith('/api/signal/') || path === '/api/portal-access' || path.startsWith('/api/portal-access/') || path === '/api/applications' || path.startsWith('/api/applications/');
    const invApi = path === '/api/invoicing' || path.startsWith('/api/invoicing/');
    if (DASH_PATHS.has(path) || dashApi || INV_PATHS.has(path) || invApi) {
      const unlocked = await verifySession(env.SESSION_SECRET, readCookie(req, DASH_COOKIE), now, version, 'dash');
      if (!unlocked) {
        if (dashApi || invApi) return json({ error: 'step_up', detail: 'unlock the dashboard first' }, 401);
        return withHeaders(new Response(null, { status: 302, headers: { Location: '/dashboard/unlock' } }), { 'Cache-Control': 'no-store' });
      }
    }

    if (path === '/api/waiting' && req.method === 'GET') {
      return waitingResponse(env);
    }
    if (path === '/api/state' && req.method === 'GET') {
      return json(await office(env).snapshot(Date.now()));
    }
    if (path === '/api/dashboard/revision' && req.method === 'GET') {
      return withHeaders(json(await office(env).dashboardRevision(Date.now())), { 'Cache-Control': 'private, no-store' });
    }
    if (path === '/api/dashboard' && req.method === 'GET') {
      const dash = await office(env).dashboard(Date.now());
      // 3.2: token readiness counts only, never values. Marco sees what is set up.
      if (dash.ops) dash.ops.botTokens = {
        sharedTokenSet: !!env.STATUS_TOKEN,
        perBotConfigured: parseBotTokens(env.BOT_TOKENS).length,
        perBotTotal: ACTIVE_TEAM.length,
        requireBotTokens: env.REQUIRE_BOT_TOKENS === '1',
      };
      const cache = defaultSnapshotCache();
      const saves: Promise<unknown>[] = [];
      if (cache) saves.push(saveSnapshot(cache, dash as unknown as Record<string, unknown>, Date.now()).catch(() => {}));
      if (env.SNAPSHOT_KV) saves.push(saveSnapshotKv(env.SNAPSHOT_KV, dash as unknown as Record<string, unknown>, Date.now()).then(() => office(env).markBackup(Date.now(), 'kv')).catch(() => {}));
      if (saves.length) { const save = Promise.all(saves); if (ctx) ctx.waitUntil(save); else await save; }
      return withHeaders(json(dash), { 'Cache-Control': 'private, no-store' });
    }
    // 3.9.1 activation session routes (site + dash step-up, same-origin JSON writes).
    if (path === '/api/crm/state' && req.method === 'GET') {
      return withHeaders(json(await office(env).crmState()), { 'Cache-Control': 'private, no-store' });
    }
    if (path === '/api/crm/health' && req.method === 'GET') {
      const h = await office(env).crmHealthInfo();
      return withHeaders(json({ ok: true, ...h, activation: activationOf(env, h.counts, h.signal, h.runnerLastHeartbeatAt) }), { 'Cache-Control': 'private, no-store' });
    }
    if (path === '/api/crm/backfill') {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      if (!sameOrigin(req, url, true)) return json({ error: 'that request came from somewhere else' }, 403);
      const r = await office(env).crmBackfill(now);
      return json({ ok: true, ...r });
    }
    if (path.startsWith('/api/signal/')) return handleSignal(req, env, url, 'session');
    // Applications queue (protected by site session + dashboard step-up above).
    if (path === '/api/applications' && req.method === 'GET') {
      const r = await office(env).listApplications();
      return withHeaders(json({ ok: true, ...r, intakeConfigured: !!env.APPLICATIONS_INTAKE_SECRET }), { 'Cache-Control': 'private, no-store' });
    }
    const appPatchMatch = path.match(/^\/api\/applications\/([A-Za-z0-9_-]{4,64})$/);
    if (appPatchMatch && (req.method === 'PATCH' || req.method === 'POST')) {
      const body = await pageJson(req, url, 8 * 1024); if (body instanceof Response) return body;
      let status: ApplicationStatus | undefined;
      if (body.status !== undefined) {
        if (!isApplicationStatus(body.status)) return json({ error: 'invalid status' }, 400);
        status = body.status;
      }
      let notes: string | undefined;
      if (body.notes !== undefined) {
        if (typeof body.notes !== 'string') return json({ error: 'notes must be a string' }, 400);
        notes = body.notes;
      }
      const updated = await office(env).updateApplication(appPatchMatch[1], { status, notes }, Date.now());
      if (!updated) return json({ error: 'not found' }, 404);
      return withHeaders(json({ ok: true, application: updated }), { 'Cache-Control': 'private, no-store' });
    }
    if (path === '/api/portal-access' && req.method === 'GET') {
      return withHeaders(json(await office(env).portalList(now)), { 'Cache-Control': 'private, no-store' });
    }
    if (path === '/api/portal-access' && req.method === 'POST') {
      const body = await pageJson(req, url); if (body instanceof Response) return body;
      if (typeof body.companyId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(body.companyId)) return json({ error: 'companyId is required' }, 400);
      const days = body.days === undefined ? 30 : body.days;
      if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 90) return json({ error: 'days must be 1-90' }, 400);
      const issued = await office(env).portalIssue(body.companyId, days, now);
      if (!issued) return json({ error: 'no such company (run CRM backfill first)' }, 404);
      // Returned once, to this authenticated session only; hash stored.
      return withHeaders(json({ ok: true, ...issued, portalPath: '/api/portal/' + issued.token }), { 'Cache-Control': 'private, no-store' });
    }
    const portalRevoke = path.match(/^\/api\/portal-access\/([A-Za-z0-9_-]{1,80})\/revoke$/);
    if (portalRevoke) {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      if (!sameOrigin(req, url, true)) return json({ error: 'that request came from somewhere else' }, 403);
      const r = await office(env).portalRevoke(portalRevoke[1], now);
      return json({ ok: true, ...r }, r.revoked ? 200 : 404);
    }
    // 3.4.17: one-click JSON backup of the last-good snapshot (live copy is
    // refreshed on every dashboard load; during quota this serves the cache).
    if (path === '/api/dashboard/backup' && req.method === 'GET') {
      const snap = await snapshotResponse(req, env, true);
      if (snap) return snap;
      return json({ error: 'no_snapshot', detail: 'No saved snapshot yet. Open the dashboard once while live data works, then export again.' }, 404);
    }
    if (path === '/api/dashboard/backup/validate') {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const body = await readJson(req, 2 * 1024 * 1024); if (body instanceof Response) return body;
      return json(validateBackup(body, Date.now()));
    }
    if (path === '/api/dashboard/sync-today') {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const body = await pageJson(req, url); if (body instanceof Response) return body;
      const r = await office(env).syncToday(cardRules, now);
      if (!r.ok) return limited(r);
      return json({ ok: true, syncedAt: r.syncedAt, counts: r.counts, externalAt: r.externalAt });
    }
    // 3.2: Marco's ops writes. Step-up checked above (dashApi); same-origin JSON.
    if (path === '/api/dashboard/ops' || path === '/api/dashboard/message-send') {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const body = await pageJson(req, url, path === '/api/dashboard/message-send' ? 16 * 1024 : MAX_BODY); if (body instanceof Response) return body;
      if (path === '/api/dashboard/ops') {
        const parsed = parseOpsInput(body); if (!parsed.ok) return json({ error: parsed.error }, 400);
        const r = await office(env).opsAction(cardRules, parsed.value, now);
        if (!r.ok) return limited(r);
        return json({ ok: true, ops: r.ops });
      }
      const parsed = parseSendInput(body, now); if (!parsed.ok) return json({ error: parsed.error }, 400);
      const r = await office(env).messageSend(cardRules, parsed.value, now);
      if (!r.ok) return limited(r);
      return json({ ok: true, send: r.send });
    }

    // 3.4.11: activity/content log. Step-up checked above; same-origin JSON.
    if (path === '/api/dashboard/activity' || /^\/api\/dashboard\/activity\/\d+(\/delete)?$/.test(path)) {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const body = await pageJson(req, url, 32 * 1024); if (body instanceof Response) return body;
      const m = path.match(/^\/api\/dashboard\/activity\/(\d+)(\/delete)?$/);
      if (m && m[2]) {
        const r = await office(env).activityDelete(cardRules, Number(m[1]), now);
        if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such activity entry' }, 404);
        return json({ ok: true, entry: r.entry });
      }
      const parsed = parseActivityInput(body); if (!parsed.ok) return json({ error: parsed.error }, 400);
      if (m) {
        const r = await office(env).activityUpdate(cardRules, Number(m[1]), parsed.value, now);
        if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such activity entry' }, 404);
        return json({ ok: true, entry: r.entry });
      }
      const r = await office(env).activityCreate(cardRules, parsed.value, now);
      if (!r.ok) return limited(r);
      return json({ ok: true, entry: r.entry });
    }

    if (path === '/api/dashboard/note') {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const body = await pageJson(req, url, NOTE_BODY_MAX_BYTES); if (body instanceof Response) return body;
      const p = parseNoteInput(body); if (!p.ok) return json({ error: p.error }, 400);
      const r = await office(env).saveNote(cardRules, p.value, now);
      if (!r.ok) return limited(r);
      return json({ ok: true, note: r.note });
    }

    if (path === '/api/dashboard/proposal' || /^\/api\/dashboard\/proposal\/\d+(\/(status|download))?$/.test(path)) {
      const m = path.match(/^\/api\/dashboard\/proposal\/(\d+)(\/(status|download))?$/);
      if (m && m[3] === 'download') {
        if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
        const d = await office(env).proposalDownload(Number(m[1]));
        if (!d) return json({ error: 'no such proposal draft' }, 404);
        return withHeaders(new Response(d.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `attachment; filename="serrano-signal-proposal-${d.draft.id}.html"` } }), { 'Cache-Control': 'private, no-store' });
      }
      if (m && !m[3] && req.method === 'DELETE') {
        if (!sameOrigin(req, url, true)) return json({ error: 'that request came from somewhere else' }, 403);
        const r = await office(env).proposalDelete(cardRules, Number(m[1]), now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such proposal draft' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, deleted: true });
      }
      const body = await pageJson(req, url); if (body instanceof Response) return body;
      if (path === '/api/dashboard/proposal' && req.method === 'POST') {
        const p = parseProposalInput(body, now); if (!p.ok) return json({ error: p.error }, 400);
        const r = await office(env).proposalCreate(cardRules, p.value, now); if (!r.ok) return limited(r);
        if ('conflict' in r) return json({ error: 'that clientId was already used for a different proposal' }, 409);
        return json({ ok: true, draft: r.draft, ...(r.duplicate ? { duplicate: true } : {}) });
      }
      if (m && m[3] === 'status' && req.method === 'POST') {
        if (typeof body.status !== 'string' || !(PROPOSAL_STATUSES as readonly string[]).includes(body.status)) return json({ error: 'status must be draft, changes-requested, approved or sent' }, 400);
        const r = await office(env).proposalStatus(cardRules, Number(m[1]), body.status as ProposalStatus, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such proposal draft' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, draft: r.draft });
      }
      return withHeaders(json({ error: 'method not allowed' }, 405), { Allow: 'POST, DELETE, GET' });
    }
    // 3.1 preview: Marco's agreement routes. Step-up checked above (dashApi);
    // same-origin JSON like proposals. Create is idempotent per proposal and
    // needs an approved/sent proposal (409 otherwise); accepted is Marco
    // recording a real acceptance with date + method, never a forged signature.
    if (path === '/api/dashboard/agreement' || /^\/api\/dashboard\/agreement\/\d+\/status$/.test(path)) {
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST' });
      const body = await pageJson(req, url); if (body instanceof Response) return body;
      if (path === '/api/dashboard/agreement') {
        const p = parseAgreementInput(body); if (!p.ok) return json({ error: p.error }, 400);
        const r = await office(env).agreementCreate(cardRules, p.value.proposalId, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such proposal draft' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, agreement: r.agreement, ...(r.duplicate ? { duplicate: true } : {}) });
      }
      const m = path.match(/^\/api\/dashboard\/agreement\/(\d+)\/status$/)!;
      const p = parseAgreementStatusInput(body); if (!p.ok) return json({ error: p.error }, 400);
      const r = await office(env).agreementStatus(cardRules, Number(m[1]), p.value, now); if (!r.ok) return limited(r);
      if ('missing' in r) return json({ error: 'no such agreement' }, 404);
      if ('error' in r) return json({ error: r.error }, 409);
      return json({ ok: true, agreement: r.agreement });
    }
    // 3.1 preview: Marco's job routes. Step-up checked above (dashApi); same-origin
    // JSON like proposals. Handoff create refuses with 409 { missing } unless Marco
    // overrides; invoices land as drafts, nothing is ever auto-sent.
    if (path === '/api/dashboard/job' || /^\/api\/dashboard\/(job\/\d+(\/(status|phase|ga4|link-prospect|task(\/\d+)?|deliverable(\/\d+\/status)?|invoice|handoff))?|handoff\/\d+\/(status|download))$/.test(path)) {
      const dl = path.match(/^\/api\/dashboard\/handoff\/(\d+)\/download$/);
      if (dl) {
        if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
        const d = await office(env).handoffDownload(Number(dl[1]));
        if (!d) return json({ error: 'no such handoff' }, 404);
        return withHeaders(new Response(d.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-disposition': `attachment; filename="serrano-signal-handoff-${d.handoff.id}.html"` } }), { 'Cache-Control': 'private, no-store' });
      }
      const jdel = path.match(/^\/api\/dashboard\/job\/(\d+)$/);
      if (jdel && req.method === 'DELETE') {
        if (!sameOrigin(req, url, true)) return json({ error: 'that request came from somewhere else' }, 403);
        const r = await office(env).jobDelete(cardRules, Number(jdel[1]), now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job' }, 404);
        return json({ ok: true, deleted: true, client: r.client, counts: r.counts });
      }
      if (req.method !== 'POST') return withHeaders(json({ error: 'method not allowed, use POST' }, 405), { Allow: 'POST, DELETE, GET' });
      const body = await pageJson(req, url, 32768); if (body instanceof Response) return body;
      const stub = office(env);
      if (path === '/api/dashboard/job') {
        const p = parseJobInput(body, now); if (!p.ok) return json({ error: p.error }, 400);
        const r = await stub.jobCreate(cardRules, p.value, now); if (!r.ok) return limited(r);
        if ('missingProspect' in r && r.missingProspect) return json({ error: r.error }, 404);
        if ('error' in r) return json({ error: r.error, ...('agreementRequired' in r && r.agreementRequired ? { agreementRequired: true } : {}) }, 409);
        return json({ ok: true, job: r.job });
      }
      const hs = path.match(/^\/api\/dashboard\/handoff\/(\d+)\/status$/);
      if (hs) {
        if (typeof body.status !== 'string' || !(HANDOFF_STATUSES as readonly string[]).includes(body.status)) return json({ error: `status must be one of ${HANDOFF_STATUSES.join(', ')}` }, 400);
        const r = await stub.handoffStatus(cardRules, Number(hs[1]), body.status as HandoffStatus, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such handoff' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, handoff: r.handoff, job: r.job });
      }
      const m = path.match(/^\/api\/dashboard\/job\/(\d+)(?:\/(status|phase|ga4|link-prospect|task(?:\/(\d+))?|deliverable(?:\/(\d+)\/status)?|invoice|handoff))?$/)!;
      const jobId = Number(m[1]), action = m[2] ?? '';
      if (action === 'link-prospect') {
        const p = parseJobProspectLink(body); if (!p.ok) return json({ error: p.error }, 400);
        const r = await stub.jobLinkProspect(cardRules, jobId, p.value.prospectKey, now); if (!r.ok) return limited(r);
        if ('missing' in r || ('missingProspect' in r && r.missingProspect)) return json({ error: 'error' in r ? r.error : 'no such job' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, job: r.job, ...(r.alreadyLinked ? { alreadyLinked: true } : {}) });
      }
      if (action === 'status') {
        if (typeof body.status !== 'string' || !(JOB_STATUSES as readonly string[]).includes(body.status)) return json({ error: `status must be one of ${JOB_STATUSES.join(', ')}` }, 400);
        if (body.autoCompleteTasks !== undefined && typeof body.autoCompleteTasks !== 'boolean') return json({ error: 'autoCompleteTasks must be true or false' }, 400);
        const r = await stub.jobStatus(cardRules, jobId, body.status as JobStatus, now, { autoCompleteTasks: body.autoCompleteTasks === true }); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job' }, 404);
        if ('error' in r) return json({ error: r.error, ...('openTasks' in r && r.openTasks ? { openTasks: r.openTasks } : {}) }, 409);
        return json({ ok: true, job: r.job, ...(r.autoCompletedTasks ? { autoCompletedTasks: r.autoCompletedTasks } : {}) });
      }
      if (action === 'phase') {
        if (typeof body.phase !== 'string' || !body.phase) return json({ error: 'phase is required' }, 400);
        const r = await stub.jobPhase(cardRules, jobId, body.phase, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, job: r.job });
      }
      if (action === 'ga4') {
        const p = parseGa4Input(body); if (!p.ok) return json({ error: p.error }, 400);
        const r = await stub.jobGa4(cardRules, jobId, p.value, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, job: r.job });
      }
      if (action === 'task') {
        const p = parseTaskInput(body); if (!p.ok) return json({ error: p.error }, 400);
        const r = await stub.jobTaskCreate(cardRules, jobId, p.value, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, task: r.task, job: r.job });
      }
      if (action.startsWith('task/')) {
        const r = await stub.jobTaskUpdate(cardRules, jobId, Number(m[3]), body, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job or task' }, 404);
        if ('error' in r) return json({ error: r.error }, 400);
        return json({ ok: true, task: r.task, job: r.job });
      }
      if (action === 'deliverable') {
        const p = parseDeliverableInput(body); if (!p.ok) return json({ error: p.error }, 400);
        const r = await stub.jobDeliverableCreate(cardRules, jobId, p.value, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, deliverable: r.deliverable, job: r.job });
      }
      if (action.startsWith('deliverable/')) {
        if (typeof body.status !== 'string' || !(DELIVERABLE_STATUSES as readonly string[]).includes(body.status)) return json({ error: `status must be one of ${DELIVERABLE_STATUSES.join(', ')}` }, 400);
        const r = await stub.jobDeliverableStatus(cardRules, jobId, Number(m[4]), body.status as DeliverableStatus, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job or deliverable' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, deliverable: r.deliverable, job: r.job });
      }
      if (action === 'invoice') {
        if (body.kind !== 'deposit' && body.kind !== 'final') return json({ error: 'kind must be deposit or final' }, 400);
        if (body.asyncNote !== undefined && body.asyncNote !== null && typeof body.asyncNote !== 'string') {
          return json({ error: 'asyncNote must be text' }, 400);
        }
        const asyncNote = body.asyncNote !== undefined
          ? (body.asyncNote === null ? null : cleanIntl({ asyncNote: body.asyncNote }).asyncNote)
          : undefined;
        const r = await stub.jobInvoiceCreate(cardRules, jobId, body.kind as InvoiceKind, now, body.reissue === true, asyncNote); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job' }, 404);
        if ('error' in r) return json({ error: r.error, ...('voidExists' in r && r.voidExists ? { voidExists: true } : {}) }, 409);
        return json({ ok: true, invoice: r.invoice, job: r.job, ...(r.duplicate ? { duplicate: true } : {}) });
      }
      if (action === 'handoff') {
        const p = parseHandoffInput(body); if (!p.ok) return json({ error: p.error }, 400);
        const r = await stub.jobHandoffCreate(cardRules, jobId, p.value, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such job' }, 404);
        if ('missingDeliverables' in r) return json({ error: r.missingDeliverables.length ? 'missing deliverables' : 'open tasks remaining', missing: r.missingDeliverables, ...(r.openTasks?.length ? { openTasks: r.openTasks } : {}) }, 409);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, handoff: r.handoff, job: r.job });
      }
      return withHeaders(json({ error: 'method not allowed' }, 405), { Allow: 'POST, GET' });
    }
    if (path === '/api/invoicing' || path === '/api/invoicing/export.csv' || /^\/api\/invoicing\/\d+(\/(status|job|link-job|delete))?$/.test(path)) {
      if (path === '/api/invoicing/export.csv') {
        if (req.method !== 'GET') return withHeaders(json({ error: 'method not allowed, use GET' }, 405), { Allow: 'GET' });
        return withHeaders(new Response(await office(env).invoiceExport(now), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="invoices.csv"' } }), { 'Cache-Control': 'private, no-store' });
      }
      if (path === '/api/invoicing' && req.method === 'GET') return withHeaders(json(await office(env).invoicing(now)), { 'Cache-Control': 'private, no-store' });
      const body = await pageJson(req, url, 16 * 1024); if (body instanceof Response) return body;
      if (path === '/api/invoicing' && req.method === 'POST') {
        const p = parseInvoiceInput(body, now); if (!p.ok) return json({ error: p.error }, 400);
        const r = await office(env).invoiceCreate(cardRules, p.value, now); if (!r.ok) return limited(r);
        if ('conflict' in r) return json({ error: 'that clientId was already used for a different invoice' }, 409);
        return json({ ok: true, invoice: r.invoice, ...(r.duplicate ? { duplicate: true } : {}) });
      }
      const m = path.match(/^\/api\/invoicing\/(\d+)(\/(status|job|link-job|delete))?$/);
      if (m && m[3] === 'job' && req.method === 'POST') {
        const p = parseJobInput(body, now); if (!p.ok) return json({ error: p.error }, 400);
        const r = await office(env).invoiceJobCreate(cardRules, Number(m[1]), p.value, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such invoice' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, job: r.job, invoice: r.invoice });
      }
      if (m && m[3] === 'link-job' && req.method === 'POST') {
        if (typeof body.jobId !== 'number' || !Number.isInteger(body.jobId)) return json({ error: 'jobId must be a whole number' }, 400);
        const r = await office(env).invoiceJobLink(cardRules, Number(m[1]), body.jobId, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such invoice' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, invoice: r.invoice });
      }
      if (m && !m[2] && req.method === 'PUT') {
        const p = parseInvoiceEditInput(body, now); if (!p.ok) return json({ error: p.error }, 400);
        const r = await office(env).invoiceUpdate(cardRules, Number(m[1]), p.value, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such invoice' }, 404);
        if ('locked' in r) return json({ error: `a real ${r.locked} invoice cannot be edited` }, 409);
        return json({ ok: true, invoice: r.invoice });
      }
      if (m && m[3] === 'delete' && req.method === 'POST') {
        const p = parseInvoiceDeleteInput(body); if (!p.ok) return json({ error: p.error }, 400);
        const r = await office(env).invoiceDelete(cardRules, Number(m[1]), p.value.confirmNumber, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such invoice' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, deleted: true, alreadyDeleted: r.alreadyDeleted === true, invoice: r.invoice });
      }
      if (m && m[3] === 'status' && req.method === 'POST') {
        const p = parseStatusInput(body, now); if (!p.ok) return json({ error: p.error }, 400);
        const r = await office(env).invoiceStatus(cardRules, Number(m[1]), p.value, now); if (!r.ok) return limited(r);
        if ('missing' in r) return json({ error: 'no such invoice' }, 404);
        if ('error' in r) return json({ error: r.error }, 409);
        return json({ ok: true, invoice: r.invoice });
      }
      return withHeaders(json({ error: 'method not allowed' }, 405), { Allow: 'GET, POST, PUT' });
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
      if ('error' in r && r.error) return json({ error: r.error }, 409);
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
      if (r.duplicateName) return json({ error: `a prospect named ${r.duplicateName} already exists`, duplicateName: r.duplicateName }, 409);
      return json({ ok: true, op: r.op, ...(r.duplicate ? { duplicate: true } : {}) });
    }
    if (path.startsWith('/api/')) return json({ error: 'not found' }, 404);

    const res = await env.ASSETS.fetch(req);
    const isHashed = path.startsWith('/assets/');
    return withHeaders(res, {
      'Content-Security-Policy': APP_CSP,
      'Cache-Control': isHashed ? 'private, max-age=31536000, immutable' : 'no-store',
    });
}
