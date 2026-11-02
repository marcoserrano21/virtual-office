# Features and the why behind them (1.5.1)

Everything here runs on real data only: statuses the bots actually pushed and usage readings that were actually posted. If there's nothing, the screen says so.

## New in 1.5.0 (deployed Nov 1, 2026)

### Meetings and handoffs
Bots can say who they are working with (`with` on a status push). Bots that name each other while working sit together at the Meeting Room table; a bot handing work up walks to its manager's desk with a folder and stands there until its status changes. The card says "In a meeting with ..." or "Handing off to ...". Only real pushes do this; nothing is guessed. Protocol in `docs/WORKFLOWS.md`.

### Main door and arrival
A lobby with glass doors and the Serrano Studio sign. After sign-in the camera starts at the door and glides up into the overview, once per session. Any tap or key skips it; Reduce motion never plays it.

### C-suite offices with personality
Each of the ten offices has its own color and a few props that fit its owner (Lelouch's chess game, Senku's flasks, Armin's sea chart and so on). See `docs/DESIGN.md`, "Offices".

### Momo and Will
Momo Ayase (Dan Da Dan) is the Launch Lead and Will Serfort (Wistoria: Wand and Sword) is the Art Director, on the same bot ids.

## New in 1.4.0 and 1.4.1 (shipped Oct 30, 2026)

### A new interior: warm studio after hours
A calm base of white oak, warm plaster, linen and glass with a few playful corners, a new palette chosen from research (the hex list, the reasoning and the sources are in `docs/DESIGN.md`), warm light in the evening that never turns muddy, plants and three living walls. Furniture is simpler, the art stayed.

### Killua's corner office
Killua, the Lead Bot and Workforce Coordinator, has his own walled corner office at the far right of the back row: lake blue rug and armchair, his feature painting, a living wall, a tall plant and two lamps. It stands out a little more than a C-suite office and less than my founder office. Click or tap him there to open his card. When he's idle he relaxes in his armchair instead of walking to the lounge. Its outer wall folds down when you turn the camera past it, like the other walls.

### Founder office
My office is still the biggest and most prominent space: the usage board, the largest living wall, a founder painting with one small swatch per series, a leather armchair and the warmest lamp. My card reads "Founder office · Final say on every bot".

### Shared rooms
- **Lounge:** simpler sofas and a gallery wall with one small abstract painting per series.
- **Cafe** (was Break Room): a coffee bar with an espresso machine, mugs, a fridge and stools at a round table.
- **Meeting Room:** a six seat table and a whiteboard wall with plain sketches and a small living wall.
- **Library:** shelves, a tall bookcase and a quiet reading nook with two chairs and a low lamp.

### Original art only
Every painting is an original abstract piece made from shapes and colors that hint at a series' mood. No official artwork, logos, symbols or character images. All of it is one texture and one draw call.

### Ambient motion, not status
Bots that really are working type at their desks, and bots that really are waiting do a small look-busy loop there (mouse, glance, a sip, a few keys, lean back). Bots whose real status is idle go to the lounge, the cafe or the library nook and relax. The card, the tag, the dot, the header counts and the usage board always show the true pushed status, the motion never changes any of them. No new draw calls, still render on demand. Reduce motion turns it off, and so does the low quality tier on weak devices.

### A spot for Yor
Two lake blue chairs at a small round table with a lamp, in the corner of the Meeting Room, are reserved for a future web chat with Yor. Nothing is built behind it: no chat, nothing reads or shows messages.

## New in 1.3.1

### Turn the office all the way around
You can spin the office a full 360 now, on a phone too. On a phone one finger turns it, two fingers pinch to zoom or drag together to slide it, and a tap on a bot still opens its card (a drag never opens one). On a computer drag to turn, right-drag or Shift-drag to slide, scroll to zoom. Tilt up and down is kept to a small range so you can't end up under the floor or flat on it. The walls closest to you fold down as you go around so they never block the floor (the why is in `docs/DESIGN.md`, "Walls in the 360 view"). Name tags keep their no-overlap and no-lettering rules at every angle.

### Reset view button
A small round compass sits above Simulate work. The needle shows how far you've turned from the starting view, and one tap glides you back. The R key does the same on a computer. With Reduce motion on the reset is instant and turns stop the moment you let go, no glide.

### Settings fixed on phones
The Lighting switch had its label stuck inside the gray track and "After hours" ran past the edge on an iPhone. It's rebuilt: the label sits above, the three choices are always equal thirds and their text wraps instead of spilling out, and the panel stays inside the screen (notch and home bar included) and scrolls if it's too tall. The card tabs fit on one line on small phones now too. The screenshot script checks every panel at 320, 360, 390 and 430 wide and fails if anything pokes out.

## New in 1.3.0

### C-suite offices and pods
Ten C-suite bots get their own small office along the back wall, glass front, shared walls between neighbors. Everyone else sits on the open floor in pods by department (Marketing, Product, Clients, Engineering, Design, Bot Lab). My glass corner office, the Lounge with its 2 TVs, the Break Room TV, Scoop Station and the racks all stayed. Full map in `docs/BLUEPRINT.md`.

### Profile card (preview)
Click or tap a bot, or pick one in search, and its card opens. Left side: portrait, name, "Short, from Anime", title (C-suite cards spell it out, such as Chief Design Officer), department and who it reports to, a one-liner, status with the last update, and Open chat. Tabs: Role, Responsibilities, Team (names you can click to jump to that bot) and Skills (what each skill is used for, no ratings). Keys: left and right switch tabs, up and down move through items, Esc closes. On phones it's a full-height sheet, the tabs share the width and the close button sits at the bottom where your thumb is. My own card uses the same layout with About me, Projects and Team. It's a preview: the words come from each bot's profile, nothing on it writes anywhere.

### Hair and build
The voxel people show gender through hair and build, going by each bot's pronouns. A few have a small nod to their character (Gojo's white spiky hair and blindfold band, Frieren's silver twin tails, Denji's blond hair, Mitsuri's pink hair with green tips, Nami's long orange hair, Yor's red rose). No logos.

### Tags take turns
When the room is zoomed out some name tags can't fit without overlapping, so the less important one hides. In 1.2.0 a hidden tag could stay hidden as long as nothing moved (on desktop live that was Killua, Chrome, Kafka and Yor). Now a tag that's been crowded out for 6 seconds gets a 5 second turn on top, and the one it bumps waits for its own turn. Tags still never overlap. The screenshot script watches the idle overview for 40 seconds and fails if any bot's tag never shows.

### Perf budget
Under 3 seconds to load on a mid-range phone and under 100 draw calls per phone frame. `npm run test:budget` fails the build if either is broken. Every new feature has to fit, or something else comes out. Details in `docs/perf-budget.md`.

### Header count
The "25 bots" in the hook line and the page description is counted from `src/team.ts` at build time, so adding a bot updates it.

## Activity feed
Bottom left. The last 10 real status changes, newest first, with the time in ET. It comes from a `history` table in the Durable Object. Only a change of state gets logged (working to done, say). A new line on the same state just updates the bot's status. History keeps 8 days, max 3,000 rows. Changes from before the log existed were never recorded, so the empty state says "Logging since ...". On phones it starts collapsed. Tap a row to fly to that bot.

## Filters
F, or the filter button. Working, waiting, error, idle. Matching bots keep their color, everyone else goes gray and their tags fade. It's an extra number per bot in the same instanced meshes, so it adds zero draw calls (the screenshot script checks the count before and after). Assumption: "done" counts as idle for filters, since a done bot is just chilling.

## Search and shortcuts
- `/` opens search. Type a name, title (short or formal, so "CDO" and "chief design" both work) or department. Arrow keys move through results, Enter flies the camera to the bot and opens its card. Esc closes.
- `F` opens filters, `?` opens the help with all the shortcuts.
- Shortcuts are off while you're typing in a field.

## Done glow
When a real status flips to done, a warm light fades in at that bot's desk and out again over about 2 seconds. One plane, hidden when not in use. Skipped when reduce motion is on.

## Rugs and zones
Four rug colors total (oat, clay, sage, stone) and neighbors never match. Zones read by layout and the lettering on the carpet, not by color.

## Time of day and after hours
The room light follows Orlando time (America/New_York): morning, afternoon, evening, night, blended between. It's checked on the slow once-a-second tick the office already does when idle, so there's no per frame cost. Settings has Auto, Day and After hours. After hours is a dark evening look with warm lamps, and the header, panels and tags switch to a dark theme too. Color and light only, nothing moves. Saved in this browser.

## Waiting on Marco
A bot that's waiting gets an amber "?" bubble by its head and an amber tag that says "waiting on Marco" (on phones the words show when you tap, to keep tags small). Its card says "Waiting on you" and has an Open chat button that opens `grokbot://app/v1/agent?id=<botId>` in the Grok Bot app.

### Why there's no Approve button
The bots don't read anything back from this site. They push statuses in, that's it. An Approve button here would store a click that no bot ever sees, so it would look like it did something when it didn't. That's fake, and the whole point of this office is that nothing on it is fake. Approving happens in the chat, so the card sends you to the chat.

## Daily summary on the usage board
The chalkboard now has a Today side: who finished, who's waiting on me and who hit a problem today (ET), from the history log only. When nothing's logged it says "Nothing logged yet today."

## Feed pill
Replaces the old red banner. Green dot "Live, last update 6m ago" when bots or the heartbeat checked in within 45 minutes (1.4 to 1.5.1; on the Phase 1 branch it counts bot pushes only, within 2 hours). "Feed quiet since 9:12 PM" when they didn't. "Can't reach the feed" when the API is down. Calmer, same info.

## About panel
The (i) button. Version, last deploy time and a link to the CHANGELOG on the private repo. The deploy time is stamped by `npm run deploy` at build time, as plain milliseconds since 1970. The panel also reads the older date-text form, and anything it can't read shows "Not deployed yet" instead of crashing (1.2.0 live threw an error here, fixed in 1.3.0, `npm run test:unit` covers it). Built locally it says "Not deployed yet".

## Accessibility
- Text and controls meet WCAG AA contrast (Lighthouse accessibility 100, see `docs/lighthouse/2026-10-30.md`).
- Every button has a label. Visible focus rings on everything you can tab to. A "Skip to the bot list" link.
- The bot list button opens a plain list of everyone (25 bots plus me) with their status, which is also what a screen reader gets.
- Settings has Reduce motion. It follows the system "reduce motion" setting until you change it. On: no camera fly, no glow, no typing effect, no CSS animation, no room tone.

## Public demo
`/demo/` runs a separate build on made-up sample data, with a "Sample data. Not live." badge. No password. Its bundle has none of the real bot ids (the build swaps them for `sample-01` and so on, the screenshot script checks there are zero ids in the page), never calls the API, and Open chat is turned off. The real office still needs the password, and `/api/state` still says 401 without it. Not deployed.

## Sound
Off by default. Settings has a switch. When on: a very quiet room tone and a soft chime when a bot finishes. Saved in this browser.
- Muted during quiet hours, 10 PM to 8 AM ET. That's my reading of "quiet" in the brief.
- Room tone is off when reduce motion is on. Everything stops when the tab is hidden.
- The sound code only loads after you turn it on.
- License: there are no audio files. Both sounds are generated in the browser with the Web Audio API (filtered noise and two sine tones), written by me for this project. Nothing to license or credit.

## How it's built footer
Bottom right on wide screens: stack, $0 budget, measured perf numbers, link to the case study. Hidden under 1100 px wide so it never fights the scene on phones.

## Copy lives in one file
`src/copy.ts` has the site name, the hook line, the demo badge, the About Me card and the footer text. Edit there.
