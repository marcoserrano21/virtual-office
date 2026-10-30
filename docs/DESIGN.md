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
