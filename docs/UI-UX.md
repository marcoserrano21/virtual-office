# UI and UX

## Header
- Title, the Serrano Signal wordmark, an empty logo slot (placeholder until the owner supplies the logo file), and a one line summary like "23 bots · 3 working · 1 waiting on you · 19 idle".
- The feed warning shows up here only when something is actually wrong (see ARCHITECTURE).
- Sign out on the right.

## Name tags
- Small, low contrast pills above each bot. Pinned to whole pixels so they do not shimmer.
- When tags would overlap, the less important one hides. Order: hovered, selected, me, busy bots, idle bots.
- Hover a bot to see full name, title, and its current line.
- Waiting bots get "· waiting on Marco" on their tag.

## Bot card
- Killua's card says "Lead Bot and Workforce Coordinator", and so does his office rug, on two lines. Click or tap him in his corner office to open it.
- My card says "Founder, Serrano Signal · Final say on every bot".
- The card always shows the bot's real pushed status, even when the bot is relaxing in the lounge or looking busy at a desk (see "Ambient motion, not status" below).
- Click a bot. A card shows name, the formal title (Chief Design Officer rather than CDO; tags keep the short form), department, state, the line (typed out), and when it last changed in Eastern time.
- "Open chat" opens the bot in the Grok Bot app.
- My own card has no chat button. I do not need to chat with myself.
- Close with the X, Escape, or clicking empty floor.

## Camera
- Starts framed on the whole office.
- Drag to turn the office all the way around (1.3.1), scroll or pinch to zoom, right drag or Shift drag to pan. On a phone one finger turns and two fingers pinch and slide. Tilt limits keep you from flipping under the floor, and the compass button (or R) brings you back to the start.

## Simulation
- "Simulate work" button at the bottom.
- While it runs: a "Simulation" label next to a "Stop simulation" button. Every character moves, including scenery. Nothing is written to the server. Counts, waiting, filters, and the needs banner stay on the active bots.
- `?simulate=1` starts it on load.

## Phone
- The camera turns so the long side of the office runs top to bottom, which fits a tall screen.
- The card stretches across the bottom of the screen, above the buttons.
- Tap targets are big enough for thumbs.

## Empty and error states
- No usage reading: "No reading yet".
- Session expired: back to the login page.
- Fetch failing: the header warning shows, the office keeps the last known state.

## Rooms (1.4.0)
- Every room is named in its rug: Founder, the ten C-suite offices, Killua's office (his formal title), the six pods, Lounge, Cafe, Scoop Station, Meeting Room and Library.
- The Founder office is the most prominent space, Killua's corner office the next, then the C-suite offices.
- Two chairs at a small table in the Meeting Room are reserved for a future web chat with Yor. Nothing is built there yet.

## Ambient motion, not status (1.4.0)
- Working bots type at their desks, waiting bots do a small look-busy loop at their desks, and idle bots relax in the lounge, the cafe or the library nook.
- The motion is only there so the office feels alive. It never changes a tag, a status dot, a count, the feed or the usage board, and the card shows the true status.
- Reduce motion turns it off (bots sit still), and weak devices on the low quality tier skip it too.

## Color and contrast (1.4.0)
- New warm palette for the header, panels, tags and cards (`docs/DESIGN.md`). Every text pair passes WCAG AA, checked by `npm run test:contrast` on every `npm test`. The lowest pairs are 5.66:1 (day) and 5.44:1 (night).
- Status colors keep their meaning: green working, amber waiting, red error, blue done, grey idle, and the card and the bot list always spell the status out in words.
