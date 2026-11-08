# Current state

The one place to check what's live right now. If another doc disagrees with this page, this page wins. Older numbers in the other docs (CHANGELOG, perf-budget, TESTING, case-study, lighthouse) are history, kept so you can see how things changed.

Local consolidation notes updated: Nov 7, 2026 ET. Live baseline last verified: Nov 2, 2026, 5:35 PM ET.

## Local consolidation v3 — NOT DEPLOYED (Nov 7, 2026 ET)

- Branch `consolidation-v3`, worktree `/home/box/vo-v3`, based on `c0b9711` (1.6.1). No merge, push, production request, status push to production or deploy performed.
- 10 active + 17 scenery = 27 bot entries, plus Marco. All IDs verified against existing profile folders, including sanctioned Levi ID `2647dacd-309c-4dea-b133-d10cf614db2d`. [Full roster](ROSTER.md).
- Active hierarchy follows Directive v3: Killua/Lelouch → Marco; Levi/Frieren/Senku/Kurapika → Lelouch; Gojo → Frieren; Yor/Jin-Woo → Killua; Clip Bot → Gojo (no dotted duplicate). Killua remains Product.
- All scenery stays rendered/searchable; archival reports-to and copy remain. Scenery is excluded from operational snapshots, waiting, banners, health, active counts/filters, routing and simulation. New pushes receive `403 SCENERY_BOT`. No migration deletes scenery data; existing active-history retention remains.
- Compatible Phase 1.2 canonical identity lookups and integrity tests were adapted, not merged wholesale. Older Clip Bot→Will assumptions were superseded. Yuta’s scenery profile copy was deliberately not rewritten.
- Status lifecycle code is unchanged: working stale >2h; waiting flagged 4h/red 24h; errors urgent until replaced; done by ET date; >7 days quiet for applicable non-errors. Heartbeat/usage remain separate from work updates.
- Known security limitation: the shared status token can still impersonate another eligible active bot. Scenery rejection does not fix that. Per-bot credentials are future work; auth architecture unchanged. [Security](SECURITY.md).
- Final local verification: 192/192 unit, 48/48 contrast, 19/19 API (:8798), 16/16 focused browser, 38/38 existing browser pass flags; typecheck/build pass. Final budget: max sampled 64 draws; office worst 2326 ms, demo worst 2388 ms. Initial demo load failure is retained in TESTING.
- Verification is local/offline only, on isolated ports 8797 and 8798. See TESTING for final results. No fresh live verification was attempted. The live baseline below is historical evidence from Nov 2, not a claim this branch is deployed.
- Routine pausing and profile-file consolidation are separate workstreams, not proven by this repo’s scenery field.

## Historical live baseline (verified Nov 2, not rechecked here)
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
