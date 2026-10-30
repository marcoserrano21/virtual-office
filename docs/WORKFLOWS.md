# Workflows

## Bot status protocol

This is the contract every bot follows. Keep it boring and it keeps working.

### Endpoint
```
POST {OFFICE_URL}/api/status
Authorization: Bearer {OFFICE_STATUS_TOKEN}
Content-Type: application/json

{ "botId": "<id from src/team.ts>", "state": "working", "line": "Drafting the weekly recap" }
```

### Fields
| Field | Rules |
| --- | --- |
| `botId` | Must match a bot in `src/team.ts`. Anything else gets a 400. |
| `state` | One of `working`, `waiting`, `error`, `done`, `idle`. |
| `line` | Optional. Plain text, 60 characters max (longer gets cut). Say what you are doing, in normal words. |

Body has to be a JSON object under 2 KB.

### Responses
| Code | Meaning |
| --- | --- |
| 200 | Saved. Echoes back what was stored, plus `updatedAt` in epoch ms. |
| 400 | Bad body, unknown bot, or bad state. The error message says which. |
| 401 | Missing or wrong token. |

### When to send what
| State | Send it when | What the office shows |
| --- | --- | --- |
| `working` | You start a task, and again at least every 10 minutes while it runs. | Walks to its desk, laptop on. |
| `waiting` | You need me to answer or approve something. | Stays at desk with a "waiting on Marco" pill. |
| `error` | Something broke and you stopped. | Small red marker over its head. |
| `done` | You finished a task. | Walks a folder to my office, then goes to the lounge. |
| `idle` | Nothing going on. | Sits still in the lounge. |

### The 10 minute rule
If a `working` status is older than 10 minutes, the office treats it as stale and the bot goes back to the lounge. So long jobs should re-send `working` every few minutes. Same line is fine.

### Easiest way to send it
```
scripts/status.sh <botId> working "Drafting the weekly recap"
node scripts/status.mjs <botId> done "Recap sent"
```
Both read `OFFICE_URL` and `OFFICE_STATUS_TOKEN` from the environment. If those are not set, they load `~/.config/virtual-office/env`. The token is passed to curl on stdin so it never shows up in the process list.

## Usage reading
```
scripts/usage.sh <percentLeft> <resetsAt ISO> [readAt ISO]
scripts/usage.sh 62 2026-10-30T04:00:00Z
```
The board shows percent left and the reset time in Eastern time. With no reading, it says "No reading yet". Nothing is ever filled in for you.

## Heartbeat
A cron trigger runs every 5 minutes and writes a heartbeat. The header only warns about the feed when the page cannot fetch state, or nothing (no push, no heartbeat) has come in for 45 minutes.

## Local dev
1. `npm install`
2. Make `.dev.vars` with throwaway values (see README). It is gitignored.
3. `npm run dev`
4. Open http://127.0.0.1:8787
5. Test cron: `curl "http://127.0.0.1:8787/__scheduled?cron=*/5+*+*+*+*"`

## Checks before shipping
1. `npm run typecheck`
2. `npm run build`
3. `node scripts/screenshots.mjs` (local) and look at every image in `screenshots/`.
4. Push a test status and watch the bot walk.

## Deploying
1. Set `CLOUDFLARE_API_TOKEN` in your shell (never in a file here). Wrangler also needs `CLOUDFLARE_ACCOUNT_ID` set right next to it, or deploys and `secret put` fail. Look up the account id with the API and export both in the same shell.
2. `npm run deploy` (builds the office and `/demo`, stamps the deploy time as epoch ms for the About panel, then runs `wrangler deploy`). The About panel also reads older ISO stamps, and `npm run test:unit` checks both.
3. Set the secrets by piping, so they never land in a file or your shell history:
   ```
   printf '%s' "$OFFICE_SITE_PASSWORD" | npx wrangler secret put SITE_PASSWORD
   openssl rand -hex 32 | tr -d '\n' | npx wrangler secret put SESSION_SECRET
   ```
   For `STATUS_TOKEN`, generate it, pipe it in, and write it straight to `~/.config/virtual-office/env` (chmod 600) with `OFFICE_URL`.
4. `node scripts/screenshots.mjs https://<your-office>.workers.dev live`
5. Push one real status and check it shows up.

Rotating a secret: run the same `secret put` with a new value. Changing `SESSION_SECRET` logs everyone out. Changing `STATUS_TOKEN` means updating the env file on every machine that runs bots.
