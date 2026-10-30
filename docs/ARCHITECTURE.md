# Architecture

```
  bots (status.sh / status.mjs)                 my browser
          |  Bearer STATUS_TOKEN                    |  session cookie
          v                                         v
  +--------------------------------------------------------------+
  |                  Cloudflare Worker (worker/index.ts)          |
  |  /login  /logout  /api/status  /api/usage  /api/state  files |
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

Only known bot ids from `src/team.ts` are accepted. Unknown ids get a 400.

## Freshness rules
- A `working` status older than 10 minutes shows as stale. The bot goes back to the lounge.
- The "feed" warning in the header only shows if fetching state fails, or there has been no status push and no heartbeat for 45 minutes or more.
- `done` only triggers the folder walk if it is less than 2 minutes old when the page sees it. Otherwise the bot is just in the lounge.

## Front end
- Three.js scene, built by Vite into `dist/`, served as Worker assets.
- Polls `/api/state` every 15 seconds.
- Picks a quality level (`src/perf.ts`) from cores, memory, and a quick frame check. Sharpness is capped at 1.5x on desktop and 1.25x on phones. It only ever steps down.
- Draws on demand: smooth frames only while the camera moves or a bot walks, slow redraws for screens and lights otherwise, nothing when the tab is hidden or offscreen.
- No real time shadows. Static furniture is merged into a few meshes when the page loads (`src/scene/bake.ts`), with soft shadows painted into the floor. Bots are drawn with instanced meshes (`src/scene/bodies.ts`).
