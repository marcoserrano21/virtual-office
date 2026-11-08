# Security

It's a personal dashboard, but it shows what my bots are doing, so it stays private.

## Secrets
Three secrets, all set with `wrangler secret put`, never in a file in this repo:

| Secret | What it does |
| --- | --- |
| `SITE_PASSWORD` | The one password for the site. |
| `SESSION_SECRET` | Signs the session cookie. Random, from `openssl rand`. |
| `STATUS_TOKEN` | Bearer token bots use to push status and usage. Random, from `openssl rand`. |

- Local dev uses throwaway values in `.dev.vars`, which is gitignored.
- On the box, `OFFICE_URL` and `OFFICE_STATUS_TOKEN` live in `~/.config/virtual-office/env` with chmod 600, outside the repo.
- The scripts send the token to curl on stdin so it never shows in `ps`.
- If a secret is missing, the Worker refuses to serve anything (503) instead of running open.

## Login
- Password compare is constant time.
- Login POSTs must come from the same origin.
- 10 failed tries from one IP in 15 minutes locks that IP out until the window passes.
- Session cookie is HMAC signed, HttpOnly, SameSite=Lax, Secure on https, and lasts 7 days.
- The login page runs only its own inline script, allowed by a per request nonce.

## Everything behind the login
- The Worker runs before static files, so the JS, CSS, and textures are not reachable without a session. Only the fonts the login page needs are public.
- API calls without a session get a 401. Pages redirect to `/login`.

## Bot endpoints
- Need the bearer token. Constant time compare.
- Only active bot ids from `src/team.ts` may push operational status. Known scenery ids return `403` with code `SCENERY_BOT`; unknown ids remain `400`. Marco remains `403`. 1.7.2 has 11 active bots and 16 scenery bots, and is live (Cloudflare version `b650e7aa`, redeployed from master Nov 8, 2026, 3:28 AM ET; first 1.7.2 deploy was `e20fc3f7` at 1:43 AM ET). A live scenery push was verified to return `403 SCENERY_BOT`.
- Body must be JSON under 2 KB. Lines are trimmed and capped at 60 characters.
- Lines are shown as text, never as HTML.
- Phase 1: a push for Marco's id gets a 403. He's the human lead and his status is never pushed, so nobody with the token can fake it.
- Phase 1: `with` is parsed to bot ids only, including `blockedOn:<botId>`, which only goes with state `blocked` and can't name the sender or Marco.

## Rate limits (Phase 1)
Kept in the office Durable Object (`rate` table, `worker/rate-limit.ts`), so they hold across every Worker instance. Fixed one-minute windows. The token is checked first, then the body is validated, then the limit is counted, so bad requests don't use up a bot's budget.

| Endpoint | Limit |
| --- | --- |
| `POST /api/status` | 30 a minute per bot |
| `POST /api/usage` | 10 a minute |

The per-bot limit is the real control, and it's what limits a leaked token: 30 a minute per bot id, so 30 times the active roster at most (11 ids in this 1.7.2 build, 330 if every id is used). Production is still 1.7.1 until a deploy. The live 1.6.1 baseline had 26. There is no office-wide cap (dropped in 1.6.0, Marco's call on Nov 2): the last one, 1,170 a minute, could never fire. Over the limit is a 429 with a `Retry-After` header in seconds. A real bot sends a few statuses per task and a keepalive about once an hour, so it never gets close. The limits are there to stop a looping bot or a leaked token from flooding the office. Login has its own limit (below).

## Read only endpoint
- `GET /api/waiting` (Phase 1) lists who's waiting on Marco, oldest first: bot id, name, line, start time, age, level. It accepts the bot bearer token or a logged in session, changes nothing, and is not rate limited. GET only (other methods get a 405 with `Allow: GET`, same for `/api/state`), and it sends `Cache-Control: private, no-store` with `Vary: Cookie, Authorization`. It shows the same lines the office already shows, nothing more.

## Headers
- Strict CSP on the app (self only, no outside scripts).
- `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, a locked down `Permissions-Policy`, HSTS.
- `Referrer-Policy` is `same-origin` and not `no-referrer` on purpose: with `no-referrer`, Chrome sends `Origin: null` on the login form, which broke the same origin check.

## Not covered
- One shared bot token. A token holder can still impersonate any eligible active bot (but not Marco or a scenery id, and only so fast). Scenery rejection is membership validation, NOT identity verification. It does not solve active-bot impersonation. Per-bot credentials and stronger identity verification are future security work, outside this phase. It can also read `/api/waiting`. See RECOMMENDATIONS.
- No 2FA. It is one password.

## Roster boundary (1.7.2, deployed Nov 8, 2026)

Authentication architecture, cookie signing, token comparison, request validation and rate limits are unchanged. No secrets were committed. Remaining scenery status and history rows are retained, excluded from operational reads, and exempted from the existing history-pruning rule. Active history, including Ayanokoji now that he is active, keeps the pre-existing 8-day/3,000-row retention policy. Stored relationships are revalidated on read; references to scenery cannot start meetings/handoffs or name a blocked target.

The API operational snapshot contains the active bots (11 in this 1.7.2 build, including Ayanokoji). Rendering uses the full canonical TEAM, so 16 scenery entries remain visually present with an archival label, not fake live status. `/api/waiting`, today lists, feed activity and feed health use active rows only. Promoting Ayanokoji does not delete or rewrite stored history. Pruning still applies only to active bot ids, on a later status change, with the existing 8-day / 3,000-row rule. Office hibernation does not disable chat sessions or platform routines. 1.7.2 is not deployed.
