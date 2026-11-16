# Current state

The one place to check what's live right now. If another doc disagrees with this page, this page wins. Older numbers in the other docs (CHANGELOG, perf-budget, TESTING, case-study, lighthouse) are history, kept so you can see how things changed.

Updated Nov 10, 2026 ET.

## 1.8.0 — on a branch, not deployed (Nov 16, 2026 ET)

Branch `feature/1.8.0-office-life-dashboard`, opened as a PR. Personal space for walkers, an office already alive after the arrival glide, Yor at the front desk, ambient strolls, the `/dashboard` page and its sync. Not merged or deployed. See CHANGELOG and `docs/DASHBOARD.md`.

Production, per the deploy record kept outside this repo: 1.7.4 from master `3be6783`, Cloudflare version `65ac48fe`. That deploy is not written up in this file yet; the 1.7.2 notes below are history.

## 1.7.4 — built, not deployed

1.7.4 renames the studio to Serrano Signal and puts the brand colors and Satoshi on the wordmark and the UI chrome. The office is still called Domain Expansion. The logo slot is empty until the owner supplies the file. It is not deployed. Production remains 1.7.2 below. 1.7.3 (the still picture) is also not deployed.

## 1.7.3 — built, not deployed

1.7.3 sharpens the still picture (the framebuffer follows the screen, up to 3x, and drops back while the camera or the people move). It is not deployed. Production remains 1.7.2 below.

## 1.7.2 — DEPLOYED (production: Cloudflare version `b650e7aa`, Nov 8, 2026, 3:28 AM ET)

Production is Cloudflare version `b650e7aa-5601-4769-ba90-e78a390fba6b`, redeployed from master (commit `ad23128`, same app code as `a859abe`) on Nov 8, 2026, 3:28 AM ET (2026-11-08T08:28:24Z) with `npm run deploy` from a clean `git archive`. Previous version: `e20fc3f7-bf55-4c67-815a-c533fea745ea`. PITR reference for this redeploy: 2026-11-08T08:28:18Z. Post-redeploy checks passed: login gate, 11 active / 16 scenery / 28 people, Ayanokoji's CIRO card, About shows 1.7.2, scenery push `403 SCENERY_BOT`, history intact against the pre-deploy backup, 0 console errors.

History: 1.7.2 was first deployed Nov 8, 2026, 1:43 AM ET as Cloudflare version `e20fc3f7-bf55-4c67-815a-c533fea745ea` (previous `83607aaf-d3e5-45f1-86e4-a5f4b1e9d5e9`, PITR reference 2026-11-08T06:43:17Z), with `npm run deploy` from a clean `git archive` of commit `a859abe` (PR #3). `wrangler.toml` and secrets were not changed. There is no database migration and no history delete.

Production checks after the e20fc3f7 deploy (headless Chrome, desktop 1280x800 and phone emulation 390x844): 11 active, 16 scenery, 28 people; Ayanokoji's card shows Chief Intelligence & Research Officer, Strategic Intelligence, reports to Lelouch; his status push is accepted and a scenery push still gets `403 SCENERY_BOT`; all 10 stored history rows from the pre-deploy backup are still there; 0 console errors.

What this build changes:
- Ayanokoji Kiyotaka (`face053e-f02d-42fb-9e76-fdcebee2be8f`, key `ayanokoji`) is active. Same bot id, name, short name, series, look, telescope, and private office. The office was the near-white room with a window seat and one book. Its label is now CIRO, including the rug lettering and the desk field `CIRO Office`.
- Title: Chief Intelligence & Research Officer (CIRO). Department: Strategic Intelligence. He still reports to Lelouch (`5c1e6083-51ca-4658-a742-e59d384ea663`). Profile copy (about, role, responsibilities, skills) is unchanged.
- Roster: 11 active bots, 16 scenery bots, 28 people including Marco.
- His status pushes are accepted. The other 16 scenery bots still get `403 SCENERY_BOT`. He is included in active counts, filters, waiting, health, blocked-on targets, and meeting or handoff checks.
- Stored rows are left in place. Opening the office does not rewrite them. History pruning is still limited to active bots, with the existing 8-day or 3,000-row rule, and it runs only when a later status change is written. Because he is active, that rule now includes his rows the same way it includes every other active bot. Scenery rows stay outside it.
- Simulate work stays in the browser and still moves all 27 bots. Counts stay on the active roster.

## 1.7.1 — DEPLOYED (Nov 8, 2026, 12:15 AM ET; replaced by 1.7.2)

1.7.1 is live: Cloudflare version `83607aaf-d3e5-45f1-86e4-a5f4b1e9d5e9`, deployed Nov 8, 2026, 12:15 AM ET (2026-11-08T05:15:12Z) with `npm run deploy` from a clean `git archive` of commit `aec490d` (aec490dc937f94df82af71cbbe3fff4206327ca0). Previous production version `1a721235-13d0-4154-892b-e63ca078fb47` (1.7.0, commit `e816e58`, deployed Nov 7, 2026, 11:41 PM ET). Durable Object point-in-time-recovery reference: 2026-11-08T05:14:59Z. An authenticated pre-deploy snapshot was saved and hashed outside the repo. `worker/` and `wrangler.toml` are unchanged from 1.7.0, so no API, storage or migration change.

Production checks after the 83607aaf deploy (headless Chromium, desktop 1440x900 and phone emulation 390x844):
- VERIFIED: About reads "Version 1.7.1, Last deploy Sun, Nov 8, 12:15 AM ET". Deployed bundles are byte-identical to the archive build.
- VERIFIED: 28 people rendered, 17 labelled scenery, header "10 bots". `/api/state` returns 10 active bots.
- VERIFIED: pressing Simulate work puts all 17 scenery bots and all 10 active bots to work and moving; the header stays "10 bots"; no scenery bot enters the needs banner.
- VERIFIED: during the simulation the page made no requests at all (no POST/PUT to `/api/*`). The only non-GET request in the whole session was the login POST.
- VERIFIED: stopping the simulation returns scenery to idle and active bots to the same states as before. No page or console errors.
- NOT VERIFIED live: scenery push `403 SCENERY_BOT` (no status POSTs were made in this round). INFERRED from the unchanged worker code, which returned 403 in the 1.7.0 checks.
- NOT VERIFIED: real phone (emulation only).

What 1.7.1 changes, in the browser only:
- Simulate work moves all 27 bots: the 10 active bots and the 17 scenery bots. Desk work, walking, fake meetings, and fake handoffs are visual.
- The Simulation label stays visible while that loop runs. Stopping it restores real status. Scenery returns to the archival pose.
- Counts, waiting, filters, banners, health, and blocked-on targets stay active-only while the simulation runs. Scenery poses are not statuses and do not add to those numbers.
- No fetch, no status push, no worker change. Scenery pushes still get `403 SCENERY_BOT`. Naming a scenery bot in a real `blockedOn`, `meeting`, or `handoff` is still a 400.

## Consolidation v3 — DEPLOYED (Nov 7, 2026, 11:29 PM ET; superseded by 1.7.0 and 1.7.1)

Production deploy of consolidation v3 (Marco approved, directive t86u): Cloudflare version `a920651a-a8a2-45a3-89f2-e8be1257fb22`, deployed Nov 7, 2026, 11:29 PM ET (2026-11-08T04:29:34Z) with `npm run deploy` from a clean `git archive` of commit `004847e` (004847eba3b2e56cc0fd53f92434cd9ba006ba61). Previous production version `7c1228a0-1719-44ea-ab9e-54ed8c94a7ca` (1.6.1). Durable Object point-in-time-recovery reference: 2026-11-08T04:28:38Z (OfficeState is SQLite-backed; Cloudflare keeps 30 days of PITR; the app has no restore endpoint, so using PITR needs a separately approved code change). An authenticated pre-deploy state snapshot was saved and hashed outside the repo. That build still said Version 1.6.1 in About; 1.7.0 adds the scenery card wording and the version bump, and is deployed separately (its version id is recorded in the deploy audit report).

Production checks after the a920651a deploy, with evidence labels:
- VERIFIED: `/api/state` returns exactly 10 active bots, Levi included; `/api/waiting`, history and today are active-only (waiting went from 3 to 1); the office renders 28 people with 17 labelled scenery; header "10 bots"; Levi's card reads Principal Full-Stack Engineer & QA Captain, reports to Lelouch; a status push as a scenery bot gets `403 SCENERY_BOT` and writes nothing; Killua `blockedOn`/`meeting` naming a scenery bot gets 400 and writes nothing; Killua working/done/idle pushes show correctly in state, history and today; all active history rows from the pre-deploy snapshot are still present; heartbeat cron ran on the new version and stays separate from bot pushes; Live/healthy derives from active pushes only; unauthenticated `/` is a 302 to /login and `/api/state`, `/api/waiting` are 401; no page or console errors on desktop and phone-size headless Chromium; deployed bundles are byte-identical to the archive build.
- INFERRED: stored scenery status and history rows are preserved (no delete path in code; pruning is scoped to active IDs). They can no longer be read through any API, so this is not directly observed.
- NOT VERIFIED: waiting thresholds (4h/24h/7 days) cannot be time-tested live; real-phone behavior (phone checks are viewport emulation only); platform routine state, including whether the usage refresh is enabled. The usage reading on the wall board was stale (read Nov 2, 1:07 PM ET) at deploy time and no reading was invented.

Scenery classification is active within the Serrano Signal office application. Platform-level routines and other independent agent activity have not been verified or disabled.

### What the release contains

- Branch `consolidation-v3`, based on `c0b9711` (1.6.1), merged into `master` for 1.7.0.
- 10 active + 17 scenery = 27 bot entries, plus Marco. All IDs verified against existing profile folders, including sanctioned Levi ID `2647dacd-309c-4dea-b133-d10cf614db2d`. [Full roster](ROSTER.md).
- Active hierarchy follows Directive v3: Killua/Lelouch → Marco; Levi/Frieren/Senku/Kurapika → Lelouch; Gojo → Frieren; Yor/Jin-Woo → Killua; Clip Bot → Gojo (no dotted duplicate). Killua remains Product.
- All scenery stays rendered/searchable; archival reports-to and copy remain. Scenery is excluded from operational snapshots, waiting, banners, health, active counts/filters, and routing. As of 1.7.1 (deployed Nov 8, 2026, 12:15 AM ET) scenery does take part in the in-browser simulation; that motion is not a status. New pushes receive `403 SCENERY_BOT`. No migration deletes scenery data; existing active-history retention remains.
- Compatible Phase 1.2 canonical identity lookups and integrity tests were adapted, not merged wholesale. Older Clip Bot→Will assumptions were superseded. Yuta’s scenery profile copy was deliberately not rewritten.
- Status lifecycle code is unchanged: working stale >2h; waiting flagged 4h/red 24h; errors urgent until replaced; done by ET date; >7 days quiet for applicable non-errors. Heartbeat/usage remain separate from work updates.
- Known security limitation: the shared status token can still impersonate another eligible active bot. Scenery rejection does not fix that. Per-bot credentials are future work; auth architecture unchanged. [Security](SECURITY.md).
- Final local verification: 192/192 unit, 48/48 contrast, 19/19 API (:8798), 16/16 focused browser, 38/38 existing browser pass flags; typecheck/build pass. Final budget: max sampled 64 draws; office worst 2326 ms, demo worst 2388 ms. Initial demo load failure is retained in TESTING.
- Pre-deploy verification was local/offline, on isolated ports 8797 and 8798 (see TESTING). Production checks are listed above with their labels; local results are not production proof.
- Routine pausing and profile-file consolidation are separate workstreams, not proven by this repo’s scenery field.

## Previous live baseline: 1.6.1 (verified Nov 2, superseded by the Nov 7 deploy)
| | |
|---|---|
| Version | 1.6.1 (Phase 1.1: feed trust gaps closed) |
| Cloudflare version id | 7c1228a0-1719-44ea-ab9e-54ed8c94a7ca |
| Deployed | Nov 2, 2026, 5:32 PM ET (`npm run deploy`) |
| Commit | 0ab3800 on `master` (merge of `phase1.1-gaps` at f2085e6, with `--no-ff`; a docs-only commit after it fills in this page) |
| Tags | `v1.6.1` on 0ab3800 (this release), `v1.6.0` on 19ba28e (the rollback point; 1.6.0's deployed code was built from c83734b and 19ba28e adds docs only) |
| Live URL | https://virtual-office.marcoserrano.workers.dev (password protected; only `/demo` is public, on sample data) |
| Previous release | 1.6.0, deployed Nov 2, 2026, 4:50 PM ET, Cloudflare version 046f4b5d-de5d-462b-90b9-4df5907500c6, commit c83734b (tag `v1.6.0`) |

Checked on the live site right after the deploy: `/` with no session is a 302 to `/login`, `/api/state` says 401 without a session and 200 with one (26 bots), the About panel says Version 1.6.1 and Last deploy Mon, Nov 2, 5:32 PM ET, `GET /api/waiting` says 401 without auth and 200 with the bearer token (`Cache-Control: private, no-store`, `Vary: Cookie, Authorization`), a `POST` to `/api/waiting` is a 405 with `Allow: GET`, and a status push for Marco's id is a 403 (stores nothing). The Live pill says "Last fetched" with a time in ET, and no break text appears on the page or in the shipped script. No other statuses were pushed.

## What 1.6.1 changed
- No made-up break text on cards, and no walk to break spots after a failed first poll.
- The Live pill says when the page last fetched the state, apart from when a bot last pushed.
- Loading, can't reach the feed with nothing loaded, and can't reach the feed showing the last known state are three separate states.
- A malformed time counts as unknown, never fresh or working.
- Marco kept all six items that rode along in 1.6.0 (Nov 2). The list is in `/workspace/audit/phase1.1-out-of-scope.md`, outside the repo.

## Endpoints (since 1.6.0)
- `GET /api/waiting`: read only, bearer token or session. Who's waiting on Marco, oldest first, with age and level. Any other method is a 405. The waiting-on-Marco routine is live and reads it, so changing or removing it breaks that routine.
- `POST /api/status` takes `blocked` with `blockedOn:<botId>`, gives Marco's id a 403, and is limited to 30 a minute per bot (429 with `Retry-After`). No office-wide cap.
- `POST /api/usage` is limited to 10 a minute.
- `/api/state` is GET only (405 with `Allow: GET` otherwise).

## Latest perf numbers
Source: `npm run test:budget -- https://virtual-office.marcoserrano.workers.dev`, run against the live 1.6.1 site on Nov 2, 2026, about 5:33 PM ET. One run, it passed (exit 0). It's a phone proxy, not a real phone: headless Chrome with software WebGL (SwiftShader), 390 x 844 at 3x, CPU slowed 4x, real network from my machine to Cloudflare. Draw calls are sampled on `/demo/`.

| | Rule | Measured |
|---|---|---|
| Most draw calls in a phone view | under 100 | 65 (overview) |
| Office load (Sign in to office on screen), 3 runs | 3,000 ms or less each | 2,797 / 2,237 / 2,339 ms |
| Demo load (cold), 3 runs | 3,000 ms or less each | 2,587 / 2,291 / 2,298 ms |

Heads up: the worst load this run is the office at 2,797 ms, 203 ms under the line. The 1.6.0 live run had 62 draws and a worst load of 2,884 ms (demo). Earlier perf numbers in the other docs come from local runs unless they say live.

## Tests for 1.6.1
On the branch and again on `master` after the merge: `npm run typecheck` and `npm run build` pass; `npm run test:unit` passes (deploy stamp, `with` 33 of 33, `safeNext` 37 of 37, freshness 50 of 50, status view 19 of 19, `scripts/test-phase11.mjs` 19 of 19); `npm run test:contrast` passes (48 of 48); `scripts/test-local-api.mjs` 17 of 17 against a local `wrangler dev` on port 8797 with a fresh state folder. Screenshots of the 1.6.1 UI are `screenshots/p11-*` (local, before the release) and `screenshots/live161-*` (live, after it). They are not committed.

## Roster facts for the historical live 1.6.1 baseline
- Marco plus 26 bots (Clip Bot is new in 1.6.0, in Design, reporting to Will with a dotted line to Gojo). The roster lives in `src/team.ts`.
- Marco is the top. He's the only entry with no manager (`reportsTo: null`), on purpose.
- Lelouch (CEO) and Killua (Lead Bot and Workforce Coordinator) report to Marco. The other C-suite report to Lelouch.
- Kafka Hibino (Demo Builder) reports to Chrome, the CTO (fixed in 1.5.1, it was blank before). So Chrome has two direct reports: Fern and Kafka. Kafka's handoff chain is Chrome, Lelouch, Marco.
- Handoffs (the `with` field) only go to a manager in the sender's own chain. The Worker rejects anything else with a 400.
