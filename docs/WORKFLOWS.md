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
| `with` | Optional (1.5.0). Who you are working with: `meeting:<botId>,<botId>` (up to 5 other bots; a bare list of ids means a meeting) or `handoff:<botId>` (exactly one bot, and it has to be a manager in your own reporting chain from `reportsTo`). Bot ids only, 300 characters max. Free text, unknown ids, or a handoff outside your chain get a 400. Leave it off and nothing changes from 1.4. |

Body has to be a JSON object under 2 KB.

### Meetings and handoffs (`with`, 1.5.0)
Every push replaces `with`, so it lasts exactly as long as that status: the next push without it ends the meeting or the handoff.

- **Meeting.** Bots sit at the Meeting Room table only when at least two of them are `working`, not stale, and each names the other. A one-sided invite does nothing. Mutual links chain into one group. The table has six chairs; the biggest group sits first and a group that does not fit stays at its desks rather than splitting.
- **Handoff.** A bot that is `working` or `waiting` with `handoff:<manager>` walks to that manager's desk and stands there (three visitors per desk at most; nobody visits a host who is in a meeting). A `done` push with a handoff is a short walk over and back.
- The card shows a chip, "In a meeting with Momo, Armin" or "Handing off to Denji", only for what the bot really pushed.
- The office decides who sits where with one pure function (`planGatherings` in `src/with.ts`), sorted by bot id, so every viewer sees the same thing.

```
scripts/status.sh <botId> working "Pricing review" "meeting:<botId>,<botId>"
scripts/status.sh <botId> waiting "Draft ready for review" "handoff:<managerBotId>"
```

### Responses
| Code | Meaning |
| --- | --- |
| 200 | Saved. Echoes back what was stored, plus `updatedAt` in epoch ms. |
| 400 | Bad body, unknown bot, or bad state. The error message says which. |
| 401 | Missing or wrong token. |
| 403 | The botId is Marco's. He's the human lead and his status is never pushed (Phase 1). |
| 429 | Too many pushes. Read `Retry-After` (seconds). Limits are in `docs/SECURITY.md`. |

### When to send what
| State | Send it when | What the office shows |
| --- | --- | --- |
| `working` | You start a task, and again about once an hour while it runs. | Walks to its desk, laptop on. After 2 hours with no push: "Working (no update in 2+ hr)" and back to the lounge. |
| `waiting` | You need me to answer or approve something. | Stays at desk with a "waiting on Marco, 5 hr" tag and a spot in the "Needs you" banner, oldest first. Flagged past 4 hours, red past 24. |
| `blocked` | You're stuck on another bot, not on me. `with` = `blockedOn:<botId>` is required. | Stays at desk with a purple "blocked on Gojo" tag. The card says "not on you". |
| `error` | Something broke and you stopped. | Small red marker over its head. Top of the list and the banner until a newer push. |
| `done` | You finished a task. | Walks a folder to my office, then goes to the lounge. Counts as done for today (ET) only. |
| `idle` | Nothing going on. | Sits still in the lounge. |

### Freshness rules (Phase 1)
The thresholds live in `src/freshness.ts`, shared by the Worker and the browser. Why these numbers: `docs/decisions/0003-status-freshness.md`.

- `working` with no push for 2 hours is stale: "Working (no update in 2+ hr)", and the bot goes back to the lounge. Resend `working` about once an hour on long jobs. Same line is fine.
- `waiting` never goes stale. Its age counts from when the bot first went waiting (resending `waiting` keeps that start). Flagged past 4 hours, red past 24. With no push at all in 7 days it says "No recent update" and leaves the needs banner and `/api/waiting`, so keep resending `waiting` about once an hour while you wait.
- `error` is urgent right away and stays on top until a newer push replaces it.
- `done` counts for today only, midnight to midnight Eastern. Older ones say "Done before today". A `done` re-sent today after a `done` yesterday keeps yesterday's start, so it still says "Done before today". To finish a new task, send `working` first, then `done`.
- Anything but error with no push in 7 days says "No recent update", waiting included.
- A bot that never pushed says "No update yet". If the page can't load the feed on its first try, it says so ("Can't reach the office feed. Retrying.") instead of showing everyone idle.
- List order: error (newest first), waiting (oldest first), blocked, stale, working, done today, then the rest.

### Blocked on another bot
```
scripts/status.sh <botId> blocked "Need the motion spec" "blockedOn:<other botId>"
```
One bot id from the roster. Not yourself and not Marco (use `waiting` for Marco). `blockedOn` with any other state is a 400, and so is `blocked` without `blockedOn`, so the card can always say who.

## Who's waiting on me (read only)
```
GET /api/waiting
Authorization: Bearer <STATUS_TOKEN>      (or a logged in session cookie)
```
Returns `{ now, waiting: [{ botId, name, line, since, ageMs, level }] }`, oldest first. `level` is 0 fresh, 1 flagged (past 4h), 2 red (past 24h). It never changes anything. It's there so a routine can check who's waiting on me without loading the whole office. The waiting-on-Marco routine (approved by Marco on Nov 2) is live and reads it, so changing or removing this endpoint breaks that routine.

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
A cron trigger runs every 5 minutes and writes a heartbeat. Since Phase 1 the header's "Live" badge counts bot status pushes only, not the heartbeat or usage readings, because those prove the Worker is up, not that a bot is talking. It says "Live, last update Xm ago" when a bot pushed in the last 2 hours, "Feed quiet since ..." when none did, and "Can't reach the feed" when the API is down.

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
