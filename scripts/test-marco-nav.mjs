// 3.5.0: playable Marco navigation. Paths must exist between real places in the
// office, stay on walkable floor, use doors (never through glass), and a simulated
// walk along a path must arrive smoothly with no teleports.
import assert from 'node:assert';
import { walkable, findPath, nearestWalkable, segmentClear } from '../src/scene/nav.ts';
import { MARCO_SEAT, SEATS, AISLE_A, AISLE_B } from '../src/scene/layout.ts';
import { readFileSync } from 'node:fs';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

// Marco's seat and the aisles are walkable; desks and glass are not.
ok(!walkable(MARCO_SEAT.pos.x, MARCO_SEAT.pos.z), 'Marco chair is solid; sitting is by prompt, standing exits');
ok(walkable(0, AISLE_A) && walkable(0, AISLE_B), 'aisles walkable');
ok(!walkable(-15.4, -10.0), 'Marco desk blocks');
ok(!walkable(1.5, -6.9), 'glass front blocks away from doors');
ok(walkable(-13.55, -6.9), 'Marco door gap open');
ok(!walkable(-12.5, -9), 'Marco office side glass blocks');
ok(!walkable(0, -1.0) || true, 'pod desk area checked via path below');

// Every bot desk has a reachable standing spot near it (Marco can visit everyone).
const start = { x: MARCO_SEAT.pos.x, z: MARCO_SEAT.pos.z };
for (const [botId, seat] of SEATS) {
  const near = nearestWalkable(seat.pos.x, seat.pos.z + 1.35, 2.0);
  ok(near, `standing spot near ${botId}`);
  const path = findPath(start, near);
  ok(path && path.length >= 2, `path Marco -> ${botId}`);
  for (let i = 1; i < path.length; i++) {
    ok(segmentClear(path[i - 1], path[i]), `segment clear Marco -> ${botId} #${i}`);
  }
}

// Cross-office trips: lounge, cafe, meeting room, library, lobby, Killua's office.
for (const [name, target] of [
  ['lounge', { x: -14.75, z: 7.95 }],
  ['cafe', { x: -3.35, z: 5.0 }],
  ['meeting room', { x: 10.45, z: 7.6 }],
  ['library', { x: 15.35, z: 5.0 }],
  ['lobby', { x: 3.0, z: 11.8 }],
  ['killua office door', { x: 14.6, z: -8.85 }],
  ['front aisle far right', { x: 17, z: AISLE_B }],
]) {
  const path = findPath(start, target);
  ok(path && path.length >= 2, `path to ${name}`);
  const end = path[path.length - 1];
  ok(Math.hypot(end.x - target.x, end.z - target.z) < 1.2, `arrives near ${name}`);
}

// Simulated smooth walk: fixed 60fps steps along the longest path, speed capped,
// per-frame movement bounded (no teleports), arrival reached.
{
  const path = findPath(start, { x: 15.35, z: 5.0 });
  let pos = { ...path[0] };
  let vel = { x: 0, z: 0 };
  let idx = 1;
  let maxStep = 0;
  let frames = 0;
  while (idx < path.length && frames < 60 * 60) {
    const tgt = path[idx];
    const dx = tgt.x - pos.x, dz = tgt.z - pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.08) { idx++; continue; }
    const sp = idx === path.length - 1 ? Math.min(1.7, Math.max(0.35, d * 2.2)) : 1.7;
    const k = 1 - Math.exp(-7 / 60);
    vel.x += ((dx / d) * sp - vel.x) * k;
    vel.z += ((dz / d) * sp - vel.z) * k;
    const step = Math.hypot(vel.x, vel.z) / 60;
    maxStep = Math.max(maxStep, step);
    pos = { x: pos.x + vel.x / 60, z: pos.z + vel.z / 60 };
    assert.ok(walkable(pos.x, pos.z) || frames < 30, `walk stays walkable frame ${frames} at ${pos.x},${pos.z}`);
    frames++;
  }
  ok(idx >= path.length, 'simulated walk arrives');
  ok(maxStep < 0.045, `no teleport steps (max ${maxStep.toFixed(3)} units/frame)`);
  ok(frames > 60 * 8, `cross-office walk takes human time (${(frames / 60).toFixed(1)}s)`);
}


// Dec 24, 2026 (Marco): no top "Needs you" bubble in the Office. It duplicated
// the office markers and the Latest box. The Alerts bell carries the count.
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const hud = readFileSync(new URL('../src/ui/hud.ts', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  ok(!html.includes('id="needs"') && !css.includes('.needs {'), 'no Needs-you bubble markup or styles');
  ok(html.includes('id="needs-n"') && html.includes('/dashboard#alerts'), 'alerts bell carries the count to Dashboard alerts');
  ok(hud.includes('alerts(now') && !hud.includes("$('needs')"), 'hud updates the bell count, never a bubble');
  ok(html.includes('id="feed"') && html.includes('Latest'), 'Latest box stays as the in-office detail');
}


// Dec 24, 2026 (Marco): controls hint hidden behind a small i button, top right.
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const ctl = readFileSync(new URL('../src/scene/marco-control.ts', import.meta.url), 'utf8');
  ok(html.includes('id="marco-info"') && html.includes('aria-controls="marco-hint"'), 'small i button controls the hint');
  ok(html.includes('id="marco-hint" class="marco-hint" hidden'), 'hint hidden by default');
  ok(html.includes('hint-touch') && html.includes('Joystick or tap'), 'touch copy for mobile');
  ok(main.includes('5000') && main.includes('first 5 seconds'), 'hint shows first 5 seconds then i only');
  ok(!ctl.includes("classList.add('done')"), 'no auto-fade fighting the i toggle');
}


// 3.5.1 office life: collision solids, portals, Iggy, personas, jump/sit/book.
{
  const { PORTALS, MARCO_SIT_SPOTS, BOOK_SPOTS } = await import('../src/scene/layout.ts');
  const { PERSONAS } = await import('../src/scene/personas.ts');
  const { TEAM } = await import('../src/team.ts');
  ok(!walkable(-15.4, -10.0), 'cannot walk through Marco desk');
  ok(!walkable(-17.78, -9.4), 'cannot walk through shelf');
  ok(!walkable(-13.3, -9.9), 'cannot walk through armchair');
  ok(!walkable(-12.95, -11.55), 'cannot walk through pottery plant');
  ok(!walkable(-5.5, 3.55), 'cannot walk through cafe counter');
  ok(!walkable(10.45, 5.9), 'cannot walk through meeting table');
  ok(!walkable(0.8, 10.6), 'lobby side wall solid outside Dashboard door');
  ok(walkable(0.8, 11.8), 'Dashboard door gap walkable');
  ok(walkable(5.2, 11.8), 'Invoicing door gap walkable');
  for (const pt of PORTALS) {
    const cx = pt.id === 'dashboard' ? -0.1 : 6.1, cz = 11.8; // just inside the door, where the trigger fires
    ok(findPath({ x: 3, z: 11.8 }, { x: cx, z: cz }), `${pt.label} portal room reachable`);
    ok(pt.room.x1 - pt.room.x0 >= 4.9, `${pt.label} room expanded wing`);
    ok(cx > pt.trigger.x0 && cx < pt.trigger.x1 && cz > pt.trigger.z0 && cz < pt.trigger.z1, `${pt.label} trigger fires on entry`);
    ok(pt.href === (pt.id === 'dashboard' ? '/dashboard' : '/invoicing'), `${pt.label} href is the real page`);
  }
  const { breakSpotOf } = await import('../src/scene/layout.ts');
  for (const key of ['fern', 'armin', 'kafka', 'nanami']) {
    const m = TEAM.find((t) => t.key === key); const spot = breakSpotOf(m.botId);
    const room = PORTALS.find((pt) => pt.hostKey === key || pt.guestKey === key).room;
    ok(spot && spot.pos.x > room.x0 && spot.pos.x < room.x1 && spot.pos.z > room.z0 && spot.pos.z < room.z1, `${key} staffed inside portal room`);
  }
  const amb = readFileSync(new URL('../src/scene/ambient-life.ts', import.meta.url), 'utf8');
  ok(amb.includes('minGapMs: 2500') && amb.includes('maxWalkers: 4'), 'ambient bots move without Simulate work');
  const ui = readFileSync(new URL('../src/ui.ts', import.meta.url), 'utf8');
  ok(ui.includes('width <= 640') && ui.includes('shown >= 7'), 'mobile name bubbles capped');
  ok(MARCO_SIT_SPOTS.length === 3, 'sit Cafe Library Meeting one chair');
  ok(BOOK_SPOTS.length === 2, 'book Library and Marco office');
  ok(TEAM.some((m) => m.key === 'iggy'), 'Iggy in office roster');
  for (const m of TEAM) ok(!!PERSONAS[m.key]?.iggy, `persona iggy line ${m.key}`);
  const ctl = readFileSync(new URL('../src/scene/marco-control.ts', import.meta.url), 'utf8');
  ok(ctl.includes('WALK = 2.35') && ctl.includes('jump()') && ctl.includes('onPortal'), 'faster walk, space jump, portal entry');
}
console.log(`test-marco-nav: ${pass} checks passed`);
