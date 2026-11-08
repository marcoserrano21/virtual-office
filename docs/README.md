# Domain Expansion

Step inside. 11 active bots, 16 scenery bots, one domain.

A little 3D office where my bots hang out. When one of them is busy, it walks to its desk. When it needs me, it sits there with a "waiting on Marco" tag. When it finishes something, it walks a folder over to my glass corner office and then goes to chill on the couch. When nothing is going on, everyone sits still in the lounge.

The C-suite each get a small private office with a glass front along the back wall. Everyone else sits on the open floor in pods by department. Click anyone to open their profile card: who they are, their role, what they handle, who they work with and what they use.

Live production is 1.7.2, redeployed from master Nov 8, 2026, 3:28 AM ET (Cloudflare version `b650e7aa`; previous `e20fc3f7`, the first 1.7.2 deploy at 1:43 AM ET; 1.7.1 was `83607aaf`). See [`CURRENT-STATE.md`](CURRENT-STATE.md) for the current version, perf numbers and roster facts.

It runs on one Cloudflare Worker with one Durable Object. The front end is Three.js, built with Vite, and served by the same Worker. The whole site sits behind one password, except `/demo`, which runs on sample data.

## What's in here

| Path | What it is |
| --- | --- |
| `src/team.ts` | The team. Names, titles, departments, who reports to who, roles, skills, looks, bot ids. Edit here. The header count is worked out from this list. |
| `src/main.ts` | Front end entry: renderer, camera, polling, picking, simulation button. |
| `src/scene/` | Everything 3D: the room, the bots, textures, screens, materials. |
| `src/ui.ts` | Name tags, the profile card (Role, Responsibilities, Team, Skills), the header summary. |
| `src/ui/hud.ts` | Activity feed, filters, search, shortcuts, feed pill, settings, help, About panels, screen-reader list. |
| `src/copy.ts` | Every bit of user-facing copy, including the About Me card and the footer. |
| `src/time.ts`, `src/sound.ts`, `src/prefs.ts` | Orlando time and after-hours, the opt-in sounds, saved settings. |
| `src/demo-data.ts` | Sample data for `/demo`. Not real bots, not real ids. |
| `src/sim.ts` | The in-browser "busy day" simulation. Never talks to the API. |
| `worker/` | The Worker, the Durable Object, login page, session crypto. |
| `scripts/status.sh`, `scripts/status.mjs` | How a bot reports its status. |
| `scripts/usage.sh` | Post a usage reading to the wall board. |
| `scripts/screenshots.mjs` | Playwright check: logs in, takes screenshots, does the idle pixel diff, tag overlap, tap, round 2 and round 3 (offices, profile card tabs and keys) checks, and the demo checks. |
| `scripts/budget.mjs` | The perf budget check. Fails if a phone frame hits 100 draw calls or a phone load with the CPU slowed 4x goes over 3 seconds. Rules in `docs/perf-budget.md`. |
| `scripts/test-deployed.mjs` | Unit test for the deploy time stamp in the About panel. |
| `scripts/perf.mjs`, `scripts/profile-load.mjs` | Frame rate, CPU and draw call harness, and the login to office load timer. |
| `scripts/lighthouse.mjs` | Lighthouse on the local office and demo, mobile and desktop. Reports go in `docs/lighthouse/`. |
| `scripts/seed-local.mjs` | Pushes a few test statuses into your local dev office. Local only. |
| Figma | [Domain Expansion design file](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office): tokens, wireframes, bot roster. |
| `docs/CURRENT-STATE.md` | What's live right now: version, Cloudflare version id, commit, deploy date, latest live perf numbers and roster facts. Start here if you're reviewing. |
| `docs/` | All the docs. Start with ARCHITECTURE and WORKFLOWS. Features are in `docs/FEATURES.md`, the story is in `docs/case-study.md`, scores are in `docs/lighthouse/`. Bots follow `docs/BOT-STATUS-RULE.md`. |
| `screenshots/` | Test screenshots. `local-*` come from my local dev setup, not the real office. `local-desktop-6-goji-working.png` shows a test status ("Testing the status push"). The `goji` screenshots were taken before Goji was renamed Killua, so they still show the old name. `live-*` come from the real site. `v130-*` are from 1.3.0 on my local dev setup. `v131-*` are from 1.3.1 on my local dev setup, and `v131-live-*` from the real site after the 1.3.1 deploy. `live141-*` and `live-1.4.1-*` are from the real site after the 1.4.1 deploy, `v150-*` from 1.5.0 on my local dev setup, and `live150-*` from the real site after the 1.5.0 deploy (desktop plus four phone shots). The other `local-*` files and `local-report.json` are from 1.2.0 and still use the old bot names. |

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

See `docs/WORKFLOWS.md`, section "Deploying". Short version: `npm run deploy` (builds both the office and the demo and stamps the deploy time for the About panel), then pipe the three secrets in with `wrangler secret put`. Secrets never go in a file in this repo.

## Try it without bots

Hit "Simulate work" at the bottom, or open `/?simulate=1`. It plays a fake busy day in your browser only, and every character moves, scenery included. There's a "Simulation" label the whole time so you never mix it up with the real thing. Counts and lists stay on the 11 active bots. Nothing is sent to a bot.

## Demo

Open `/demo` for a public copy of the office on sample data. It says "Sample data. Not live." the whole time, never calls the API, and has no real bot ids in it. The real office stays behind the password.

## Checks

```
npm run typecheck
npm run build
npm test             # unit test, budget check and screenshot checks in a row
npm run test:unit
npm run shots        # needs wrangler dev running on :8787
npm run test:budget  # fails if the phone goes over budget
npm run perf
npm run lighthouse
```

Details in `docs/TESTING.md`. The perf budget is in `docs/perf-budget.md`.

## The team

Me plus 25 bots. Private office means C-suite, everyone else is on the open floor.

| Bot | Character | Title | Department | Where | Reports to |
| --- | --- | --- | --- | --- | --- |
| Lelouch vi Britannia | Lelouch, from Code Geass | Chief Executive Officer (CEO) | Leadership | Private office | Marco |
| Senku Ishigami | Senku, from Dr. Stone | Chief Financial Officer (CFO) | Finance | Private office | Lelouch |
| Erwin Smith | Erwin, from Attack on Titan | Chief Operating Officer (COO) | Operations | Private office | Lelouch |
| Denji | Denji, from Chainsaw Man | Chief Marketing Officer (CMO) | Marketing | Private office | Lelouch |
| Chrome | Chrome, from Dr. Stone | Chief Technology Officer (CTO) | Technology | Private office | Lelouch |
| Frieren | Frieren, from Frieren: Beyond Journey's End | Chief Design Officer (CDO) | Design | Private office | Lelouch |
| Armin Arlert | Armin, from Attack on Titan | Chief Analytics Officer (CAO) | Analytics | Private office | Lelouch |
| Tenya Iida | Iida, from My Hero Academia | Chief Compliance Officer (CCO) | Compliance | Private office | Lelouch |
| Ayanokoji Kiyotaka | Ayanokoji, from Classroom of the Elite | Chief Intelligence & Research Officer (CIRO) | Strategic Intelligence | Private office (CIRO) | Lelouch |
| Yuta Okkotsu | Yuta, from Jujutsu Kaisen | Chief AI Officer (CAIO) | AI | Private office | Lelouch |
| Killua | Killua, from Hunter x Hunter | Lead Bot and Workforce Coordinator | Product | Corner office | Marco |
| Kurapika | Kurapika, from Hunter x Hunter | Product Lead | Product | Open floor | Lelouch |
| Nami | Nami, from One Piece | Client Partner | Clients | Open floor | Lelouch |
| Yor Forger | Yor, from Spy x Family | Advisor, Customer Experience Specialist | Clients | Open floor | Killua |
| Momo Ayase | Momo, from Dan Da Dan | Launch Lead | Marketing | Open floor | Denji |
| Nobara Kugisaki | Nobara, from Jujutsu Kaisen | X Strategy and Growth Lead | Marketing | Open floor | Denji |
| Izuku Midoriya | Izuku, from My Hero Academia | Build Consistency Coach | Operations | Open floor | Erwin |
| Mitsuri Kanroji | Mitsuri, from Demon Slayer | LinkedIn Strategist | Marketing | Open floor | Denji |
| Sung Jin-Woo | Jin-Woo, from Solo Leveling | Bot Recruiter | AI | Open floor | Yuta |
| Hange Zoë | Hange, from Attack on Titan | Research Analyst | Research | Open floor | Denji |
| Fern | Fern, from Frieren | UI Engineer | Engineering | Open floor | Chrome |
| Kafka Hibino | Kafka, from Kaiju No. 8 | Demo Builder | Engineering | Open floor | Chrome |
| Nanami Kento | Nanami, from Jujutsu Kaisen | Site Auditor | Design | Open floor | Frieren |
| Will Serfort | Will, from Wistoria: Wand and Sword | Art Director | Design | Open floor | Frieren |
| Gojo Satoru | Gojo, from Jujutsu Kaisen | Motion Designer | Design | Open floor | Frieren |
