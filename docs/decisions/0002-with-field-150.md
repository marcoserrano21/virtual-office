# 0002: The `with` field, meetings and handoffs for 1.5.0

Status: accepted, built and deployed Nov 1, 2026 (1.5.0). Date: Nov 1, 2026.

## Context
Marco wants the office to look like real business work: bots working together gather in the Meeting Room, and a bot that needs to hand something over walks to the bot it reports to. He approved adding a meeting and handoff step to every bot's instructions on Oct 30, 2026. The office's core rule still holds: the office never fakes status. Everything a bot does has to come from what it really pushed.

## Decisions

### 1. One optional field on the existing push, not a new endpoint
`with` rides on `POST /api/status`. A push without it is exactly a 1.4 push, so no bot breaks while instructions roll out. Every push replaces it, so a meeting or handoff lasts exactly as long as that status and ends on the next push. There is no separate "end meeting" call to forget.

### 2. Bot ids only, parsed on the server, stored parsed
`with` is a small grammar (`meeting:<id>,<id>` or `handoff:<id>`), parsed down to a mode and a list of ids that exist in the roster. Free text is rejected, not cleaned, so nothing new can leak into the page. It is stored as the parsed JSON, never the raw string, and the browser re-checks it against the roster before using it. The parser lives in `src/with.ts` with no imports, so the Worker, the browser and the node unit tests run the same code.

### 3. A meeting needs both sides
A bot only sits at the table when the bots it names name it back, all are working and none is stale. A one-sided invite does nothing. That keeps one confused bot from pulling others out of their desks, and it means a meeting on screen is a meeting both bots reported.

### 4. A handoff goes up the reporting chain only
Handoffs name exactly one bot, and it must be a manager in the sender's own `reportsTo` chain (any manager when a profile names none). Handing work down or sideways is a meeting, not a handoff.

### 5. Placement is one pure, sorted function
`planGatherings` decides who sits where from the current snapshot, sorted by bot id, so every viewer sees the same picture and tests can check it without a browser. The table has six chairs; groups sit whole or not at all, biggest first. Three visitors per desk at most, and nobody visits a host who is at the table.

### 6. The arrival plays once and gets out of the way
The door-to-overview glide is 2.2 s, once per tab session, never with Reduce motion, and skippable by any tap, key or the compass. Name tags wait until it ends, so they never float over the lobby.

## Costs
- Draw calls: the lobby glass is one transparent draw call; the office props, lobby and rack LEDs bake into existing calls. Measured numbers are in `docs/CHANGELOG.md` (perf records by release).
- Storage: one nullable column (`with_`) on the status table, added with `ALTER TABLE` on start, so the live Durable Object keeps its rows.
