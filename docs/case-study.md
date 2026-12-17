# Domain Expansion: case study

Step inside. 11 active bots, 16 scenery, one domain.

Note: this story is about the office. Domain Expansion also has a dashboard at `/dashboard`, behind the same password. It has four tabs: Today, Work, Messages and Scorecards. See [CURRENT-STATE.md](CURRENT-STATE.md) for details.

## The problem
I run Serrano Signal, a product design and dev studio, with a team of 27 bots plus me: 11 active bots that report their status, and 16 older bots kept as scenery. They're all doing stuff at the same time and I had no good way to see it. Who's working, who's stuck, who's waiting on me. Scrolling through chats to find out is slow, and the one that's blocked on me is always the one I miss.

So I built an office. Every bot has a desk. When one's working it sits at its desk, when it needs me it gets a "waiting on Marco" tag, when it's done it walks a folder to my corner office and goes to chill in the lounge. One look and I know what's up.

## The constraints
- **$0 budget.** One Cloudflare Worker, one Durable Object, free tier. No paid APIs, no paid assets. Fonts are self-hosted open fonts, the sounds are generated in the browser.
- **No invented data. Ever.** A status shows up only if a bot actually pushed it. The usage board shows a real reading or says "No reading yet". The daily summary and the activity feed come from the real log. If the feed goes quiet, the office says so instead of pretending. The simulation button exists for demos but it's labeled the whole time and never touches the API.
- **Low-end devices.** It has to run on a cheap laptop and a phone without spinning the fans up. My own PC was screaming on the first version, which is how I found out.
- **Private.** The real office is behind a password. There's a public demo now, but it runs on sample data and has none of the real ids in it.

## Process and decisions
**Make it light first.** Version 1 drew everything every frame: 2,820 draw calls (a draw call is one trip to the graphics chip to draw something), real-time shadows, the works. I rebuilt it to only draw when something changes, merged the furniture into a few big meshes, put every bot into instanced meshes, and painted the shadows into the floor once. When nothing's moving it redraws about once a second, and when the tab is hidden it stops completely.

**Find the real reason it's slow.** Login used to take 10 to 14 seconds to show the office. I profiled it instead of guessing, and almost all of it was the browser uploading 2D canvas textures to the GPU one at a time. Keeping those canvases on the CPU fixed most of it.

**Test the stuff that annoyed me.** Name tags used to pile on top of each other and taps on phones missed. Now a screenshot script fails if two tags overlap, if furniture covers a room's name on the carpet, or if one tap on a bot doesn't open the right card. It also checks that nothing moves when everyone's idle.

**Round 2 was about using it every day.** An activity feed, filters, search with keyboard shortcuts, a warm glow at the desk when a bot finishes, light that follows Orlando time with an after-hours look, a calm "Live, last update 6m ago" pill instead of a scary red banner, and a screen-reader friendly bot list.

**No fake buttons.** I wanted an Approve button on waiting bots. But the bots don't read anything back from this site, so the button would save a click nobody sees. That's fake. The card has an "Open chat" button that deep links into the Grok Bot app instead, because that's where approving actually happens.

**Fewer colors.** The rugs went from 14 colors down to 4. Zones read by layout and the lettering on the carpet now. It looks way more intentional.

**Round 3 was about who's who.** Every bot got a character name, and two new ones joined (Gojo, Motion Designer, and Yor, who is now Client Partner & Outreach Lead). The C-suite moved into ten small glass-front offices, everyone else sits in pods by department, and the floor got bigger. Click a bot and a profile card opens with its role, what it does, its team and its skills, all from the bot's real instructions. No skill ratings, because any number there would be made up.

**Pay for it.** All of that had to fit in a hard budget: under 3 seconds to load on a mid-range phone and under 100 draw calls a phone frame. Every new feature has to fit, or something else comes out. A check fails the build if either breaks. To pay for 2 more bots and 10 offices I merged more furniture, made boxes share their corners, cut the undersides nobody can see, and built the office in small steps so the page never freezes while it loads.

## Before and after
These are historical numbers from local runs. For the latest live numbers see `docs/CURRENT-STATE.md`.

All measured locally in headless Chrome with software WebGL (so the GPU work runs on the CPU too). Perf tests use 4x CPU throttle, 10 seconds each. Load is from clicking Sign in to the office showing, 3 runs, no throttle.

| | 1.0 | 1.2.0 | 1.3.0 |
|---|---|---|---|
| Bots | 19 | 23 | 25 |
| Draw calls per frame, desktop | 2,820 | 72 | 57 |
| Triangles per frame, desktop | 228,934 | 44,194 | 44,114 |
| Load, desktop | 10,878 to 13,944 ms | 1,031 to 1,104 ms | 894 to 934 ms |
| Load, phone | not measured | 1,062 to 1,184 ms | 821 to 1,041 ms |
| Desktop camera drag | 2.7 fps | 11.3 to 14.0 fps | 11.8 to 13.2 fps |
| Phone camera drag | 1.4 fps | 29.2 to 37.5 fps | 29.6 to 30.3 fps |
| Desktop idle, CPU cores used | 5.82 | 1.27 (after it settles) | 1.36 (after it settles) |
| Hidden tab, desktop | 1.9 fps at 3.83 cores | 0 fps at 0.8 cores | 0 fps at 0.8 cores |

The 1.2.0 and 1.3.0 columns are from the same day and machine, 1.2.0 re-run 5 times and 1.3.0 3 times next to each other, so they show a range.

Lighthouse on the local preview, Oct 30, 2026, 1.3.0: desktop 96 performance, 100 accessibility, 100 best practices. Mobile 80, 100, 100 (1.2.0 was 83 and 61). Mobile blocking time went from 1,720 ms to 630 ms. SEO is 63 on purpose because the office asks not to be indexed. Full reports in `docs/lighthouse/2026-10-30.md` (1.2.0) and `docs/lighthouse/2026-10-30-v130.md` (1.3.0).

Round 2 added a lot of features and the numbers mostly held. Load got a bit faster, idle and hidden tab are the same, draw calls went from 71 to 72 (that's the waiting bubble). Desktop drag and the simulation came out a little slower than round 1b in my runs, about 13 to 14 fps in most runs vs about 15 to 16. The test setup is noisy so I'm calling it a small dip, not nothing. It's in the CHANGELOG with every run.

Round 3 added 2 bots, 10 offices and a bigger floor and still came out lighter on draw calls, load and Lighthouse. Drag and the simulation are about the same as 1.2.0, not the clear win I wanted. Both builds bounce around a lot run to run here, and 1.3.0's phone runs sit at the low end of 1.2.0's range.

## What's next
- Capture a screen recording of the live office (a real day, not the simulation) for this page. See `docs/CURRENT-STATE.md` for what is live now.
- Keep digging on drag speed.
- Figma file catch-up: the rename, the new panels and the type scale.
- The Art Director bot (Will) is scenery now, so it no longer reports a status.
