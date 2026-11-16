import { BOT_IDS, ACTIVE_BOT_IDS, BOT_STATES, LEAD_IDS, LINE_MAX, ROSTER, type BotState } from '../src/team';
import { parseWith, formatWith, withStateError } from '../src/with';
import { statusRules, usageRules, dashboardRules, type RateResult } from './rate-limit';
import { parseSnapshot, DASHBOARD_MAX_BYTES } from '../src/dashboard-model';
import { SESSION_COOKIE, SESSION_TTL_S, randomNonce, readCookie, safeEqual, signSession, verifySession } from './crypto';
import type { Env } from './env';
import { loginPage } from './login-page';
import { safeNext } from './safe-next';

export { OfficeState } from './office-state';

const MAX_BODY = 2048;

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
  "style-src 'self' 'unsafe-inline'",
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

async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > MAX_BODY) return null;
  const text = await req.text();
  if (text.length > MAX_BODY) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function bearerOk(req: Request, env: Env): Promise<boolean> {
  if (!env.STATUS_TOKEN) return false;
  const h = req.headers.get('authorization') ?? '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  if (!m) return false;
  return safeEqual(m[1].trim(), env.STATUS_TOKEN);
}

function cookieHeader(value: string, maxAge: number, secure: boolean): string {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function renderLogin(status: number, error?: string, next?: string): Response {
  const nonce = randomNonce();
  return withHeaders(new Response(loginPage({ nonce, error, next }), { status, headers: { 'content-type': 'text/html; charset=utf-8' } }), {
    'Cache-Control': 'no-store',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; font-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
  });
}

async function handleLogin(req: Request, env: Env, url: URL): Promise<Response> {
  if (req.method === 'GET') return renderLogin(200, undefined, safeNext(url.searchParams.get('next'), url.origin));
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const origin = req.headers.get('origin');
  if (origin && origin !== url.origin) return renderLogin(403, 'That request came from somewhere else.');
  const ip = req.headers.get('cf-connecting-ip') ?? 'local';
  const now = Date.now();
  const stub = office(env);
  if (!(await stub.loginAllowed(ip, now))) return renderLogin(429, 'Too many tries. Give it 15 minutes.');
  const form = await req.formData().catch(() => null);
  const pw = form?.get('password');
  const next = safeNext(form?.get('next'), url.origin);
  if (typeof pw !== 'string' || !(await safeEqual(pw, env.SITE_PASSWORD!))) {
    await stub.loginFailed(ip, now);
    return renderLogin(401, 'Wrong password.', next);
  }
  await stub.loginSucceeded(ip);
  const token = await signSession(env.SESSION_SECRET!, now);
  return withHeaders(new Response(null, { status: 303, headers: { Location: next, 'Set-Cookie': cookieHeader(token, SESSION_TTL_S, url.protocol === 'https:') } }), {
    'Cache-Control': 'no-store',
  });
}

function limited(r: RateResult): Response {
  const res = json({ error: `too many pushes, try again in ${r.ok ? 1 : r.retryAfterS}s` }, 429);
  res.headers.set('Retry-After', String(r.ok ? 1 : r.retryAfterS));
  return res;
}

async function handleStatusPush(req: Request, env: Env): Promise<Response> {
  if (!(await bearerOk(req, env))) return json({ error: 'unauthorized' }, 401);
  const body = await readJson(req);
  if (!body) return json({ error: 'body must be a JSON object under 2 KB' }, 400);
  const botId = body.botId;
  const state = body.state;
  // Phase 1: Marco is a person, not a bot. His status is never pushed, so nothing can fake it.
  if (typeof botId === 'string' && LEAD_IDS.has(botId)) return json({ error: 'marco is the human lead, not a bot. Only bots push a status.' }, 403);
  if (typeof botId !== 'string' || !BOT_IDS.has(botId)) return json({ error: 'unknown botId' }, 400);
  if (!ACTIVE_BOT_IDS.has(botId)) return json({ error: 'scenery bots cannot push operational status', code: 'SCENERY_BOT' }, 403);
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
  if (!body) return json({ error: 'body must be a JSON object under 2 KB' }, 400);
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
 * dashboard snapshot (up to 256 KB), validated and cleaned by src/dashboard-model.ts, and
 * it replaces the previous one. Nothing is merged, so a sync is always the full truth.
 */
async function handleDashboardPush(req: Request, env: Env): Promise<Response> {
  if (!(await bearerOk(req, env))) return json({ error: 'unauthorized' }, 401);
  if (!(req.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) return json({ error: 'content-type must be application/json' }, 415);
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > DASHBOARD_MAX_BYTES) return json({ error: `body must be under ${DASHBOARD_MAX_BYTES / 1024} KB` }, 413);
  const text = await req.text();
  if (new TextEncoder().encode(text).length > DASHBOARD_MAX_BYTES) return json({ error: `body must be under ${DASHBOARD_MAX_BYTES / 1024} KB` }, 413);
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return json({ error: 'body must be JSON' }, 400); }
  const snap = parseSnapshot(raw);
  if (!snap.ok) return json({ error: snap.error }, 400);
  const now = Date.now();
  const r = await office(env).pushDashboard(dashboardRules, snap.value, now);
  if (!r.ok) return limited(r);
  const v = snap.value;
  return json({ ok: true, receivedAt: now, counts: { scorecards: v.scorecards.length, prospects: v.prospects.length, communications: v.communications.length, projects: v.projects.length }, example: v.example });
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
    if (path === '/api/usage' && req.method === 'POST') return handleUsagePush(req, env);
    if (path === '/login') return handleLogin(req, env, url);
    if (path === '/logout') {
      return withHeaders(new Response(null, { status: 303, headers: { Location: '/login', 'Set-Cookie': cookieHeader('', 0, url.protocol === 'https:') } }));
    }

    // Everything else needs a valid session.
    const authed = await verifySession(env.SESSION_SECRET, readCookie(req, SESSION_COOKIE), Date.now());
    if (!authed) {
      if (path.startsWith('/api/')) return json({ error: 'unauthorized' }, 401);
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Unauthorized', { status: 401 });
      const next = path === '/' && !url.search ? '' : `?next=${encodeURIComponent(path + url.search)}`;
      return withHeaders(new Response(null, { status: 302, headers: { Location: `/login${next}` } }), { 'Cache-Control': 'no-store' });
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
