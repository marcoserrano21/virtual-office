# Domain Expansion

Domain Expansion is your private ops console for Serrano Signal. It has two parts:

- **The office** (`/`): a small 3D office where your bots hang out. A bot at its desk is working. A bot with a "waiting" tag needs you. When a bot finishes, it walks a folder to your corner office. One look tells you who is busy, stuck, or waiting on you.
- **The dashboard** (`/dashboard`): four tabs, Today, Work, Messages and Scorecards. It shows what our team wrote down and synced, plus what you log here.

## What it does for you

- Shows each bot's latest status, so you don't have to scroll through chats to find who needs you.
- Keeps prospects, projects, messages and weekly scorecards in one place.
- Lets you log Sent, Replied, Follow-up, Hours and Paid with one tap, and undo a tap.
- Never sends a message to anyone. You always send things yourself.

**Live:** 3.1.0, master merge `d86a022` (PR #26), deployed Dec 17, 2026, 10:41 AM EST via GitHub Actions run 50091479508: 3.0.2 delete/auto-sync/add prospects/mobile cleanup/Invoicing/notes/research queue/Generate Proposal, plus job workspace, deliverables vault, approval inbox, agreements, handoff package, Marketing Strategy workflow ($2,000 flat). Live verified after deploy: `/` 302, `/demo/` 200, `/api/state` 401, `/invoicing` and `/dashboard` 302 to login. What's live and when it shipped is in [docs/CURRENT-STATE.md](docs/CURRENT-STATE.md). The app is private for Marco. This code repo is public.

Everything runs behind one password, except `/demo`, which is public and uses sample data.

**Candidate (not live):** 3.2.0 preview on branch `preview/ten-ten-3-2` (draft PR). One approval inbox sorted by money and age with snooze and review-before-approve, pinned next action in the job drawer, auto-counted scorecards, message templates with reply-due tracking, in-app notifications (no push or email), invoicing Ready unified across jobs and projects with optional HTTPS payment links, agent runner heartbeat and token readiness on Today, and a public fictional ops tour at `/demo-ops`. Stripe activation and runner scheduling still need Marco; nothing in 3.2 claims otherwise. Screenshots: `~/workspace/your_files/virtual-office-preview-3-2/`.

## Quick start

Local only, with throwaway values in the gitignored `.dev.vars`:

```sh
npm install
npm run build
npx wrangler dev --port 8797 --ip 127.0.0.1 --test-scheduled
npm run typecheck && npm run test:unit
```

Then open http://127.0.0.1:8797.

## Learn more

Start with **[docs/CURRENT-STATE.md](docs/CURRENT-STATE.md)**: what is live, how it works, the bot status contract, and how to run, test, deploy and roll it back. Release history is in [docs/CHANGELOG.md](docs/CHANGELOG.md), design decisions in [docs/decisions/](docs/decisions/), and the story in [docs/case-study.md](docs/case-study.md).

Secrets never go in a file in this repo. Screenshots never go in the repo either; they go to `/tmp/office-shots/<topic>/`.
