# Testing

## What I run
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
   - `6-breakroom` and `7-lounge`: close-ups of the break room and the lounge.
   - `8-feed`, `9-filters`, `10-search`, `11-waiting`, `12-aboutme`, `13-afterhours`: the round 2 features.
   - `14-demo`: the public demo.

   It also writes `<prefix>-report.json` with the idle pixel diff and the checks below, and exits with an error if any of them fail.
4. `node scripts/perf.mjs [baseUrl] [label]`: frame rate, draw calls and CPU with 4x CPU throttle. `--settle=12000` waits longer before measuring, `--scenario=idle` runs only idle and hidden.
5. `npm run lighthouse`: Lighthouse on the local office (logged in) and `/demo`, mobile and desktop. JSON and a summary go in `docs/lighthouse/`. The session cookie is scrubbed from the saved reports.
6. `node scripts/profile-load.mjs [baseUrl] --view=desktop|phone --runs=3`: time from clicking Sign in to the office showing, with the timing marks from startup. `--profile=1` adds a CPU profile.

## Checks in the screenshot script
- Tag overlap: no two visible name tags may overlap on screen. Checked in the overview, both close-ups and during the simulation.
- Lettering: no furniture and no bot may sit on a room's name on the floor.
- Tap test: one synthetic tap on Killua's tag must open Killua's card on the first try. On the phone this is a real touch tap. If Killua's tag is hidden because a higher-priority tag (like a waiting bot) has that spot, the test taps the bot that owns the visible tag instead and says so in the report. On the phone that is Mamba Mode right now, because Mamba is waiting in the local data.
- Round 2: the feed shows items, turning on a filter keeps the draw calls the same (72 before and after) and fades the other tags, search finds results, the waiting card's Open chat link is `grokbot://app/v1/agent?id=<that bot's id>`, the About Me card opens with its 6 project chips, and after hours switches the theme to night.
- Demo: the banner says "Sample data. Not live.", no real bot id appears anywhere in the page, the real office still redirects to login (302) and the API still says 401.
- Phone gestures, with real touch events: a one-finger drag must move the view and not open a card, a pinch out must zoom in, a pinch in must zoom out, and zoom must stay inside its limits. Then one tap on a bot's body (not its tag) must open that bot's card.

Local results from Oct 30, 2026, 1.2.0 (`screenshots/local-report.json`): all pass, including round 2 and the demo checks, on desktop and phone, with 0 tag overlaps and nothing on the lettering.

## The idle diff
The point: when everyone is idle, nothing should move. The script compares the two idle shots pixel by pixel. It reports the whole frame and, separately, the boxes around every bot and tag. The rest of the frame is allowed small changes from things that are supposed to move (research screens, TVs, server LEDs, the clock).

Since 1.1.1 idle bots hang out near the TVs, so some bot and tag boxes cover a TV picture. The script also reports the bot and tag boxes with the TV pictures cut out, and that number must be zero.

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
3. Within one poll (15 seconds), Killua walks to the Product HQ desk.

Result locally: Killua started walking on the next poll and was seated at the desk 15 seconds after the push. Screenshot: `screenshots/local-desktop-6-goji-working.png`.

Live: pushed Killua `idle` / "Office online" with `scripts/status.sh` (reading `~/.config/virtual-office/env`). `/api/state` returned it and the card (still named Goji back then) showed "Office online, last updated just now, Thu, Oct 29, 10:41 PM ET". Screenshot: `screenshots/live-desktop-6-goji-online.png`.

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
