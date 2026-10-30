# The Office

A little 3D office where my bots hang out. When one of them is busy, it walks to its desk. When it needs me, it sits there with a "waiting on Marco" tag. When it finishes something, it walks a folder over to my glass corner office and then goes to chill on the couch. When nothing is going on, everyone sits still in the lounge.

It runs on one Cloudflare Worker with one Durable Object. The front end is Three.js, built with Vite, and served by the same Worker. The whole site sits behind one password.

## What's in here

| Path | What it is |
| --- | --- |
| `src/team.ts` | The team. Names, titles, colors, departments, bot ids. Edit here. |
| `src/main.ts` | Front end entry: renderer, camera, polling, picking, simulation button. |
| `src/scene/` | Everything 3D: the room, the bots, textures, screens, materials. |
| `src/ui.ts` | Name tags, the bot card, the header summary. |
| `src/sim.ts` | The in-browser "busy day" simulation. Never talks to the API. |
| `worker/` | The Worker, the Durable Object, login page, session crypto. |
| `scripts/status.sh`, `scripts/status.mjs` | How a bot reports its status. |
| `scripts/usage.sh` | Post a usage reading to the wall board. |
| `scripts/screenshots.mjs` | Playwright check: logs in, takes screenshots, does the idle pixel diff. |
| Figma | [Virtual Office design file](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office): tokens, wireframes, bot roster. |
| `docs/` | All the docs. Start with ARCHITECTURE and WORKFLOWS. Bots follow `docs/BOT-STATUS-RULE.md`. |
| `screenshots/` | Test screenshots. `local-*` come from my local dev setup, not the real office. `local-desktop-6-goji-working.png` shows a test status ("Testing the status push"). The `goji` screenshots were taken before Goji was renamed Killua, so they still show the old name. `live-*` come from the real site. |

## Run it locally

```
npm install
# throwaway values only, this file is gitignored
cat > .dev.vars <<'X'
SITE_PASSWORD=pick-anything-local
SESSION_SECRET=any-long-random-string
STATUS_TOKEN=another-random-string
X
npm run dev          # builds the front end, starts wrangler dev on :8787
```

Open http://127.0.0.1:8787, type the local password, done.

## Tell the office what a bot is doing

```
export OFFICE_URL=https://your-office.workers.dev
export OFFICE_STATUS_TOKEN=...        # or put both in ~/.config/virtual-office/env
scripts/status.sh <botId> working "Drafting the weekly recap"
```

States: `working`, `waiting`, `error`, `done`, `idle`. The line is 60 characters max. Full rules in `docs/WORKFLOWS.md`.

## Deploy

See `docs/WORKFLOWS.md`, section "Deploying". Short version: `npx vite build && npx wrangler deploy`, then pipe the three secrets in with `wrangler secret put`. Secrets never go in a file in this repo.

## Try it without bots

Hit "Simulate work" at the bottom, or open `/?simulate=1`. It plays a fake busy day in your browser only. There's a "Simulation" label the whole time so you never mix it up with the real thing.
