# Figma

Figma file: [Virtual Office](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office)

It sits in my Figma drafts. Three pages:

- **Design System** ([open](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office?node-id=0-1)). Color variables (surface, ink, brand, state, floor wood, rugs, chalkboard), spacing and radius variables, and 9 text styles. Source Serif 4 for titles, Source Sans 3 for everything else, spaced capitals for carpet labels. Also the components: bot card, primary button, chip, simulation label, usage board.
- **Wireframes** ([open](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office?node-id=2-2)). Desktop at 1440 x 900 and phone at 390 x 844: login, office overview with the usage chalkboard, bot card open, simulation running. On phone the card stretches across the bottom.
- **Bot Roster** ([open](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office?node-id=2-3)). One card per teammate, me plus 23 bots, pulled from `src/team.ts`. My card has no chat button.

The office view in the wireframes is a flat sketch of the 3D room, not a render. The real look lives in code: colors in `src/team.ts` and `src/scene/layout.ts`, materials in `src/scene/materials.ts`, UI in `src/style.css`. If I change a color in code, I update the matching variable here too.

Not in the file yet: name tags (normal, hovered, waiting).

Out of date in the file as of 1.1.1: the Bot Roster card and the Design System bot card sample still say Goji, not Killua, and the cards don't have the one line about each bot yet. I hit the Figma plan's tool call limit before I could change them. `src/team.ts` has the right names and lines.
