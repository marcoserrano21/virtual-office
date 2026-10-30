# Changelog

## 1.1.0, Oct 29, 2026 (local only, not deployed yet)
My PC fans were screaming on the live site, so this round is mostly about making the office light enough for cheap laptops and phones. Also a cozier look, a new font pair and four new bots.

### Faster
- Picks a quality level on its own (high, medium, low) from the device, and steps down if frames get slow. You can force one with `?tier=low`.
- Pixel ratio capped at 1.5 on desktop and 1.25 on phones or slower devices.
- No real-time shadows. Soft contact shadows are painted into the floor once.
- Static furniture is merged into a few big meshes, and bodies and blob shadows are instanced.
- Only draws when something changes: camera moves, a bot walks, a status changes, or a slow clock tick for the screens. Stops fully when the tab is hidden or the office is scrolled off screen.
- Screens update a few times a second at most, and nothing new is created every frame.

Measured locally in headless Chrome with software WebGL and 4x CPU throttle, 10 seconds per test:

| Test | Before | After |
|---|---|---|
| Draw calls per frame | 2,820 | 64 to 70 |
| Triangles per frame | 228,934 | about 43,700 |
| Desktop idle, CPU cores used | 5.82 | 1.61 |
| Phone idle, CPU cores used | 4.08 | 1.28 |
| Desktop camera drag, frame time p50 / p95 | 366.6 / 466.7 ms (2.7 fps) | 83.3 / 216.7 ms (11.1 fps) |
| Phone camera drag, frame time p50 / p95 | 800 / 900 ms (1.4 fps) | 33.3 / 66.6 ms (26.7 fps) |
| Desktop sim, fps | 2.9 | 13.2 |
| Phone sim, fps | 1.4 | 27.5 |
| Hidden tab, fps and CPU cores (desktop / phone) | 1.9 at 3.83 / 2.4 at 6.38 | 0 at 0.8 / 0 at 0.8 |

Software WebGL runs the GPU work on the CPU, so the CPU numbers above include it. When idle the office redraws about once a second on purpose, which is why idle fps reads around 1.

### Looks
- Warmer studio: oak floor and desks, plaster walls, linen rugs, black metal and brass, muted greens.
- Warm lamps and soft light pools instead of hard shadows.
- More plants, art and shelving, with space left between zones. Carpet lettering stays clear.
- Bodies stay matte and blocky. Name tags are smaller and quieter.

### Fonts
- Switched to Source Sans 3 (400, 600) for the interface and Source Serif 4 (600) for headings. They were made by the same team to work together and stay easy to read at small sizes. Three self-hosted files, `font-display: swap`.
- Figma text styles updated to match.

### Team
- New bots: Art Director (Swatch Studio, swatch fan), Ate Closer (Client Partner, new Deal Room, headset), Mamba Mode (Product Lead, Product HQ, notebook), Chart Topper (Launch Lead, Megaphone Row, small trophy). All neutral shirts. Now it's me plus 23 bots.
- Added to the docs and the Figma roster.

### Fixed
- Bot bodies could disappear after the move to instancing because of a shader color mismatch.
- Phone header no longer breaks the bot count across lines.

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
