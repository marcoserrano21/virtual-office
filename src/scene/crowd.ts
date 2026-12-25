// 1.8.0: personal space. Bots walking the aisles used to pass straight through each other
// (and through anyone standing on their path), most visibly in the Simulate work morning
// rush when the whole cast heads to a desk at once.
//
// This module is pure (no three.js, no DOM), so scripts/test-crowd.mjs can drive it. Every
// frame, each walking bot looks at the others once: about 27 x 27 cheap distance checks at
// the most, with no allocation per frame. Nothing runs while nobody walks.
//
// Three simple rules, the same ones people use in a hallway:
//  1. Keep right. When someone comes the other way, both drift to their own right, so they
//     pass with a gap instead of through each other.
//  2. Don't tailgate. Someone ahead going the same way (or crossing in front, if they have
//     the right of way) slows you down, so you stop a body width behind them.
//  3. Step around. Someone standing or sitting in your lane gets a sidestep, as wide as it
//     takes to clear them, faded out near corners and at the end of the walk so nobody is
//     pushed into the furniture or off their chair.
// A walker held up for PATIENCE seconds gets a short "excuse me" pass, so a jam can never
// lock up for good (every walk still ends where it was going, on time give or take a beat).

/** Personal space radius: half a body width plus a little air. Two bots stop at 2 x BODY_R. */
export const BODY_R = 0.3;
export const GAP = BODY_R * 2;
/** How far ahead a walker reacts to someone in its lane. */
export const LOOK = 1.2;
/** How far ahead a walker notices someone coming the other way. */
const ONCOMING = 2.6;
/** Keep-right drift when passing someone coming the other way (each side, so the gap doubles). */
export const KEEP_RIGHT = 0.32;
/** The widest sidestep around someone standing still. Aisles are 1.2 to 1.4 wide. */
export const MAX_SIDE = 0.42;
/** Seconds a walker waits behind a jam before it squeezes by. */
export const PATIENCE = 1.6;
const PASS_S = 1.0;

export interface CrowdBody {
  /** Where the body is drawn now (world x, z). */
  x: number;
  z: number;
  /** Unit heading while walking. */
  hx: number;
  hz: number;
  walking: boolean;
  /** Tie-break for crossings: lower goes first. */
  rank: number;
  /** 0..1, set by the walker: 0 at corners and near the end of the walk, where it must stay on its line. */
  room: number;
  // ---- outputs, written by steer() ----
  /** Speed factor 0..1 for this frame. */
  speed: number;
  /** Target lateral offset, + is the walker's right. Already scaled by room. */
  side: number;
  /** The walker's current lateral offset (input, written by the walker), + is its right. */
  off: number;
  // ---- memory ----
  wait: number;
  pass: number;
}

export function crowdBody(rank: number): CrowdBody {
  return { x: 0, z: 0, hx: 0, hz: 0, walking: false, rank, room: 0, speed: 1, side: 0, off: 0, wait: 0, pass: 0 };
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** 0 at a body gap or closer, 1 at LOOK or further. */
const ramp = (d: number) => clamp((d - GAP) / (LOOK - GAP), 0, 1);

/** Walking speed the crowd plans with (units per second), same as BotAgent. */
export const WALK_SPEED = 1.7;
/** How far ahead in time a walker looks for a conflict, seconds. */
const HORIZON = 0.75;

/**
 * One crowd step. Reads positions and headings, writes speed and side for every walker.
 * Each walker predicts, for everyone within a few steps, how close the two will get over
 * the next HORIZON seconds if both keep going (closest approach of two straight lines).
 * Only a real conflict (closer than a body gap) changes anything:
 *  - someone coming the other way: both keep right (and at a corner, the lower rank waits),
 *  - someone ahead going the same way: follow at a body gap,
 *  - someone crossing: the lower rank goes first, the other one waits before the lane,
 *  - someone standing still (or stopped to give way): step around, or wait at a corner.
 * Returns how many walkers are held up (speed under 1), for tests and the perf report.
 */
export function steer(bodies: readonly CrowdBody[], dt: number): number {
  let held = 0;
  const n = bodies.length;
  for (let i = 0; i < n; i++) {
    const a = bodies[i];
    if (!a.walking) { a.speed = 1; a.side = 0; a.wait = 0; a.pass = 0; continue; }
    // right-hand side of the heading, in x/z (facing +z, the right hand is toward -x)
    const rx = -a.hz, rz = a.hx;
    const vax = a.hx * WALK_SPEED, vaz = a.hz * WALK_SPEED;
    let speed = 1;
    let keepRight = 0;
    let dodge = 0;
    // someone right against my chest: even an "excuse me" pass waits for them to step off
    let close = false;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const b = bodies[j];
      const px = b.x - a.x, pz = b.z - a.z;
      if (px > ONCOMING || px < -ONCOMING || pz > ONCOMING || pz < -ONCOMING) continue;
      const d = Math.sqrt(px * px + pz * pz);
      const facing = b.walking ? a.hx * b.hx + a.hz * b.hz : 0;
      // a walker going my way is someone to follow even while it waits its turn
      const moving = b.walking && (b.speed > 0.15 || facing > 0.5);
      const vbx = moving ? b.hx * WALK_SPEED * b.speed : 0, vbz = moving ? b.hz * WALK_SPEED * b.speed : 0;
      const ahead = px * a.hx + pz * a.hz;
      const lat = px * rx + pz * rz;
      const alat = lat < 0 ? -lat : lat;
      if (b.walking && ahead > 0 && alat < 0.42 && d < 0.46 && (b.rank < a.rank || b.pass <= 0)) close = true;
      if (moving && facing < -0.5) {
        // coming the other way, in or near my lane (or already alongside): keep right
        if (ahead > -GAP && ahead < ONCOMING && alat < GAP + 2 * KEEP_RIGHT) keepRight = KEEP_RIGHT;
        // at a corner or a door there is no room to keep right: the lower rank waits
        if ((a.room < 0.5 || b.room < 0.5) && ahead > 0 && alat < GAP && b.rank < a.rank) speed = Math.min(speed, clamp((d - GAP) / LOOK, 0, 1));
        if (d < 0.65 && ahead > 0 && alat < GAP && b.rank < a.rank) speed = Math.min(speed, clamp((d - 0.32) / 0.33, 0, 1));
        continue;
      }
      // closest approach over the horizon, if both keep their current velocity
      const vx = vbx - vax, vz = vbz - vaz;
      const vv = vx * vx + vz * vz;
      let tc = vv > 1e-9 ? -(px * vx + pz * vz) / vv : 0;
      tc = clamp(tc, 0, HORIZON);
      const cx = px + vx * tc, cz = pz + vz * tc;
      const dmin = Math.sqrt(cx * cx + cz * cz);
      if (dmin >= GAP) continue; // no conflict
      if (d < GAP && px * vx + pz * vz > 0) continue; // already moving apart
      if (moving) {
        // same way and in front of me, or crossing with the right of way: I give way
        const follow = facing > 0.5 && ahead > 0;
        // crossing: whoever is already standing in the other's lane goes on to clear it;
        // otherwise the lower rank goes first
        const inMine = ahead > 0 && alat < GAP;
        const bAhead = -(px * b.hx + pz * b.hz), bLat = Math.abs(-px * b.hz + pz * b.hx);
        const inTheirs = bAhead > 0 && bLat < GAP;
        const yieldTo = follow || (inMine && !inTheirs) || (inMine === inTheirs && (b.rank < a.rank || b.pass > 0));
        if (yieldTo) speed = Math.min(speed, clamp((d - GAP) / (WALK_SPEED * HORIZON), 0, 1));
      } else if (ahead > 0 && alat < GAP) {
        // standing, sitting or stopped in my lane: step around it, to whichever side is clear,
        // and slow down until the step has actually cleared them (alat comes from drawn positions)
        const need = GAP - alat + 0.04;
        const dir = lat > 0 ? -1 : 1; // they're on my right: go left, and the other way round
        const want = a.off + dir * need;
        if (Math.abs(want) > Math.abs(dodge)) dodge = want;
        // a crossing walker stopped to let me by: clear its way briskly instead of creeping past
        const givingWay = b.walking && facing > -0.5 && facing < 0.5 && alat >= 0.34;
        if (!givingWay) speed = Math.min(speed, a.room < 0.5 ? ramp(d) : Math.max(ramp(d), 0.2));
      }
    }
    if (a.pass > 0) { a.pass = Math.max(0, a.pass - dt); if (!close) speed = Math.max(speed, 0.85); }
    else if (speed < 0.25) {
      a.wait += dt;
      if (a.wait >= PATIENCE) { a.pass = PASS_S; a.wait = 0; }
    } else a.wait = Math.max(0, a.wait - dt * 2);
    if (speed < 1) held++;
    a.speed = speed;
    // squeezing by after a long wait: allow a little sidestep even at a corner
    const room = a.pass > 0 ? Math.max(0.6, a.room) : a.room;
    a.side = clamp(keepRight + dodge, -MAX_SIDE, MAX_SIDE) * clamp(room, 0, 1);
  }
  return held;
}

/**
 * How much room a walker has to drift sideways on a straight segment: 0 at either end
 * (corners, doors, seats) rising to 1 over `edge` units. Used for the `room` input.
 */
export function roomOnSegment(fromStart: number, toEnd: number, edge = 0.55): number {
  return clamp(Math.min(fromStart, toEnd) / edge, 0, 1);
}
