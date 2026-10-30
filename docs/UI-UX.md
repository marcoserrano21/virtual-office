# UI and UX

## Header
- Title, a small three color mark, and a one line summary like "23 bots · 3 working · 1 waiting on you · 19 idle".
- The feed warning shows up here only when something is actually wrong (see ARCHITECTURE).
- Sign out on the right.

## Name tags
- Small, low contrast pills above each bot. Pinned to whole pixels so they do not shimmer.
- When tags would overlap, the less important one hides. Order: hovered, selected, me, busy bots, idle bots.
- Hover a bot to see full name, title, and its current line.
- Waiting bots get "· waiting on Marco" on their tag.

## Bot card
- Click a bot. A card shows name, title, department, state, the line (typed out), and when it last changed in Eastern time.
- "Open chat" opens the bot in the Grok Bot app.
- My own card has no chat button. I do not need to chat with myself.
- Close with the X, Escape, or clicking empty floor.

## Camera
- Starts framed on the whole office.
- Drag to turn the office all the way around (1.3.1), scroll or pinch to zoom, right drag or Shift drag to pan. On a phone one finger turns and two fingers pinch and slide. Tilt limits keep you from flipping under the floor, and the compass button (or R) brings you back to the start.

## Simulation
- "Simulate work" button at the bottom.
- While it runs: a "Simulation" label next to a "Stop simulation" button. Nothing is written to the server.
- `?simulate=1` starts it on load.

## Phone
- The camera turns so the long side of the office runs top to bottom, which fits a tall screen.
- The card stretches across the bottom of the screen, above the buttons.
- Tap targets are big enough for thumbs.

## Empty and error states
- No usage reading: "No reading yet".
- Session expired: back to the login page.
- Fetch failing: the header warning shows, the office keeps the last known state.
