# Design

## The vibe (1.4.0)
Warm studio after hours. A calm base in the spirit of Apple Park (white oak, warm plaster, glass, soft linen, lots of air) with a few playful corners in the spirit of a Google office (a lake blue reading chair, a coffee bar with an espresso machine, a whiteboard wall full of marks, a gallery of small abstract paintings). Nothing shiny, nothing neon, no clutter. The decision record is `docs/decisions/0001-palette-and-layout-140.md`.

## Palette (1.4.0)
The rule behind it: the largest surfaces are light and low in saturation, the second tier is medium, and strong color only shows up as small accents. That's the NASA guidance Kwallek describes in "Color in Office Environments" (largest area light and dull, second largest medium, trim and accents saturated). Kwallek also reports that monochromatic white felt stark and that workers were less productive in a white office than in any other color in a prior study, so the base is a warm plaster, not white.

Room colors (`src/scene/materials.ts`, `P`):

| Name | Hex | Where and why |
|---|---|---|
| wall | #efe9df | Warm plaster on every wall: the largest area, light and low saturation, not stark white. |
| wallShade | #e3dacb | Inner wall faces and trims, one step down so walls have form without dark corners. |
| cream | #f3eee6 | Cabinets, sofa cushions and the founder art ground: the calm Apple style base. |
| linen | #e6dccb | Sofas and chair seats: soft second tier, medium value, low saturation. |
| oat | #d3c4a8 | Rugs and upholstery: warm neutral that keeps wood the star. |
| woodLight | #cfae86 | White oak floor and open floor desks: wood at a moderate ratio, not everywhere. |
| wood | #a98159 | Oak shelves, sills and coffee tables: the mid tone wood. |
| woodDark | #5f4632 | Smoked walnut desks in the C-suite and founder office: a quiet sign of rank. |
| sage | #93a386 | Rugs and one nook chair: green in the room, for creative work. |
| sageDark | #5f6f55 | Living wall frames and planters: deeper green that reads on plaster. |
| leaf | #5f7d4f | Plant leaves and living walls (with leafDark #45603b and leafLight #88a06a for depth). |
| olive | #7a7d58 | A muted green for the Library and small details. |
| clay | #c4917a | One lounge sofa, a nook chair and pots: warm, soft, sociable. |
| terra | #b8654a | Accent 1, small areas only (mugs, a few planters, whiteboard marks): warmth and focus near detail work. |
| lake | #5f8294 | Accent 2, small areas only (Killua's rug and chair, the reserved Yor chairs, whiteboard notes): calm blue for creative rooms. |
| brass | #bf9a5c | Lamps, frames and the coffee bar rail: the warm metal that says evening. |
| leather | #8a5a3c | Marco's armchair: the founder's one rich material. |
| ink | #2b2622 | Text, the whiteboard marks and fine lines: warm near black, never pure black. |

UI chrome (`src/style.css`) uses the Serrano Signal brand: off-white #F7F6F3, charcoal #141416, terracotta #D85A38. Day panels are #F7F6F3 with white fields. Night panels stay near charcoal (#141416, #161618, #18181A) so the brand terracotta still clears 4.5:1 as text (4.59:1 on #18181A). Raw terracotta on off-white is 3.57:1, so day brand text (the wordmark, accent ink) uses #B14A2E, which is 5.00:1 on #F7F6F3 and 5.40:1 on white. Dots, the tab underline, and the empty logo slot use the raw #D85A38. State colors stay small and quiet: working #6f8f5f, waiting #b86e14, error #b0523c, done #5f8294, idle #a99d90. Every UI text pair is checked by `npm run test:contrast` against WCAG AA (4.5:1 for body text, per W3C "Understanding SC 1.4.3"). On the 1.7.4 palette the lowest day pair is accent text on a panel at 5.00:1, and the lowest night pair is accent text on a field at 4.59:1. The room palette above is unchanged.

### What the research says, and how it is used
- **Wood, in moderation.** Browning, Ryan and Clancy (*14 Patterns of Biophilic Design*, 2014) summarize Tsunetsugu, Miyazaki and Sato (2007): a room with a moderate wood ratio (about 45% coverage) felt comfortable and lowered diastolic blood pressure, while about 90% coverage lowered brain activity, which they say could be restorative in a spa but counterproductive where high cognitive function is expected. So: oak floor, desks and shelves, plaster walls, not wood everywhere.
- **Green helps creative work.** Browning et al. quote Lichtenfeld et al. (2012): seeing green before a task "facilitates creativity performance, but has no influence on analytical performance". Browning et al. add that this is mostly lab work and should be treated as experimental, so green is used where it's natural anyway: plants, living walls and two rugs.
- **Plants.** Nieuwenhuis et al. (2014) compared lean offices with offices enriched with plants in field experiments and found the green offices did better on outcomes like workplace satisfaction and perceived concentration. Hence living walls in the founder office, Killua's office and on the Meeting Room whiteboard wall, and plants in every shared room.
- **Red and blue have jobs.** Mehta and Zhu (2009) found red improved performance on detail oriented tasks and blue on creative tasks. Terracotta stays in small doses (mugs, planters, a few marks), lake blue goes to Killua's office and the Meeting Room.
- **Strong color stays small.** Kwallek's office studies (InformeDesign Implications Vol. 05 Issue 01; Kwallek et al. 1996 and 1997 in *Color Research and Application*) found workers in a red office reported more negative mood than in a blue-green one, and that people differ in how sensitive they are to their surroundings. That's another reason the big areas stay calm and the accents stay small.

## Materials
- White oak floor (lighter and less orange than 1.3.1) and oak for shelves, sills and coffee tables.
- Smoked walnut desks in the private offices.
- Warm lime-washed plaster walls with black metal window frames.
- Linen and wool on the sofas and chairs, in linen, oat, sage, clay and one lake blue reading chair.
- Black metal for legs and frames, brushed brass on lamps and the coffee bar rail.
- Glass fronts on the offices, drawn on both sides.
- Living walls: a framed panel of layered leaves, painted into the art atlas, in three greens.

## Rooms (1.4.0)
- **Founder office (Marco).** The most prominent space: the widest office, the usage board, the largest living wall, the founder artwork (one small swatch per series in a quiet grid), a leather armchair and the warmest lamp.
- **Killua's corner office.** A walled corner office at the far right of the back row, one step above the C-suite and below the founder office: wider than a C-suite office, a lake blue rug and armchair, his feature painting, a living wall, a tall plant, a desk lamp, a floor lamp and a window. He relaxes in his own armchair when his status is idle.
- **C-suite.** Ten walled offices with glass fronts. Walnut desk, lamp, low shelf, one painting each. Since 1.5.0 each one also has a personality, see "Offices" below.
- **Lobby and main door (1.5.0, wordmark updated 1.7.4).** A small stone lobby on the front edge, in front of the Scoop Station: glass double doors with brass pulls, "Serrano Signal" in off-white on a charcoal fascia with a terracotta rule (the words are about 17:1), a reception desk with a lamp, a door mat, a bench and two plants. The sign is text only. The logo file is not in the repo, so nothing is drawn in its place. The side walls stay low and the fascia tops out at 2.55 m so the lobby reads as a room without hiding the Scoop Station lettering from the default camera.
- **Open floor.** Pods by department, unchanged in plan.
- **Lounge.** Simple slab sofas around oak coffee tables, two floor lamps, plants, and a gallery wall with one small framed motif per series, hung in two rows between the left wall windows.
- **Cafe** (was Break Room). A coffee bar with an oak top, a sage front and a brass rail, an espresso machine, mugs, a fridge, and stools at a round table.
- **Meeting Room.** A six seat table and a freestanding whiteboard wall (kept low so it never hides lettering) with plain marker sketches, no words, and a small living wall. Two lake blue chairs at a small round table with a floor lamp are reserved for a future Yor web chat; it is furniture only, nothing is built behind it.
- **Library.** Low shelves, a tall bookcase, plants, and a quiet nook with a clay and a sage reading chair, a side table and one low lamp with a softer light pool than the lounge.

## Offices (1.5.0)
Same plan in all ten (walnut desk, lamp, low shelf, glass front, one painting). What changes is a wainscot panel under the window in the office's own color, with an oak cap, and two to four props that say who works there. Rules: every prop is plain Lambert geometry so it bakes into existing draw calls; props stay out of the visitor band in front of the desk (z -9.4 to -7), off the owner's path to the door, and below the window sill (0.85 m). Posters, maps, plaques and chalkboards are original drawings with no words or symbols from any show.

| Office | Bot | Color | Props |
| --- | --- | --- | --- |
| CEO | Lelouch | deep violet `#3b2f4a`, near black trim | a tall chair back, a chess game in progress, one captured piece beside the board |
| CMO | Denji | burnt orange `#c9773f`, charcoal trim | a messy desk of papers, toast and jam, papers on the floor, an orange poster (a black circle and a saw-tooth stripe, no words) |
| COO | Erwin | olive drab `#5f6b4c`, dark wood trim | a pinned terrain map (invented), a folding camp table, a coat rack with a green cloak |
| CFO | Senku | sage gray `#8f9a84`, charcoal trim | flasks on the shelf, a chalkboard of generic formulas and a flask sketch, a stone bust |
| CTO | Chrome | earthy brown `#8a6e52`, dark wood trim | a workbench with tools, rocks on the shelf, wires along the floor |
| CDO | Frieren | pale blue gray `#c9d4dd`, oak trim | grimoires with brass bands, a bed of small blue flowers under the window, the easel |
| CIRO | Ayanokoji | near white `#e4e4e6`, gray trim | almost empty: a window seat with one book |
| CAIO | Yuta | dark blue `#25304a` | a sword stand, a ring in a small dish |
| CAO | Armin | ocean blue `#4f7f9a`, oak trim | an ocean blue rug, piles of books, an invented sea chart |
| CCO | Tenya | navy `#33405e`, brass trim | a desk organizer, labeled binders, a brushed steel plaque of five generic office rules, a clock |

## Art
- Every painting is an **original abstract composition**: a color pair and one simple geometric idea loosely inspired by the mood of a bot's series (quick pale lilac zigzags for Hunter x Hunter, a field of tiny white blossoms on sage for Frieren, rolling waves under a tangerine sun for One Piece, and so on). No official artwork, logos, symbols, emblems, names or character images are copied, traced or hinted at directly.
- 16 motifs, all painted by code into one atlas texture (1024 x 1536 since 1.5.0, to fit the lobby sign, chalkboard, maps, poster and plaque), along with the living wall faces. In 1.5.0 Dan Da Dan (Momo: two overlapping spirals, hot pink and acid green, on near black) replaced Oshi no Ko, and Wistoria (Will: a silver vertical bar over pale blue arcs on deep navy) replaced JoJo's Bizarre Adventure. The whole collection is one material and one draw call. On the low quality tier the atlas is 512 px, same layout.
- The art stays; furniture got simpler instead (see the CHANGELOG for what was cut).

## Zoning
- Every zone sits on its own rug, with walkways of bare oak between them.
- Each zone gets one or two things that say what it does, plus a plant or a lamp. No more than that, so there is room to breathe.
- The C-suite and Killua sit in walled private offices along the back wall; Marco's founder office is the far left corner. Everyone else sits on the open floor in pods by department, split by low planters.

## Light (1.4.0: warm studio after hours)
- One warm sun from the upper left, plus soft sky and ground light. In the evening and at night the light goes warm and stays warm.
- **One warm color temperature indoors after dark.** 1.3.1 used a cool blue fill in the evening. Chellappa et al. (2011) found that blue enriched 6500 K light in the evening raised alertness and suppressed melatonin compared with 3000 K light. A dashboard people check after hours should feel like a warm lamp, so the evening fill is now a warm neutral (#d9cbbf) and the night fill is warm (#ffcf9a). The WELL v2 light features guide (USGBC) asks that equivalent fixtures in a room keep a consistent color temperature (within 200 K); all the lamps here use one warm color.
- **Never muddy.** The same WELL guide asks that luminance contrast between adjacent zones not exceed 10. We can't measure real luminance in a browser scene, but the night ambient is lifted (hemisphere 0.74 vs 0.62, warm fill 0.38 vs 0.30) so no zone falls to black and walls still read.
- No real time shadows. Soft shadows under furniture and warm pools under lamps and windows are painted into the floor once when the page loads.
- Lamp shades glow warm. There are no real lamp lights. Screens and LEDs glow a little, never enough to bloom.
- Neutral tone mapping so colors stay true.

## Type
- Satoshi (Indian Type Foundry) for the wordmark, the title, the UI, the name tags, and the canvas lettering. One family, no separate serif.
- Regular (400), Medium (500), and Bold (700). Satoshi has no 600, so semibold UI uses the Medium file. The wordmark and the office title use Bold.
- Three official woff2 files, served from this site with font swap, so text shows right away. License note: `public/fonts/Satoshi-LICENSE.txt` (ITF Free Font License). The fallback stack is Satoshi, then system-ui.
- Name tags are 12px on desktop and 11px on phones, in semibold (the Medium file).
- Carpet lettering is spaced out capitals, a shade darker than the rug, like it was woven in.

## Bots
- Simple blocky figures, matte, in their team color, each holding its own accessory.
- Hair and build follow each bot's pronouns. The she bots mostly have longer hair and a narrower torso, the he bots shorter hair and the full width, and Hange (they) sits in between.
- A few get a quiet nod to their character, never a logo: Gojo's white spiky hair and blindfold band, Frieren's silver twin tails, Denji's blond hair, Mitsuri's pink hair with green tips, Nami's long orange hair, Yor's single red rose.
- Name tags are small and low contrast.
- Name tags, status dots, cards, header counts and the usage board only show what bots actually push and real usage readings.

## Ambient motion, not status (1.4.0)
The office should feel alive without lying. So bots move a little, but the motion never says anything about status.
- **Working** (real pushed status): the bot types at its desk, with an occasional mouse nudge and a sip of coffee.
- **Waiting** (real pushed status): a look-busy desk loop: mouse, a glance around, a sip, a short burst of typing, a lean back.
- **Idle** (real pushed status): the bot is not at its desk. It takes a break in the lounge, the cafe or the library nook and relaxes there: sits back, looks around slowly, sips. Killua relaxes in his own office armchair.
- The card always shows the true status. Nothing about the motion changes a tag, a dot, a count or a reading.
- It runs on the existing slow ambient tick (3 times a second on high, 2 on medium, once a second on low and after 8 s of quiet), only moves joints of the instanced bots, and adds no draw calls. Render on demand stays.
- **Off** with Reduce motion (bots sit or stand still, tested pixel for pixel) and on the low quality tier.

## Keeping it light
Accessibility wins over performance when they conflict (contrast, Reduce motion, readable tags). Performance still has to stay above average and work on a cheap laptop or an old phone, and it still wins over looks.
- The page picks a quality level when it opens (high, medium, or low) from the number of CPU cores and the memory the browser reports, then checks the real frame speed in the first second and steps down if it is slow.
- Sharpness while you are looking: up to the screen's own pixels (capped at 3x). Sharpness while something moves: 1.5x on high, 1.25x on medium and on phones, 1x on low.
- It only draws when something changes. Moving the camera or a bot walking gets smooth frames. Otherwise it redraws a few times a second for the research screens and rack lights, then once a second after 8 seconds of quiet.
- Nothing is drawn when the tab is hidden or the office is scrolled out of view.
- All the furniture that never moves is merged into a handful of meshes, and all the bots share a few instanced meshes.
- On the low tier: no ambient loops, a 512 px art atlas, no multisample antialiasing, and a 30 fps cap while something moves. The still picture can still use the screen's pixels. See perf-budget.md.

## Walls in the 360 view (decision, 1.3.1)
Since 1.3.1 you can turn the office all the way around. The catch is that the room has two tall outer walls (back and left) plus the C-suite glass and the shared walls between offices, and from behind they'd block the whole floor. I looked at three ways to handle that:
- **Make the near walls see-through.** Looks nice, but see-through things have to be sorted and drawn one by one every frame, and they fight with the glass that's already there. More draw calls and more work per frame. No.
- **Hide whatever sits between the camera and each bot** (a ray test per bot). Precise, but it's per-frame work that grows with the bot count, and walls would blink on and off as people walk. No.
- **Fold a wall down when the camera goes past it.** This is the one I picked.

How it works:
- The back wall, the left wall, the right wall (new in 1.4.0, the outer wall of Killua's office) and the C-suite (glass fronts, frames, the shared side walls and the low partitions) are each baked into their own small group instead of the one big merged room mesh. Everything hung on a wall (the usage board, the clock, art, felt panels) lives in that wall's group so it folds with it.
- Each frame the camera position is checked against a straight line for each wall. That's four comparisons, nothing else. When the camera is behind the back wall line it folds down, same for the left wall, and the right wall folds when the camera is past the right edge of the floor. The C-suite drops to about 40 percent height when the camera is behind the glass line or past the left edge, so you still see the offices and the people in them.
- There's a little dead zone (about a meter) so a wall doesn't flicker when you stop right on its line.
- Folding takes about a quarter second. With Reduce motion on it's instant.
- A short curb stays on the floor where each tall wall was, so the room still has an edge from every side.
- No new materials and nothing see-through. The cost is a few extra draw calls because the three groups aren't merged into the room: 66 a frame in the starting view instead of 57, and fewer (52 to 63) when a wall is folded away, since folded walls aren't drawn at all. Still well under the 100 budget.
- The glass is drawn on both sides now so it looks right from inside the offices too.
- Nothing ever goes underneath the floor: the camera still can't tilt below the same limit as before, so the dropped furniture undersides stay hidden.

1.4.0 adds the right wall group and moves Killua's office into the C-suite group, so his walls fold with the rest. The start view is 64 draw calls on a phone (66 in 1.3.1).
