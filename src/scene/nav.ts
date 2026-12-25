// 3.5.0: floor navigation for Marco, the player character. Pure (no three.js, no DOM),
// so scripts/test-marco-nav.mjs can drive it. A small grid A* over the office floor with
// the furniture and glass walls as obstacles, then line-of-sight smoothing so walks cut
// natural corners instead of stair-stepping along the grid.

import { FLOOR, LOBBY, GLASS, ALL_OFFICES, DESKS, SEATS, MARCO_DESK, MARCO_SEAT, SOFAS, COFFEE_TABLES, TVS, MEETING_TABLE, MEETING_SEATS, YOR_CHAT_SPOT, BREAK_TABLE, STOOLS, RECEPTION_DESK, NOOK_CHAIRS, KILLUA_CHAIR, PORTALS, type P, type Rect } from './layout';

/** Marco's body radius for collision: half a body width plus a little air. */
export const PLAYER_R = 0.28;
const CELL = 0.25;

/** Furniture Marco cannot walk through (before the body-radius expansion). */
export const OBSTACLES: Rect[] = [
  ...DESKS.map((d) => ({ x0: d.x - d.w / 2, x1: d.x + d.w / 2, z0: d.z - 0.3, z1: d.z + 0.3 })),
  { x0: MARCO_DESK.x - MARCO_DESK.w / 2, x1: MARCO_DESK.x + MARCO_DESK.w / 2, z0: MARCO_DESK.z - 0.32, z1: MARCO_DESK.z + 0.32 },
  ...SOFAS.map((s) => ({ x0: s.x - 0.42, x1: s.x + 0.42, z0: s.z0, z1: s.z1 })),
  ...COFFEE_TABLES.map((t) => ({ x0: t.x - 0.48, x1: t.x + 0.48, z0: t.z - 0.28, z1: t.z + 0.28 })),
  ...TVS.map((t) => ({ x0: t.x - 0.48, x1: t.x + 0.48, z0: t.z - 0.18, z1: t.z + 0.18 })),
  { x0: MEETING_TABLE.x - MEETING_TABLE.w / 2, x1: MEETING_TABLE.x + MEETING_TABLE.w / 2, z0: MEETING_TABLE.z - MEETING_TABLE.d / 2, z1: MEETING_TABLE.z + MEETING_TABLE.d / 2 },
  { x0: BREAK_TABLE.x - 0.62, x1: BREAK_TABLE.x + 0.62, z0: BREAK_TABLE.z - 0.62, z1: BREAK_TABLE.z + 0.62 },
  { x0: RECEPTION_DESK.x - RECEPTION_DESK.w / 2, x1: RECEPTION_DESK.x + RECEPTION_DESK.w / 2, z0: RECEPTION_DESK.z - 0.28, z1: RECEPTION_DESK.z + 0.28 },
  ...NOOK_CHAIRS.map((c) => ({ x0: c.x - 0.36, x1: c.x + 0.36, z0: c.z - 0.36, z1: c.z + 0.36 })),
  { x0: KILLUA_CHAIR.x - 0.36, x1: KILLUA_CHAIR.x + 0.36, z0: KILLUA_CHAIR.z - 0.36, z1: KILLUA_CHAIR.z + 0.36 },
];


const box = (x: number, z: number, hw: number, hd = hw): Rect => ({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd });
/** 3.5.1: every solid Marco must not clip: chairs, shelves, plants/pottery, counters. */
const SOLIDS: Rect[] = [
  ...[...SEATS.values()].map((s) => box(s.pos.x, s.pos.z, 0.3)),
  box(MARCO_SEAT.pos.x, MARCO_SEAT.pos.z, 0.3),
  ...MEETING_SEATS.map((s) => box(s.pos.x, s.pos.z, 0.3)),
  box(YOR_CHAT_SPOT.x, YOR_CHAT_SPOT.z, 0.34), box(YOR_CHAT_SPOT.x - 0.6, YOR_CHAT_SPOT.z, 0.3), box(YOR_CHAT_SPOT.x + 0.6, YOR_CHAT_SPOT.z, 0.3),
  ...STOOLS.map((s) => box(s.x, s.z, 0.24)),
  // Marco office shelf + armchair + plant; office shelves/plants
  box(-17.78, -9.4, 0.22, 0.85), box(-13.3, -9.9, 0.42), box(-12.95, -11.55, 0.3),
  ...ALL_OFFICES.slice(0, 10).flatMap((o) => [box(o.x0 + 0.24, -10.9, 0.2, 0.65), box(o.x1 - 0.3, -11.6, 0.28)]),
  box(17.25, -11.5, 0.32),
  // open floor decor: plants, whiteboards, shelf, planters
  ...[[-17.4,-4.9],[-14.17,-4.7],[-9.3,-4.8],[8.3,-4.9],[10.1,-4.8],[17.2,-4.8],[-16.85,8.3],[-8.1,3.45],[-17.4,2.55]].map(([x,z]) => box(x, z, 0.32)),
  box(-12.39, -4.7, 0.45, 0.18), box(4.73, -4.7, 0.45, 0.18), box(6.67, -4.7, 0.45, 0.2),
  ...[-5.4, -2.2, 2.6].map((x) => box(x, -2.4, 2.3, 0.28)),
  // cafe counter, fridge, plant; research wall, bench, plant
  box(-5.5, 3.55, 1.65, 0.36), box(-2.38, 4.7, 0.38), box(-2.3, 7.7, 0.32),
  box(1.85, 4.55, 2.4, 0.3), box(1.85, 6.5, 0.95, 0.26), box(-0.5, 7.8, 0.34),
  // meeting whiteboard wall, lamp, plant; library shelves, bookcase, side table, lamp, plants
  box(10.1, 3.6, 2.15, 0.14), box(7.85, 8.35, 0.2), box(12.2, 8.25, 0.3),
  box(13.85, 3.55, 0.6, 0.2), box(16.95, 3.55, 0.68, 0.2), box(17.55, 5.6, 0.22, 0.85),
  box(15.3, 7.45, 0.32), box(17.3, 8.25, 0.2), box(13.45, 8.2, 0.34), box(17.45, 7.1, 0.26),
  // lobby bench, plants, reception chair
  box(LOBBY.x1 - 0.35, 10.55, 0.24, 0.65), box(LOBBY.x1 - 0.32, 12.82, 0.3), box(LOBBY.x0 + 0.32, 12.82, 0.28),
  box(RECEPTION_DESK.x, RECEPTION_DESK.z - 0.55, 0.3),
  // Portal wing furniture: two desks, chairs, shelf and plant per room (world.ts).
  ...PORTALS.flatMap((pt) => { const dir = pt.id === 'dashboard' ? -1 : 1; const cx = (pt.room.x0 + pt.room.x1) / 2;
    return [box(cx + dir * 1.55, 11.8, 0.62, 0.3), box(cx + dir * 1.55, 12.45, 0.28), box(cx + dir * 0.35, 10.75, 0.62, 0.3), box(cx + dir * 0.35, 11.4, 0.28), box(cx - dir * 1.9, 12.75, 0.3), box(cx + dir * 2.05, 10.7, 0.28)]; }),
];

/** Door gaps in the glass front (z = -6.9): Marco's office plus every C-suite office. */
const DOORS: { x0: number; x1: number }[] = [
  { x0: GLASS.doorX0, x1: GLASS.doorX1 },
  ...ALL_OFFICES.map((o) => ({ x0: o.doorX0, x1: o.doorX1 })),
];
/** Side partitions between the back offices (x, for z above the glass front). */
const PARTITIONS: number[] = [GLASS.x, ...ALL_OFFICES.map((o) => o.x1)];

/** True when Marco's center can stand at (x, z) without clipping furniture or glass. */
export function walkable(x: number, z: number, r = PLAYER_R): boolean {
  const inFloor = x > FLOOR.x0 + r && x < FLOOR.x1 - r && z > FLOOR.z0 + r && z < FLOOR.z1 - r;
  const inLobby = x > LOBBY.x0 + r && x < LOBBY.x1 - r && z >= FLOOR.z1 - r && z < LOBBY.z1 - r;
  const inPortal = PORTALS.some((pt) => x > pt.room.x0 + r && x < pt.room.x1 - r && z > pt.room.z0 + r && z < pt.room.z1 - r);
  const inDoor = PORTALS.some((pt) => Math.abs(x - pt.door.x) < r && z > pt.door.z0 + r * 0.4 && z < pt.door.z1 - r * 0.4);
  if (!inFloor && !inLobby && !inPortal && !inDoor) return false;
  // Lobby side walls: solid except the Dashboard / Invoicing door gaps.
  for (const pt of PORTALS) {
    if (Math.abs(x - pt.door.x) < r && z > LOBBY.z0 && z < LOBBY.z1 && !(z > pt.door.z0 + r * 0.4 && z < pt.door.z1 - r * 0.4)) return false;
  }
  // Front wall between the floor and the lobby, open at the main door (x 2.2..3.8).
  if (Math.abs(z - FLOOR.z1) < r && (x < 2.2 || x > 3.8)) return false;
  // Glass front of the back offices, open only at the doors.
  if (Math.abs(z + 6.9) < r && !DOORS.some((d) => x > d.x0 + r * 0.4 && x < d.x1 - r * 0.4)) return false;
  // Office side partitions.
  if (z < -6.9 && PARTITIONS.some((px) => Math.abs(x - px) < r)) return false;
  for (const o of [...OBSTACLES, ...SOLIDS]) {
    if (x > o.x0 - r && x < o.x1 + r && z > o.z0 - r && z < o.z1 + r) return false;
  }
  return true;
}

/** Nearest walkable point to (x, z), searching outward in rings. Null past maxR. */
export function nearestWalkable(x: number, z: number, maxR = 2.4): P | null {
  if (walkable(x, z)) return { x, z };
  for (let rad = CELL; rad <= maxR; rad += CELL) {
    let best: P | null = null;
    let bestD = Infinity;
    const steps = Math.max(8, Math.ceil((2 * Math.PI * rad) / CELL));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const px = x + Math.cos(a) * rad;
      const pz = z + Math.sin(a) * rad;
      if (!walkable(px, pz)) continue;
      const d = Math.hypot(px - x, pz - z);
      if (d < bestD) { bestD = d; best = { x: px, z: pz }; }
    }
    if (best) return best;
  }
  return null;
}

/** True when the straight line a->b stays on walkable floor (sampled finely). */
export function segmentClear(a: P, b: P): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(d / 0.07));
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    if (!walkable(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k)) return false;
  }
  return true;
}

const GX0 = FLOOR.x0;
const GZ0 = FLOOR.z0;
const GW = Math.ceil((FLOOR.x1 - FLOOR.x0) / CELL); // portals sit inside floor x-range
const GH = Math.ceil((LOBBY.z1 - FLOOR.z0) / CELL);
const cellCenter = (cx: number, cz: number): P => ({ x: GX0 + (cx + 0.5) * CELL, z: GZ0 + (cz + 0.5) * CELL });
const cellOf = (p: P) => ({
  cx: Math.min(GW - 1, Math.max(0, Math.floor((p.x - GX0) / CELL))),
  cz: Math.min(GH - 1, Math.max(0, Math.floor((p.z - GZ0) / CELL))),
});

/**
 * A smooth walking path from `from` to `to`, or null when the target cannot be reached.
 * The first point is the start, the last is the (snapped) target. Corners are cut with
 * line-of-sight smoothing, so the walk reads as a person crossing a room, not a grid.
 */
export function findPath(from: P, to: P): P[] | null {
  const start = nearestWalkable(from.x, from.z);
  const goal = nearestWalkable(to.x, to.z);
  if (!start || !goal) return null;
  if (segmentClear(start, goal)) return [start, goal];
  const s = cellOf(start);
  const g = cellOf(goal);
  const key = (cx: number, cz: number) => cz * GW + cx;
  const open = new Map<number, number>(); // key -> f score
  const came = new Map<number, number>();
  const gScore = new Map<number, number>([[key(s.cx, s.cz), 0]]);
  const heur = (cx: number, cz: number) => Math.hypot(cx - g.cx, cz - g.cz) * CELL;
  open.set(key(s.cx, s.cz), heur(s.cx, s.cz));
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]] as const;
  let guard = 0;
  while (open.size && guard++ < GW * GH) {
    let curK = -1;
    let curF = Infinity;
    for (const [k, f] of open) if (f < curF) { curF = f; curK = k; }
    open.delete(curK);
    const cx = curK % GW;
    const cz = Math.floor(curK / GW);
    if (cx === g.cx && cz === g.cz) {
      const cells: P[] = [];
      let k: number | undefined = curK;
      while (k !== undefined) {
        cells.push(cellCenter(k % GW, Math.floor(k / GW)));
        k = came.get(k);
      }
      cells.reverse();
      const raw = [start, ...cells, goal];
      // String-pulling: from each kept point, jump to the furthest visible next point.
      const smooth: P[] = [raw[0]];
      let i = 0;
      while (i < raw.length - 1) {
        let j = raw.length - 1;
        while (j > i + 1 && !segmentClear(raw[i], raw[j])) j--;
        smooth.push(raw[j]);
        i = j;
      }
      return smooth.filter((p, idx, a) => idx === 0 || Math.hypot(p.x - a[idx - 1].x, p.z - a[idx - 1].z) > 0.05);
    }
    const curG = gScore.get(curK) ?? Infinity;
    for (const [dx, dz, cost] of DIRS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= GW || nz >= GH) continue;
      const c = cellCenter(nx, nz);
      if (!walkable(c.x, c.z)) continue;
      // No corner cutting through furniture or glass.
      if (dx && dz) {
        const ax = cellCenter(cx + dx, cz);
        const az = cellCenter(cx, cz + dz);
        if (!walkable(ax.x, ax.z) || !walkable(az.x, az.z)) continue;
      }
      const nk = key(nx, nz);
      const ng = curG + cost * CELL;
      if (ng < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, ng);
        came.set(nk, curK);
        open.set(nk, ng + heur(nx, nz));
      }
    }
  }
  return null;
}
