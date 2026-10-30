# Domain Expansion: case study

Step inside. 23 bots, one domain, zero misses.

## The problem
I run a product design and dev studio with a team of 23 bots. They're all doing stuff at the same time and I had no good way to see it. Who's working, who's stuck, who's waiting on me. Scrolling through chats to find out is slow, and the one that's blocked on me is always the one I miss.

So I built an office. Every bot has a desk. When one's working it sits at its desk, when it needs me it gets a "waiting on Marco" tag, when it's done it walks a folder to my corner office and goes to chill in the lounge. One look and I know what's up.

## The constraints
- **$0 budget.** One Cloudflare Worker, one Durable Object, free tier. No paid APIs, no paid assets. Fonts are self-hosted open fonts, the sounds are generated in the browser.
- **No invented data. Ever.** A status shows up only if a bot actually pushed it. The usage board shows a real reading or says "No reading yet". The daily summary and the activity feed come from the real log. If the feed goes quiet, the office says so instead of pretending. The simulation button exists for demos but it's labeled the whole time and never touches the API.
- **Low-end devices.** It has to run on a cheap laptop and a phone without spinning the fans up. My own PC was screaming on the first version, which is how I found out.
- **Private.** The real office is behind a password. There's a public demo now, but it runs on sample data and has none of the real ids in it.

## Process and decisions
**Make it light first.** Version 1 drew everything every frame: 2,820 draw calls, real-time shadows, the works. I rebuilt it to only draw when something changes, merged the furniture into a few big meshes, put every bot into instanced meshes, and painted the shadows into the floor once. When nothing's moving it redraws about once a second, and when the tab is hidden it stops completely.

**Find the real reason it's slow.** Login used to take 10 to 14 seconds to show the office. I profiled it instead of guessing, and almost all of it was the browser uploading 2D canvas textures to the GPU one at a time. Keeping those canvases on the CPU fixed most of it.

**Test the stuff that annoyed me.** Name tags used to pile on top of each other and taps on phones missed. Now a screenshot script fails if two tags overlap, if furniture covers a room's name on the carpet, or if one tap on a bot doesn't open the right card. It also checks that nothing moves when everyone's idle.

**Round 2 was about using it every day.** An activity feed, filters, search with keyboard shortcuts, a warm glow at the desk when a bot finishes, light that follows Orlando time with an after-hours look, a calm "Live, last update 6m ago" pill instead of a scary red banner, and a screen-reader friendly bot list.

**No fake buttons.** I wanted an Approve button on waiting bots. But the bots don't read anything back from this site, so the button would save a click nobody sees. That's fake. The card has an "Open chat" button that deep links into the Grok Bot app instead, because that's where approving actually happens.

**Fewer colors.** The rugs went from 14 colors down to 4. Zones read by layout and the lettering on the carpet now. It looks way more intentional.

## Before and after
All measured locally in headless Chrome with software WebGL (so the GPU work runs on the CPU too). Perf tests use 4x CPU throttle, 10 seconds each. Load is from clicking Sign in to the office showing, 3 runs, no throttle.

| | 1.0 | 1.2.0 |
|---|---|---|
| Draw calls per frame, desktop | 2,820 | 72 |
| Triangles per frame, desktop | 228,934 | 44,194 |
| Load, desktop | 10,878 to 13,944 ms | 1,012 to 1,121 ms |
| Load, phone | not measured | 970 to 1,075 ms |
| Desktop camera drag | 2.7 fps | 13.3 fps |
| Phone camera drag | 1.4 fps | 32.7 fps |
| Desktop idle, CPU cores used | 5.82 | 1.27 (after it settles) |
| Hidden tab, desktop | 1.9 fps at 3.83 cores | 0 fps at 0.8 cores |

Lighthouse on the local preview, Oct 30, 2026: desktop 83 performance, 100 accessibility, 100 best practices. Mobile 61, 100, 100. SEO is 63 on purpose because the office asks not to be indexed. Full report in `docs/lighthouse/2026-10-30.md`.

Round 2 added a lot of features and the numbers mostly held. Load got a bit faster, idle and hidden tab are the same, draw calls went from 71 to 72 (that's the waiting bubble). Desktop drag and the simulation came out a little slower than round 1b in my runs, about 13 to 14 fps in most runs vs about 15 to 16. The test setup is noisy so I'm calling it a small dip, not nothing. It's in the CHANGELOG with every run.

## What's next
- Deploy round 2 and capture a screen recording of the live office (a real day, not the simulation) for this page.
- Look into that small drag dip.
- Figma file catch-up: the rename, the new panels and the type scale.
- Decide what the Art Director bot actually does.
