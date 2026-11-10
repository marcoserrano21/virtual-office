# Figma

Figma file: [Domain Expansion (file still named Virtual Office until Figma is updated)](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office)

It sits in my Figma drafts. Three pages:

- **Design System** ([open](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office?node-id=0-1)). Color variables (surface, ink, brand, state, floor wood, rugs, chalkboard), spacing and radius variables, and 9 text styles. Source Serif 4 for titles, Source Sans 3 for everything else, spaced capitals for carpet labels. Also the components: bot card, primary button, chip, simulation label, usage board.
- **Wireframes** ([open](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office?node-id=2-2)). Desktop at 1440 x 900 and phone at 390 x 844: login, office overview with the usage chalkboard, bot card open, simulation running. On phone the card stretches across the bottom.
- **Bot Roster** ([open](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office?node-id=2-3)). One card per teammate, me plus 23 bots, pulled from `src/team.ts`. My card has no chat button.

The office view in the wireframes is a flat sketch of the 3D room, not a render. The real look lives in code: colors in `src/team.ts` and `src/scene/layout.ts`, materials in `src/scene/materials.ts`, UI in `src/style.css`. If I change a color in code, I update the matching variable here too.

Not in the file yet: name tags (normal, hovered, waiting).

Out of date in the file as of 1.7.4: the app wordmark is Serrano Signal, the UI face is Satoshi, and the chrome is terracotta #D85A38, charcoal #141416, and off-white #F7F6F3. This Figma file was not edited for that.

Out of date in the file as of 1.1.1: the Bot Roster card and the Design System bot card sample still say Goji, not Killua, and the cards don't have the one line about each bot yet. I hit the Figma plan's tool call limit before I could change them. `src/team.ts` has the right names and lines.

## Pending from 1.2.0 (round 2)
Blocked again on Oct 30, 2026: the Figma connection is on the Starter plan and hits its tool call limit on the first call. The code is right, the file is behind. Still to do in Figma:

- Rename the file and its pages to Domain Expansion, and use the new header with the hook line "Step inside. 23 bots, one domain, zero misses."
- Goji to Killua on the Bot Roster card and the Design System bot card sample (left over from 1.1.1).
- The one line about each bot on every roster card. Art Director's line stays as it is for now.
- Type scale: 12, 14, 16, 20 (`--fs-1` to `--fs-4` in `src/style.css`), and spacing on a 4 and 8 grid (`--sp-1` to `--sp-5`, 4 to 24 px).
- Rug colors down to 4: oat, clay, sage, stone.
- New components: activity feed panel, filter chips, search box and results, toolbar, feed pill (live, quiet, offline, sample), waiting marker and the "Waiting on you" box on the card with Open chat, About Me card, help panel, settings panel (lighting, motion, sound), About panel, "How it's built" footer, demo badge.
- After-hours look and the four times of day as color notes.
- Name tags (normal, hovered, waiting), still missing from 1.1.1.

## Pending from 1.3.0 (round 3)
Checked again on Oct 30, 2026 at the start of round 3: still blocked, the first call came back with the Starter plan tool call limit. Nothing in the file changed. On top of the 1.2.0 list above, still to do in Figma:

- Bot Roster: every bot renamed to its character (Killua, Shikamaru (Kurapika in the app from 1.4.0; the Figma file still needs the rename), Lelouch, Nami, Senku, Erwin, Denji, Nobara, Izuku, Mitsuri, Ai (Momo Ayase in the app from 1.5.0; the Figma file still needs the rename), Chrome, Fern, Kafka, Frieren, Nanami, Rohan (Will Serfort in the app from 1.5.0; the Figma file still needs the rename), Armin, Iida, Ayanokoji, Yuta, Jin-Woo, Hange) plus two new cards, Gojo Satoru and Yor Forger. That's 25 bots plus me, pulled from `src/team.ts`.
- Hook line now "Step inside. 25 bots, one domain, zero misses." (the number is counted from `src/team.ts`).
- Profile card component: left column (portrait, name, "Short, from Anime", title, department and reports to, one-liner, status chip and last update, Open chat), the four tabs (Role, Responsibilities, Team, Skills), the hint row and the close X. Plus my version with About me, Projects and Team, and the phone full-height sheet.
- Wireframes: the new floor plan with 10 C-suite offices and the department pods (see `docs/WIREFRAMES.md` and `docs/BLUEPRINT.md`).
