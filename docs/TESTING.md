# Testing

## What I run
1. `npm run typecheck`: front end and Worker.
2. `npm run build`: Vite build.
3. `node scripts/screenshots.mjs [baseUrl] [prefix]`: headless Chrome, two sizes:
   - desktop 1440 x 900
   - phone 390 x 844 at 2x pixel ratio

   For each size it saves:
   - `1-login`: the login page before typing (the password field is never captured while filled in).
   - `2-overview`: the office after login.
   - `3-card`: a bot card open.
   - `4-simulation`: the simulation running.
   - `5a-idle` and `5b-idle`: two shots one second apart with everyone idle.

   It also writes `<prefix>-report.json` with the idle pixel diff.

## The idle diff
The point: when everyone is idle, nothing should move. The script compares the two idle shots pixel by pixel. It reports the whole frame and, separately, the boxes around every bot and tag. Bot and tag boxes must be zero. The rest of the frame is allowed small changes from things that are supposed to move (research screens, server LEDs, the clock).

Local results from Oct 29, 2026:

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
1. Set Goji to idle, load the page, see Goji in the lounge.
2. `scripts/status.sh 7ddeb788-b1b2-4903-8730-18960736eaa5 working "Testing the status push"`
3. Within one poll (15 seconds), Goji walks to the Product HQ desk.

Result locally: Goji started walking on the next poll and was seated at the desk 15 seconds after the push. Screenshot: `screenshots/local-desktop-6-goji-working.png`.

Live: pushed Goji `idle` / "Office online" with `scripts/status.sh` (reading `~/.config/virtual-office/env`). `/api/state` returned it and Goji's card showed "Office online, last updated just now, Thu, Oct 29, 10:41 PM ET". Screenshot: `screenshots/live-desktop-6-goji-online.png`.

## Auth checks (curl)
- `/` without a session: 302 to `/login`.
- `/api/state` without a session: 401.
- `/api/status` without the token: 401.
- Bad state: 400.
- Correct login: 303 with a session cookie, then `/api/state` is 200.

## Notes
- `?perf=fixed` turns off the automatic quality step down and exposes a small test hook (`window.__office`) so screenshots are repeatable.
- Headless Chrome here renders with a software GPU, so it is slow. Animations step with real time, so bots still arrive on time.
