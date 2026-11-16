# Domain Expansion

A little 3D office where Marco's bots hang out, for the studio Serrano Signal. When a bot is busy it walks to its desk, when it needs Marco it waits there with a "waiting on Marco" tag, when it finishes it walks a folder to his corner office. One Cloudflare Worker with one Durable Object, a Three.js front end built with Vite, all behind one password except `/demo`, which runs on sample data.

**Live: 1.7.4** (Cloudflare version `65ac48fe`). **1.8.0 is the candidate** on PR #6, not merged and not deployed.

Start with **[docs/CURRENT-STATE.md](docs/CURRENT-STATE.md)**: what's live, how it works, the bot status contract, the dashboard data model and sync, and how to run, test, deploy and roll back. Release history is in [docs/CHANGELOG.md](docs/CHANGELOG.md), design decisions in [docs/decisions/](docs/decisions/), and the story in [docs/case-study.md](docs/case-study.md).

Quick start (local only, throwaway values in the gitignored `.dev.vars`):

```sh
npm install
npm run build
npx wrangler dev --port 8797 --ip 127.0.0.1 --test-scheduled
npm run typecheck && npm run test:unit
```

A bot reports status with `scripts/status.sh <botId> working "Drafting the weekly recap"`. Secrets never go in a file in this repo. Screenshots never go in the repo either; they go to `/tmp/office-shots/<topic>/`.
