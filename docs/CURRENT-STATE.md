# Current state

The one doc to read first. It says what is live, what is only a candidate, how the office works, and how to run, test, deploy and roll it back. Dated records (deploys, perf runs, test runs by release) are in [CHANGELOG.md](CHANGELOG.md). Design decisions with their reasons are in [decisions/](decisions/). The story for outsiders is [case-study.md](case-study.md).

Updated Dec 15, 2026, 8:31 PM ET. Candidate 3.0.1 is on a preview branch, not merged and not deployed. Production is unchanged.

## What this is and what it does for you

Domain Expansion is your private ops console for Serrano Signal. It has two pages behind one password:

- **The office** (`/`) is a small 3D office where your bots hang out. Each bot's spot and tag show its latest status, so you can see who is working, who is stuck, and who is waiting on you without scrolling through chats.
- **The dashboard** (`/dashboard`) has four tabs: Today, Work, Messages and Scorecards. It shows what our team wrote down and synced, plus what you log here, like Sent, Replied, Hours and Paid.

The site never sends a message to anyone. You always send things yourself. `/demo` is a public copy of the office that runs on sample data.

## Live vs candidate

| | Version | Where | Status |
|---|---|---|---|
| **Production (live)** | Live code: master `a3970d0` (merge of PR #22, Domain Expansion Phase 1). The app still says **3.0.0**, because the package version was not bumped. | master `a3970d0`, Cloudflare version `6e510ffe-1575-46ea-8dd9-37c5f36ed05e` | Deployed Dec 14, 2026, 12:28 AM ET, from a clean archive of `a3970d0`. Previous version `d426ecea-d8ec-4789-a649-6f5b4feb1334` (PR #23, deployed Dec 14, 2026, 12:10 AM ET). Before that: `70e8fb32-ad1d-4290-baa2-52f2a61d0c0e` (3.0.0, Dec 9, 2026). |
| Candidate | 3.0.1 preview fixes: one bot count, no zero misses claim, hook pill fits its text, demo banner clears Simulate work, loading leaves the accessibility tree, feed pill says Open sample feed, About says the code repo is public, login links to the demo, version bumped so About, package and docs agree on the next deploy. | preview branch | Not merged, not deployed. Needs Marco review, signed-in live check and a production backup before any deploy. |

Live now, newest first:
- **Domain Expansion Phase 1 (PR #22).** Merged as `a3970d0` at 12:20 AM ET, Dec 14, 2026. Deployed from a clean archive of `a3970d0` at 12:28 AM ET, Dec 14, 2026, as Cloudflare version `6e510ffe-1575-46ea-8dd9-37c5f36ed05e` (created `2026-12-14T05:28:43Z`). Previous live version `d426ecea-d8ec-4789-a649-6f5b4feb1334`. Before the deploy, `npm ci`, typecheck, unit tests and build passed.
- **PR #23.** Merged as `9c3433e` at 12:09 AM ET, Dec 14, 2026. Deployed at 12:10 AM ET, Dec 14, 2026, as Cloudflare version `d426ecea-d8ec-4789-a649-6f5b4feb1334`. Previous live version `70e8fb32-ad1d-4290-baa2-52f2a61d0c0e` (3.0.0, Dec 9, 2026).
- **PRs and branches.** No open PRs. PR #22 and PR #23 are both merged. Three old remote branches, `origin/cursor/serrano-signal-rebrand-728e`, `origin/cursor/sharper-still-frame-023b` and `origin/docs/readme-live-2.2`, only hold changes that are already in master (`git cherry` shows every patch as already applied). They were not deleted.

The live site at `https://virtual-office.marcoserrano.workers.dev` runs the code from master `a3970d0`. Checked LIVE after the Phase 1 deploy, signed out only: `GET /` 302, `GET /login` 200, `GET /dashboard` 302, `GET /demo/` 200 with `Content-Security-Policy` `style-src 'self'`, `GET /api/state` 401, `GET /api/waiting` 401. The live `/demo/` HTML and CSS matched the deploy build. The feed pill help text (`feed-pill-help`) is gone, and the Sound and Reduce motion switches have no descriptions. In a browser on the LIVE demo, at 1280 and 768 px the status chips and the feed pill share one row, with no console errors, no failed requests and no sideways scroll. At 375 px the feed pill stays above the chips. Not checked live: the signed-in office and dashboard. No production backup was taken.

### What is live (3.0.0 features, in the live code from `a3970d0`)
- The 3D office "Domain Expansion" for the studio Serrano Signal, behind one password, plus the public `/demo` on sample data.
- 27 bots plus Marco (28 people): **11 active, 16 scenery**. Active bots push status; scenery bots are rendered with an archival label and their pushes get `403 SCENERY_BOT`.
- Status protocol with meetings, handoffs and blocked-on (below), freshness rules, the "Needs you" banner, `/api/waiting` (read by the live waiting-on-Marco routine, so don't change it), activity feed, filters, search, profile cards, simulation, opt-in sound, after-hours lighting, About panel.
- 1.8.0 (live since Nov 16, 5:53 PM ET): personal space for walkers, handoffs that arrive, ambient strolls, Yor at the front desk, the logo mark and favicons, the boot split, and `/dashboard` (Needs you, scorecards, prospects, communications, projects) with real synced data.
- 1.8.1 (live since Nov 16, 7:27 PM ET): no accent or card borders on the dashboard; form fields keep a 3:1 border; the selected tab is a filled pill on desktop and phone.
- Brand: Serrano Signal wordmark and logo mark, Satoshi, terracotta #D85A38, charcoal #141416, off-white #F7F6F3; daytime brand text #B14A2E.
- Production dashboard data: synced Nov 25, 2026, 2:27 PM ET (2 scorecards, 16 prospects, 7 communications, 1 project, 29 shelf files; test rows hidden by default). This was not rechecked on Dec 14, 2026. Nothing syncs it on a schedule yet.

### What 3.0.0 changed (live since Dec 9, 2026, 10:04 PM ET)
Four dashboard tabs: Today, Work, Messages, Scorecards. Prospects and projects share Work, as a board or a list. A board column shows five cards, then pages. Reference files replace the Shelf tab and open from the header menu and from search. The phone bar has the same four tabs. Copy speaks to you directly. On the office, Simulate work is back and the bot list anchors under the toolbar. Old hashes still open the right place. No secret, env var, config or storage change. See the 3.0.0 entry in CHANGELOG.

### What 2.3.0 changed (live since Dec 9, 2026, 8:35 PM ET)
Shared header with brand link to `/`, Analytics folded into Scorecards (7 tabs, `#analytics` redirect), shared CSS tokens, 700-weight floor labels, `<main>` landmark, POST-only `/logout`, streamed `413` caps, strict `style-src 'self'` CSP, both speed beacons removed (`POST /api/vitals` returns `410` authenticated / `401` signed out), 63 draws / 2,110 ms worst 4x-CPU phone load. No secret, env var, config or storage change (additive `vitals` table stays untouched for rollback safety). See the 2.3.0 entry in CHANGELOG.

### What 2.2.2 changed (live Nov 29, 2026, 1:22 PM ET to Dec 9, 2026, 8:35 PM ET)
ArrowLeft, ArrowRight, Home and End on the dashboard tabs keep focus on the newly selected tab (the redraw used to move it to the panel). No data, config or secret change. See the 2.2.2 entry in CHANGELOG.

### What 2.2.1 changed (live Nov 29, 2026, 12:04 PM ET to 1:22 PM ET)
Fixes from Frieren's 2.2.0 recheck, no data or config change: hover fills only on devices that hover (Delete… keeps no fill on phones), a 32 px fade at the end of the tab row where it scrolls (720 to 1099 px), and an empty Area says "Not recorded". See the 2.2.1 entry in CHANGELOG.

### What 2.2.0 added (live Nov 29, 2026, 11:14 AM ET to 12:04 PM ET)
See the 2.2.0 entry in CHANGELOG and [decisions/0006](decisions/0006-dashboard-2.2.md). In short: a Pipeline board (Prospects and Projects) with move, edit and undo, conflicts marked "Needs your call", and a permanent delete behind a confirm that removes the item and everything logged on it; a Prospects page with search, filter chips and groups; `sync-dashboard.mjs --if-changed` asks before posting, and the Worker holds a sync that drops a lot ("Big drop held"); brief claims say whether a browser checked them; a speed beacon on real devices (`POST /api/vitals`); tab icons, one button system, a phone bottom bar with More, and a Log 2x2 with Delete… on prospects and projects only (messages keep no delete). To stay under 40 kB, Ctrl K searches items only and the goal and rule dialogs no longer list past changes (cut 2, Marco's pick, Nov 29). New Durable Object tables `card_log`, `card_deleted`, `sync_ask`, `vitals` are additive.

### What 2.1.0 added (live since Nov 25, 2026, 2:23 PM ET)
See "Dashboard 2.1" below, the 2.1.0 entry in CHANGELOG, and [decisions/0005](decisions/0005-one-tap-logging.md). In short: a Log button on every message, prospect and project row (and in Needs you) records Sent, Replied, Follow-up needed, Hours or Paid in the Durable Object with the time; a 10 s Undo toast plus Undo any time in the item's log; the funnel, KPIs and revenue chart blend the taps with the synced files and say which numbers you logged; a Follow-up due list after Needs you (default 5 business days, editable); and a read-only `GET /api/followups` for a bot to draft follow-ups for Marco to approve. Nothing sends anything.

### What 2.0.0 added (live since Nov 24, 5:59 PM ET)
See "Dashboard 2.0" and "Security" below, the 2.0.0 entry in CHANGELOG, and [decisions/0004](decisions/0004-dashboard-2.0.md). In short: an 8-hour dashboard step-up and "log out everywhere"; optional TOTP and per-bot tokens (both off until Marco sets their secrets); every row opens the sanitized file behind it in a drawer; an ops layout with a KPI strip, kanban, search palette and five SVG charts; an editable revenue goal stored in the Durable Object with a change log; and a read-only shelf of the files on the box with on-device notes.

## How it works

```
  bots (status.sh / status.mjs)                 browser
          |  Bearer STATUS_TOKEN                    |  session cookie
          v                                         v
  +--------------------------------------------------------------+
  |                  Cloudflare Worker (worker/index.ts)          |
  |  /login /logout /api/status /api/usage /api/state /api/waiting|
  |  /api/dashboard (1.8.0)  /dashboard (1.8.0)  static files      |
  +-------------------------------+------------------------------+
                                  | RPC
                                  v
                +-----------------------------------+
                |  Durable Object "OfficeState"     |
                |  SQLite: status, usage, heartbeat,|
                |  login_fail, rate, dashboard      |
                +-----------------------------------+
                                  ^  every 5 min
                           Cron trigger (heartbeat)
```

### Requests
- Every request goes through the Worker first (`run_worker_first = true`), so the JS, CSS and textures are not reachable without a session.
- **Public:** `/login`, `/fonts/*` (the login page needs them), the brand mark and favicons (`/brand/*`, `/favicon.*`, `/apple-touch-icon.png`, 1.8.0), `/demo/`, and the bot endpoints, which check the bearer token instead.
- **Needs a session:** everything else. Pages redirect to `/login`; API calls get a 401. `/logout` is POST-only with same-origin check (405 on GET, 403 cross-origin).

### Endpoints
| Endpoint | Auth | What it does |
|---|---|---|
| `POST /api/status` | Bearer `STATUS_TOKEN` | A bot's status push (contract below). 30 a minute per bot. |
| `POST /api/usage` | Bearer | A usage reading for the wall board. 10 a minute. |
| `GET /api/state` | Session | The operational snapshot: active bots, history, today lists, usage, heartbeat, server `now`. |
| `GET /api/waiting` | Bearer or session | Who's waiting on Marco, oldest first: `{ now, waiting: [{ botId, name, line, since, ageMs, level }] }`, level 0/1/2 for fresh / past 4 h / past 24 h. Read only, `Cache-Control: private, no-store`, `Vary: Cookie, Authorization`. The live waiting-on-Marco routine reads it. |
| `POST /api/dashboard` | Bearer (1.8.0), shared token only | Replaces the dashboard snapshot. 415 not JSON, 413 over 256 KB (2.0: 2 MB with texts, rows alone still 256 KB), 400 invalid with the reason, 429 over 6 a minute. |
| `GET /api/dashboard` | Session only (1.8.0); 2.0: plus the step-up | `{ now, snapshot, receivedAt, goal }`, `snapshot` null until the first sync. 2.0: 401 `step_up` without the dashboard cookie. |
| `GET /dashboard` | Session (1.8.0); 2.0: plus the dashboard step-up | The dashboard page. Not in `/demo`. Without the step-up cookie it redirects to `/dashboard/unlock`. |
| `GET/POST /dashboard/unlock` | Session (2.0) | The step-up: password again (plus a TOTP or recovery code when TOTP is on). Sets the 8-hour `vo_dash` cookie. Same-origin POST, shares the login lockout. |
| `POST /dashboard/lock` | Session (2.0) | Clears the dashboard cookie only. Same-origin with an Origin header. |
| `POST /logout` | Same-origin POST (2.3) | Clears the site and dashboard cookies and redirects to `/login`. 405 (`Allow: POST`) on non-POST; 403 without a matching `Origin` header. |
| `POST /logout/everywhere` | Session (2.0) | Bumps the session version: every cookie on every device stops working. Same-origin with an Origin header. |
| `POST /api/vitals` | Session (2.3) | Retired speed beacon endpoint: `401` if unauthenticated, `410 Gone` otherwise. Additive `vitals` table kept for rollback safety. |
| `GET /api/dashboard/item/<kind>:<id>` | Session + step-up (2.0) | One item's sanitized text `{ key, title, source, text, links, receivedAt }`; 404 `no_body` when none was synced; 400 bad key. `private, no-store`. |
| `POST /api/dashboard/tap` | Session + step-up (2.1) | Logs one tap `{ key, kind, hours?, week?, amount?, date?, clientId? }`; a repeat `clientId` returns the first tap (`duplicate: true`) only when the item, kind and values match (Snooze: item and kind); any other tap with that id is 409: kinds `sent`, `replied`, `followup`, `done`, `snooze` (3 days, the server sets the date), `hours` (0.25 to 80 in quarter hours, a Monday week up to 8 back), `paid` (whole dollars 1 to 1,000,000, a date from the same day a year earlier to today ET, Feb 29 back to Feb 28). Same-origin with an Origin header, JSON under 2 KB; 403 other origin, 415 not JSON, 400 bad values, 404 not in the snapshot, 429 over 30 a minute (checked first). Returns the tap with the item's title. |
| `POST /api/dashboard/tap/<id>/undo` | Session + step-up (2.1) | Marks a tap undone (`undone_at`); nothing is deleted. Same checks and the same 30 a minute; 404 unknown id. |
| `GET/PUT /api/dashboard/followup-rule` | Session + step-up (2.1) | The follow-up rule `{ businessDays }`, default 5. PUT: 1 to 30 whole days, same-origin JSON, 20 a minute. |
| `GET /api/followups` | Bearer only: the shared token or Yor's own token; other bot tokens 403. If Yor leaves the roster, the shared token only (2.1) | What is due: `{ now, rule, owner, note, due: [{ key, kind, title, who, reason, sentDay, dueDay, daysOverdue }] }`. No bodies, no test rows, `private, no-store`. GET only (405 otherwise); the page session is refused; 429 over 6 a minute. Read by the 9 AM weekday follow-up reminder routine. |
| `GET/PUT /api/dashboard/goal` | Session + step-up (2.0) | The revenue goal and its last 20 changes. PUT: same-origin with an Origin header, JSON `{ amount, date }`, whole dollars 1 to 1,000,000, a real date 2000 to 2100; 403 other origin, 415 not JSON, 400 bad values, 429 over 20 a minute. Bot tokens can't set it. |

`/api/state` and `/api/waiting` are GET only (405 with `Allow: GET` otherwise).

### Data (one Durable Object)
- `status`: one row per bot: state, line, `with`, `updated_at`, `since_` (when the current state began; a push in the same state keeps it).
- `usage`: the latest reading. `heartbeat`: last cron tick. `login_fail`: failed logins per IP. `rate`: push counts per key per one-minute window, cleared after 10 minutes.
- History: active bots keep 8 days / 3,000 rows. Scenery rows are kept, excluded from operational reads and exempt from pruning.
- `dashboard` (1.8.0): one row, the latest snapshot JSON and when it arrived.
- 2.0: `dashboard_body` (the sanitized text per item, replaced with each sync), `goal_log` (goal changes, last 200), `recovery_used` (spent recovery codes); the goal, the session version and the last TOTP step live in `meta`. 2.1: `tap_log` (every tap with its time, `undone_at`, the item `title` and the page's `client_id` (unique when set), never deleted; the two later columns are added only when `PRAGMA table_info` lacks them; the page lists the newest 2,000 and the Worker sums every older live tap in SQL as `tapsOlder`) and `followup_rule` (the newest row is the rule). All `CREATE TABLE IF NOT EXISTS`; nothing is dropped, and older code ignores them.
- Only known bot ids from `src/team.ts` are accepted. Stored relationships are rechecked on read, so a reference to scenery can't start a meeting or handoff or name a blocked target.

### Front end
- Three.js scene built by Vite into `dist/`, served as Worker assets. 1.8.0 entry is `src/boot.ts` (stylesheet, first `/api/state` request, early summary line), which then loads `src/main.ts` and the `three` chunk; both are preloaded from the HTML so they download in parallel.
- Polls `/api/state` every 15 s. Ages use the server clock (`officeNow`), not the browser clock.
- Quality tier from `src/perf.ts` (cores, memory, a quick frame check); it only steps down. Draws on demand: smooth frames only while the camera or a bot moves, slow ticks otherwise, nothing when hidden.
- No real-time shadows. Static furniture is merged at load (`src/scene/bake.ts`); bots are instanced (`src/scene/bodies.ts`).
- Who sits where in meetings and visits is one pure function, `planGatherings` in `src/with.ts`, sorted by bot id, so every viewer sees the same thing.
- `/demo` is the same app built with `--mode demo` on `src/demo-data.ts`: never calls the API, no real bot ids, "Sample data. Not live." banner.
- The simulation (`src/sim.ts`, "Simulate work" or `?simulate=1`) plays a fake busy day in the browser only and is labeled the whole time.

### Code map
| Path | What it is |
|---|---|
| `src/team.ts` | The roster: names, titles, departments, reporting lines, looks, bot ids, active vs scenery. Source of truth for the Worker and the page. |
| `src/boot.ts`, `src/main.ts` | Entry and the app: renderer, camera, polling, picking, simulation. |
| `src/scene/` | Room, layout, bots, agents (walking), crowd, ambient life, textures, materials, screens, lighting. |
| `src/ui.ts`, `src/ui/hud.ts` | Name tags, profile card, header summary; feed, filters, search, settings, help, About, screen-reader list. |
| `src/freshness.ts`, `src/status-view.ts`, `src/with.ts` | Freshness thresholds, summary and needs lists, the `with` parser and gathering planner. Pure and unit tested. |
| `src/copy.ts` | User-facing copy. `src/brand-mark.ts` the logo mark (1.8.0). |
| `src/dashboard/`, `dashboard.html`, `src/dashboard-model.ts` | The dashboard page and its data model (1.8.0). |
| `worker/` | Router and headers (`index.ts`), login page, session crypto, the Durable Object (`office-state.ts`), rate limits. |
| `scripts/` | Status and usage push scripts, the dashboard sync, tests, perf and screenshot harnesses. |

## Bot status contract

This is what every active bot follows.

```
POST {OFFICE_URL}/api/status
Authorization: Bearer {OFFICE_STATUS_TOKEN}
Content-Type: application/json

{ "botId": "<id from src/team.ts>", "state": "working", "line": "Drafting the weekly recap" }
```

Easiest way: `scripts/status.sh <botId> <state> "<line>" ["<with>"]` or `node scripts/status.mjs ...`. Both read `OFFICE_URL` and `OFFICE_STATUS_TOKEN` from the environment or `~/.config/virtual-office/env` and pass the token to curl on stdin.

| Field | Rules |
|---|---|
| `botId` | An active bot in `src/team.ts`. Unknown: 400. Scenery: `403 SCENERY_BOT`. Marco: 403 (his status is never pushed). |
| `state` | `working`, `waiting` (on Marco), `blocked` (on another bot), `error`, `done`, `idle`. |
| `line` | Optional plain text, 60 characters max. No secrets, links or private details. Shown as text, never HTML. |
| `with` | Optional. `meeting:<id>,<id>` (up to 5 other bots, each must name you back), `handoff:<id>` (one manager in your own reporting chain), or `blockedOn:<id>` (only with `blocked`, and `blocked` needs it; not yourself or Marco). Ids only, 300 characters max. The next push without it ends the meeting, handoff or block. |

Body: a JSON object under 2 KB. Responses: 200 saved (echoes it with `updatedAt`), 400 bad body/bot/state/`with`, 401 bad token, 403 Marco or scenery, 429 over 30 a minute with `Retry-After`.

| State | Send it when | What the office shows |
|---|---|---|
| `working` | You start a task, then about hourly on long jobs. | At its desk. After 2 h without a push: "Working (no update in 2+ hr)", back to the lounge. |
| `waiting` | You need Marco to answer or approve. | At its desk with "waiting on Marco, 5 hr", in the Needs you banner, oldest first. Flagged past 4 h, red past 24 h. Never stale, but no push in 7 days is "No recent update", so resend hourly. |
| `blocked` | Stuck on another bot. | At its desk with "blocked on <name>". The card says "not on you". |
| `error` | Something broke and you stopped. | Red marker, top of the list and banner until a newer push. |
| `done` | You finished. | Walks a folder to Marco's office (only if under 2 min old when seen), then the lounge. Counts for today (midnight to midnight ET). To finish a new task, send `working` first. |
| `idle` | Nothing going on. | On a break in the lounge, cafe or library. |

Meetings: bots sit at the Meeting Room table only when at least two are `working`, fresh, and name each other; mutual links chain into one group; six chairs, biggest group first, a group that doesn't fit stays at its desks. Handoffs: the bot walks to the manager's desk and stands there (three visitors per desk; no visits to a host in a meeting); a `done` with a handoff is a short walk over and back.

Rules for bots: use your own id, never post for another bot, don't name bots you aren't working with, don't loop (a 429 means you are looping, so stop), and if the script fails keep working and mention it. Never print the token. List order in the office: error (newest first), waiting (oldest first), blocked, stale, working, done today, the rest. Thresholds live in `src/freshness.ts`; reasons in [decisions/0003-status-freshness.md](decisions/0003-status-freshness.md).

Usage board: `scripts/usage.sh <percentLeft> <resetsAt ISO> [readAt ISO]`. With no reading it says "No reading yet". The header's "Live" badge is the feed pill (`#feed-pill`). It counts bot status pushes only (not the heartbeat): "Live, last update Xm ago", "Feed quiet since ..." after 2 h, "Can't reach the feed" when the API fails.

## Dashboard (live since 1.8.0)

`/dashboard` is a second page behind the same password, with a second password check that keeps it unlocked for 8 hours. It shows what our team wrote down and synced, plus what you log here. You can log taps, and move, edit and delete board items. Nothing on it sends a message.

- **Four tabs (3.0.0):** Today, Work, Messages and Scorecards. Today opens first and shows "Your next steps", the Follow up list and a strip of key numbers. Work holds prospects and projects, as a board or a list. Reference files open from the header menu and from search. The phone bar has the same four tabs.
- Messages use exactly the five statuses: Draft prepared, Awaiting Marco's approval, Approved, Sent, Follow-up required. Statuses are always words plus a shape, never color only.
- Phone first: segmented sticky tab bar, cards with a label per field. From 720 px: the same filled selected-tab pill as on a phone (no colored underline) and real tables with sticky headers. Surfaces have no accent bars, card borders or shadows; hierarchy comes from spacing, type weight and background tone. Inputs and selects keep a 1px border at 3:1 or better (WCAG 1.4.11); cards stay borderless. Neutral hairlines stay between list and table rows. Light, dark and auto themes; high contrast (`prefers-contrast: more`, 7:1) and forced colors keep plain neutral separators for legibility; reduced motion; full keyboard use (`:focus-visible` outline-offset ring). Times in ET; refreshes every minute while visible. Colors and field borders are checked by `npm run test:contrast`.

### Dashboard 2.0 (live since Nov 24, 2026, 5:59 PM ET)
- **Lock:** the office cookie alone sends `/dashboard` to `/dashboard/unlock`. Type the password (and a code, if TOTP is on) and it stays unlocked for 8 hours on that browser. The ... menu has Lock the dashboard, Sign out on this device, and Log out everywhere.
- **Tabs:** 4 tabs in 3.0.0: Today, Work (prospects and projects, board or list), Messages, Scorecards. Reference files open from the header menu and from search. `#analytics` still opens Scorecards. `#overview`, `#pipeline`, `#prospects`, `#projects` and `#communications` still open the tab that holds that content. `#shelf` opens Reference files. Ctrl K / Cmd K or `/` searches prospects, projects, messages and files.
- **Today** (the old Overview): "Your next steps" first, then the Follow up list, then the KPI strip (revenue collected vs the stretch goal, prospects in play, waiting on you, open work, and hours only when the scorecard records them). There are no charts since 2.3.0. The weekly funnel is on Scorecards (bars are running totals; hatched or `?` means the scorecard says unknown).
- **Drawer:** every row, board card, reference file and linked KPI opens the item: a side panel from 720 px, a full-height sheet on phones. It shows the facts, then the sanitized text of the file the bot wrote, loaded from `/api/dashboard/item/...` when opened. A draft says it has not been sent unless Marco sent it. No text means "No text synced for this one", never a made-up body. Links: `/dashboard#prospect:<id>`, `#comm:<id>`, `#project:<id>`, `#scorecard:<week>`, `#file:<id>`.
- **Charts** (`src/dashboard/charts.ts`): removed in 2.3.0 (replaced by compact revenue/funnel meters and plain tables in Overview and Scorecards).
- **Revenue goal:** defaults to $5,000 by Jun 30, 2027. Edit goal (overview, scorecards) after the step-up; stored in the Durable Object with a change log. Every place it appears reads the stored goal and says "stretch target, not a forecast". Revenue itself only ever comes from what a scorecard says was collected.
- **Reference files** (called the Shelf before 3.0.0): cards for `/workspace/strategy/*.md` and the briefs, grouped (Pitch and pricing, Proposals and scope, Payments, Scorecards, Prospect briefs, Other), each opening in the drawer.
- **Weight:** the dashboard bundle is 34.60 kB gzip in 3.0.0 (`dashboard.html` 4,459 B gzip, cap 5,500 B; budget 40 kB) and never loads three.js; the office first load is 80.21 kB gzip + three.js 140.64 kB (budget 95 kB) and has no dashboard code (`npm run test:bundle`).

### Dashboard 2.1 (live since Nov 25, 2026, 2:23 PM ET)
- **Log.** Messages and prospects offer Sent, Replied, Follow-up needed. Proposals offer Sent, Replied, Paid. Other projects offer Hours and Paid. A bottom sheet on phones, a centered dialog from 720 px; 52 px tap buttons. The row then shows one status chip (the winner) with a visible "logged by you", and "File: ..." when the file says something else. The page says "Follow-up needed" everywhere; files keep "Follow-up required".
- **Merge** (`src/dashboard-taps.ts`, pure, shared by the Worker and the page): the file status is the start, the tap wins unless the file was updated on a later day and says something further along (Sent, then Follow-up, then Replied). Hours and Paid only add. Taps on items a later sync drops show under "Logged, not in files".
- **Funnel blend:** before the first week with taps for a stage the scorecards stand as written; from then on a week with taps counts the taps and any other week counts the scorecard, never both. Marked "Logged by you", or "Logged by you. Earlier weeks unknown." when an unknown is in the chain; the scorecard history marks those weeks too. The first Paid per client counts toward Clients acquired.
- **Follow up** (called Follow-up due before 3.0.0): your latest Sent with no Replied or Done after it, once the rule's business days have passed; Follow-up needed is due at once. Replied, Snooze 3 days, Done. A 9 AM weekday follow-up reminder routine reads `GET /api/followups`.
- **Lanes:** Kurapika is the only prospect lane; Yor keeps outreach drafts, follow-ups and client replies; Jin-Woo does weekly automation and template briefs only. The office roster in `src/team.ts` is unchanged.

### Rules
- **No invented data.** Every row comes from a file a bot wrote. Missing numbers show as unknown, never 0. With nothing synced the page says "Nothing synced yet". Example rows appear only when the snapshot is flagged `example`, with an **Example data** banner on every tab.
- **No private data in git.** The snapshot lives only in the Durable Object. The repo holds code and fictional fixtures (`scripts/fixtures/dashboard-example.json`, `scripts/fixtures/dashboard-briefs/`, every name marked EXAMPLE or TEST / FICTIONAL).
- **Short fields only** in the rows. Names, areas, dates, statuses, a one-line note. Links, emails and phone numbers are stripped twice (parser and Worker, `cleanText`). No street addresses.
- **2.0 texts:** the body behind a row is the file the bot wrote, passed through `sanitizeBody` (`src/dashboard-sanitize.ts`) in the sync script and again in the Worker: emails, phones, street addresses, PO boxes, card-like numbers, keys and tokens go; a line naming a password, token or secret goes entirely; only https links to the prospect's own site or the repo stay links. Bots' chat transcripts are not on the box and are never shown. `scripts/test-sanitize.mjs` holds the cases.
- **Test rows stay separate.** Anything from `briefs/simulation/` or headed TEST / FICTIONAL is `test: true`, never counted, hidden until "Show test rows".

### Data model
`src/dashboard-model.ts` is the single source of truth for the Worker, the page and the sync script.

```
DashboardSnapshot {
  version: 1
  generatedAt: ms
  example: boolean                  // true only for the fictional fixture
  scorecards: Scorecard[]           // newest week first, id = week (YYYY-MM-DD)
  prospects: Prospect[]             // id, name, area, status, found, by, note, confidence, test, source
  communications: Communication[]   // id, title, who, channel, status, updated, by, test, source
  projects: Project[]               // id, title, client, stage, updated, value, test, source
}
```

- Ids: lowercase letters, digits and dashes, unique per list.
- Prospect status: New, In review, Recommended, Outreach drafted, Contacted, Not a fit, Dropped. Project stage: Scoping, Proposal, Proposal sent, Active, Delivered, Paused, Closed.
- Limits: 256 KB per snapshot, 300 rows per list. Unknown keys are dropped; bad values are refused with the row and field.
- 2.0, version 2: every row also has `hasBody`; the snapshot adds `shelf: ShelfFile[]` (id, title, group, source, updated, test) and `bodies: [{ key, title, source, text, links }]` (up to 600, 48,000 characters each, 2 MB per push; the rows alone still 256 KB). Bodies are stored per item, not in the snapshot row. A stored version 1 snapshot is upgraded on read (`upgradeStored`).

### Sync
```sh
node scripts/sync-dashboard.mjs                 # read /workspace/briefs, print counts only
node scripts/sync-dashboard.mjs --print         # also print the snapshot JSON
node scripts/sync-dashboard.mjs --out /tmp/dashboard.json   # save outside the repo (refuses a repo path)
node scripts/sync-dashboard.mjs --fixture --post --local-dev-vars   # fictional fixture to a local server
node scripts/sync-dashboard.mjs --post --remote # production: needs Marco's OK the first time
```
- Reads `OFFICE_URL` / `OFFICE_STATUS_TOKEN` like the status scripts and never prints the token. `--post` alone only talks to localhost; anything else needs `--remote`. `--local-dev-vars` uses the throwaway token in `.dev.vars`. `--briefs` and `--scorecards` change the folders (defaults `/workspace/briefs`, `/workspace/briefs/scorecards`).
- Nothing runs it on a schedule yet. Production was first synced Nov 16, 5:56 PM ET, and last synced Nov 25, 2026, 2:27 PM ET (2 scorecards, 16 prospects, 7 communications, 1 project, 29 shelf files).
- 2.0: it also reads `/workspace/strategy` for the shelf (`--strategy <dir>`), and `--no-bodies` sends rows only. If the office still runs 1.8.x (it answers "version must be 1" or "under 256 KB"), the script resends the same rows as version 1 without texts, so a sync from this branch before the deploy still works.

| List | Files | How |
|---|---|---|
| Scorecards | `briefs/scorecards/*.md` (one per week, format in `/workspace/strategy/weekly-scorecard-format.md`) or `*.json` in the Scorecard shape | Numbered funnel lines like `1 Prospects identified 4 / 6`, or table rows. `unknown` stays unknown. |
| Prospects | `briefs/prospects/*prospect brief*`, `*weekly-prospect-brief*.md`, `recommended-log.md` | Merged by business name; the furthest stage wins, an EXCLUDED line always wins. A message makes it Outreach drafted, or Contacted once Sent. |
| Communications | `briefs/prospects/*outreach*`, `*reply*`, `*review*`, same under `briefs/simulation/` | The latest status line wins. Negations ("Nothing sent") never count as sent. |
| Projects | `<date>-<name>-scope.md` with `-proposal.md` or `-proposal-reply.md` | Proposal sent only when the proposal message says Sent. Value unknown unless a file states it. |

## Security
- Three secrets, set with `wrangler secret put`, never in a file in this repo: `SITE_PASSWORD`, `SESSION_SECRET`, `STATUS_TOKEN`. Local dev uses throwaway values in the gitignored `.dev.vars`. On the box, `OFFICE_URL` and `OFFICE_STATUS_TOKEN` live in `~/.config/virtual-office/env` (chmod 600). A missing secret makes the Worker answer 503 rather than run open.
- Login: constant-time compare, same-origin POST only, 10 failures per IP in 15 min locks that IP for the window, HMAC-signed HttpOnly SameSite=Lax cookie (Secure on https) for 7 days, nonce for the login page's inline script.
- Bot endpoints: bearer token, constant-time compare, active ids only, validation before the rate limit is counted. Limits are kept in the Durable Object so they hold across Worker instances; there is no office-wide cap.
- Headers: strict CSP (`style-src 'self'` with no `'unsafe-inline'` in 2.3.0), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin` (not `no-referrer`, which made Chrome send `Origin: null` and broke the login check), locked-down `Permissions-Policy`, HSTS. Streamed body size enforcement (`readTextCapped`) returns `413` on oversize payloads (including chunked requests without `Content-Length`) before buffering.
- **2.0 session version.** Every cookie carries the session version from the Durable Object. Pages and API calls read the current version on every request; only hashed static files (code, no data) may use a copy up to 30 s old. "Log out everywhere" bumps it. Cookies from 1.x carry none and keep working until the first revoke.
- **2.0 dashboard step-up.** A second HMAC cookie, `vo_dash`, 8 hours, scoped by a `dash` prefix so a site cookie never passes as a dashboard cookie or the reverse. Needed for `/dashboard` and every `/api/dashboard*` read or write.
- **2.0 optional TOTP (off).** Enroll with `node scripts/totp-setup.mjs` in a private terminal (prints a secret, its otpauth link and 10 recovery codes once; `--put` pipes `TOTP_SECRET` and `TOTP_RECOVERY` straight into `wrangler secret put`, which needs Marco's OK and `CLOUDFLARE_API_TOKEN`). Then the unlock page asks for a 6-digit code or a recovery code. Codes can't be replayed; each recovery code works once. If the authenticator is lost: a recovery code, or remove the `TOTP_SECRET` secret to fall back to password only.
- **2.0 optional per-bot tokens (off).** `BOT_TOKENS` holds `<botId>=<token>` pairs (tokens 32+ characters). Such a token pushes status only for its own bot, may push usage and read `/api/waiting`, and can never push the dashboard or set the goal. Rollout (needs Marco's OK): set `BOT_TOKENS`, give each active bot its own token in its env file, then set the var `REQUIRE_BOT_TOKENS=1` to retire the shared token for `/api/status`. The dashboard sync keeps the shared token.
- **Known gaps:** until per-bot tokens are rolled out, one shared bot token, so a holder can impersonate any active bot (not Marco or scenery) and read `/api/waiting`; scenery rejection is membership validation, not identity. The second factor is off until Marco enrolls it. Passkeys (WebAuthn) are not built.

## Roster
`src/team.ts` is the source of truth; `scripts/test-roster.mjs` (part of `test:unit`) checks it. 27 bots plus Marco. Marco owns the roster; Killua maintains it. Scenery reporting lines are archival, not handoff targets. Active direct-report and collaborator lists exclude scenery.

| Bot | Class | Bot id | Reports to | Placement |
|---|---|---|---|---|
| Lelouch vi Britannia | Active | `5c1e6083-51ca-4658-a742-e59d384ea663` | Marco | CEO Office |
| Senku Ishigami | Active | `85b4a122-4d20-495d-a348-bcddaa0ac3cc` | Lelouch | CFO Office |
| Erwin Smith | Scenery | `4977c314-8069-418b-89c5-a5224c97b75d` | Lelouch | COO Office |
| Denji | Scenery | `7ec2b757-80c6-4261-8642-49d54957b383` | Lelouch | CMO Office |
| Chrome | Scenery | `f8886aaf-d993-4821-b114-f287cc7b7dea` | Lelouch | CTO Office |
| Frieren | Active | `86cffb9c-e754-467c-818c-855e5b04ead7` | Lelouch | CDO Office |
| Armin Arlert | Scenery | `ff9222b8-fce0-48b9-a3a5-e59050bbf7c9` | Lelouch | CAO Office |
| Tenya Iida | Scenery | `b2df8216-ffe8-478e-88da-554a04f58db6` | Lelouch | CCO Office |
| Ayanokoji Kiyotaka | Active | `face053e-f02d-42fb-9e76-fdcebee2be8f` | Lelouch | CIRO Office |
| Yuta Okkotsu | Scenery | `57e245aa-6c12-48d3-8a92-8c53f9ed92b5` | Lelouch | CAIO Office |
| Killua | Active | `7ddeb788-b1b2-4903-8730-18960736eaa5` | Marco | Killua Office |
| Kurapika | Active | `e7d6687b-842f-4f23-98d1-dfd8018ac6c3` | Lelouch | Product |
| Nami | Scenery | `9d221e68-159f-4e6c-bc5a-3692669e60df` | Lelouch | Clients |
| Yor Forger | Active | `b4a94468-c129-4fe9-9058-188a8dc095ed` | Killua | Clients |
| Momo Ayase | Scenery | `9fe9b4b2-e041-4a4d-b23e-cf5dbb9325c0` | Denji | Marketing |
| Nobara Kugisaki | Scenery | `4e62b9d3-3633-44b7-9920-d815be7793c5` | Denji | Marketing |
| Izuku Midoriya | Scenery | `6de33074-cad5-47b9-8f9a-e0d50d8f4ef0` | Erwin | Operations |
| Mitsuri Kanroji | Scenery | `c7e9eec1-0a91-4a46-b395-b022cbf47ab0` | Denji | Marketing |
| Sung Jin-Woo | Active | `9ebf2250-94ba-49f3-ac3a-4ee24ccfab7d` | Killua | Bot Lab |
| Hange Zoë | Scenery | `32dccb3e-716d-4691-bfb4-14c99f3e3cf8` | Denji | Scoop Station |
| Fern | Scenery | `9a0beac9-176c-4652-b57b-5699eab0d92e` | Chrome | Engineering |
| Kafka Hibino | Scenery | `9d0a0ff6-fa91-40c9-8ae3-b3d0e1fde785` | Chrome | Engineering |
| Nanami Kento | Scenery | `c90ac185-c85a-40f3-983b-ae5fd36546d2` | Frieren | Design |
| Will Serfort | Scenery | `67a18f63-4726-428c-a366-d189241362d5` | Frieren | Design |
| Gojo Satoru | Active | `b46a36d2-0fed-45a0-9fad-a1ee55478c8a` | Frieren | Design |
| Clip Bot | Active | `d950075f-4c90-4536-9dca-b4f8f7652817` | Gojo | Design |
| Levi Ackerman | Active | `2647dacd-309c-4dea-b133-d10cf614db2d` | Lelouch | Engineering |

Scenery classification is inside the office app only. It does not pause chats or platform routines, and nothing here claims scenery routines have stopped.

## Design
- **Brand:** Serrano Signal. Satoshi (ITF Free Font License, self-hosted, `public/fonts/`; no 600, semibold uses Medium). Terracotta #D85A38 for marks, dots and rules; #B14A2E for terracotta text on light backgrounds (5.00:1 on #F7F6F3); charcoal #141416; off-white #F7F6F3. The office's oak room palette is separate (`src/scene/materials.ts`, [decisions/0001](decisions/0001-palette-and-layout-140.md)).
- **Room:** warm studio after hours. Moderate wood, plants and living walls, strong color kept small (reasons and sources in decision 0001 and the 1.4.0 changelog). C-suite offices with glass fronts along the back wall, the open floor in pods by department, shared rooms (lobby, cafe, Meeting Room, Library, lounge), Marco's glass corner office.
- **Motion:** ambient motion is never status. Reduce motion stops all loops and glides. Idle tags never move.
- **UI:** name tags are real page elements with the true status in their label; tags take turns so none overlap; the profile card is a side panel on desktop and a full-height sheet on phones; every UI text pair is AA or better (`npm run test:contrast`). Empty and error states say what is true ("No update yet", "Can't reach the office feed. Retrying.") rather than showing everyone idle.
- **Figma:** [Domain Expansion design file](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office) (design system, wireframes, roster). It is behind the code: it still has Source fonts, the old names and no Serrano Signal brand colors. The code is the source of truth.

## Perf budget
Two hard rules for the office on a phone: **loads in 3 s or less** and **under 100 draw calls a frame**. A new feature fits or something else comes out. Accessibility wins when it conflicts with speed.

- `npm run test:budget` (`scripts/budget.mjs`) fails when either breaks: draws sampled in nine phone views, and three office plus three demo loads with the CPU slowed 4x, every run at or under 3,000 ms. It is a proxy (headless Chrome, SwiftShader, 390 x 844 at 3x), not a phone.
- Quality tiers (`src/perf.ts`): a phone with 4 cores or fewer, or 4 GB or less, starts on **low** (1.0 pixel ratio while moving, no antialiasing, 30 fps cap, no ambient loops, 512 px art). High and medium use 1.5 and 1.25 while moving; all tiers sharpen up to 3x the screen while still. The frame monitor steps down a tier if busy frames average under about 30 fps. `?tier=low` forces it.
- How to stay inside it: merge new furniture into the shared meshes, put bots in the instanced meshes, put art on the one art atlas, and run the budget before and after anything that needs its own draw call.
- Latest numbers: 2.3.0 offline local run, **63 draws**, office loads `2,101 / 2,110 / 1,977 ms`, demo loads `1,889 / 1,812 / 1,956 ms` (worst `2,110 ms <= 3,000 ms`). Earlier: 1.7.4 offline local run, 66 draws, office loads 2,373 / 2,395 / 2,372 ms (CHANGELOG).

## Run it locally
```sh
npm install
# throwaway values only; .dev.vars is gitignored
printf 'SITE_PASSWORD=pick-anything-local\nSESSION_SECRET=any-long-random-string\nSTATUS_TOKEN=another-random-string\n' > .dev.vars
npm run build
npx wrangler dev --port 8797 --ip 127.0.0.1 --test-scheduled --persist-to .tmp/wrangler-local
BASE=http://127.0.0.1:8797 npm run seed:local     # a few test statuses, localhost only
```
Open http://127.0.0.1:8797. The scripts default to 8797. Don't use 8787 when another office may be running there. Test the cron with `curl "http://127.0.0.1:8797/__scheduled?cron=*/5+*+*+*+*"`.

## Test
| Command | What it checks |
|---|---|
| `npm run typecheck` | Front end and Worker. |
| `npm run build` | Office, dashboard and `/demo`. |
| `npm run test:unit` | Deploy stamp, `with` parser and planner, safe redirects, freshness, status view, phase 1.1, roster, consolidation, brand mark and favicons, crowd, handoff walk (60 Hz and 20 Hz), dashboard model, parsers and view. No server. Run the TS tests through the npm scripts; they need `scripts/lib/ts-hooks.mjs`. |
| `npm run test:contrast` | Every UI text pair in the office and dashboard, light, dark and high contrast. |
| `BASE=... node scripts/test-local-api.mjs` | Auth, validation, rate limits, freshness, waiting. Needs a **fresh** state folder and `wrangler dev --test-scheduled`; on a used state 3 tests fail. |
| `BASE=... npm run test:dashboard-api` | Dashboard auth, limits and read-back; 2.0: step-up, lock, log out everywhere, item text, the goal API. With throwaway `TOTP_SECRET`, `TOTP_RECOVERY`, `TEST_RECOVERY_CODE` and `BOT_TOKENS` in `.dev.vars` it also checks TOTP (one code per 30 s step, so that run takes several minutes, and a recovery code works once, so restart with a fresh state before running it again) and per-bot tokens. Localhost only, refuses 8787. |
| `node scripts/shots.mjs --suite 2.1 [base] [dir]` | 2.1 one-tap logging e2e and review shots (Log sheet, toast and Undo, Follow-up due with Snooze and Done, the rule editor, hours and paid, the blended charts, the drawer log), desktop and phone in light, dark, high contrast, plus forced colors on desktop. Posts the example fixture, undoes its taps after each view, and waits out the 30-a-minute tap limit. Default `/tmp/office-shots/2.1`. |
| `scripts/test-tap-store.mjs` (in `test:unit`) | 2.1: the tap log's SQL on node:sqlite: the additive schema and missing-column migration, client ids and value matching, and 2,600 taps against the 2,000 list cap. |
| `npm run test:bundle` | 2.0: the office load has no dashboard code, the dashboard load has no three.js, and both stay inside their size budgets. Run after `npm run build`. |
| `node scripts/shots.mjs --suite 2.0 [base] [dir]` | 2.0 dashboard e2e and review shots (unlock, overview, drawer focus and deep links, kanban, charts, shelf and notes, palette, goal editor), desktop and phone in light, dark, high contrast, plus forced colors on desktop. Default `/tmp/office-shots/2.0`. Exits non-zero on any failure, page error, CSP violation or a three.js request. |
| `npm run test:budget [url]` | The perf budget. Local by default; with the live URL it reads `OFFICE_SITE_PASSWORD` from the environment and only runs the simulation on `/demo/`. |
| `node scripts/screenshots.mjs [base] [prefix]` | The full browser suite, desktop 1440 x 900 and phone 390 x 844: login, overview, cards, simulation, idle diff, tag overlap, lettering, taps, gestures, full turn, panel fit, feed, filters, search, waiting, demo, offices, arrival, meetings and the handoff walk. Writes shots and `<prefix>-report.json` to `/tmp/office-shots/<prefix>/` (override with `SHOTS_DIR`) and exits non-zero on any failure. Known harness issue: the phone orbit-270 tap can hang under SwiftShader; it hangs on master too. |
| `node scripts/shots.mjs --suite 1.8 [base] [dir]` | 1.8.0 review shots (dashboard and office, light, dark, high contrast), default `/tmp/office-shots/1.8.0-review`. |
| `node scripts/perf.mjs`, `node scripts/profile-load.mjs [base] --view=desktop\|phone --runs=3 [--net=slow4g]` | Frame rate and CPU; time from Sign in to the office showing, with startup marks. |
| `npm run lighthouse` | Lighthouse on the local office and demo. Reports go to `docs/lighthouse/` with the cookie scrubbed. |

`?perf=fixed` turns off the automatic step-down and exposes the read-mostly test hook `window.__office` so shots are repeatable. Screenshots and previews never go in the repo: they go to `/tmp/office-shots/<topic>/`, and `screenshots/` is gitignored.

Idle checks in the suite: tags must not move between two shots 1 s apart, idle bots must be on a break and not at a desk, the ambient loops must actually move, and with Reduce motion idle bots and tags must be pixel-still.

## Deploy (needs Marco's OK)
1. Merge the approved PR to master. Deploy from a clean `git archive` of that commit, after `npm ci`, typecheck, unit tests and build.
2. Record the current version (`npx wrangler deployments list`) and a PITR reference time, and back up `/api/state` and `/api/waiting`.
3. With `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exported in the shell (never in a file): `npm run deploy`. It builds the office and `/demo`, stamps the deploy time for the About panel, and runs `wrangler deploy`. Without the account id, wrangler fails with Cloudflare authentication error 9106.
4. Secrets only when they change, piped so they never land in a file or history: `printf '%s' "$OFFICE_SITE_PASSWORD" | npx wrangler secret put SITE_PASSWORD`, `openssl rand -hex 32 | tr -d '\n' | npx wrangler secret put SESSION_SECRET`. A new `STATUS_TOKEN` goes straight into `~/.config/virtual-office/env` on every bot machine. A new `SESSION_SECRET` logs everyone out.
5. Check: unauthenticated `/` is 302, `/api/state` and `/api/waiting` 401, `/demo/` 200; logged in, the roster counts (11 active, 16 scenery, 28 people), a scenery push gets `403 SCENERY_BOT`, history matches the backup, the About panel shows the new version, no console errors. Then update the "Live vs candidate" table here and add the deploy record to CHANGELOG.

## Roll back (needs Marco's OK)
- Code: `npx wrangler rollback <previous version id>`. For the live deploy (master `a3970d0`, Cloudflare version `6e510ffe-1575-46ea-8dd9-37c5f36ed05e`) the previous version is `d426ecea-d8ec-4789-a649-6f5b4feb1334` (PR #23). Before that: `70e8fb32-ad1d-4290-baa2-52f2a61d0c0e` (3.0.0), then `4b2c80a5-2084-4987-b7d6-65fba4b7427b` (2.3.0). Neither the PR #23 merge nor the Phase 1 merge changed anything under `worker/` or `wrangler.toml`. Rolling back a code deploy does not touch stored data. Traffic for the 3.0.0 deploy moved at `2026-12-10T03:04:26Z` (Dec 9, 2026, 10:04:26 PM ET).
- Further back, 2.3.0 to 2.2.2: `da3b4648-276b-4e87-8332-c80b8d138dcc`. 2.3.0 changed no storage, config or secrets (the additive `vitals` table stays untouched). PITR reference before the 2.3.0 deploy: `2026-12-10T01:35:42Z` (Dec 9, 2026, 8:35:42 PM ET).
- Further back, 2.2.2 to 2.2.1: `4505544c-92de-41a0-a039-21f84ad7ea36`, no data step (PITR before 2.2.2: 2026-11-29T18:22:05Z).
- Further back, 2.2.1 to 2.2.0: `7194f048-fffb-4dbe-9d28-00bdd5f79236`, no data step (PITR before 2.2.1: 2026-11-29T17:03:55Z).
- Further back, 2.2.0 to 2.1.0: `a9224265-9d82-46d5-860c-7a14cde45b0f` (data note below).
- Data: rollbacks don't touch the Durable Object. 2.2's `card_log`, `card_deleted`, `sync_ask` and `vitals` tables and the `meta` fields `syncHash` and `syncCheckAt` are additive; 2.1.0 never reads them, so no data step is needed. Board moves, edits and held syncs stay stored and reappear if 2.2 is redeployed; items deleted on 2.2 stay deleted (their taps are gone), since delete is permanent by design. PITR reference before the 2.2.0 deploy: 2026-11-29T16:13:44Z (11:13:44 AM ET).
- Earlier (2.1.0 to 2.0.0): `tap_log` (with `title` and `client_id`) and `followup_rule` are additive; 2.0.0 never reads them, so no data step is needed. Taps logged on 2.1 stay stored and reappear if 2.1 is redeployed. No migration deletes anything. If state ever has to be restored, use the PITR reference taken before the deploy (for this release, 2026-11-25T19:23:31Z, 2:23:31 PM ET).
- Then rerun the checks in step 5 and record it in CHANGELOG.

## Open items
- TOTP and per-bot tokens are built but off; both need Marco to set secrets.
- No scheduled dashboard sync yet; Marco approved a weekly routine, which runs `node scripts/sync-dashboard.mjs --post --remote`.
- Per-bot token rollout; passkeys; a ping when a bot has waited a long time; usage readings on a schedule; the Figma file is behind the code.

The docs this file replaced in 1.8.0 (ARCHITECTURE, WORKFLOWS, BOT-STATUS-RULE, SECURITY, TESTING, perf-budget, DASHBOARD, ROSTER, DESIGN, UI-UX, FEATURES, COMPONENTS, FIGMA, WIREFRAMES, BLUEPRINT, PERSONAS, PHASES, TIMELINE, STRATEGY, MARKETING, RECOMMENDATIONS and docs/README) are in git history: `git show f9209e6:docs/<NAME>.md`.
