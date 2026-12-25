# Cozy diorama pilot, phases (Dec 25, 2026)

Reference: Daisuke Nagai's Three.js Muse room video, DNA only, never a copy:
single-room diorama, soft daylight, matte monochrome with one accent, puffy
rounded furniture, blob character with dark oval face and dot eyes, ambient
presence motion, damped camera, minimal phone UI. Original characters,
original layout, Serrano Signal identity stays. Iggy is in the roster.

## Phase 1, this preview (3.6.0 candidate)

- Characters: every Grok bot, scenery bot, Marco, and Iggy use the rounded
  blob-capsule model (capsule torso, sphere head, dark oval face plate, white
  dot eyes, stub arms, rounded feet) at chibi proportions: about 2.5
  head-units tall, head near 40% of height, short wide torso, eyes low on the
  face. Hair shape, outfit color blocking, and silhouette carry identity,
  inspired by anime character design language, original designs only, no
  copyrighted character copied.
  Same five instanced meshes, no new draw calls, low segment counts.
- Lounge and Marco office read: puffy split sofa cushions with deep
  round-overs, one terracotta accent pillow per long sofa, softer chairs.
- Light: softer daylight (lower sun, lifted hemisphere, calm exposure),
  matte Lambert surfaces, painted contact shadows, no shadow maps.
- Camera: very slow idle drift after 14s untouched, stops on any input,
  never under reduced motion or with a card open.
- Phone UI: calmer smaller chrome, 44px targets kept.
- Performance: still-frame pixel caps tightened (high 2, medium 1.75, low
  1.25, phone still 1.75), Save-Data starts low/medium, faster frame-monitor
  downgrade. Existing tiers, fps caps, and adaptive downgrade stay.
- Security: preview bundle ships production-grade headers (CSP, nosniff,
  frame deny, referrer, permissions, COOP, HSTS), no inline script, guard
  bans secret-shaped strings on top of the sample-data guards. Production
  CSP and auth unchanged.

## Phase 2, after Marco walks the preview

- Roll the puffy/rounded treatment to Cafe, Library, Meeting, portal rooms.
- Ambient presence beats per room (typing idle, book idle, coffee idle)
  tied to real status only, never fake activity.
- Camera focus presets per room with damped glides, occlusion-safe.

## Phase 3, only if Phase 2 earns it

- Baked ambient occlusion pass for furniture contact areas.
- Per-bot silhouette accessories on the blob model (flame for Iggy, crown
  mug for Marco) at the same draw-call budget.
- Agent HQ gets the same phases in its own repo with fictional data.

Gates every phase: preview link first, rendered mobile and desktop proof,
console clean, zero highlighted borders, no duplicate controls, Marco
approval before merge or production deploy.
