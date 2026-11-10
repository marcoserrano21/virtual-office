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

## Where 1.4.0 stands (measured Oct 30, 2026, local preview)
| | Rule | 1.3.1, same machine today | 1.4.0 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 66 | 64 (overview 64, open floor 56, C-suite 33, lounge 45, Killua's office 39, Meeting Room 42, Library 41, turned 180 degrees 57, simulation 64) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,935 / 2,100 / 2,005 ms | 2,479 / 2,129 / 2,091 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,567 / 1,733 / 1,783 ms | 2,269 / 2,204 / 2,323 ms |

Both pass. The new interior (Killua's office, the new rooms, 16 series paintings plus two feature pieces, three living walls) was paid for by merging all the art and living walls into one texture and one draw call, simpler sofas, and fewer small props (the full list of cuts is in the CHANGELOG). The budget check now samples nine views instead of five: overview, open floor, C-suite row, lounge, Killua's office, Meeting Room, Library, turned 180 degrees, and the simulation.

## Where 1.5.0 stands (measured Nov 1, 2026 on local `wrangler dev`, before the deploy; 1.5.0 was deployed the same day)
| | Rule | 1.4.0 | 1.5.0 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 64 | 60 (overview 60, open floor 48, C-suite 31, lounge 47, Killua's office 33, Meeting Room 44, Library 41, turned 180 degrees 53, simulation 60) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,479 / 2,129 / 2,091 ms | 2,404 / 2,474 / 2,452 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,269 / 2,204 / 2,323 ms | 2,472 / 2,547 / 2,456 ms |

Both pass. The lobby costs one draw call (the door glass) and the ten offices' props bake into existing calls, so the phone overview went down from 64 to 60. Up close the lobby is 44 to 47 calls, the main door 38 or 39, and each office 23 to 32. Two earlier runs the same day: one passed (office 2,280 / 2,449 / 2,352 ms, demo 2,352 / 2,263 / 2,470 ms), and the first failed with a worst office load of 3,320 ms. Both earlier runs had an old headless Chrome from a stuck screenshot run still using about half a CPU in the background, so they measured a loaded machine; the table is from a clean rerun. Loads are 100 to 300 ms slower than 1.4.0 on this proxy (the bigger art atlas and the lobby). That's the next thing to pay back.

## Where 1.5.1 stands, live (measured Nov 2, 2026, 2:48 PM to 2:49 PM ET, on the real site)
First run against the live site instead of local `wrangler dev`: `npm run test:budget -- https://virtual-office.marcoserrano.workers.dev`, run right after the 1.5.1 deploy (Cloudflare version 179c8145-a3c7-4085-97ba-e4e717e80a59). No stray headless Chrome was running before it started. Same proxy as above (headless Chrome, SwiftShader, 390 x 844 at 3x, CPU slowed 4x), but the network is the real one from my machine to Cloudflare, not localhost. The office runs log in with the real password. The draw call views are sampled on `/demo/` like always, so they use sample data, and the simulation there never talks to the API. One run, exit code 0.

| | Rule | 1.5.1 live |
|---|---|---|
| Most draw calls in a phone view | under 100 | 64 (overview 64, open floor 48, C-suite 31, lounge 47, Killua's office 33, Meeting Room 44, Library 41, turned 180 degrees 53, simulation 60) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,896 / 2,669 / 2,524 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,400 / 2,852 / 2,799 ms |

Both pass, but the worst office load (2,896 ms) is only 104 ms under the line. Loads are slower than the local 1.5.0 numbers above, which makes sense since this one goes over the real network. The overview read 64 draw calls here vs 60 in the local 1.5.0 run; 1.5.1 doesn't change any 3D code, so I haven't pinned down why yet. Worth a look on the next run. Still well under 100.

## Where 1.7.4 stands (measured Nov 10, 2026, offline, local `wrangler dev`, not deployed)

Same proxy as the automated check: headless Chrome, SwiftShader, 390 x 844 at 3x, CPU slowed 4x, local network. 1.7.3 is master `a13dcc3`, measured first on this machine. 1.7.4 was measured after, same command (`npm run test:budget` against `http://127.0.0.1:8787`, 3 runs). These are not live-site numbers and not a real phone.

| | Rule | 1.7.3, this machine | 1.7.4 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 62 (overview 62, open floor 49, C-suite 30, lounge 52, Killua's office 31, Meeting Room 46, Library 42, turned 180 degrees 55, simulation 61) | 66 (overview 66, open floor 49, C-suite 30, lounge 52, Killua's office 31, Meeting Room 46, Library 42, turned 180 degrees 55, simulation 61) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,809 / 2,414 / 2,417 ms | 2,373 / 2,395 / 2,372 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,558 / 2,452 / 2,488 ms | 2,463 / 2,194 / 2,609 ms |

Both pass. The rename does not add a mesh. The lobby sign is still painted into the one art atlas. The overview sample read 66 draws after and 62 before. A second look at the 1.7.4 overview, three frames in a row, also read 66. Vite's office JS was 772.02 kB (gzip 214.68 kB) before and 772.05 kB (gzip 214.59 kB) after. CSS was 29.04 kB (gzip 6.67 kB) before and 29.25 kB (gzip 6.66 kB) after. The three self-hosted font files grew from 52,896 bytes to 76,440 bytes.

## Accessibility first, then speed
When accessibility and performance pull in different directions, accessibility wins. In practice:
- Every UI text color pair is AA or better in day and night (lowest 5.44:1), and `npm run test:contrast` fails the run if one drops below 4.5:1.
- Reduce motion turns off all ambient loops and camera glides even though leaving them on would cost nothing extra.
- Name tags stay real page elements with a label that includes the true status, not text baked into the 3D scene, so screen readers and browser zoom work with them.

Performance still has to stay above average and work on weak devices, so none of that is allowed to break the two rules above.

## Low-end devices
The office picks a quality tier when it loads (`src/perf.ts`): a phone with 4 cores or fewer, or 4 GB of memory or less, starts on **low**, and so does any device with 2 cores or 2 GB or less. You can force a tier with `?tier=low` to see it.

What the low tier does differently:

| | high | medium | low |
|---|---|---|---|
| Pixel ratio while moving | 1.5 | 1.25 (phones never above this) | 1.0 |
| Pixel ratio while still | up to 3, limited by the screen | up to 3, limited by the screen | up to 3, limited by the screen |
| Antialiasing | on | on | off |
| Frame cap while moving | 60 fps | 60 fps | 30 fps |
| Slow idle tick | 333 ms | 500 ms | 1,000 ms |
| Ambient loops (look-busy at desks, relaxing on breaks) | on | on | **off**, bots hold a still pose |
| Art and living wall texture | 1024 px | 1024 px | **512 px** |
| Rug texture detail | 128 px per m, packed down if the atlas would pass 4096 | 112, same cap | 96 |
| Anisotropic filtering | 8 | 8 | 4 |

Bots on the low tier still go to the right place for their real status (desk when working or waiting, lounge, cafe or library nook when idle), they just do not fidget. Nothing about status changes between tiers.

At runtime the frame monitor watches busy frames. If they average slower than about 30 fps it steps down one tier (which also turns the ambient loops off), and on the low tier it can drop the pixel ratio to 0.75 of the cap. That trim applies to the still picture too. The art texture is chosen at load, so a runtime step down keeps the texture it already has. A browser that does not report memory (Safari, Firefox) is not treated as a 4 GB device; few cores, or a memory number that is actually small, still start on a lower tier.

Ambient poses are recomputed at most 10 times a second, and only drawn on the slow idle tick when nothing else moves, so they never keep the page drawing on their own. When the tab is hidden nothing is drawn at all.

## How to stay inside it
- New furniture gets merged into the big shared meshes, not added as its own object.
- New bots go into the instanced meshes, so 25 bots cost the same draw calls as 1.
- New art and living walls go onto the one art texture (`artAtlas` in `src/scene/textures.ts`), not their own material.
- If something needs its own draw call, run `npm run test:budget` before and after and write the change in the CHANGELOG.
