# Dashboard (1.8.0)

`/dashboard` is a second page on the office site, behind the same password. It shows four things the bots already write down on the box:

- **Weekly scorecards**: the nine-step funnel (this week and running total), hours, the blocker and the next action. The format is in `/workspace/strategy/weekly-scorecard-format.md`.
- **Prospects**: who was found, by whom, where they are in the pipeline, confidence and a one-line note.
- **Communications**: client messages and their state, using exactly the five states from the scorecard format: Draft prepared, Awaiting Marco's approval, Approved, Sent, Follow-up required.
- **Projects and proposals**: scoping through delivered, with a value only when a file states one.

The page is read-only. Nothing on it sends, approves or changes anything.

## Rules
- **No invented data.** Every row comes from a file a bot wrote. A missing number is shown as unknown (`?`, `—` or "Unknown"), never as 0. With nothing synced, the page says "No dashboard data yet". It never shows sample rows unless the snapshot is flagged as example data, and then it shows an **Example data** banner on every tab.
- **No private data in git.** The snapshot is stored in the office's Durable Object (SQLite table `dashboard`, one row). The repo holds only the code and clearly fictional fixtures (`scripts/fixtures/dashboard-example.json` and `scripts/fixtures/dashboard-briefs/`, every name made up and marked EXAMPLE or TEST / FICTIONAL).
- **Short fields only.** Names, areas, dates, statuses and a one-line note. Never message bodies. Links, email addresses and phone numbers are removed from every text field twice: once by the parser and again by the Worker (`cleanText` in `src/dashboard-model.ts`). Street addresses are left out of the area.
- **Test rows stay separate.** Anything from `/workspace/briefs/simulation/` or with a "TEST / FICTIONAL" heading is marked `test: true`. Test rows never count in the overview numbers and are hidden until you tick "Show test rows".

## Data model
`src/dashboard-model.ts` is the single source of truth, shared by the Worker, the page and the sync script.

```
DashboardSnapshot {
  version: 1
  generatedAt: ms
  example: boolean              // true only for the fictional fixture
  scorecards: Scorecard[]       // newest week first, ids are the week (YYYY-MM-DD)
  prospects: Prospect[]         // id, name, area, status, found, by, note, confidence, test, source
  communications: Communication[] // id, title, who, channel, status, updated, by, test, source
  projects: Project[]           // id, title, client, stage, updated, value, test, source
}
```

- Ids: lowercase letters, digits and dashes, unique per list.
- Prospect status: New, In review, Recommended, Outreach drafted, Contacted, Not a fit, Dropped.
- Project stage: Scoping, Proposal, Proposal sent, Active, Delivered, Paused, Closed.
- Limits: 256 KB per snapshot, 300 rows per list. Unknown keys are dropped, bad values are refused with a message saying which row and field.

## API
| | |
|---|---|
| `POST /api/dashboard` | Bearer `STATUS_TOKEN` (the same token bots use for status). JSON body, a whole snapshot that replaces the last one. 401 without the token (a session cookie is not enough), 415 not JSON, 413 over 256 KB, 400 invalid with the reason, 429 over 6 a minute. |
| `GET /api/dashboard` | Session only (the bearer token cannot read it). Returns `{ now, snapshot, receivedAt }`, `snapshot` is null until the first sync. `Cache-Control: private, no-store`. |
| `GET /dashboard` | The page. Session only, redirects to the login otherwise. Not part of the public `/demo` build. |

## Running the sync
On the box, from the repo:

```sh
node scripts/sync-dashboard.mjs                 # read /workspace/briefs, print counts only
node scripts/sync-dashboard.mjs --print         # also print the snapshot JSON to the terminal
node scripts/sync-dashboard.mjs --out /tmp/dashboard.json   # save it outside the repo (it refuses a path inside the repo)
node scripts/sync-dashboard.mjs --post --remote # send it to OFFICE_URL (production)
```

- It reads `OFFICE_URL` and `OFFICE_STATUS_TOKEN` from the environment, or `~/.config/virtual-office/env` (the same file `scripts/status.mjs` uses). It never prints the token.
- `--post` alone only talks to localhost. Posting anywhere else needs `--remote` on purpose, so a local test can never hit the live site by accident.
- `--briefs <dir>` and `--scorecards <dir>` change where it reads (defaults `/workspace/briefs` and `/workspace/briefs/scorecards`).
- Production sync needs Marco's OK the first time, like any change to the live office. Nothing in this repo runs it on a schedule.

### Where each list comes from
| List | Files | How |
|---|---|---|
| Scorecards | `briefs/scorecards/*.md` (one per week) or `*.json` already in the Scorecard shape | Numbered funnel lines like `1 Prospects identified 4 / 6` or table rows. `unknown` stays unknown. |
| Prospects | `briefs/prospects/*prospect brief*`, `*weekly-prospect-brief*.md`, `recommended-log.md` | Merged by business name. The furthest stage wins, an EXCLUDED line always wins. A prospect with a message becomes Outreach drafted, or Contacted once a message is Sent. |
| Communications | `briefs/prospects/*outreach*`, `*reply*`, `*review*` and the same under `briefs/simulation/` | The latest status line in the file wins. Negations ("Nothing sent", "Not marked Sent until...") never count as sent. |
| Projects | `<date>-<name>-scope.md` with `-proposal.md` or `-proposal-reply.md` | Proposal sent only when the proposal message says Sent. Value stays unknown unless a file states it. |

## Local test
```sh
npm run build
npx wrangler dev --port 8797 --ip 127.0.0.1 --persist-to .tmp/wrangler-18   # never port 8787
node scripts/sync-dashboard.mjs --fixture --post --local-dev-vars          # posts the fictional fixture
BASE=http://127.0.0.1:8797 npm run test:dashboard-api                     # auth, limits, read-back
npm run test:dashboard                                                     # model, parsers, view (no server)
```

`--local-dev-vars` uses the throwaway `STATUS_TOKEN` from `.dev.vars` and defaults `OFFICE_URL` to `http://127.0.0.1:8797`.

## Page
- Phone first: tabs scroll sideways and stay at the top, KPI tiles are two across, tables turn into cards with a label on each field. Desktop: five KPI tiles, real tables with sticky headers.
- Theme: Auto (follows the system), Light, Dark. Saved in this browser only. High contrast follows the system setting (`prefers-contrast: more`: solid outlines, no tints, text at 7:1 or better) and Windows forced colors (system colors, visible edges).
- Keyboard: Skip link, arrow keys across the tabs, every filter is a pressed/unpressed button, focus rings on everything. Statuses are always words, never only a color.
- Times are Eastern (ET). It refreshes every minute while the tab is open.
- Colors are checked by `npm run test:contrast` (dashboard light, dark and high contrast).
