# Phases

How I broke this up. Each phase had to work on its own before moving on.

## Phase 1: the plumbing
- Worker with a login page, a signed session cookie, and a bearer token for bots.
- One SQLite Durable Object that holds every bot's latest status, the usage reading, and the last heartbeat.
- `POST /api/status`, `POST /api/usage`, `GET /api/state`.
- Cron every 5 minutes writes a heartbeat.
- Done when: curl can log in, push a status, and read it back. Without a session, everything is locked.

## Phase 2: the room
- Floor, walls, windows, a zone and rug per department, names lettered into the carpet.
- My glass corner office, the lounge, the break room, the research corner, server racks, plants.
- Done when: the overview screenshot looks like a place I would actually want to work, and nothing covers the carpet lettering.

## Phase 3: the bots
- Little characters with their own color and accessory.
- Walking between the lounge, their desk, and my office.
- The five states and what each one looks like.
- Name tags that do not jitter, hover details, the click card with "Open chat".
- Done when: a real status push makes the right bot walk to its desk.

## Phase 4: polish and checks
- Lighting, tone mapping, sharp textures, no glowing surfaces that hurt to look at.
- Phone layout.
- Simulation mode.
- Playwright screenshots at desktop and phone size, plus the idle pixel diff.
- Done when: idle really is still and everything reads well on both sizes.

## Phase 5: ship it
- Deploy to workers.dev, set the real secrets, point the status scripts at it.
- Push one real status and see it show up.

## Later, maybe
See RECOMMENDATIONS.md.
