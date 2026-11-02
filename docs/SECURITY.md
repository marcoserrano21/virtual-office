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
- Only bot ids from `src/team.ts` are accepted.
- Body must be JSON under 2 KB. Lines are trimmed and capped at 60 characters.
- Lines are shown as text, never as HTML.
- Phase 1: a push for Marco's id gets a 403. He's the human lead and his status is never pushed, so nobody with the token can fake it.
- Phase 1: `with` is parsed to bot ids only, including `blockedOn:<botId>`, which only goes with state `blocked` and can't name the sender or Marco.

## Rate limits (Phase 1)
Kept in the office Durable Object (`rate` table, `worker/rate-limit.ts`), so they hold across every Worker instance. Fixed one-minute windows. The token is checked first, then the body is validated, then the limit is counted, so bad requests don't use up a bot's budget.

| Endpoint | Limit |
| --- | --- |
| `POST /api/status` | 30 a minute per bot |
| `POST /api/status` | 30 x bots x 1.5 a minute for the whole office, from the roster (1,170 for 26 bots). Can't fire as built, see below |
| `POST /api/usage` | 10 a minute |

The per-bot limit is the real control, and it's what limits a leaked token: 30 a minute per bot id, so 780 a minute at most even across all 26 ids. The office cap can't fire as built, since every bot at its full 30 comes to 780, under the 1,170 cap, and the cap grows with the roster. Dropping it or keeping it as a no-op backstop is an open decision for Marco. Over the limit is a 429 with a `Retry-After` header in seconds. A real bot sends a few statuses per task and a keepalive about once an hour, so it never gets close. The limits are there to stop a looping bot or a leaked token from flooding the office. Login has its own limit (below).

## Read only endpoint
- `GET /api/waiting` (Phase 1) lists who's waiting on Marco, oldest first: bot id, name, line, start time, age, level. It accepts the bot bearer token or a logged in session, changes nothing, and is not rate limited. GET only (other methods get a 405 with `Allow: GET`, same for `/api/state`), and it sends `Cache-Control: private, no-store` with `Vary: Cookie, Authorization`. It shows the same lines the office already shows, nothing more.

## Headers
- Strict CSP on the app (self only, no outside scripts).
- `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin`, a locked down `Permissions-Policy`, HSTS.
- `Referrer-Policy` is `same-origin` and not `no-referrer` on purpose: with `no-referrer`, Chrome sends `Origin: null` on the login form, which broke the same origin check.

## Not covered
- One shared bot token. Anyone with it can post status for any bot (but not Marco, and only so fast). It can also read `/api/waiting`. See RECOMMENDATIONS.
- No 2FA. It is one password.
