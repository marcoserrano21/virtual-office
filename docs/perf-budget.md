# Perf budget

Two hard rules for the office on a phone:

1. **Loads in under 3 seconds on a mid-range phone.**
2. **Under 100 draw calls per phone frame.**

Every new feature has to fit, or something else comes out. No exceptions because a feature is cool.

## The automated check
`npm run test:budget` (`scripts/budget.mjs`) fails, exit code 1, when either rule breaks:

- **Draws:** it opens the office on a phone viewport and reads the draw calls per frame in the overview, the open floor, the C-suite row, the lounge and while the simulation runs. The highest one has to be under 100.
- **Load:** with the CPU slowed down 4x, it times from the page starting to load (office: from Sign in) to the loading screen going away. Three runs each for the office and the demo, and every single run has to be 3,000 ms or less, not just the middle one.

### It's a proxy, not a phone
I don't have a mid-range phone hooked up to this. The check runs in headless Chrome with software WebGL (SwiftShader, so the GPU work runs on the CPU too), a 390 x 844 screen at 3x, the CPU slowed 4x, on a local network with no throttling. That's my stand-in for a mid-range phone. A real phone has a real GPU but a real network too, so the numbers won't match a phone exactly. If the check passes and a real phone is slow, the real phone wins and the check gets stricter.

## Where 1.3.0 stands (measured Oct 30, 2026)
| | Rule | 1.2.0 (round 2) | 1.3.0 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 74 (72 in the overview) | 57 (57 in the overview) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 1,826, 1,922, 1,989 ms | 1,865, 1,885, 1,921 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 1,856, 1,901, 1,884 ms | 1,830, 1,916, 2,007 ms |

Both versions pass. The 1.2.0 column is the round 2 commit run through the same check. 1.3.0 has 2 more bots, 10 offices and a bigger floor and still uses fewer draw calls with load in the same range, because the extra stuff was paid for (see the CHANGELOG for what came out).

## Where 1.3.1 stands (measured Oct 30, 2026)
The machine was slower today than when I measured 1.3.0 above, so I ran 1.3.0 (ff7dfaf) and 1.3.1 back to back, three rounds each.

| | Rule | 1.3.0, same machine today | 1.3.1 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 57 | 66 (start view), 52 to 63 turned around |
| Office load, phone, 4x CPU, worst of 3 | 3,000 ms or less | 2,289 / 2,283 / 2,931 ms | 2,494 / 2,514 / 2,489 ms |
| Demo load, phone, 4x CPU, worst of 3 | 3,000 ms or less | 2,391 / 2,622 / 2,325 ms | 2,418 / 2,519 / 2,542 ms |

Both pass. 1.3.1 costs 9 draw calls for the folding walls and its office load is a bit slower (details in the CHANGELOG). That's the next thing to pay back.

## How to stay inside it
- New furniture gets merged into the big shared meshes, not added as its own object.
- New bots go into the instanced meshes, so 25 bots cost the same draw calls as 1.
- If something needs its own draw call, run `npm run test:budget` before and after and write the change in the CHANGELOG.
