# Current state

The one place to check what's live right now. If another doc disagrees with this page, this page wins. Older numbers in the other docs (CHANGELOG, perf-budget, TESTING, case-study, lighthouse) are history, kept so you can see how things changed.

Last updated: Nov 2, 2026, 4:55 PM ET.

## What's live
| | |
|---|---|
| Version | 1.6.0 (Phase 1 slice 1: status freshness and trust) |
| Cloudflare version id | 046f4b5d-de5d-462b-90b9-4df5907500c6 |
| Deployed | Nov 2, 2026, 4:50 PM ET (`npm run deploy`) |
| Commit | c83734b on `master` (merge of `phase1-status-freshness` at d467f15, plus PR #1's login fix; a docs-only commit after it fills in this page) |
| Live URL | https://virtual-office.marcoserrano.workers.dev (password protected; only `/demo` is public, on sample data) |
| Previous release | 1.5.1, deployed Nov 2, 2026, 2:48 PM ET, Cloudflare version 179c8145-a3c7-4085-97ba-e4e717e80a59, commit fbb0c0b |

Checked on the live site right after the deploy: `/` sends you to `/login`, `/api/state` says 401 without a session and 200 with one (26 bots), the About panel says Version 1.6.0, `GET /api/waiting` says 401 without auth and 200 with the bearer token (`Cache-Control: private, no-store`), a `POST` to `/api/waiting` is a 405 with `Allow: GET`, and a status push for Marco's id is a 403 (stores nothing). No other statuses were pushed.

## Endpoints new in 1.6.0
- `GET /api/waiting`: read only, bearer token or session. Who's waiting on Marco, oldest first, with age and level. Any other method is a 405. Nothing calls it yet.
- `POST /api/status` now takes `blocked` with `blockedOn:<botId>`, gives Marco's id a 403, and is limited to 30 a minute per bot (429 with `Retry-After`). No office-wide cap.
- `POST /api/usage` is limited to 10 a minute.
- `/api/state` is GET only now (405 with `Allow: GET` otherwise).

## Latest perf numbers
Source: `npm run test:budget -- https://virtual-office.marcoserrano.workers.dev`, run against the live 1.6.0 site on Nov 2, 2026, about 4:51 PM ET. One run, it passed (exit 0). It's a phone proxy, not a real phone: headless Chrome with software WebGL (SwiftShader), 390 x 844 at 3x, CPU slowed 4x, real network from my machine to Cloudflare. Draw calls are sampled on `/demo/`.

| | Rule | Measured |
|---|---|---|
| Most draw calls in a phone view | under 100 | 62 |
| Office load (Sign in to office on screen), 3 runs | 3,000 ms or less each | 2,481 / 2,360 / 2,259 ms |
| Demo load (cold), 3 runs | 3,000 ms or less each | 2,884 / 2,318 / 2,617 ms |

Heads up: the worst load this run is the demo at 2,884 ms, 116 ms under the line. The 1.5.1 live numbers are in `docs/perf-budget.md`, "Where 1.5.1 stands, live". Earlier perf numbers in the other docs come from local runs unless they say live.

## Tests for 1.6.0
On the branch before the merge and again on `master` after it (and after folding in PR #1): `npm run typecheck` and `npm run build` pass; `npm run test:unit` passes (deploy stamp, `with` 33 of 33, `safeNext` 37 of 37, `scripts/test-freshness.mjs` 50 of 50, `scripts/test-status-view.mjs` 19 of 19); `npm run test:contrast` passes; `scripts/test-local-api.mjs` 14 of 14 against a local `wrangler dev` on a fresh state folder. Screenshots of the Phase 1 UI are `screenshots/p1-*`, taken locally before the release, not on the live site.

## Roster facts
- Marco plus 26 bots (Clip Bot is new in 1.6.0, in Design, reporting to Will with a dotted line to Gojo). The roster lives in `src/team.ts`.
- Marco is the top. He's the only entry with no manager (`reportsTo: null`), on purpose.
- Lelouch (CEO) and Killua (Lead Bot and Workforce Coordinator) report to Marco. The other C-suite report to Lelouch.
- Kafka Hibino (Demo Builder) reports to Chrome, the CTO (fixed in 1.5.1, it was blank before). So Chrome has two direct reports: Fern and Kafka. Kafka's handoff chain is Chrome, Lelouch, Marco.
- Handoffs (the `with` field) only go to a manager in the sender's own chain. The Worker rejects anything else with a 400.
