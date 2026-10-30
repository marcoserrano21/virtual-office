# Components

The pieces, what they do, and where they live.

## Back end (`worker/`)

| Piece | File | Job |
| --- | --- | --- |
| Router | `worker/index.ts` | Sends each request to login, the bot endpoints, the state endpoint, or the static files. Adds security headers. |
| Login page | `worker/login-page.ts` | One password field. Uses a nonce so the page can run zero outside scripts. |
| Session crypto | `worker/crypto.ts` | HMAC signed cookie, constant time compares, random nonces. Sessions last 7 days. |
| Office state | `worker/office-state.ts` | The Durable Object. SQLite tables for bot status, usage, heartbeat, and failed logins. |
| Cron | `scheduled()` in `worker/index.ts` | Every 5 minutes, writes a heartbeat. |

## Front end (`src/`)

| Piece | File | Job |
| --- | --- | --- |
| Team list | `src/team.ts` | Single source of truth for the 24 people (me plus 23 bots). Shared by front end and Worker. |
| App | `src/main.ts` | Renderer, lights, camera, controls, polling every 15 seconds, clicks, the simulation button, the perf fallback. |
| API client | `src/api.ts` | Fetches `/api/state`. A 401 sends you back to the login page. |
| Room | `src/scene/world.ts` | Floor, walls, zones, furniture, decor, the usage board, the clock. |
| Layout | `src/scene/layout.ts` | Where every zone, desk, seat and walkway is. Rug colors. |
| Bots | `src/scene/bot.ts`, `src/scene/accessories.ts` | The characters, their poses, and their little props. |
| Bot brains | `src/scene/agents.ts` | Turns a status into "go to desk", "go to lounge" or "drop off a folder", and walks there. |
| Screens | `src/scene/screens.ts` | Animated research screens: a chart, a US map, a terminal. No numbers on any of them. |
| Textures and materials | `src/scene/textures.ts`, `src/scene/materials.ts` | Canvas textures (wood, rugs, lettering), matte materials. |
| Tags and card | `src/ui.ts` | Name tags, hover details, the bot card, the header summary. |
| Simulation | `src/sim.ts` | Fake busy day, in the browser only. |

## Scripts (`scripts/`)

| Script | Job |
| --- | --- |
| `status.sh` | Bash way for a bot to post its status. |
| `status.mjs` | Same thing for Node. |
| `usage.sh` | Post a usage reading to the board. |
| `screenshots.mjs` | Logs in, takes all the screenshots, runs the idle pixel diff, writes a JSON report. |
