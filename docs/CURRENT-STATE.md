# Current state

The one place to check what's live right now. If another doc disagrees with this page, this page wins. Older numbers in the other docs (CHANGELOG, perf-budget, TESTING, case-study, lighthouse) are history, kept so you can see how things changed.

Last updated: Nov 2, 2026, 2:49 PM ET.

## What's live
| | |
|---|---|
| Version | 1.5.1 |
| Cloudflare version id | 179c8145-a3c7-4085-97ba-e4e717e80a59 |
| Deployed | Nov 2, 2026, 2:48 PM ET (`npm run deploy`) |
| Commit | fbb0c0b (the 1.5.1 release commit; a docs-only commit after it fills in this hash) on `master` |
| Live URL | https://virtual-office.marcoserrano.workers.dev (password protected; only `/demo` is public, on sample data) |
| Previous release | 1.5.0, deployed Nov 1, 2026, Cloudflare version c53dde84-34a5-4c1c-bee5-c202c796ca55, commit a4aadd2 |

Checked on the live site right after the deploy: `/` sends you to `/login`, `/api/state` says 401 without a session, a wrong password stays on the login page, the right one opens the office, and the About panel says Version 1.5.1.

## Latest perf numbers
Source: `npm run test:budget -- https://virtual-office.marcoserrano.workers.dev`, run against the live 1.5.1 site on Nov 2, 2026, 2:48 PM to 2:49 PM ET. One run, it passed (exit 0). It's a phone proxy, not a real phone: headless Chrome with software WebGL (SwiftShader), 390 x 844 at 3x, CPU slowed 4x, real network from my machine to Cloudflare. Draw calls are sampled on `/demo/`.

| | Rule | Measured |
|---|---|---|
| Most draw calls in a phone view | under 100 | 64 |
| Office load (Sign in to office on screen), 3 runs | 3,000 ms or less each | 2,896 / 2,669 / 2,524 ms |
| Demo load (cold), 3 runs | 3,000 ms or less each | 2,400 / 2,852 / 2,799 ms |

Heads up: the worst office load is 104 ms under the line. Full breakdown in `docs/perf-budget.md`, "Where 1.5.1 stands, live". All earlier perf numbers in the docs come from local runs (`wrangler dev` or a local preview), not the live site.

## Tests for 1.5.1
`npm run test:unit` (deploy stamp, plus 33 of 33 `with` tests), `npm run test:contrast` (every pair AA), `npm run typecheck` and `npm run build` all pass. The screenshot script was not rerun for 1.5.1; the latest live screenshots are `screenshots/live150-*` from 1.5.0 on Nov 1.

## Roster facts
- Marco plus 25 bots. The roster lives in `src/team.ts`.
- Marco is the top. He's the only entry with no manager (`reportsTo: null`), on purpose.
- Lelouch (CEO) and Killua (Lead Bot and Workforce Coordinator) report to Marco. The other C-suite report to Lelouch.
- Kafka Hibino (Demo Builder) reports to Chrome, the CTO (fixed in 1.5.1, it was blank before). So Chrome has two direct reports: Fern and Kafka. Kafka's handoff chain is Chrome, Lelouch, Marco.
- Handoffs (the `with` field) only go to a manager in the sender's own chain. The Worker rejects anything else with a 400.
