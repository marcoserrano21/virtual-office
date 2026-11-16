# Architecture

```
  bots (status.sh / status.mjs)                 my browser
          |  Bearer STATUS_TOKEN                    |  session cookie
          v                                         v
  +--------------------------------------------------------------+
  |                  Cloudflare Worker (worker/index.ts)          |
  |  /login /logout /api/status /api/usage /api/state            |
  |  /api/dashboard (1.8.0)  /dashboard  files                    |
  +-------------------------------+------------------------------+
                                  | RPC
                                  v
                +-----------------------------------+
                |  Durable Object "OfficeState"     |
                |  SQLite: status, usage,           |
                |  heartbeat, login_fail            |
                +-----------------------------------+
                                  ^
                                  | every 5 min
                           Cron trigger (heartbeat)
```

## Request flow
- **Every request** goes through the Worker first (`run_worker_first = true`), so even the JS and CSS files sit behind the login.
- **Public:** `/login`, `/logout`, `/fonts/*` (the login page needs them), and the two bot push endpoints, which check the bearer token instead.
- **Needs a session:** everything else. Pages redirect to `/login`. API calls get a 401.

## Data
One Durable Object instance holds everything:
- `status`: one row per bot. State, line, when it changed.
- `usage`: the latest reading (percent left, reset time, read time).
- `heartbeat`: last cron tick.
- `login_fail`: failed logins per IP for rate limiting.
- `rate` (Phase 1): push counts per key per one-minute window, for the bot endpoint rate limits. Rows older than 10 minutes are cleared.
- `dashboard` (1.8.0): one row, the latest dashboard snapshot (JSON) and when it arrived. Written only by `POST /api/dashboard` with the bearer token, read by `GET /api/dashboard` with a session. See `docs/DASHBOARD.md`.
- `status.since_` (Phase 1): when the bot's current state began. A push in the same state keeps it, a new state resets it. Added with `ALTER TABLE`, and older rows fall back to `updated_at`.

Only known bot ids from `src/team.ts` are accepted. Unknown ids get a 400.

## Freshness rules
- Phase 1 moved every threshold into `src/freshness.ts` (pure, shared by the Worker and the browser, tested by `scripts/test-freshness.mjs`). The full list is in `docs/WORKFLOWS.md`, "Freshness rules", and the reasons in `docs/decisions/0003-status-freshness.md`.
- A `working` status with no push for 2 hours shows as stale. The bot goes back to the lounge.
- `waiting` ages from when it began, flagged at 4 hours, red at 24. `error` stays on top until replaced. `done` counts for today (ET) only. No push in 7 days is "No recent update" for every state but `error`, waiting included.
- The "Live" badge counts bot status pushes only. It shows "Feed quiet" when no bot pushed in 2 hours, and "Can't reach the feed" when fetching state fails.
- `done` only triggers the folder walk if it is less than 2 minutes old when the page sees it. Otherwise the bot is just in the lounge.

## Front end
- Three.js scene, built by Vite into `dist/`, served as Worker assets.
- Polls `/api/state` every 15 seconds.
- Picks a quality level (`src/perf.ts`) from cores, memory, and a quick frame check. It only ever steps down. While the picture is still, the pixel ratio follows the screen up to 3x. While the camera or the people move, it drops to the cheaper cap (1.5x high, 1.25x medium, 1x low, and never above 1.25x on a phone).
- Draws on demand: smooth frames only while the camera moves or a bot walks, slow redraws for screens and lights otherwise, nothing when the tab is hidden or offscreen.
- No real time shadows. Static furniture is merged into a few meshes when the page loads (`src/scene/bake.ts`), with soft shadows painted into the floor. Bots are drawn with instanced meshes (`src/scene/bodies.ts`).
