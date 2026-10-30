# Design

## The vibe
A cozy, warm little studio. Think a nice architect's model of an office. Soft light, wood floor, muted rugs, lots of plants. Nothing shiny, nothing neon.

## Color
- Floor: light warm wood.
- Walls: warm off white.
- Rugs: one muted color per zone (sage, mustard, dusty blue, terracotta, plum, sand).
- Background: soft cream, so the room looks like it is floating on paper.
- State colors are small and quiet: green dot for working, amber for waiting, a small red marker for error.

## Light
- One warm sun from the upper left with soft shadows.
- Sky and ground light so shadows are never black.
- Floor lamps in the lounge give a little warm pool of light.
- Screens and LEDs glow a little, never enough to bloom or hurt.
- Neutral tone mapping so colors stay true.

## Type
- Fraunces for the title.
- Inter for everything else.
- Carpet lettering is spaced out capitals, a shade darker than the rug, like it was woven in.

## Bots
- Simple rounded figures in their team color, each holding its own accessory.
- Idle means still. No idle bobbing, no breathing animation. That is on purpose so the idle view is calm and the pixel diff stays clean.

## Sharpness
- Always render at the device pixel ratio.
- Max anisotropic filtering on floor and rug textures.
- When things get slow, shadows go first. Resolution never drops.
