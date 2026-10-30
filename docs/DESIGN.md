# Design

## The vibe
A cozy, warm little studio. Think a nice architect's model of an office. Soft light, wood floor, muted rugs, lots of plants. Nothing shiny, nothing neon.

## Materials
- Oak for desks, shelves, sills, and coffee tables.
- Warm plaster walls with black metal window frames.
- Linen and wool on the sofas and chairs, in oat, sage, linen, and clay.
- Black metal for legs and frames, a little brass on the lamps.
- Muted greens in the plants, rugs, and the break room counter.

## Zoning
- Every zone sits on its own rug, with walkways of bare wood between them.
- Each zone gets one or two things that say what it does, plus a plant or a lamp. No more than that, so there is room to breathe.
- The C-suite sit in ten small private offices along the back wall, with glass fronts and low shared side walls. Dark wood desks, a lamp, a low shelf, a plant and one thing on the wall. Cozy and minimal.
- Everyone else sits on the open floor in pods by department, on light oak desks, split by low planters.

## Color
- Floor: light warm wood.
- Walls: warm off white.
- Rugs: four muted colors (oat, clay, sage, stone), one per zone.
- Background: soft cream, so the room looks like it is floating on paper.
- State colors are small and quiet: green dot for working, amber for waiting, a small red marker for error.

## Light
- One warm sun from the upper left, plus soft sky and ground light.
- No real time shadows. Soft shadows under furniture and warm pools under lamps and windows are painted into the floor once when the page loads. That looks calm and costs nothing per frame.
- Each bot has a soft round shadow under it.
- Lamp shades glow a little warm. There are no real lamp lights.
- Screens and LEDs glow a little, never enough to bloom or hurt.
- Neutral tone mapping so colors stay true.

## Type
- Source Serif 4 (semibold) for the title, card names, and the loading text.
- Source Sans 3 (regular and semibold) for everything else, including the name tags.
- They are one family from the same type designer, made to be used together. Source Sans is very clear at small sizes on phones, and the serif matches its proportions, so the pair feels calm instead of fancy.
- Only three files, served from this site with font swap, so text shows right away.
- Name tags are 12px on desktop and 11px on phones, in semibold.
- Carpet lettering is spaced out capitals, a shade darker than the rug, like it was woven in.

## Bots
- Simple blocky figures, matte, in their team color, each holding its own accessory.
- Hair and build follow each bot's pronouns. The she bots mostly have longer hair and a narrower torso, the he bots shorter hair and the full width, and Hange (they) sits in between.
- A few get a quiet nod to their character, never a logo: Gojo's white spiky hair and blindfold band, Frieren's silver twin tails, Denji's blond hair, Mitsuri's pink hair with green tips, Nami's long orange hair, Yor's single red rose.
- Name tags are small and low contrast.
- Idle means still. No idle bobbing, no breathing animation. That is on purpose so the idle view is calm and the pixel diff stays clean.

## Keeping it light
Speed wins over looks when they fight. The page should be quiet on a cheap laptop or an old phone.
- The page picks a quality level when it opens (high, medium, or low) from the number of CPU cores and the memory the browser reports, then checks the real frame speed in the first second and steps down if it is slow.
- Sharpness is capped: 1.5x on desktop, 1.25x on phones and medium, 1x on low.
- It only draws when something changes. Moving the camera or a bot walking gets smooth frames. Otherwise it redraws a few times a second for the research screens and rack lights, then once a second after 8 seconds of quiet.
- Nothing is drawn when the tab is hidden or the office is scrolled out of view.
- All the furniture that never moves is merged into a handful of meshes, and all the bots share a few instanced meshes.

## Walls in the 360 view (decision, 1.3.1)
Since 1.3.1 you can turn the office all the way around. The catch is that the room has two tall outer walls (back and left) plus the C-suite glass and the shared walls between offices, and from behind they'd block the whole floor. I looked at three ways to handle that:
- **Make the near walls see-through.** Looks nice, but see-through things have to be sorted and drawn one by one every frame, and they fight with the glass that's already there. More draw calls and more work per frame. No.
- **Hide whatever sits between the camera and each bot** (a ray test per bot). Precise, but it's per-frame work that grows with the bot count, and walls would blink on and off as people walk. No.
- **Fold a wall down when the camera goes past it.** This is the one I picked.

How it works:
- The back wall, the left wall and the C-suite (glass fronts, frames, the shared side walls and the low partitions) are each baked into their own small group instead of the one big merged room mesh. Everything hung on a wall (the usage board, the clock, art, felt panels) lives in that wall's group so it folds with it.
- Each frame the camera position is checked against a straight line for each wall. That's three comparisons, nothing else. When the camera is behind the back wall line it folds down, same for the left wall. The C-suite drops to about 40 percent height when the camera is behind the glass line or past the left edge, so you still see the offices and the people in them.
- There's a little dead zone (about a meter) so a wall doesn't flicker when you stop right on its line.
- Folding takes about a quarter second. With Reduce motion on it's instant.
- A short curb stays on the floor where each tall wall was, so the room still has an edge from every side.
- No new materials and nothing see-through. The cost is a few extra draw calls because the three groups aren't merged into the room: 66 a frame in the starting view instead of 57, and fewer (52 to 63) when a wall is folded away, since folded walls aren't drawn at all. Still well under the 100 budget.
- The glass is drawn on both sides now so it looks right from inside the offices too.
- Nothing ever goes underneath the floor: the camera still can't tilt below the same limit as before, so the dropped furniture undersides stay hidden.
