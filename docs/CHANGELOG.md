# Changelog

## 1.8.0, Nov 16, 2026 (not deployed, PR only)

Personal space on the floor, an office that is already alive when you arrive, Yor at the front desk, and a dashboard page for scorecards, prospects, messages and projects. Not deployed.

### Added
- **Personal space** (`src/scene/crowd.ts`). Every walker has a 0.3 m body and keeps a 0.6 m gap. Oncoming walkers keep right, a walker going the same way follows instead of passing through, at crossings whoever is already in the lane goes first, and a walker dodges and slows around anyone standing still. If someone waits too long, they get to pass. Visit and handoff spots are staggered rows, so a queue never stacks people on one spot. Pure functions, about 2 µs a frame for 28 people in node on this box (well under 0.01 ms), and it only runs while someone walks.
- **Arrival.** After the Serrano Signal glide (now 3 s with a smoother ease), about half the scenery bots are at their desks with the busy pose and a dim screen, the rest are on break spread over the lounge, the cafe and the new library standing spots. Active bots still go wherever their real status puts them: work at a desk, idle on a break. Nothing about status is invented.
- **Yor at the front desk.** Her home break spot is the reception desk, facing the doors, with a small greeting wave. Real work still sends her to her Clients desk.
- **Ambient strolls** (`src/scene/ambient-life.ts`). Every 9 to 20 s on desktop (22 to 45 s on a phone), one idle or scenery bot walks to another break spot. At most two walkers at a time (one on a phone). Off with reduced motion, the low quality tier, the simulation, the intro and a hidden tab. Motion only: no status, tag or count changes.
- **Dashboard** at `/dashboard` (see `docs/DASHBOARD.md`). Overview, Scorecards, Prospects, Communications, Projects. Phone-first, light, dark and high contrast. Data comes from `scripts/sync-dashboard.mjs`, which reads the briefs on the box and posts a cleaned snapshot to the new `POST /api/dashboard` (bearer token), stored in the Durable Object, never in git. Empty state when nothing is synced; an Example data banner for the fictional fixture.
- **High contrast for the office**: `prefers-contrast: more` and `forced-colors` rules in `src/style.css`. A Dashboard link in the toolbar (hidden in `/demo`).
- Tests: `scripts/test-crowd.mjs` (19), `scripts/test-dashboard.mjs` (20), `scripts/test-dashboard-api.mjs` (12, local only), dashboard pairs in `scripts/contrast.mjs`.

### Changed
- Local test scripts default to port 8797 instead of 8787.
- `.gitignore` keeps new screenshot runs out of git.
- Version 1.8.0.

## 1.7.4, Nov 10, 2026 (not deployed)

The studio name is Serrano Signal. The office is still called Domain Expansion. Brand color and Satoshi show up on the wordmark, the title, the accents, and the UI chrome. This build is not deployed.

### Changed
- **Name.** User-facing "Serrano Studio" is now "Serrano Signal": About Me, Marco's card, the lobby sign, and the current docs. Older changelog entries and the case study still say Serrano Studio on purpose.
- **Wordmark.** Plain text "Serrano Signal", plus an empty logo slot. Placeholder until the owner supplies the logo file. Nothing is drawn in that slot.
- **Color.** Terracotta #D85A38, charcoal #141416, and off-white #F7F6F3 on the UI chrome and the lobby sign. Raw terracotta on off-white is 3.57:1, so day text that needs the brand color uses #B14A2E (5.00:1 on #F7F6F3, 5.40:1 on white). Night accent text keeps #D85A38 because the night panels stay near charcoal (4.59:1 on the lightest night panel, #18181A). The oak room palette is unchanged. Dots, the tab underline, and the logo-slot rule use the raw terracotta.
- **Type.** Satoshi, from the Indian Type Foundry under the ITF Free Font License, replaces Source Sans 3 and Source Serif 4 for the UI and the canvas lettering. Three official woff2 files, self-hosted, unmodified. See `public/fonts/Satoshi-LICENSE.txt`. Satoshi has no 600, so semibold UI uses the Medium file.
- **Version.** 1.7.4. Not deployed. Production stays 1.7.2. 1.7.3 (the still picture) is still unreleased under this.

### Measured (offline, local)
`npm run test:budget` against local `wrangler dev` on this machine, Nov 10, 2026. Headless Chrome, SwiftShader, 390 x 844 at 3x, CPU slowed 4x, local network. Not a phone, and not the live site.

| | 1.7.3 (master a13dcc3) | 1.7.4 |
|---|---|---|
| Most draw calls | 62 (overview 62) | 66 (overview 66) |
| Office load, 3 runs | 2,809 / 2,414 / 2,417 ms | 2,373 / 2,395 / 2,372 ms |
| Demo load, 3 runs | 2,558 / 2,452 / 2,488 ms | 2,463 / 2,194 / 2,609 ms |

Both pass (under 100 draws, every load at or under 3,000 ms). The sign is painted into the existing art atlas. Vite production JS stayed about the same: office bundle 772.02 kB (gzip 214.68 kB) before, 772.05 kB (gzip 214.59 kB) after. CSS 29.04 kB (gzip 6.67 kB) before, 29.25 kB (gzip 6.66 kB) after. Self-hosted font files went from 52,896 bytes (three Source files) to 76,440 bytes (three Satoshi files).

### Not deployed
1.7.4 has not been deployed. Production remains 1.7.2.

## 1.7.3, Nov 8, 2026 (not deployed)

The still picture is drawn at the screen's own pixel density. While the camera moves or people walk, including during Simulate work, it drops back to the cheaper picture so frame time stays where it was.

### Changed
- **Still vs moving.** Phones were capped at 1.25x (often 1x on the low tier) and then stretched to a 2x or 3x screen. Desktops were capped at 1.5x, or 1.25x on the medium tier. A still view now follows the screen, up to 3x. Motion keeps the old cap, and phones still stay at 1.25x or below while something is moving.
- **Browsers that hide memory.** Safari and Firefox don't report `deviceMemory`. That gap was treated as 4 GB, so every iPhone started on the low tier (no antialiasing, 1x, 512 px art) and a many-core Mac could not reach the high tier. Missing memory is no longer treated as a small device. A reported small memory, or very few cores, still starts low, and the frame monitor can still step down.
- **Textures you actually read.** Anisotropic filtering is 8 on high and medium, so rug lettering holds up when the floor is seen at a slant. Rugs are stored finer (the atlas still stops at 4096 px, so a very close zoom can show the weave). Research screens, the lounge TVs, and the usage board are stored with more pixels. The low tier still uses the 512 px art atlas and no multisample antialiasing.

### Not deployed
1.7.3 has not been deployed. Production remains 1.7.2.

## 1.7.2, Nov 8, 2026 (live as Cloudflare version b650e7aa-5601-4769-ba90-e78a390fba6b, redeployed from master Nov 8, 2026, 3:28 AM ET)
Ayanokoji Kiyotaka is an active bot. Same id `face053e-f02d-42fb-9e76-fdcebee2be8f`. This build has 11 active bots and 16 scenery bots, plus Marco.

### Changed
- **Active CIRO.** Title is Chief Intelligence & Research Officer (CIRO). Department is Strategic Intelligence. He still reports to Lelouch. Name, short name, series, look, telescope, and the private office stay. The office label changes from CSO to CIRO wherever it is shown, including the rug lettering and the desk field `CIRO Office`. The room is still the near-white office with a window seat and one book.
- **Operational membership.** Active bots accept his status pushes. The other 16 scenery bots still get `403 SCENERY_BOT`. He is included in counts, filters, waiting, health, blocked-on targets, and meeting or handoff checks.
- **History.** No migration and no delete. Stored rows stay put. Pruning is still the existing active-bot rule (8 days or 3,000 rows). It now includes him only because the roster flag makes him active, and it runs when a later status change is written.
- **Simulate work** stays in the browser and still moves all 27 bots.

### Deploy
1.7.2 was deployed Nov 8, 2026, 1:43 AM ET as Cloudflare version `e20fc3f7-bf55-4c67-815a-c533fea745ea` (previous `83607aaf-d3e5-45f1-86e4-a5f4b1e9d5e9`, PITR reference 2026-11-08T06:43:17Z). After PR #3 was merged, it was redeployed from master (`ad23128`, same app code) on Nov 8, 2026, 3:28 AM ET as Cloudflare version `b650e7aa-5601-4769-ba90-e78a390fba6b` (previous `e20fc3f7`, PITR reference 2026-11-08T08:28:18Z). `wrangler.toml` and secrets were not changed.

## 1.7.1, Nov 8, 2026 (deployed Nov 8, 2026, 12:15 AM ET, Cloudflare version 83607aaf-d3e5-45f1-86e4-a5f4b1e9d5e9)
Simulate work moves every office character. The 10 active bots and the 17 scenery bots all get up. The motion stays in the browser.

### Changed
- **Scenery joins the fake busy day.** Pressing Simulate work sends scenery bots to their desks, and the same in-browser loop can walk them, sit them in a fake sync, or send them on a fake handoff. Stopping the simulation puts them back on the archival lounge pose.
- **Operational views stay on the active 10.** Counts, the waiting list, filters, the needs banner, health, and blocked-on targets ignore scenery poses, including while the simulation is running. The Simulation label stays up the whole time. Nothing is fetched or pushed.

## 1.7.0, Nov 7, 2026 (consolidation v3; deployed Nov 7, 2026, 11:41 PM ET, Cloudflare version 1a721235-13d0-4154-892b-e63ca078fb47)
Team consolidation: 10 active bots and 17 scenery bots, plus Marco. The consolidation code (commit 004847e) went live Nov 7, 2026, 11:29 PM ET as Cloudflare version a920651a-a8a2-45a3-89f2-e8be1257fb22, still labelled 1.6.1. 1.7.0 is the follow-up that adds the wording fix and the version number.

### New
- **Scenery classification.** Scenery bots stay rendered and searchable with an archival label, but are left out of operational status, waiting, health, counts, filters, routing and simulation. Their status pushes get `403 SCENERY_BOT`. Stored scenery records are kept; history pruning only touches active bots.
- **Levi Ackerman**, Principal Full-Stack Engineer & QA Captain, reports to Lelouch, own Engineering desk.

### Fixed
- Scenery cards say "No operational status (scenery)" instead of "This bot has never sent a status", which was wrong for scenery bots that did push before the consolidation. Active bots keep the old wording.

### Kept as is
- Shared status token: any holder can push as any active bot. Documented in SECURITY; not individual bot authentication.
- Scenery classification is active within the Serrano Studio office application. Platform-level routines and other independent agent activity have not been verified or disabled.

## 1.6.1, Nov 2, 2026 (deployed Nov 2, 2026, 5:32 PM ET, Cloudflare version 7c1228a0-1719-44ea-ab9e-54ed8c94a7ca)
Phase 1.1: closes the gaps left in 1.6.0's freshness work. The office never shows a guess as fact, and it says how old its own data is.

### Fixed
- **No made-up break text.** Bot cards no longer show break lines nobody pushed. If the first poll fails, bots no longer walk to break spots as if they were idle.
- **Last fetched.** The Live pill now says when the page last got the state ("Last fetched 5:07 PM ET"), separate from when a bot last pushed.
- **Three feed states, not one.** Loading (first fetch still out), can't reach the feed with nothing loaded yet, and can't reach the feed while showing the last known state from a given time. Each has its own pill, summary and card text.
- **Bad timestamps.** A malformed or missing time now counts as unknown. It is never treated as fresh or working, and it never makes the feed look live.

### Tests
- New `scripts/test-phase11.mjs` (19 tests, part of `test:unit`): usage and cron don't count as bot pushes, failed first poll, error replaced by a newer state, malformed times, a bot that never pushed.
- `scripts/test-local-api.mjs` now has 17 checks (3 new): a never-pushed bot, a usage push plus the cron leaving bot times alone, and an error replaced by working.

### Kept as is (Marco's call, Nov 2)
- All six items that rode along in 1.6.0 stay: Marco's 403, the rate limits, the roster changes, the Needs you banner, `GET /api/waiting` and the filter chips.
- The waiting-on-Marco routine is live and reads `GET /api/waiting`.
- Waiting still fades to "No recent update" after 7 days with no push.

## 1.6.0, Nov 2, 2026 (deployed Nov 2, 2026, 4:50 PM ET, Cloudflare version 046f4b5d-de5d-462b-90b9-4df5907500c6)
Phase 1, first slice: status freshness and trust. The office says how old every status is, who's waiting on me and for how long, and never shows a guess as fact.

### New
- **Freshness rules in one place.** `src/freshness.ts` (pure, used by the Worker and the browser): working goes stale after 2 hours with no push, waiting is flagged at 4 hours and red at 24, error stays on top until replaced, done counts only for today in ET, and anything but error quiet for 7 days says "No recent update", waiting included (it then leaves the banner and `/api/waiting`). Ages come from when the state began (a new `since_` column), so resending `waiting` doesn't reset the clock.
- **"Needs you" banner** under the summary: errors first, then everyone waiting on me oldest first with their age, "(4h+)" and "(over a day)" marks. Tap a name to fly to that bot.
- **`blocked` state with `blockedOn:<botId>`.** For a bot stuck on another bot, not on me. Purple tag "blocked on Gojo", a "⊘" cue on phones, and the card says "Blocked on Gojo, not on you." `blocked` needs `blockedOn`, `blockedOn` only goes with `blocked`, and it can't name me. `status.sh` and `status.mjs` take it and refuse a blocked without it.
- **Filter chips by kind**, with a separate "No update" chip for bots that never pushed or went quiet for 7 days. No counts while the feed is loading or down.
- **`GET /api/waiting`**, read only, bearer token or session: who's waiting on me, oldest first. Documented in `docs/WORKFLOWS.md`. Nothing calls it yet.
- **Rate limits** in the Durable Object: status 30 a minute per bot, usage 10 a minute. No office-wide cap. 429 with `Retry-After`. See `docs/SECURITY.md`.
- **Clip Bot** (Social Clip Editor) on the roster, in Design, reporting to Will with a dotted line to Gojo. Cards show "Dotted line to" and "Dotted-line reports".
- **Operations zone** next to Product, and Izuku sits there now.
- `scripts/test-freshness.mjs` (47 tests) and `scripts/test-status-view.mjs` (19 tests), both part of `test:unit`, `scripts/test-local-api.mjs` (localhost only HTTP checks) and `scripts/shots-p1.mjs` (the p1 screenshots).

### Changed
- **Honest empty states.** A bot that never pushed says "No update yet" instead of looking idle. If the first poll fails, the summary says "Can't reach the office feed. Retrying." instead of showing everyone idle.
- **The Live badge counts bot pushes only**, within 2 hours. The cron heartbeat and usage readings no longer make the feed look live.
- **Marco's id gets a 403** on `POST /api/status`. His status is never pushed.
- **Waiting color** moved to amber orange (`--s-waiting #b86e14`, tag `#f2b866`) so it no longer looks like my gold. Blocked is plum (`#8a63b0`, night `#a585c6`). Both dots pass 3:1 on the floor colors, and the contrast test fails if waiting ever matches the lead color again.
- Phone tags show a small cue glyph for waiting (?), blocked (⊘) and error (!).
- The bot list sorts by urgency: error, waiting oldest first, blocked, stale, working, done today, the rest.
- Yuta's wording in `src/team.ts`: he drafts new bot profiles for my OK, I own the roster, and Killua maintains it (it said he "runs the bot team setup" and "keeps the roster"). Izuku's desk moved from the Product pod to the new Operations pod. README and `docs/PERSONAS.md` list 26 bots.
- `docs/BOT-STATUS-RULE.md` and `docs/WORKFLOWS.md`: keepalive is about once an hour now (was every 10 minutes), plus blocked, blockedOn, 403, 429 and `/api/waiting`. `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/STRATEGY.md` and `docs/FEATURES.md` updated to match. Reasons in `docs/decisions/0003-status-freshness.md`.

- **Review fixes (Armin, Chrome).** "Today" starts at ET midnight correctly on DST days. Waiting and stale thresholds are strictly past the line. Ages use the server's clock and never go negative. Old rows for my id are skipped everywhere statuses are read, with nothing deleted. The flat 300 office rate cap, which could 429 a bot under its own limit, was replaced (and then dropped, see below). `/api/waiting` and `/api/state` answer GET only (405 with `Allow: GET` otherwise), and `/api/waiting` is `private, no-store` with `Vary: Cookie, Authorization`. Columns are added after a `PRAGMA table_info` check, and `since_` is backfilled from the start of the current run in history, falling back to `updated_at`.

- **Marco's calls, Nov 2.** Waiting now gets "No recent update" after 7 days with no push, like everything but error. A done re-sent after yesterday's done keeps yesterday's time (as built). The office-wide rate cap is gone; it was 1,170 a minute and could never fire.

### Fixed
- **Login `next` open redirect** (PR #1, `worker/safe-next.ts`, tests in `scripts/test-safe-next.mjs`, now part of `test:unit`). Merged on GitHub before this release and folded in here.

### Not in this slice
- The chat ping routine that would read `/api/waiting`.
- Bot instructions outside this repo (the profile files) still say the 10 minute keepalive until someone updates them.

## 1.5.1, Nov 2, 2026 (deployed Nov 2, 2026, 2:48 PM ET, Cloudflare version 179c8145-a3c7-4085-97ba-e4e717e80a59)
A small fix-up release: Kafka's manager, docs that said 1.5.0 wasn't live, and the first perf numbers measured on the live site.

### Fixed
- **Kafka reports to Chrome.** Kafka Hibino had no manager in `src/team.ts` (`reportsTo: null`), but his own instructions say he reports to the CTO. He reports to Chrome now. Everything that reads `reportsTo` picks it up: his card says "Reports to Chrome", Chrome's card lists him under Direct reports, and the org chart the Worker uses to check handoffs (`ROSTER` in `src/team.ts`, used by `src/with.ts`) now gives him the chain Chrome, Lelouch, Marco. So a handoff from Kafka to Chrome is accepted, and one to a manager outside that chain (like Denji) is a 400. Before, with no manager on record, he could hand off to any manager. With two direct reports (Fern and Kafka), Chrome can now host a team sync in Simulate work.
- **Deploy status in the docs.** 1.5.0 was deployed Nov 1, 2026 (Cloudflare version c53dde84-34a5-4c1c-bee5-c202c796ca55, commit a4aadd2), but the CHANGELOG, FEATURES, perf budget, TESTING and the 0002 decision still said it wasn't. They say deployed now. The 1.5.0 test numbers are still labeled as local runs from Nov 1.
- Kafka's "reports to" in the README roster table and in `docs/PERSONAS.md`.

### New
- **`docs/CURRENT-STATE.md`.** One short page with what's live right now: version, Cloudflare version id, commit, URL, deploy date, the latest perf numbers and where they came from, and roster facts. Linked from the README. Older numbers in the other docs are history.
- **Budget check against the live site.** `npm run test:budget -- <url>` now logs in with `OFFICE_SITE_PASSWORD` from the environment for a non-local URL, the same way `scripts/screenshots.mjs` does. First live run: 64 draw calls max, office loads 2,896 / 2,669 / 2,524 ms, demo loads 2,400 / 2,852 / 2,799 ms, pass. The worst office load is only 104 ms under the 3,000 ms line. See `docs/perf-budget.md`.
- A unit test for the Kafka to Chrome handoff in `scripts/test-with.mjs` (33 tests now). The old "no manager on record" test runs on a copy of the roster with Kafka's manager removed, since only Marco has no manager now.
- The 1.5.0 live screenshots from Nov 1 (`screenshots/live150-*`) are in the repo, like the 1.4.1 ones. It's a partial set: the desktop shots plus four phone shots (login, overview, idle), and no report file.

## 1.5.0, Nov 1, 2026 (deployed Nov 1, 2026, Cloudflare version c53dde84-34a5-4c1c-bee5-c202c796ca55, commit a4aadd2)
Bots that work together now meet, bots that hand work up walk it over, the office has a front door, and every C-suite office has its own personality.

### New
- **Meetings and handoffs from real pushes (`with`).** `status.sh` and `status.mjs` take an optional 4th argument: `meeting:<botId>,<botId>` or `handoff:<botId>`. Two or more working, non-stale bots that name each other sit together at the Meeting Room table (six chairs; a group that does not fit stays at its desks). A working or waiting bot with a handoff walks to that manager's desk with a folder and stands there (three visitors per desk); a done push with a handoff is a short walk over and back. The card shows "In a meeting with ..." or "Handing off to ...". Nothing about it is guessed: a one-sided invite does nothing, and every push replaces `with`, so the next push without it ends the meeting. The rule for bots is in `docs/BOT-STATUS-RULE.md`, the protocol in `docs/WORKFLOWS.md`, the reasons in `docs/decisions/0002-with-field-150.md`.
- **Locked down on the server.** The Worker parses `with` down to a mode and a list of roster bot ids (`src/with.ts`, shared with the browser). Free text, unknown ids, more than 5 others, or a handoff to anyone outside the sender's own `reportsTo` chain get a 400. It is stored parsed, never as text, in a new `with_` column (added with `ALTER TABLE`, so the existing Durable Object keeps its data). The browser checks it against the roster again before using it. Pushes without `with` behave exactly as in 1.4.
- **Simulate work shows it.** The simulation holds a team sync every so often (a manager and up to three direct reports, all naming each other, exactly like real pushes) and sends someone up to their manager now and then.
- **Main door and lobby.** A small stone lobby on the front edge of the floor, in front of the Scoop Station: glass double doors with brass pulls, the "Serrano Studio" sign in brass on walnut, a reception desk with a lamp, a door mat, a bench and two plants. Low walls (fascia top 2.55 m) so it never hides the Scoop Station lettering. The glass is one extra transparent draw call; everything else bakes into existing ones.
- **Arrival.** After sign-in the camera starts at the main door, holds a beat on the sign, then glides up and back into the usual overview (2.2 s). Once per tab session, never with Reduce motion, and any tap, key, or the compass skips it. Name tags fade in once the camera is up. `?intro=0` turns it off, `?intro=1` replays it.
- **Ten C-suite offices with their own personality.** Each office keeps the same plan (desk, lamp, shelf, glass front) and gets a wainscot in its own color plus a few props: Lelouch a chess game in progress, Denji a messy desk with toast and a loud orange poster, Erwin a pinned terrain map, a camp table and a coat rack, Senku flasks and a chalkboard of formulas, Chrome a workbench and rocks, Frieren grimoires and small blue flowers under the window, Ayanokoji almost nothing (one book on the window seat), Yuta a sword stand and a ring in a dish, Armin an ocean blue rug, piles of books and a sea chart, Tenya a desk organizer, labeled binders, a rules plaque and a clock. All props are plain geometry that bakes into existing draw calls, and all posters, maps and plaques are original (no words from any show, no logos). Details in `docs/DESIGN.md`, "Offices".
- **Server rack LEDs blink** by vertex color on the shared screen mesh, so six blink groups cost no draw calls.

### Changed
- **Momo Ayase (Dan Da Dan) is the Launch Lead**, replacing Ai Hoshino. Same bot id, title, desk and lane. Her series painting is two overlapping spirals, hot pink and acid green, on near black.
- **Will Serfort (Wistoria: Wand and Sword) is the Art Director**, replacing Rohan Kishibe. Same bot id, title, desk and lane. His painting is a silver vertical bar over pale blue arcs on deep navy.
- Armin, Yor, Will and Gojo's "works with" lists follow the renames.
- The art atlas is 1024 x 1536 now (was 1024 square) to fit the sign, the chalkboard, the maps, the poster and the plaque. Still one texture and one draw call; the low tier stores it at half size.
- Resizing the window during the arrival ends it and fits the overview.

### Fixed
- **Render loop could double itself every frame.** When something inside a frame called `kick()` (an OrbitControls `change` while damping, or while it clamps the view target), the frame booked its next frame twice, so loops doubled each frame. While damping it stopped on its own after a moment (it also made the drag glide die out faster than set, and burned CPU for it), but with the target held against its limit it never stopped: the CAO and CCO close-ups in the 1.5.0 screenshot run froze the page with ever more frame requests. The loop now books at most one frame (`src/main.ts`, `frame`). This was in 1.4.1 too. The glide after a drag may now feel a little longer, because damping finally runs once per frame as intended.
- The close-up test hook (`closeUp`) lifts the view target limit for the shot, and `fitView()` puts it back to 13 m.
- The screenshot script's handoff walk used Nami, whose manager (Lelouch) was in the staged meeting, so no walk happened and nothing failed. It now uses Yor (reports to Killua), and a missing meeting, walk or arrival fails the run.

## 1.4.1, Oct 30, 2026 (shipped)
Names and titles, shipped together with 1.4.0.

### Changed
- **Serrano Studio.** The studio is named in the office now: About Me line 2 reads "Runs Serrano Studio, a product design and dev studio with a 25-bot team. Welcome to his Domain Expansion." and my card reads "Founder, Serrano Studio · Final say on every bot". The office itself is still called Domain Expansion.
- **Killua's formal title.** His card and his office rug read "Lead Bot and Workforce Coordinator". His card says he coordinates the bot team, routes each request to the bot that owns it, and brings every plan to Marco for his OK. The rug lettering can take two lines, so the full title fits the band without shrinking to an unreadable size.
- **Izuku is the Build Consistency Coach.** He reports to Erwin (COO) in Operations and is no longer an X or growth bot. His card describes the new lane: small steps Marco can see working, check-ins on what shipped, and a flag when planning runs ahead of building. His desk moved from the Marketing pod to a second desk in the Product pod (there is no Operations pod), so Kurapika's desk shifted 0.7 m left. His status is still whatever he really pushes.
- Nobara stays X Strategy and Growth Lead and covers X on her own.
- The screenshot run also captures every tab of Killua's and Izuku's cards.

## 1.4.0, Oct 30, 2026 (shipped)
A new interior. The office is a calm, warm studio after hours now, with a few playful corners, original abstract art, plants and living walls. Killua gets his own corner office, and idle bots take their breaks in real shared rooms.

### New
- **Killua's corner office.** Killua (Lead Bot and Workforce Coordinator, see 1.4.1) sits in his own walled corner office at the far right of the back row. It has a lake blue rug and armchair, his feature painting, a living wall, a tall plant and two lamps. It is a step above a C-suite office (4.0 m wide vs 2.65 m) and a step below the founder office (5.5 m), which stays the most prominent space. Click or tap him there to open his card. When his real status is idle he sits in his own armchair.
- **New palette, backed by research.** White oak, warm plaster, linen, a deep clay accent, sage and lake blue. Every hex, its reason and its source are in `docs/DESIGN.md` and `docs/decisions/0001-palette-and-layout-140.md`.
- **Warm studio lighting.** The evening and night light is warmer but the fill stays up, so it never goes muddy.
- **Original abstract art.** 16 series motifs plus a feature piece for Killua and a founder piece, all original compositions made from shapes and colors that hint at each series' mood, hung in a lounge gallery and around the offices. No official artwork, logos, symbols or character images. All of it is one 1024 px texture and one draw call.
- **Plants and three living walls** (founder office, Killua's office, Meeting Room), on the same one texture.
- **Shared rooms.** Lounge with simpler sofas and a gallery wall, a Cafe with a coffee bar, a Meeting Room with a whiteboard wall, and a Library with a quiet reading nook.
- **Ambient motion, not status.** Bots whose real pushed status is working type at their desks. Bots whose real status is waiting do a small look-busy loop there (mouse, a glance, a sip, a few keys, lean back). Bots whose real status is idle go to the lounge, the cafe or the library nook and relax on the sofas or at the coffee bar. The card, tag, dot, header counts, feed and usage board always show the true pushed status; the motion never changes any of them. No new draw calls, still render on demand. Reduce motion stops the loops, and so does the low quality tier.
- **A spot for Yor.** Two lake blue chairs at a small round table with a lamp, in the corner of the Meeting Room, reserved for a future web chat with Yor. Nothing is built behind it.
- **The right wall folds.** Killua's office has an outer wall on the right, and it folds down like the back and left walls when you turn the camera past it.

### Changed
- **Kurapika is the Product Lead.** The Product Lead bot (same bot id) is Kurapika, from Hunter x Hunter, everywhere: roster, cards, search, the demo and the docs. Shikamaru and the Naruto painting are gone, so the gallery has 16 series motifs.
- **Formal titles on cards.** C-suite cards show the formal title that matches each bot, such as Chief Design Officer. Tags and the roster keep the short form (CDO), and search finds both.
- **Nobara and Izuku.** Nobara's title is X Strategy and Growth Lead. Izuku stays on the roster (his new lane is in 1.4.1), and his status is whatever he really pushes. The demo's sample "Drafting a post" line moved from Izuku to Nobara.
- Break Room is now the **Cafe**. The Meeting Room and the Library swapped places so the quiet room sits at the far end.
- My card reads "Founder office · Final say on every bot".
- UI colors are updated to match the new palette. Every text pair is AA or better, the lowest is 5.44:1 (see `docs/UI-UX.md`). A new contrast check enforces it.
- The footer says "Under 70 draw calls a frame".

### Cut to stay inside the budget
- Sofas are one simple slab with no legs.
- The tall plant in my office, the plants in the CSO and CDO offices, one acoustic panel, the library bench and the extra library shelves came out.
- Low tier: a 512 px art texture instead of 1024, and no ambient loops.

### Fixed during the build
- The first 1.4.0 build dropped phone drag from about 21 fps to 13 fps. A CPU profile showed why: the relax and look-busy poses were being recomputed for every bot on every animation frame while the camera moved (39% of all samples were in one rotation function). The ambient poses now update at most 10 times a second, which matches how they are drawn when nothing else moves. Phone drag is back to 21.1 fps.

### Tests
- `npm test` now also runs `test:contrast`, which checks every UI text color pair for AA in day and night themes.
- Idle checks are stricter, not looser: idle tags must keep their text, state and position; no bot whose real status is idle may sit at a desk; bots in the look-busy or relax loops must actually move; with Reduce motion on the bot and tag boxes must not change at all.
- New close-ups: `6-cafe` (was `6-breakroom`), `6-meeting`, `6-library`, `6-killua-office`, each with the tag overlap and lettering checks.
- The budget check samples more views: the overview, open floor, C-suite row, lounge, Killua's office, Meeting Room, Library, turned 180 degrees, and the simulation.
- The status push test now expects Killua to walk to his desk in his own office.

### Performance vs 1.3.1
Same harness, 4x CPU throttle, 10 seconds per test, run back to back on this machine. Files: `screenshots/perf-base131.json` and `screenshots/perf-v140c.json` (after the fix). The pre-fix run is kept as `perf-v140.json` and `perf-v140b.json`.

| | 1.3.1 | 1.4.0 |
|---|---|---|
| Most draw calls in a phone view (budget) | 66 | 64 |
| Draw calls, start view (desktop / phone) | 66 / 66 | 68 / 64 |
| Draw calls, phone turned 90 / 180 / 270 | 54 / 52 / 63 | 58 / 57 / 68 |
| Office load, phone, 4x CPU, 3 runs (budget) | 2,935 / 2,100 / 2,005 ms | 2,479 / 2,129 / 2,091 ms |
| Demo load, phone, 4x CPU, 3 runs (budget) | 2,567 / 1,733 / 1,783 ms | 2,269 / 2,204 / 2,323 ms |
| Idle | 2.0 fps desktop, 1.5 phone | 1.9 desktop, 1.5 phone |
| Hidden tab | 0 fps | 0 fps |
| Desktop drag | 12.9 fps | 11.6 fps |
| Phone drag | 23.3 fps | 21.1 fps |
| Desktop sim | 13.8 fps | 13.0 fps |
| Phone sim | 29.3 fps | 28.5 fps |

Honest read: draw calls and load are inside the budget. The slowest load run is faster than 1.3.1's slowest, but the typical demo load is about 400 to 500 ms slower, and runs on this machine swing by several hundred ms (an earlier 1.4.0 run today had a slowest office load of 2,808 ms, still under 3,000). Drag is about 10% slower than the 1.3.1 rerun (and inside the 20.5 to 21.1 fps range of the earlier 1.3.1 runs on phone). The rest of the per frame cost is the bigger scene (about 46,400 triangles vs 44,200) and the extra folding wall. The simulation is about even.

## 1.3.1, Oct 30, 2026 (live)
You can turn the office all the way around now, on a phone too, and the Settings panel on phones is fixed. This one went live along with everything from 1.3.0.

### New
- **Full 360 turn.** One finger turns the office on a phone, two fingers slide it, a pinch zooms. On a computer you drag to turn, and right-drag or Shift-drag slides it. The tilt still has limits so you can't end up under the floor. A tap still opens a card, and a drag never does.
- **Walls fold down.** When you turn the camera behind the back wall or the left wall, that wall folds down so you see in. From behind the offices or from the left, the C-suite glass and side walls drop to rail height so they don't stand in front of the bots. It's only scaling, no new materials and no see-through sorting. Instant with Reduce motion on.
- **Reset view button.** A round compass button above Simulate work. The needle shows which way you're facing, and one tap glides back to the starting view. `R` does the same on a keyboard. It has a label for screen readers.
- Low curbs along the open sides of the floor, so the edge reads as a floor from every side.

### Changed
- One finger on a phone turns the view now. It used to slide it.
- After you let go of a turn the view glides to a stop. With Reduce motion on it stops right away, and the Settings text says so.
- The card tabs share the width on phones, so Skills and Role don't hide off the edge on small screens.
- On very narrow phones (under 360 wide) the feed pill gets its own line instead of being cut to "Qu...". At 360 it ends in "..." when the time is long.
- The footer says 66 draw calls now. The back wall, the left wall and the C-suite are split into their own pieces so they can fold, which costs 9 more draw calls in the start view (66 vs 57). When you turn around it drops to 52 to 63 because folded walls aren't drawn.

### Fixed
- **Settings on phones.** Text was running over the edges and the Lighting buttons squeezed each other. The panel now stays inside the screen and the safe areas, the three Lighting buttons are equal width and their text wraps, the checkboxes line up with their labels, spacing and corners match the rest, and it scrolls if it's taller than the screen.
- Checked every popover and sheet at 320, 360, 390 and 430 wide (search, filters, settings, help, about, roster, feed, bot cards, my card and the header). Nothing sticks out now.

### Tests
- New full turn check, on desktop and phone: at 0, 90, 180 and 270 degrees there must be no tag overlaps, nothing on any room's lettering, no bot standing on the lettering, and one tap on a tag still has to open the right card. The compass has to bring the view back, and `R` too on desktop.
- The phone gesture check now expects one finger to turn at least 10 degrees without moving what you're looking at, and two fingers to slide. With Reduce motion on, the view must stop the moment the finger lifts.
- New fit check: every popover and sheet at 320, 360, 390 and 430 wide must stay on screen, not scroll sideways, and have no text wider than its box or cut off without "...". It fails the run if anything breaks.
- The phone body tap skips a body that another bot's body overlaps on screen, because the one in front rightly wins the tap.

### Performance vs 1.3.0
Same harness, 4x CPU throttle, 10 seconds per test. Files: `screenshots/perf-v131*.json`. Heads up: the first three 1.3.1 runs (v131, v131b, v131c) ran while a leftover Chrome from an earlier Lighthouse run was still eating CPU in the background. I found it and killed it before v131d and the budget runs.

| | 1.3.0 (3 runs) | 1.3.1 |
|---|---|---|
| Draw calls, start view (desktop / phone) | 57 / 57 | 66 / 66 |
| Draw calls, turned 90 / 180 / 270 (desktop) | can't turn that far | 58 / 58 / 60 |
| Draw calls, turned 90 / 180 / 270 (phone) | can't turn that far | 54 / 52 / 63 |
| Triangles, start view | 44,114 | 44,200 |
| Idle | 1.9 to 2.0 fps desktop, 1.5 phone | same |
| Idle after it settles | 1 fps | 1 fps at 1.42 / 1.16 cores |
| Hidden tab | 0 fps | 0 fps at 0.8 cores |
| Desktop drag | 11.8, 12.6, 13.2 fps | 10.2, 10.8, 11.2, 11.9 fps |
| Desktop sim | 12.7, 12.4, 13.3 fps | 11.4, 11.3, 11.5, 11.6 fps |
| Phone drag | 29.6, 29.7, 30.3 fps | 20.5, 20.9, 20.8, 21.1 fps |
| Phone sim | 26.5, 29.5, 29.8 fps | 28.3, 27.2, 29.1, 26.3 fps |
| Load from Sign in, desktop | 894 to 934 ms | 924 to 1,048 ms |
| Load from Sign in, phone | 821 to 1,041 ms | 885 to 996 ms |

Honest read on drag: the phone drag test isn't the same test anymore. In 1.3.0 one finger slid the view and it ran into the edge fast, then the view sat still. Now one finger turns it, so the whole office stays in view and keeps changing the whole time (60 draw calls a frame vs 48). The main thread is a lot busier during a turn (75% vs 31% on phone), so a turn costs more per frame than a slide did. It still runs about 21 fps on the slowed down proxy. The simulation, which didn't change, is about even.

Budget (`npm run test:budget`, phone proxy, 4x CPU): passes, most draw calls 66 (under 100). Today this machine is slower than when I measured 1.3.0, so I ran 1.3.0 and 1.3.1 back to back on it:

| Worst-of-3 phone load, same machine, same hour | 1.3.0 (ff7dfaf) | 1.3.1 |
|---|---|---|
| Office, 3 rounds | 2,289 / 2,283 / 2,931 ms | 2,494 / 2,514 / 2,489 ms |
| Demo, 3 rounds | 2,391 / 2,622 / 2,325 ms | 2,418 / 2,519 / 2,542 ms |

Both pass the 3,000 ms rule, but 1.3.1's office load is about 200 to 300 ms slower on the middle run of each round (2,400 / 2,478 / 2,380 vs 2,172 / 2,164 / 2,301 ms). My guess is the walls being baked as three pieces instead of one, but I didn't prove that. The demo is about even. That's the thing to pay back next round.

## 1.3.0, Oct 30, 2026 (local only, not deployed yet)
Round 3. Every bot has a character name now, two new bots joined, the C-suite has offices, and clicking a bot opens a real profile card. "Step inside. 25 bots, one domain, zero misses." The why is in `docs/FEATURES.md`.

### New
- **Character names.** All 23 bots renamed (Killua, Lelouch, Frieren and the rest, full list in `docs/PERSONAS.md`). Old names are swept from the code and docs.
- **Gojo Satoru**, Motion Designer, in the Design pod. Reports to Frieren, works with Rohan, Fern, Chrome and Nanami. Status pushes with his id work.
- **Yor Forger**, Advisor (customer experience), in the Clients pod, with a small red rose. Status pushes with her id work.
- **C-suite offices.** Ten small private offices along the back wall: glass fronts, shared side walls kept below head height so the camera sees in, a desk, lamp, books and a plant each, plus one personal touch for a few (trophy, easel, telescope, clock).
- **Pods by department** on a bigger open floor: Marketing, Product, Clients, Engineering, Design and Bot Lab, split by low planters. Lounge (2 TVs), Break Room (TV), my corner office, Scoop Station and the racks all stayed. Felt panels, books and more lamps around the room. Still 4 rug colors.
- **Hair and build** show each bot's gender by its pronouns, plus a small nod to some characters (Gojo's white hair and blindfold band, Frieren's silver twin tails, Denji blond, Mitsuri pink and green, Nami orange, Yor's rose). No logos, no copied art.
- **Profile card (preview).** Portrait, name, "Short, from Anime", title, department and who it reports to, a one-liner, live status and Open chat. Tabs: Role, Responsibilities, Team (click a name to jump to that bot) and Skills (what each skill is used for, no ratings). Arrow keys, Esc, a focus trap and proper tab roles. Full-height sheet on phones with the close button at the bottom. Everything comes from each bot's real instructions. My card uses the same layout with About me, Projects and Team.
- **Perf budget.** Under 3 seconds to load on a mid-range phone, under 100 draw calls a phone frame. `npm run test:budget` fails if either breaks. It's a proxy (headless Chrome, software WebGL, 4x CPU slowdown), not a real phone. Every new feature has to fit, or something else comes out. See `docs/perf-budget.md`.
- **`npm test`** runs the unit test, the budget check and the screenshot checks in a row.

### Changed
- The bot count in the header and page description is counted from `src/team.ts` at build time, so it says 25 now and keeps up on its own.
- About Me line 2: "Runs a product design and dev studio with a 25-bot team. Welcome to his Domain Expansion."
- **Tags take turns.** When tags are crowded out, the hidden ones used to stay hidden until something moved (Killua, Chrome, Kafka and Yor on the live desktop). Now a tag hidden for 6 seconds gets a 5 second turn on top, and the tag it bumps waits for its own turn. Still no overlaps.
- The office builds in stages and gives the main thread back between them, and rug fibers are drawn once as a tile. That's most of the drop in Lighthouse blocking time.
- Fewer vertices: boxes share their corners (24 points a box instead of 36), the undersides of furniture are dropped because the camera never goes below 3 m, small rounded boxes are plain boxes, and the sofa cushions use fewer pieces. That paid for the 2 new bots and 10 offices: 44,114 triangles vs 44,194 in 1.2.0.
- More furniture shares textures, so desktop draw calls went from 72 to 57.
- The footer says 57 draw calls now.
- Two dev hooks were added to `window.__office` for the tests: `botPos` and `openCard`. They read and open, they don't change any data.

### Fixed
- **Deploy time crash.** `npm run deploy` stamped the deploy time as date text, but the About panel expected a number, so live 1.2.0 threw "Invalid time value" at startup. The deploy script stamps milliseconds now, and the panel reads either form and says "Not deployed yet" for anything it can't read. `npm run test:unit` covers it.
- `docs/WORKFLOWS.md` now says wrangler needs `CLOUDFLARE_ACCOUNT_ID` set alongside the token.
- **Live hotfix folded in.** The live site was hotfixed from 1.2.0 with the character names, Gojo and Yor, the server allowing their ids, the 25 hook line and the milliseconds deploy stamp. All of that is in 1.3.0 (the server takes its allowed ids straight from `src/team.ts`), so the next deploy from here keeps it. The hotfix's desk edits for Swatch Studio and the Deal Room are replaced by the new pods.

### Tests
- Screenshot checks: no tag overlaps, nothing on any room's lettering, one tap opens the right card, idle frames match, and on desktop and phone. New: every bot's tag has to show at least once while the overview sits idle for 40 seconds, the card's keyboard and focus trap, and no ratings in Skills.
- Two test changes, both written in `docs/TESTING.md`: the idle diff now cuts out working bots' tag boxes too (they type on purpose and show through the tag, like the TVs), and the phone body tap zooms to the open floor first, because fully zoomed out every body on the bigger floor sits under a tag.

### Not done
- Figma is still behind, the plan limit hit on the first call again. List in `docs/FIGMA.md`.
- Kafka has no "reports to" in his instructions, so his card doesn't show one.
- The card is a preview: it reads, it doesn't write anything.

### Performance vs 1.2.0
Same harness, same machine, same day, clean builds. I ran 1.2.0 (commit 62bff04) 5 times and 1.3.0 3 times, mixed in between each other. 4x CPU throttle, 10 seconds per test. Files: `screenshots/perf-v120-base-r3*.json`, `screenshots/perf-v130*.json`, `screenshots/perf-v130-idle-settled.json`.

| | 1.2.0 (5 runs) | 1.3.0 (3 runs) |
|---|---|---|
| Draw calls, idle (desktop / phone) | 72 / 72 | 57 / 57 |
| Draw calls, phone drag | 55 | 47 to 48 |
| Triangles, desktop | 44,194 | 44,114 |
| Desktop idle | 1.9 to 2.0 fps at 1.66 to 1.83 cores | 1.9 to 2.0 fps at 1.79 to 1.85 cores |
| Phone idle | 1.4 to 1.5 fps at 1.14 to 1.25 cores | 1.5 fps at 1.21 to 1.26 cores |
| Idle after it settles (desktop / phone) | 0.9 fps at 1.27 / 1 fps at 1.07 cores (round 2 file) | 1 fps at 1.36 / 1 fps at 1.14 cores |
| Hidden tab | 0 fps at 0.8 cores | 0 fps at 0.75 to 0.8 cores |
| Desktop drag | 12.7, 14.0, 11.3, 12.8, 12.6 fps | 11.8, 12.6, 13.2 fps |
| Desktop sim | 13.9, 14.9, 12.0, 12.7, 12.9 fps | 12.7, 12.4, 13.3 fps |
| Phone drag | 37.5, 29.2, 29.8, 33.8, 30.2 fps | 29.6, 29.7, 30.3 fps |
| Phone sim | 36.7, 29.4, 30.1, 35.5, 29.4 fps | 26.5, 29.5, 29.8 fps |
| Load from Sign in, desktop | 1,031 to 1,104 ms | 894 to 934 ms |
| Load from Sign in, phone | 1,062 to 1,184 ms | 821 to 1,041 ms |
| Budget: worst phone load, 4x CPU (office / demo) | 1,989 / 1,901 ms | 1,921 / 2,007 ms |
| Budget: most phone draw calls | 74 | 57 |

Lighthouse, mobile (office / demo): performance 61 / 57 to 80 / 76, blocking time 1,720 / 1,870 ms to 630 / 800 ms, largest paint 3.8 / 4.1 s to 2.6 / 2.7 s, first paint 1.8 / 2.0 s to 1.8 / 1.9 s. Desktop: 83 / 82 to 96 / 93. Full report in `docs/lighthouse/2026-10-30-v130.md`.

Honest read: draw calls, load and Lighthouse got clearly better with more in the room. Drag and the simulation are about even with 1.2.0, not won back: the middle desktop runs are 12.6 vs 12.7 fps drag and 12.7 vs 12.9 sim, and phone 1.3.0 sits at the low end of 1.2.0's range (1.2.0 jumped between 29 and 37.5 on its own). Idle after it settles costs a little more CPU (1.36 vs 1.27 cores desktop). I did not pin down why yet. An earlier 1.3.0 build came out at 14.5 / 15.2 fps desktop, but it had a debug hook in it, so I'm not counting it.

## 1.2.0, Oct 30, 2026 (local only, not deployed yet)
Round 2. It's called Domain Expansion now. "Step inside. 23 bots, one domain, zero misses." The why behind each piece is in `docs/FEATURES.md`.

### New
- **Activity feed.** Last few real status changes with Orlando times. Collapsed on phone. Every change is kept for 8 days (max 3,000 rows) in the Durable Object.
- **Filters.** Working, Waiting, Error, Idle chips with counts. Everyone else fades. No extra draw calls.
- **Search and shortcuts.** `/` search, arrows and Enter to fly to a bot, Esc closes, `F` filters, `?` help.
- **Done glow.** Warm glow at the desk for a bit when a bot finishes.
- **Rugs and zones.** Down to 4 rug colors (oat, clay, sage, stone).
- **Time of day.** Light follows Orlando time. Settings has Auto, Day and After hours.
- **Waiting marker and Open chat.** A small bubble over bots waiting on me, a "Waiting on you" box on the card, and an Open chat button that deep links to `grokbot://app/v1/agent?id=<botId>`. No Approve button, because the bots don't read anything back from here (see FEATURES).
- **Daily summary** on the wall board: today's done, waiting and stuck, by name.
- **Feed pill.** "Live, last update 6m ago", quiet or offline. Opens the feed.
- **About panel.** Version, deploy time (stamped by `npm run deploy`), CHANGELOG link.
- **Accessibility.** AA contrast, labels, a screen-reader bot list, visible focus, a skip link, a Reduce motion toggle.
- **Lighthouse.** `npm run lighthouse`, scores in `docs/lighthouse/2026-10-30.md`.
- **Public demo** at `/demo` on sample data, "Sample data. Not live." The real office stays behind the password.
- **Case study** in `docs/case-study.md`.
- **About Me card** on my avatar.
- **"How it's built" footer** on wide screens.
- **Sound**, off by default. Made in the browser, no audio files.
- `/robots.txt` says don't index.

### Changed
- Card text on a 12, 14, 16, 20 type scale and 4 and 8 spacing.
- HUD lists refresh at most once a second, so a busy feed doesn't cost frames.
- Art Director's line is unchanged.

### Not done
- Figma is behind. The Figma connection hit its plan limit again. The list is in `docs/FIGMA.md`.
- Share preview image, custom domain and guided tour are deferred on purpose.

### Performance vs 1.1.1
Same harness, same machine, same day. I re-ran 1.1.1 (commit 3269320) next to 1.2.0 so the numbers compare fairly. 4x CPU throttle, 10 seconds per test. Files: `screenshots/perf-v111-rerun.json`, `screenshots/perf-v120.json`, `screenshots/perf-v120-idle-settled.json`.

| | 1.1.1 | 1.2.0 |
|---|---|---|
| Draw calls, idle (desktop / phone) | 71 / 71 | 72 / 72 |
| Draw calls, moving (phone drag / sim) | 54 / 53 | 55 / 54 |
| Desktop idle | 1.9 fps at 1.71 cores | 2.0 fps at 1.70 cores |
| Phone idle | 1.4 fps at 1.18 cores | 1.5 fps at 1.21 cores |
| Idle after it settles (desktop / phone) | 1 fps at 1.27 / 1 fps at 1.07 cores | 0.9 fps at 1.27 / 1 fps at 1.07 cores |
| Hidden tab | 0 fps at 0.8 cores | 0 fps at 0.8 cores |
| Desktop drag, 3 runs | 14.5, 15.1, 15.0 fps | 13.3, 14.9, 13.2 fps |
| Desktop sim, 3 runs | 15.4, 15.8, 15.9 fps | 13.9, 16.3, 13.7 fps |
| Phone drag | 34.6 fps | 32.7 fps |
| Phone sim | 36.5 fps | 31.7 fps |
| Load from Sign in, desktop, 3 runs | 1,059 to 1,162 ms | 1,012 to 1,121 ms |
| Load from Sign in, phone, 3 runs | 1,019 to 1,109 ms | 970 to 1,075 ms |

The extra draw call is the waiting bubble. The "after it settles" 1.1.1 numbers are from round 1b (`perf-round2-idle-settled.json`). The saved JSON has the first desktop run of each build, the other two runs were desktop only and are in my notes here.

Honest read: idle, hidden tab, draw calls and load held or got a bit better. Drag and the simulation came out a bit slower, roughly 5 to 13% comparing the middle desktop run and the phone runs, and the runs are noisy (one 1.2.0 sim run beat every 1.1.1 run). Hiding the whole HUD didn't change it, so it's not the panels. Worth a look next round.

## 1.1.1, Oct 29, 2026 (local only, not deployed yet)
Two fixes from the last round, plus TVs, a real break room crowd, better touch on phones, one line about each bot, and Goji is now Killua.

### Loads faster
The office took a few seconds to show up after login. I profiled it: almost all of the wait was the browser drawing the 2D canvas textures (floor, rugs, lettering, screens) on the GPU side the first time they were used, one by one. Those canvases now stay on the CPU (`willReadFrequently`), so they go straight up as textures. `scripts/profile-load.mjs` measures it and prints where the time goes.

Measured locally in headless Chrome with software WebGL, no throttle, 3 runs each, from clicking Sign in to the office showing:

| Build | Desktop | Phone |
|---|---|---|
| 1.0 (7deda6f) | 10,878 to 13,944 ms | not measured |
| 1.1.0 (d4b6030) | 3,224 to 3,484 ms | not measured |
| 1.1.1 | 1,072 to 1,223 ms | 941 to 996 ms |

In 1.1.1 the office is on screen 876 to 1,022 ms (desktop) and 743 to 811 ms (phone) after the page starts loading. A third to a half of that is the very first frame, which is slow here because the test browser draws WebGL in software.

### Name tags don't pile up
- Lounge seats are spread out, and the break room and reading nook take people too.
- Tags that would land on top of another tag try a few nearby spots first. If none is free, the tag hides until you hover or tap that bot. The bot you hover or pick always shows its tag.
- The screenshot script now fails if any two visible tags overlap or anything sits on a room's lettering. Both are zero on desktop and phone, in the overview, the close-ups and during the simulation.
- Moved a floor lamp in my office off the "Corner Office" lettering. The new check caught it.

### TVs
Three small TVs: two in the lounge, one in the break room. They are part of the merged furniture, and the pictures (a ball game, a sunset, a fish tank) change on the slow once a second tick, not every frame. No text or numbers on them.

### Break room crowd
Bots whose real status is idle, or who never sent one, sit on the sofas and stools or stand around the lounge and break room. Everyone gets their own spot, so nobody stacks up. When a bot's status turns working it walks back to its desk. A bot marked working that has gone quiet for 10+ minutes stays at its desk. The card says "On break, Lounge" (or Break Room). Statuses are never made up, only where the bot stands follows them.

### Phones
- One finger drags the office around, two fingers pinch to zoom toward your fingers. The camera glides a little after you let go and stays inside the zoom limits and over the office.
- The office keeps drawing during a gesture and while it glides, then goes back to idle.
- Bigger invisible tap targets on every bot, and tapping a name tag works. A tap close to a bot still finds it.
- A quick touch that barely moves counts as a tap and opens the card the first time. A drag doesn't.

### One line per bot
Every card (and the expanded tag) has one plain sentence under the title about what that bot actually does, based on its real role. The Art Director's profile has no written job description yet, so its line says that.

### Killua
Goji is now Killua: "Marco's lead bot. Runs point on product work, coordinates the team, and brings every plan to Marco for his OK." Same bot, same id. Old screenshots with "goji" in the file name still show the old name.

### Performance check
Same harness as 1.1.0 (`scripts/perf.mjs`, 4x CPU throttle, 10 seconds per test, numbers in `screenshots/perf-round2.json`):

| Test | 1.1.0 | 1.1.1 |
|---|---|---|
| Draw calls per frame, desktop / phone | 70 / 64 | 71 / 54 |
| Desktop idle, fps and CPU cores | 1.3 at 1.61 | 1.8 at 1.69 |
| Phone idle, fps and CPU cores | 1.3 at 1.28 | 1.4 at 1.17 |
| Desktop camera drag, fps (p50 / p95 ms) | 11.1 (83.3 / 216.7) | 14.4 (66.7 / 133.4) |
| Phone camera drag, fps (p50 / p95 ms) | 26.7 (33.3 / 66.6) | 37.5 (16.8 / 50) |
| Desktop sim, fps | 13.2 | 15.8 |
| Phone sim, fps | 27.5 | 39.1 |
| Hidden tab, fps and CPU cores (desktop / phone) | 0 at 0.8 / 0 at 0.8 | 0 at 0.8 / 0 at 0.8 |

Idle fps reads a bit higher because the page now loads faster, so part of the 10 second idle window lands before the office drops to its once a second redraw. Waiting 12 seconds before measuring (`--settle=12000`, `screenshots/perf-round2-idle-settled.json`): desktop 1 fps at 1.27 cores, phone 1 fps at 1.07 cores.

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
- New bots: Art Director (swatch fan), Client Partner (headset), Product Lead (notebook), Launch Lead (small trophy). Their names back then were swept out in 1.3.0; today they are Rohan, Nami, Kurapika (Shikamaru until 1.4.0) and Ai. All neutral shirts. Now it's me plus 23 bots.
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
