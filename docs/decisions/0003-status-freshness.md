# 0003: Status freshness and trust (Phase 1, first slice)

Status: accepted, built on branch `phase1-status-freshness`, not merged and not deployed. Date: Nov 2, 2026.

## Context
The office's one rule is that it never fakes status. But up to 1.5.1 it could still mislead without lying on purpose: a bot that never pushed looked idle, a failed first poll looked like everyone idle, a bot waiting on Marco for a day looked the same as one that asked a minute ago, and the Live badge went green on the cron heartbeat even when no bot had said anything. Bots also had to resend `working` every 10 minutes, which is a lot of pushes for long jobs. Marco approved this slice and asked for it to be built on a branch only.

## Decisions

### 1. One pure module for every threshold
`src/freshness.ts` has no imports and takes the clock as an argument, so the Worker, the browser and `scripts/test-freshness.mjs` run the same code and agree on every number. "Today" is midnight to midnight America/New_York, passed in as `dayStart` so tests can use a fixed clock.

### 2. The numbers
| Rule | Value | Why |
| --- | --- | --- |
| working goes stale | 2 hours with no push | Bots move to an hourly keepalive. Two hours allows one missed keepalive before the office calls it. |
| waiting flagged | 4 hours | Half a working day without an answer is worth a nudge. |
| waiting red | 24 hours | A full day is clearly overdue. |
| No recent update | 7 days | A week of silence means the status is history, not news. Not applied to waiting or error, which stay until replaced. |
| done | today in ET only | Yesterday's done isn't news today. Older ones say "Done before today". |
| Live badge | a bot pushed in the last 2 hours | Matches the stale rule. |

These are judgment calls from Marco's brief, not measured. If they feel wrong in use they're one line each.

### 3. Ages come from when the state began
A new `since_` column records when the current state started. A push in the same state keeps it, a new state resets it. So a bot that resends `waiting` every hour still shows how long it has really been waiting. Older rows have no `since_` and fall back to `updated_at`, which means a bot that was already waiting when this ships starts its clock at its last push before the deploy, not at when it first went waiting. That undercounts once, then it's right.

### 4. Never-pushed and unknown are their own states
"No update yet" for a bot with no row, and "Not loaded yet" or "Can't reach the office feed. Retrying." when the page has no data. Showing idle in either case would be a guess dressed as fact.

### 5. Live counts bot pushes only
The heartbeat proves the Worker runs and a usage reading proves the usage script runs. Neither says a bot is talking. `lastPush` is computed from bot status rows only.

### 6. `blocked` is separate from `waiting`
Waiting means waiting on Marco, and it lands in his banner. Blocked means stuck on another bot, which Marco may want to see but doesn't owe an answer to. Who it's blocked on rides in the existing `with` field as `blockedOn:<botId>`, so it gets the same rules as meetings and handoffs: roster ids only, parsed on the server, stored parsed. It names one bot, never the sender and never Marco (that's `waiting`), and only goes with state `blocked`.

### 7. Colors
Waiting moved from a gold close to Marco's own color to amber orange (`#b86e14`, tag `#f2b866`). Blocked is plum (`#8a63b0`, night `#a585c6`, tag `#cdb8e6`), away from every other state. Tag text passes 4.5:1 and the waiting and blocked dots pass 3:1 on the floor colors, checked in `scripts/contrast.mjs`, which also fails if waiting ever equals the lead color again. The older state dots were never checked for 3:1 and some don't reach it; that's left for a later pass. On phones, where tags are short, waiting, blocked and error get a glyph (?, ⊘, !) so the state doesn't rest on color alone.

### 8. Marco can't be pushed
His id gets a 403 on `POST /api/status`. He's a person, his status is never pushed, and the shared bot token shouldn't be able to fake him.

### 9. Rate limits in the Durable Object
Fixed one-minute windows in a `rate` table: status 30 a minute per bot and 300 total, usage 10 a minute, 429 with `Retry-After`. In the DO so every Worker instance shares the count. Checked after auth and validation, so bad requests don't burn a bot's budget. Real bots send a few pushes per task, so these only bite on a loop or a leaked token. `STATUS_TOKEN` stays as is; per-bot tokens are still in RECOMMENDATIONS.

### 10. `/api/waiting` is read only
Bearer token or session, returns who's waiting on Marco oldest first with age and level. It exists so a later routine can ping Marco in chat without loading the whole office. The routine itself isn't part of this slice.

## Costs
- Storage: one nullable column and one small table, both added on start, so the live Durable Object keeps its data.
- Draw calls: the local budget check after this slice measured 62 max (under 100). The 1.5.1 live run was 64, but that was a different machine and site, so the two are not a clean comparison.
- Bot instructions: the keepalive changes from every 10 minutes to about hourly. Bots still on the old rule just push more than they need to, which is harmless and well under the limits.
