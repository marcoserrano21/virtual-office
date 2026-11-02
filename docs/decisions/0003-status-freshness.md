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
| No recent update | 7 days | A week of silence means the status is history, not news. Applies to waiting too (Marco, Nov 2): a waiting bot with no push in 7 days says "No recent update" and leaves the banner and `/api/waiting`. Not applied to error, which stays until replaced. |
| done | today in ET only | Yesterday's done isn't news today. Older ones say "Done before today". |
| Live badge | a bot pushed in the last 2 hours | Matches the stale rule. |

These are judgment calls from Marco's brief, not measured. If they feel wrong in use they're one line each.

### 3. Ages come from when the state began
A new `since_` column records when the current state started. A push in the same state keeps it, a new state resets it. So a bot that resends `waiting` every hour still shows how long it has really been waiting. Rows from before this column get `since_` filled in once, when the column is added (see Migrations below), so a bot that was already waiting when this ships keeps the time it really went waiting.

### 4. Never-pushed and unknown are their own states
"No update yet" for a bot with no row. When the page has no data it says which case it is: "Loading" while the first fetch is still out, "Can't reach the office feed. Nothing has loaded yet. Retrying." if the first fetch failed, and "Can't reach the office feed. Last known state from (time)" if a later fetch failed, keeping the last good data on screen. A malformed time counts as unknown, never fresh. Showing idle in any of these cases would be a guess dressed as fact. (Wording updated in 1.6.1.)

### 5. Live counts bot pushes only
The heartbeat proves the Worker runs and a usage reading proves the usage script runs. Neither says a bot is talking. `lastPush` is computed from bot status rows only.

### 6. `blocked` is separate from `waiting`
Waiting means waiting on Marco, and it lands in his banner. Blocked means stuck on another bot, which Marco may want to see but doesn't owe an answer to. Who it's blocked on rides in the existing `with` field as `blockedOn:<botId>`, so it gets the same rules as meetings and handoffs: roster ids only, parsed on the server, stored parsed. It names one bot, never the sender and never Marco (that's `waiting`), and only goes with state `blocked`.

### 7. Colors
Waiting moved from a gold close to Marco's own color to amber orange (`#b86e14`, tag `#f2b866`). Blocked is plum (`#8a63b0`, night `#a585c6`, tag `#cdb8e6`), away from every other state. Tag text passes 4.5:1 and the waiting and blocked dots pass 3:1 on the floor colors, checked in `scripts/contrast.mjs`, which also fails if waiting ever equals the lead color again. The older state dots were never checked for 3:1 and some don't reach it; that's left for a later pass. On phones, where tags are short, waiting, blocked and error get a glyph (?, ⊘, !) so the state doesn't rest on color alone.

### 8. Marco can't be pushed
His id gets a 403 on `POST /api/status`. He's a person, his status is never pushed, and the shared bot token shouldn't be able to fake him.

### 9. Rate limits in the Durable Object
Fixed one-minute windows in a `rate` table: status 30 a minute per bot, usage 10 a minute, 429 with `Retry-After`. The per-bot limit is the real control, and it's also what limits a leaked token: 30 a minute for each bot id it uses, so at most 30 x 26 = 780 a minute across the whole roster. There is no office-wide cap. One started as a flat 300, which is less than 26 bots x 30, and Chrome reproduced Lelouch getting a 429 while under his own 30. It was then sized from the roster as per bot x bots x 1.5 (1,170 for 26), but that could never fire, since every bot at its full 30 comes to 780. Marco decided on Nov 2 to drop it. In the DO so every Worker instance shares the count. Checked after auth and validation, so bad requests don't burn a bot's budget. Real bots send a few pushes per task, so these only bite on a loop or a leaked token. `STATUS_TOKEN` stays as is; per-bot tokens are still in RECOMMENDATIONS.

### 10. `/api/waiting` is read only
Bearer token or session, returns who's waiting on Marco oldest first with age and level. GET only: any other method on `/api/waiting` or `/api/state` is a 405 with `Allow: GET`. It sends `Cache-Control: private, no-store` and `Vary: Cookie, Authorization`, since the answer depends on who asks. It exists so a later routine can ping Marco in chat without loading the whole office. The routine itself isn't part of this slice.

### 11. Review fixes (Armin and Chrome)
- **Midnight is DST safe.** `src/time.ts` uses the ET offset in effect at that date's midnight, so "today" starts at the right instant on the fall back and spring forward days. Tests cover Nov 1 and Mar 8, 2026.
- **Thresholds are strict.** Waiting is flagged once it passes 4 hours and red once it passes 24. Working goes stale past 2 hours. The Live badge stays healthy up to and including 2 hours.
- **Filter chips go by kind**: Working (a stale working bot stays here), Waiting, Blocked, Error, Idle (done and old done too), and a separate "No update" chip for never pushed or quiet for 7 days. No counts are shown while the feed is loading or down.
- **Ages use the server's clock.** The browser keeps the offset between each snapshot's `now` and its own clock, so a laptop running fast or slow shows the same ages. A timestamp in the future counts as 0 old.
- **`blocked` needs `blockedOn`.** Either one alone is a 400, so the card always says who. The "a teammate" placeholder is gone.
- **Marco is filtered on the read side.** Old 'marco' status and history rows from before the 403 stay in storage (nothing is purged) but are skipped wherever statuses are read: the status rows, the done list, the history feed, `/api/waiting`, and the Live/lastPush check on the server, and again in the browser before the needs banner, chips and summary counts.
- **Migrations check first.** `PRAGMA table_info` is read before each `ALTER TABLE`, instead of swallowing the error. When `since_` is added, each existing row gets the time of its bot's newest history row, if that row is for the state the bot is in now, and `updated_at` otherwise (newest row is another state, was pruned, or is after the last update). History only gets a row on a change of state, never on a keepalive, so this is the start of the current unbroken run. Tested locally on a temp port and folder: on master's code, Denji pushed waiting and then a waiting keepalive, and Kurapika went waiting, working, waiting, then a keepalive. After starting this branch on the same folder, `/api/waiting` gave Denji's first push and Kurapika's second waiting push as `since`, not the keepalives, and a keepalive after the upgrade kept it.

## Marco decided, Nov 2
- **5b. Waiting gets "No recent update" after 7 days too.** A waiting bot with no push in 7 days (keepalives count as pushes) shows "No recent update" and drops out of the needs banner and `/api/waiting`. Error stays exempt and stays on top until replaced.
- **5c. A done re-sent today after a done yesterday keeps yesterday's time.** Same state, so the start stays yesterday and it shows "Done before today". To count as done today, a bot sends some other state first. Kept as built.
- **R2. The office-wide rate cap is dropped.** Status is limited only per bot (30 a minute), usage stays 10 a minute.

## Later
Not in this slice, noted from Chrome's review:
- A separate read-only token for the routine that reads `/api/waiting`, so it doesn't carry the push token.
- Throttling repeated 401s on the bearer endpoints, and checking at start that `STATUS_TOKEN` is long enough. Nobody read or printed the token for this.

## Costs
- Storage: one nullable column and one small table, both added on start, so the live Durable Object keeps its data.
- Draw calls: the local budget check after this slice measured 62 max (under 100). The 1.5.1 live run was 64, but that was a different machine and site, so the two are not a clean comparison.
- Bot instructions: the keepalive changes from every 10 minutes to about hourly. Bots still on the old rule just push more than they need to, which is harmless and well under the limits.
