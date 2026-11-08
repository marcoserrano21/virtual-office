# Testing

## What I run
`npm test` runs `test:unit`, `test:contrast`, `test:budget` and the screenshot script in a row and stops at the first failure.

0. `npm run test:unit`: the deploy stamp test, then (1.5.0) `scripts/test-with.mjs`, which checks the `with` parser and the gathering planner in `src/with.ts`: good and bad meeting and handoff values, the handoff chain rule, the 6 meeting seats, mutual naming, whole groups only and 3 visit slots per desk. `npm run test:contrast` (1.4.0): every UI text color pair in `src/style.css`, day and night, must be 4.5:1 or better (WCAG AA, formula from W3C Understanding SC 1.4.3). `npm run test:budget`: the perf budget check, see `docs/perf-budget.md`. Since 1.4.0 it samples nine views: overview, open floor, C-suite row, lounge, Killua's office, Meeting Room, Library, turned 180 degrees, and the simulation.
   `npm run test:budget` takes a URL too (1.5.1). With no URL it checks local `wrangler dev` and reads the password from `.dev.vars`. With the live URL (`npm run test:budget -- https://virtual-office.marcoserrano.workers.dev`) it reads `OFFICE_SITE_PASSWORD` from the environment, the same way the screenshot script does, and never prints it. It only logs in and runs the in-browser simulation on `/demo/`, so it never pushes a status.
1. `npm run typecheck`: front end and Worker.
2. `npm run build`: Vite build of the office and of `/demo`.
   Before the screenshots on a fresh local setup: `npm run seed:local` pushes a few test statuses (working, waiting, error, done) into the local dev office so the feed and the waiting marker have something real to show. Local only, it refuses any other host.
3. `node scripts/screenshots.mjs [baseUrl] [prefix]`: headless Chrome, two sizes:
   - desktop 1440 x 900
   - phone 390 x 844 at 2x pixel ratio

   For each size it saves:
   - `1-login`: the login page before typing (the password field is never captured while filled in).
   - `2-overview`: the office after login.
   - `3-card`: a bot card open.
   - `4-simulation`: the simulation running.
   - `5a-idle` and `5b-idle`: two shots one second apart with everyone idle.
   - `6-cafe`, `6-meeting`, `6-library`, `6-killua-office` and `7-lounge`: close-ups of the shared rooms and Killua's office (1.4.0; `6-cafe` was `6-breakroom`). Each runs the tag overlap and lettering checks.
   - `8-feed`, `9-filters`, `10-search`, `11-waiting`, `12-aboutme`, `13-afterhours`: the round 2 features.
   - `14-demo`: the public demo.
   - `15` to `18`: the round 3 shots (C-suite office, open floor, Gojo, Yor, every card tab).
   - `19-intro-start` (1.5.0): the first frame of the arrival, held with `?intro=hold`.
   - `20-lobby` and `21-door` (1.5.0): the lobby and the main door up close.
   - `22-office-NN-<role>` (1.5.0): each of the ten C-suite offices up close, with its draw calls.
   - `23-sim-meeting`, `24-handoff-walk` and `25-handoff-at-desk` (1.5.0): a simulated meeting in the Meeting Room, and a handoff walk to the manager's desk and the bot standing there.

   It also writes `<prefix>-report.json` with the idle pixel diff and the checks below, and exits with an error if any of them fail.
4. `node scripts/perf.mjs [baseUrl] [label]`: frame rate, draw calls and CPU with 4x CPU throttle. `--settle=12000` waits longer before measuring, `--scenario=idle` runs only idle and hidden.
5. `npm run lighthouse`: Lighthouse on the local office (logged in) and `/demo`, mobile and desktop. JSON and a summary go in `docs/lighthouse/`. The session cookie is scrubbed from the saved reports.
6. `node scripts/profile-load.mjs [baseUrl] --view=desktop|phone --runs=3`: time from clicking Sign in to the office showing, with the timing marks from startup. `--profile=1` adds a CPU profile.

## Checks in the screenshot script
- Tag overlap: no two visible name tags may overlap on screen. Checked in the overview, both close-ups and during the simulation.
- Lettering: no furniture and no bot may sit on a room's name on the floor.
- Tap test: one synthetic tap on Killua's tag must open Killua's card on the first try. On the phone this is a real touch tap. If Killua's tag is hidden because a higher-priority tag (like a waiting bot) has that spot, the test taps the bot that owns the visible tag instead and says so in the report.
- Round 2: the feed shows items, turning on a filter keeps the draw calls the same (66 before and after in 1.3.1, 57 in 1.3.0, 72 in 1.2.0) and fades the other tags, search finds results, the waiting card's Open chat link is `grokbot://app/v1/agent?id=<that bot's id>`, the About Me card opens with its 6 project chips, and after hours switches the theme to night.
- Demo: the banner says "Sample data. Not live.", no real bot id appears anywhere in the page, the real office still redirects to login (302) and the API still says 401.
- Phone gestures, with real touch events: a one-finger drag must turn the view (1.3.1, it used to slide it) without moving what you're looking at and must not open a card, two fingers dragging together must slide the view, a pinch out must zoom in, a pinch in must zoom out, and zoom must stay inside its limits. Then one tap on a bot's body (not its tag) must open that bot's card. Since 1.3.0 the script zooms to the open floor before that tap, because fully zoomed out on the bigger floor every body sits under a tag. Since 1.3.1 it also skips a body that another bot's body overlaps on screen, because the one in front rightly wins that tap (the first 1.3.1 run picked Ayanokoji where Kafka stood in front, and got Kafka). With Reduce motion on, the view must stop the moment the finger lifts.
- The full turn (1.3.1), desktop and phone: turn to 0, 90, 180 and 270 degrees from the starting view. At each angle no tag overlaps, nothing sits on a room's lettering, no tag covers a bot, and one tap on a showing tag opens that bot's card. Then the compass button (and R on desktop) has to bring the view back to 0.
- Panel fit (1.3.1): at 320, 360, 390 and 430 wide it opens search, filters, settings, help, about, the bot list, the activity feed and every tab of a bot's card and my card. It fails if any visible element pokes past its panel or the screen, or if text is wider than its own box.
- Tag turns (1.3.0): the idle overview is watched for 40 seconds, sampled every half second. Every bot's tag has to show at least once, and no two tags may overlap in any sample.
- Round 3: shots of a C-suite office (`15-csuite`), the open floor (`16-openfloor`), Gojo and Yor up close (`17-gojo`, `17-yor`), and every tab of the card for Lelouch, Gojo, Will (Rohan before 1.5.0), Momo, Yor, Killua, Izuku and me (`18-card-<name>-<n>-<tab>`). The card's keys are checked (right arrow moves tabs, down moves through items, Tab stays inside the card, a Team name jumps to that bot, Esc closes) and Skills must have no ratings.

- 1.5.0: the lobby, the main door and each of the ten offices are shot up close and their draw calls go in the report. The arrival has to hold its first frame with `?intro=hold` and end on the normal overview after a skip. With field: the script stages a meeting (Lelouch and three of his reports name each other), and four bots have to be seated at the Meeting Room table. Then it stages a handoff from Yor to Killua: she has to walk and then arrive at his desk. It uses Yor because her manager isn't in the meeting, and a bot never visits a host who is in a meeting. Any of these missing fails the run.

1.6.1 results, Nov 2, 2026, about 5:20 to 5:34 PM ET: typecheck, build, `npm run test:unit` (deploy stamp, `with` 33/33, `safeNext` 37/37, freshness 50/50, status view 19/19, phase 1.1 19/19), `npm run test:contrast` (48/48) and `scripts/test-local-api.mjs` (17/17 on a local `wrangler dev`, port 8797, fresh state) all passed on the branch, then again on `master` after the merge. Live checks and the live budget run are in `docs/CURRENT-STATE.md`.

1.6.0 results, Nov 2, 2026, about 4:45 to 4:52 PM ET: after Marco's calls (waiting gets "No recent update" after 7 days, office-wide cap dropped), typecheck, build, `npm run test:unit` (deploy stamp, `with` 33/33, `safeNext` 37/37, freshness 50/50, status view 19/19), `npm run test:contrast` and `scripts/test-local-api.mjs` (14/14 on a local `wrangler dev`, port 8797, fresh state) all passed on the branch, then again on `master` after the merge and after folding in PR #1. Live checks and the live budget run are in `docs/CURRENT-STATE.md`.

Local results from Nov 2, 2026, about 4:35 PM ET, branch `phase1-status-freshness` after Armin's and Chrome's review fixes and the R1 backfill fix (not deployed, local only): typecheck and build pass. `npm run test:unit` passes: deploy stamp pass, `with` 33 of 33, `scripts/test-freshness.mjs` 47 of 47 (adds DST midnights, the exact 4h and 24h lines, future timestamps, since keep and reset, the Live badge at exactly 2h, the roster-sized office cap with 25 bots at 30 plus a quiet bot and a noisy bot's 31st, the read-side Marco filter, the PRAGMA check and the `since_` backfill from the start of the current run in history) and `scripts/test-status-view.mjs` 19 of 19 (chips by kind, the "No update" chip, no counts when the feed failed, summary, needs ordering and ties, clock skew, `withoutLeads`). `npm run test:contrast` passes. Against a local `wrangler dev` on 127.0.0.1:8797 with a fresh state folder, `scripts/test-local-api.mjs` passed 14 of 14 (adds blocked without blockedOn is a 400, a new state resets since, `/api/waiting` cache headers, 405 with `Allow: GET` on the read endpoints, and 25 bots x 30 in one minute with the quiet bot getting a 200 and the noisy bot's 31st a 429). Migration check on a temp port and folder: on master's code Denji pushed waiting then a waiting keepalive, and Kurapika went waiting, working, waiting, then a keepalive. Starting this branch on the same folder, `/api/waiting` gave Denji's first push and Kurapika's second waiting push as `since`, not the keepalives, and a keepalive after the upgrade kept it. Screenshots retaken: `screenshots/p1-*`, plus `p1-local-*-5-filter-chips` (chips read Working 2, Waiting 2, Blocked 1, Error 0, Idle 0, No update 21 on the seeded local office). Budget (local, `npm run test:budget -- http://127.0.0.1:8797`, the headless proxy, not a real phone): BUDGET OK, max 62 draws per phone frame (< 100), office loads 2526, 2451, 2176 ms and demo loads 2272, 1986, 2217 ms with the CPU at 4x, worst 2526 ms (<= 3000).

Results from Nov 2, 2026, 1.5.1 (deployed 2:48 PM ET as Cloudflare version 179c8145-a3c7-4085-97ba-e4e717e80a59): `npm run test:unit` passes (deploy stamp pass, `with` parser and planner 33 of 33, including the new Kafka to Chrome handoff case), `npm run test:contrast` passes (every pair AA), typecheck and build pass. The budget check ran against the live site at 2:48 PM to 2:49 PM ET and passed: 64 draw calls max, office loads 2,896 / 2,669 / 2,524 ms, demo loads 2,400 / 2,852 / 2,799 ms. Details in `docs/perf-budget.md`. Live checks after the deploy: `/` sends you to `/login`, `/api/state` says 401 without a session, a wrong password stays on the login page, the right one opens the office, and the About panel says Version 1.5.1. The screenshot script was not rerun for 1.5.1.

Local results from Nov 1, 2026, 1.5.0 (`screenshots/v150-report.json`, local `wrangler dev`, run before the deploy; 1.5.0 was deployed Nov 1, 2026 as Cloudflare version c53dde84-34a5-4c1c-bee5-c202c796ca55): the run exits 0, and everything passes on desktop and phone. Unit tests: deploy stamp pass, `with` parser and planner 32 of 32. Contrast: every pair AA. Idle: 0 tag pixels changed (desktop and phone), and with Reduce motion 0 pixels changed. Tag turns: desktop 4 hidden at the start, phone 10, every tag showed within 40 seconds, 0 overlapping samples. Full turn draw calls: desktop 65 / 54 / 58 / 61, phone 61 / 55 / 54 / 65. Every turn has 0 tag overlaps, nothing on the lettering, and its tap passes. The compass and `R` pass. Phone gestures, the glide stopping under Reduce motion, and the body tap pass. Close-ups:

| | Desktop draw calls | Phone draw calls |
| --- | --- | --- |
| Lobby | 44 | 47 |
| Main door | 39 | 38 |
| Offices (CEO, CMO, COO, CFO, CTO, CDO, CIRO, CAIO, CAO, CCO) | 31, 29, 23, 23, 23, 23, 23, 23, 23, 26 | 32, 32, 32, 30, 30, 27, 27, 27, 27, 27 |
| Meeting with 4 seated | 44 | 45 |

The handoff walk and arrival pass on both. The arrival holds and skips, and the panels fit (15 panels at 320, 360, 390 and 430 wide, 0 with problems). The demo passes. The cards for Will and Momo pass, with no ratings. The first run of the day showed the meeting but no handoff walk, because the handoff used Nami, whose manager was in the meeting. The script didn't check for the walk back then, so the missing walk didn't fail the run. That run also froze for minutes in the CAO and CCO close-ups. The freeze was the render loop doubling (see `docs/CHANGELOG.md`, 1.5.0, Fixed). Both are fixed, and this run is after the fixes.

Local results from Oct 30, 2026, 1.3.1 (`screenshots/v131-report.json`): the run exits 0, everything passes on desktop and phone. Tag turns are the same as 1.3.0 (desktop 3 hidden at the start, phone 13, every tag showed within 40 seconds, 0 overlapping samples). Phone gestures: one finger turned the view 61 degrees and kept the target, two fingers slid it, no card opened. Fit check: 15 panels at each of 320, 360, 390 and 430 wide, 0 with problems. Full turn:

| Turned | Desktop draw calls | Desktop tags shown | Phone draw calls | Phone tags shown | Tag overlaps, lettering, bots on lettering | Tap after the turn |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 66 | 23 | 66 | 15 | 0, 0, 0 | pass |
| 90 | 58 | 21 | 54 | 14 | 0, 0, 0 | pass |
| 180 | 58 | 22 | 52 | 14 | 0, 0, 0 | pass |
| 270 | 60 | 26 | 63 | 15 | 0, 0, 0 | pass |

The compass brings the view back to 0 on both, and `R` does on desktop.

Local results from Oct 30, 2026, 1.3.0 (`screenshots/v130-report.json`): all pass on desktop and phone, 0 tag overlaps, nothing on the lettering, one tap opens the right card, card keys pass, no ratings. Tag turns: desktop had 3 tags hidden at the start (Erwin, Armin, Iida), phone 13, and on both every tag showed within 40 seconds with 0 overlapping samples.

Local results from Oct 30, 2026, 1.2.0 (`screenshots/local-report.json`): all pass, including round 2 and the demo checks, on desktop and phone, with 0 tag overlaps and nothing on the lettering.

## The idle checks (1.4.0)
Since 1.4.0 bots move on purpose even when nothing happens: working bots type, waiting bots do the look-busy loop at their desks, and idle bots relax in the lounge, the cafe or the library nook. That is ambient motion, not status. So the old "idle bots must be pixel-still" rule moved behind Reduce motion, and new checks make sure status never moves. Together they are stricter than before:

- **Tags hold still.** Two snapshots 1 s apart: every name tag must have the same text, the same state classes, and the same position when it shows in both. The tag pixels, with bot bodies and TV pictures cut out, must not change at all (0 px).
- **Place follows the real status.** No bot whose real pushed status is idle may be at a desk. Each idle bot must be on a break (lounge, cafe, library nook, or Killua in his own armchair).
- **The loops must actually run.** Over 2.5 s, the pixels of the bots on a break and the waiting bots have to change. If nothing moved, the check fails.
- **Reduce motion is strict.** With Reduce motion on, idle bots and every tag must be pixel-still (0 px), with only the TV pictures and working bots cut out. This is the pre-1.4.0 rule, now on the setting that promises it.

Local results from Oct 30, 2026, 1.4.0 (`screenshots/v140-report.json`):

| Check | Desktop 1440 x 900 | Phone 390 x 844 |
|---|---|---|
| Tag pixels changed, bots and TVs cut out | 0 of 15,650 | 0 of 37,394 |
| Tag text, state and position identical | yes | yes |
| Idle bots at a desk | 0 | 0 |
| Ambient loops moving (20 bots) | 1,761 px changed | 931 px changed |
| Reduce motion, idle bot and tag boxes | 0 of 48,581 | 0 of 56,719 |
| Whole frame (TVs, screens, loops included) | 1,309 of 1,296,000 (0.10%) | 893 of 1,316,640 (0.07%) |
| Tags hidden at start / never shown in 40 s / overlap samples | 4 / 0 / 0 | 11 / 0 / 0 |

Real statuses in that run: 19 idle, 4 working, 1 waiting, 1 done, 1 error. Of the idle bots, 14 were in the lounge and 5 in the cafe.

Turning the office all the way around, every 90 degrees, had 0 tag overlaps and nothing on the lettering at every stop. Draw calls per stop:

| Turned | 0 | 90 | 180 | 270 |
|---|---|---|---|---|
| Desktop | 68 | 57 | 61 | 64 |
| Phone | 64 | 58 | 57 | 68 |

Everything else in `npm test` passed too: the unit checks, the contrast check (lowest 5.44:1), the budget (64 draws, slowest phone load 2,479 ms), tag and body taps (including Killua in his office), phone gestures, the Settings and card fit at 320, 360, 390 and 430 px wide (15 panels each, 0 problems), round 2 and round 3 keyboard checks, and the demo checks.

## The idle diff
The point: when everyone is idle, nothing should move. The script compares the two idle shots pixel by pixel. It reports the whole frame and, separately, the boxes around every bot and tag. The rest of the frame is allowed small changes from things that are supposed to move (research screens, TVs, server LEDs, the clock).

Since 1.1.1 idle bots hang out near the TVs, so some bot and tag boxes cover a TV picture. The script also reports the bot and tag boxes with the TV pictures cut out, and that number must be zero.

Since 1.3.0 the boxes of working bots are cut out of that number too. Working bots type at their desks on purpose, and behind a see-through tag that shows up as changed pixels. Idle bots still count.

Local results from Oct 30, 2026, 1.3.1:

| Size | Whole frame changed | Bot and tag boxes changed | Same, TV pictures and working bots cut out |
| --- | --- | --- | --- |
| Desktop | 201 of 1,296,000 px | 19 of 56,457 px | 0 of 51,324 px |
| Phone | 62 of 1,316,640 px | 18 of 52,685 px | 0 of 49,486 px |

Local results from Oct 30, 2026, 1.3.0:

| Size | Whole frame changed | Bot and tag boxes changed | Same, TV pictures and working bots cut out |
| --- | --- | --- | --- |
| Desktop | 416 of 1,296,000 px | 16 of 56,457 px | 0 of 51,324 px |
| Phone | 302 of 1,316,640 px | 96 of 52,685 px | 0 of 49,486 px |

Local results from Oct 30, 2026, 1.2.0:

| Size | Whole frame changed | Bot and tag boxes changed | Same, TV pictures cut out |
| --- | --- | --- | --- |
| Desktop | 252 of 1,296,000 px | 22 of 64,276 px | 0 of 62,915 px |
| Phone | 56 of 1,316,640 px | 15 of 64,572 px | 0 of 63,892 px |

Local results from Oct 29, 2026, 1.1.1:

| Size | Whole frame changed | Bot and tag boxes changed | Same, TV pictures cut out |
| --- | --- | --- | --- |
| Desktop | 255 of 1,296,000 px | 16 of 66,272 px | 0 of 65,383 px |
| Phone | 58 of 1,316,640 px | 30 of 56,570 px | 0 of 55,144 px |

Earlier local results, 1.1.0:

| Size | Whole frame changed | Bot and tag boxes changed |
| --- | --- | --- |
| Desktop | 687 of 1,296,000 px | 0 of 28,717 px |
| Phone | 121 of 1,316,640 px | 0 of 26,778 px |

Live results on https://virtual-office.marcoserrano.workers.dev, Oct 29, 2026 (full numbers in `screenshots/live-report.json`):

| Size | Whole frame changed | Bot and tag boxes changed |
| --- | --- | --- |
| Desktop | 678 of 1,296,000 px | 0 of 28,717 px |
| Phone | 110 of 1,316,640 px | 0 of 26,778 px |

## Status push test
1. Set Killua to idle, load the page, see Killua in the lounge.
2. `scripts/status.sh 7ddeb788-b1b2-4903-8730-18960736eaa5 working "Testing the status push"`
3. Within one poll (15 seconds), Killua walks to his desk. Since 1.4.0 that desk is in his own corner office at the far right of the back row, not the Product pod.

Result locally: Killua started walking on the next poll and was seated at the desk 15 seconds after the push. Screenshot: `screenshots/local-desktop-6-goji-working.png`.

Live: pushed Killua `idle` / "Office online" with `scripts/status.sh` (reading `~/.config/virtual-office/env`). `/api/state` returned it and the card (still named Goji back then) showed "Office online, last updated just now, Thu, Oct 29, 10:41 PM ET". Screenshot: `screenshots/live-desktop-6-goji-online.png`.

New bots, Oct 30, 2026, 1.3.0, local: `npm run seed:local` pushed `working` for Gojo (`b46a36d2-0fed-45a0-9fad-a1ee55478c8a`) and Yor (`b4a94468-c129-4fe9-9058-188a8dc095ed`). Both got 200, and both show in the feed and walk to their desks (`screenshots/v130-desktop-2-overview.png`). The same pushes to an unpatched 1.2.0 (62bff04) got 400, which is why the server change from the live hotfix has to ship with this version.

## Auth checks (curl)
- `/` without a session: 302 to `/login`.
- `/api/state` without a session: 401.
- `/api/status` without the token: 401.
- Bad state: 400.
- Correct login: 303 with a session cookie, then `/api/state` is 200.

## Notes
- `?perf=fixed` turns off the automatic quality step down and exposes a small test hook (`window.__office`) so screenshots are repeatable. The hook only reads, except `focus()`, which moves the camera for the close-ups.
- Headless Chrome here renders with a software GPU, so it is slow. Animations step with real time, so bots still arrive on time.

## Round 2 perf and Lighthouse (Oct 30, 2026)
Perf: `screenshots/perf-v120.json` and `screenshots/perf-v120-idle-settled.json`, compared with a fresh run of 1.1.1 (commit 3269320) on the same machine the same day, `screenshots/perf-v111-rerun.json`. The table is in the CHANGELOG under 1.2.0.

Lighthouse: `docs/lighthouse/2026-10-30.md`.

### 1.3.1 live check (Oct 30, 2026, about 9:40 AM ET)

Deployed from commit d160fe5, Cloudflare version 39d4ad0c-56ac-42fe-937e-196efbbf5bec. Checked on the live site with a throwaway Playwright script (deleted after).

- Login works. No console errors or page errors on desktop or phone.
- /api/state lists Marco plus the 25 anime bots. Statuses came through as they were (14 waiting, 11 idle), and the header says the same.
- About shows Version 1.3.1 and Last deploy Fri, Oct 30, 9:36 AM ET.
- Phone Settings sits inside the screen (14 to 376 px on a 390 px screen) with no side scroll.
- Phone turned to 0, 90, 180 and 270: 0 furniture or bots on the lettering bands at every angle, and the walls fold at 90 and 180.
- A real one finger drag turned the view (0 to 283 degrees) without opening a card. Tapping Senku after that opened the right card. The compass took it back to 0.
- Screenshots: `screenshots/v131-live-*`.


## Consolidation v3 (deployed Nov 7, 2026, 11:29 PM ET as Cloudflare version a920651a; local results below)

The results in this section are local/offline and were the pre-deploy gate. Production checks after the deploy are in `docs/CURRENT-STATE.md` with VERIFIED / INFERRED / NOT VERIFIED labels.

### 1.7.0 follow-up (Nov 7, 2026 ET; local/offline)

Scenery cards now say "No operational status (scenery)" instead of "This bot has never sent a status"; active bots keep the old wording. New unit case in `scripts/test-phase11.mjs` (now 20) and a Chrome-card assertion in `scripts/test-consolidation-browser.mjs`. From a clean archive of the commit: typecheck pass, unit **193/193** (deploy 11, with 33, safe-next 37, freshness 50, status-view 19, Phase 1.1 20, roster 14, consolidation 9), contrast **48/48**, local Worker API **19/19** on a fresh :8798 state, focused desktop/phone browser **16/16**, build pass.

`test:unit` now includes adapted Phase 1.2 canonical-roster tests and isolated SQLite-backed OfficeState tests. The 1.7.0 run covered 10 active / 17 scenery / 27 bots. As of 1.7.2 (built, not deployed) those tests expect 11 active and 16 scenery, with Ayanokoji active and the other scenery pushes still rejected. They also cover original identity/looks/metadata, archival relationships, active reports-to, Levi, unique finite desks, active-only routing and demos, scenery waiting/error/history/today/health exclusion, preserved stored rows and archived history, old lifecycle behavior, explicit simulation guards, and client approval wording. The Cloudflare DurableObject base class is shimmed in the SQLite tests; SQL queries and actual OfficeState methods execute unchanged against Node SQLite. This is not live Durable Object verification.

`test-local-api.mjs` runs ONLY on localhost, with BASE explicitly set to :8797. Legacy scenery senders in positive cases were replaced by approved active bots. Full-load rate case is now 9 active busy bots ×30 plus one quiet bot, with the same per-bot 31st-request rejection and usage cap. Unit counter tests still cover arbitrary 40-bot load without an office-wide cap.

Screenshots and budget scripts use headless Chrome + SwiftShader. Results are local proxies, not real-device or production claims. Office budget is strictly fewer than 100 draws and no more than 3,000 ms; 60 draws applies only to new client builds, not this office.

### Final verification results (Nov 7, 2026 ET; local/offline only)

| Check | Passed | Failed | Evidence |
| --- | ---: | ---: | --- |
| Unit (deploy 11, with 33, safe-next 37, freshness 50, status-view 19, Phase 1.1 19, roster 14, consolidation 9) | 192 | 0 | `/home/box/v3-unit-final.log` |
| Contrast | 48 | 0 | `/home/box/v3-contrast-final.log` |
| Local Worker API on fresh :8798 state | 19 | 0 | `/home/box/v3-api-final.log` |
| Focused desktop/phone consolidation browser cases | 16 | 0 | `/home/box/v3-consolidation-browser-verified.log` |
| Existing full browser harness reported pass flags (plus its invariant checks) | 38 | 0 | `screenshots/v3-verified-report.json`; script exit 0 |
| TypeScript, both projects | pass | 0 errors | `/home/box/v3-typecheck.log` |
| Office + demo production builds | pass | 0 errors | `/home/box/v3-build-final.log`; three existing demo font URL build-time warnings |

Final budget (run alone, headless Chrome/SwiftShader, phone 390×844 @3x, 4× CPU, localhost): sampled max **64 draw calls**, office loads **2121/2326/2077 ms**, demo loads **2388/2104/2122 ms**. Both budget gates passed (under 100 draws and under 3,000 ms). The first run had one 3135 ms demo load and failed that load gate; it remains recorded in `/home/box/v3-budget.log`. The final isolated run is `/home/box/v3-budget-final.log`. No real-device or production performance claim.

Initial browser runs caught a missing waiting fixture and simulated handoff churn. Seed fixtures were made active-only and applied before the final run. The smaller active simulation pool could overwrite a staged handoff before arrival; fake visitors now have a 24-tick (40.8-second) hold, and explicit staging may replace an automatic handoff. These changes are **simulation-only**, never real status freshness timers. Targeted regressions and final desktop/phone arrival checks pass. A focused test also waits for the existing one-second roster DOM hydration before asserting its count.

The 17 complete scenery roster objects were independently compared with master: all fields unchanged except the added scenery flag (`/home/box/v3-archive-verification.log`). Profile instruction files and platform routine state are outside this executor’s repository workstream; no routine-inactivity claim is implied.

To rerun focused cases: `BASE=http://127.0.0.1:8797 node scripts/test-consolidation-browser.mjs`. Seed before the existing screenshot harness: `BASE=http://127.0.0.1:8797 node scripts/seed-local.mjs`. Never point local fixtures at production.
