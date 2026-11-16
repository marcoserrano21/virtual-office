# 0001: Palette, layout and ambient motion for 1.4.0

Status: accepted (shipped in 1.4.0, Oct 30, 2026). Date: Oct 30, 2026.

## Context
Round 4 asked for a calmer, warmer interior: "warm studio after hours". A calm Apple Park style base (white oak, glass, soft neutrals) with a few playful corners, a new palette backed by research, plants and living walls, art inspired by each bot's anime without copying anything, and four shared rooms: a lounge, a cafe with a coffee bar, a meeting room with a whiteboard wall and a library with a quiet nook. Killua (lead bot) gets his own walled corner office. Everything has to fit the phone budget (under 100 draw calls, load under 3 s) and nothing may fake status.

## Decisions

### 1. Palette: light oak and warm neutrals for the big areas, color only in small doses
The largest surfaces (walls, floor, background) are light and low in saturation, the second tier (rugs, sofas) is medium, and the strong colors (terracotta, lake blue, brass) only show up as accents. This follows the NASA guidance Kwallek describes (largest area light and dull, second largest medium, trim and accents saturated) and avoids an all white room, which Kwallek reports as stark and the least productive office in a prior study. Wood stays visible on floors, desks and shelves at a moderate ratio rather than everywhere, after the 45% coverage finding Browning et al. summarize from Tsunetsugu et al. Greens are used in plants and rugs because Browning et al. and Lichtenfeld et al. connect green with creative performance (Browning et al. call this experimental). Red and blue are kept small and given jobs: terracotta in small doses, lake blue in Killua's office and the Meeting Room, after Mehta and Zhu. Full hex list in `src/scene/materials.ts` and `src/scene/layout.ts` (the old DESIGN.md is in git history: `git show f9209e6:docs/DESIGN.md`).

### 2. Lighting: one warm color temperature indoors, never muddy
Evening and night keep a warm, low color temperature indoors and lift the fill light so corners stay readable. Chellappa et al. found blue enriched 6500 K light in the evening raised alertness and suppressed melatonin compared with 3000 K, so the after hours look stays warm. The WELL v2 light features explainer asks for adjacent zone luminance contrast of no more than 10 and a consistent CCT (within 200 K) for equivalent fixtures in a room; we can't measure real luminance, but we use one warm lamp color everywhere and keep the night fill high enough that no zone drops to black.

### 3. Art: original abstract motifs only
Each series gets one abstract painting made from shapes and colors that hint at its mood (for Hunter x Hunter, quick pale lilac zigzags on charcoal; for Frieren, a field of tiny white blossoms on sage). No characters, no logos, no official artwork, no names, no symbols copied from a show. All art and the living wall faces live in one 1024 px atlas texture, so the whole collection costs one draw call. The low tier stores it at 512 px.

### 4. Layout and hierarchy
- Marco's founder office stays the most prominent space: the widest office (5.5 units), the usage board, the biggest living wall, the founder artwork (a grid with one small swatch per series) and the warmest light.
- Killua's corner office is one step below: 4.0 units wide, at the far right of the back row behind its own walls (a new right wall that folds like the others), with his feature art, a living wall, a floor lamp and a lake blue armchair. His avatar sits there and his tag opens his card.
- The ten C-suite offices stay walled with glass fronts, at 2.65 units each, one motif per office.
- The open floor for everyone else is unchanged.
- Shared rooms along the front: Lounge, Cafe (was Break Room), Scoop Station, Meeting Room, Library.

### 5. Ambient motion, not status
Bots with real work look busy: working bots type with an occasional mouse nudge, glance and sip, and waiting bots run a look-busy desk loop (mouse, glance, sip, a short burst of typing, lean back). Bots whose real pushed status is idle take a break in the lounge, cafe or library and relax there (a slow look around, a sip). Killua relaxes in his own armchair. This is ambient motion only: the name tag, status dot, card, header counts and usage board only ever show real pushed status and real usage readings. Joints move on the slow ambient tick, so it adds no draw calls and keeps render on demand. Reduce motion and the low quality tier turn the extra loops off.

### 6. A reserved spot for the future Yor web chat
A small two seat table with a floor lamp in the corner of the meeting room, by the whiteboard wall (`YOR_CHAT_SPOT` in layout.ts). It is furniture only: no chat is built and nothing reads or shows messages.

### 7. Accessibility first, performance still above average
When they conflict, accessibility wins (contrast, Reduce motion, readable tags). Performance must stay above average and work on weak devices, so the budget is unchanged and the low tier drops the ambient loops and uses lower detail art.

## Consequences
- Draw calls in the phone views went from 66 (1.3.1) to 64 at most. The right wall group is new; it is paid for by the single art atlas and simpler sofas.
- Idle bots sit in the break areas, as in 1.3.1; the idea of idle bots at their desks was dropped in favor of honest placement.
- The tests now allow ambient motion but still require tags to be pixel still, their text, state and position identical, idle bots never at a desk, and a strict still check with Reduce motion on.

## Sources read
1. Browning, W.D., Ryan, C.O., Clancy, J.O. (2014). *14 Patterns of Biophilic Design*. Terrapin Bright Green. (Material Connection with Nature pattern, which summarizes Tsunetsugu, Miyazaki and Sato 2007 and Lichtenfeld et al. 2012.)
2. Chellappa, S.L., et al. (2011). Non-visual effects of light on melatonin, alertness and cognitive performance: can blue-enriched light keep us alert? *PLoS ONE* 6(1): e16429.
3. Lichtenfeld, S., Elliot, A.J., Maier, M.A., Pekrun, R. (2012). Fertile green: green facilitates creative performance. *Personality and Social Psychology Bulletin* 38(6). (abstract)
4. Nieuwenhuis, M., Knight, C., Postmes, T., Haslam, S.A. (2014). The relative benefits of green versus lean office space: three field experiments. *Journal of Experimental Psychology: Applied* 20(3). (abstract and excerpt)
5. USGBC. "A Detailed Look into WELLv2 Light Features" (L07 Visual Balance).
6. Mehta, R., Zhu, R. (2009). Blue or red? Exploring the effect of color on cognitive task performances. *Science* 323: 1226. (abstract)
7. Kwallek, N. "Color in Office Environments." InformeDesign *Implications* Vol. 05, Issue 01; and Kwallek, N., et al. (1997). *Color Research and Application* 22: 121. (abstract)
8. Kwallek, N., et al. (1996). *Color Research and Application* 21: 448. (abstract)
9. W3C. Understanding Success Criterion 1.4.3: Contrast (Minimum), WCAG 2.2.
