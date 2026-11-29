# Domain Expansion

A little 3D office where Marco's bots hang out, for the studio Serrano Signal. When a bot is busy it walks to its desk, when it needs Marco it waits there with a "waiting on Marco" tag, when it finishes it walks a folder to his corner office. One Cloudflare Worker with one Durable Object, a Three.js front end built with Vite, all behind one password except `/demo`, which runs on sample data.

**Live: 2.1.0** (Cloudflare version `a9224265-9d82-46d5-860c-7a14cde45b0f`, deployed Nov 25, 2026, 2:23 PM ET, master `bd2d241`, merge of PR #10). Previous: 2.0.0 (`fd703224-f320-40cd-8f62-771e60ce4f4a`). The live site at `https://virtual-office.marcoserrano.workers.dev` runs 2.1.0. Master also has docs-only PR #11 (`7d027f8`, Nov 25, 7:43 PM ET), which does not change the running Worker.

2.1 adds one-tap logging on `/dashboard` (Sent, Replied, Follow-up needed, Done, Snooze, Hours and Paid, each with undo), a Follow-up due list from Sent taps (default 5 business days, editable rule), and read-only `GET /api/followups` (bearer only, the shared token or Yor's, 6 a minute, no bodies). A 9 AM weekday follow-up reminder routine reads that endpoint. Nothing on the site sends a message.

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
