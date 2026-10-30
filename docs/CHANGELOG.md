# Changelog

## 1.0.1, Oct 29, 2026
- Added `docs/BOT-STATUS-RULE.md`, the rule every bot follows for posting status.
- Made the Figma file (tokens, wireframes, bot roster) and linked it in `docs/FIGMA.md`.
- Noted in the README which screenshots come from my local test setup.

## 1.0.0, Oct 29, 2026
First version.

### Added
- Worker with password login, signed session cookie, and bearer token for bots.
- SQLite Durable Object for bot status, usage reading, heartbeat, and login rate limiting.
- `POST /api/status`, `POST /api/usage`, `GET /api/state`, cron heartbeat every 5 minutes.
- 3D office: a zone per department with its name in the carpet, my glass corner office, lounge, break room, research corner with animated screens, server racks, plants, usage board, clock in Eastern time.
- 19 bots plus me, with walking, five states, name tags, hover details, and a click card with "Open chat".
- In-browser simulation mode with a clear label and stop button, and `?simulate=1`.
- `status.sh`, `status.mjs`, `usage.sh`, `screenshots.mjs`.
- Docs.
- Deployed to https://virtual-office.marcoserrano.workers.dev with preview URLs turned off.

### Fixed along the way
- Login POST got a 403 in Chrome because `Referrer-Policy: no-referrer` made it send `Origin: null`. Switched to `same-origin`.
- Login redirect dropped the query string (like `?simulate=1`). Now it keeps it.
- The "Simulation" label showed even when the simulation was off. CSS was overriding `hidden`.
- Floor was too orange and one rug too loud. Toned both down, and the sunlight is a little less yellow.
- Some props covered carpet lettering from the camera's angle. Moved or shortened the research screens, fridge, bookshelf, whiteboard, pegboard, easel, and two tall plants.
- Phone view cut off the sides. The camera now looks down the long side of the office on phones.
- Bots walked too slowly on slow machines because each frame's step was capped. Now they keep real time.
- Usage board made bigger so it reads from the overview.
