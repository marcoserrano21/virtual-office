# Domain Expansion

A little 3D office where Marco's bots hang out, for the studio Serrano Signal. When a bot is busy it walks to its desk, when it needs Marco it waits there with a "waiting on Marco" tag, when it finishes it walks a folder to his corner office. One Cloudflare Worker with one Durable Object, a Three.js front end built with Vite, all behind one password except `/demo`, which runs on sample data.

**Live: 2.2.1** (Cloudflare version `4505544c-92de-41a0-a039-21f84ad7ea36`, deployed Nov 29, 2026, 12:04 PM ET, master `166b7ac`, merge of PR #15). Previous: 2.2.0 (`7194f048-fffb-4dbe-9d28-00bdd5f79236`). The live site at `https://virtual-office.marcoserrano.workers.dev` runs 2.2.1. Checked LIVE after the deploy, signed out only: `/` 302 to `/login`, `/login` 200, `/dashboard` 302 to the unlock page (`/login?next=%2Fdashboard`, 200), `/demo/` 200 with its About panel reading 2.2.1 (demo), `/api/state`, `/api/waiting` and `/api/dashboard` 401; no console errors, no failed requests and no sideways scroll on those pages at 375 and 1280 px. Not checked live: anything signed in (the office roster counts, history, the About panel behind the password, the dashboard itself), and no production backup of `/api/state` and `/api/waiting` was taken, because that needs Marco's password. The dashboard checks Frieren could not see in shots (the tab row scrolled to its end at 768, keyboard focus on a trailing tab, forced colours at 720 to 1099 px, an empty Area) were checked offline on a local build of `166b7ac`.

2.2.1 is a small fix release on 2.2.0: Delete… has no sticky hover fill on phones, the scrolling tab row fades at its end, and an empty Area says Not recorded.

2.2 turns `/dashboard` into a board Marco can work on: a Pipeline board for prospects and projects (move, edit, undo, and a permanent delete behind a confirm), a scannable Prospects page, syncs that ask before posting, a drop guard in the Worker, brief claims that say whether a browser checked them, real-device speed numbers, tab icons, a phone bottom bar with More, and a Log panel with Delete… on board items. To stay under the 40 kB budget, Ctrl K searches items only and the goal and rule dialogs no longer list past changes (Marco's pick).

2.1 added one-tap logging on `/dashboard` (Sent, Replied, Follow-up needed, Done, Snooze, Hours and Paid, each with undo), a Follow-up due list from Sent taps (default 5 business days, editable rule), and read-only `GET /api/followups` (bearer only, the shared token or Yor's, 6 a minute, no bodies). A 9 AM weekday follow-up reminder routine reads that endpoint. Nothing on the site sends a message.

**Lanes:** Kurapika is the only prospect lane. Yor handles outreach drafts, follow-ups and client replies. Jin-Woo does weekly automation and template briefs only. The office roster in `src/team.ts` is unchanged.

Start with **[docs/CURRENT-STATE.md](docs/CURRENT-STATE.md)**: what's live, how it works, the bot status contract, the dashboard data model and sync, and how to run, test, deploy and roll it back. Release history is in [docs/CHANGELOG.md](docs/CHANGELOG.md), design decisions in [docs/decisions/](docs/decisions/), and the story in [docs/case-study.md](docs/case-study.md). Deploy steps are in CURRENT-STATE under "Deploy (needs Marco's OK)".

### Routes

| Route | Auth |
|---|---|
| `/login`, `/logout`, `/fonts/*`, `/brand/*`, favicons, `/demo/` | Public. `/demo` runs on sample data. |
| `GET /api/state` | Session. The office snapshot. |
| `GET /api/waiting` | Bearer or session. Who's waiting on Marco. |
| `POST /api/status`, `POST /api/usage`, `POST /api/dashboard` | Bearer. Status, usage, and the dashboard sync (shared token for the sync). |
| `GET /api/followups` | Bearer, the shared token or Yor's (6 a minute). Other bot tokens get 403. |
| `/dashboard` and `/api/dashboard*` | Session plus the 8-hour dashboard step-up. Includes tap, undo, the follow-up rule, the goal and item text. |

The full table is in CURRENT-STATE under "Endpoints".

### Deploy

Needs Marco's OK. The steps and the rollback target are in CURRENT-STATE. `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` must be exported in the shell, never in a file. Without the account id, `wrangler deploy` fails with Cloudflare authentication error 9106.

Quick start (local only, throwaway values in the gitignored `.dev.vars`):

```sh
npm install
npm run build
npx wrangler dev --port 8797 --ip 127.0.0.1 --test-scheduled
npm run typecheck && npm run test:unit
```

A bot reports status with `scripts/status.sh <botId> working "Drafting the weekly recap"`. Secrets never go in a file in this repo. Screenshots never go in the repo either; they go to `/tmp/office-shots/<topic>/`.
