# Domain Expansion

A little 3D office where Marco's bots hang out, for the studio Serrano Signal. When a bot is busy it walks to its desk, when it needs Marco it waits there with a "waiting on Marco" tag, when it finishes it walks a folder to his corner office. One Cloudflare Worker with one Durable Object, a Three.js front end built with Vite, all behind one password except `/demo`, which runs on sample data.

**Live: 2.0.0** (Cloudflare version `fd703224-f320-40cd-8f62-771e60ce4f4a`, deployed Nov 24, 2026, 5:59 PM ET, master `89806f6`). **Master: 2.1.0**, merged Nov 25, 2026 (PR #10, `bd2d241`), not yet deployed. 2.1.0 adds Dashboard 2.1: one-tap logging, undo, and Follow-up due on `/dashboard`.

The live site at `https://virtual-office.marcoserrano.workers.dev` runs 2.0.0 until 2.1.0 is deployed.

Start with **[docs/CURRENT-STATE.md](docs/CURRENT-STATE.md)**: what's live, how it works, the bot status contract, the dashboard data model and sync, and how to run, test, deploy and roll it back. Release history is in [docs/CHANGELOG.md](docs/CHANGELOG.md), design decisions in [docs/decisions/](docs/decisions/), and the story in [docs/case-study.md](docs/case-study.md). Deploy steps are in CURRENT-STATE under "Deploy (needs Marco's OK)".

Quick start (local only, throwaway values in the gitignored `.dev.vars`):

```sh
npm install
npm run build
npx wrangler dev --port 8797 --ip 127.0.0.1 --test-scheduled
npm run typecheck && npm run test:unit
```

A bot reports status with `scripts/status.sh <botId> working "Drafting the weekly recap"`. Secrets never go in a file in this repo. Screenshots never go in the repo either; they go to `/tmp/office-shots/<topic>/`.
