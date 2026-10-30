// Floor plan. Units are roughly "a person is 1 unit tall".
// Floor spans x -15..15 and z -10..10. Back wall at z=-10, left wall at x=-15.
// Two walking aisles: A at z=-4 (back) and B at z=2.5 (front), linked by
// two gaps through the middle row at x=-6.75 and x=10.75.

import { TEAM, type Department } from '../team';

export interface P { x: number; z: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }

export const FLOOR = { x0: -15, z0: -10, x1: 15, z1: 10 };
export const WALL_H = 3;
export const AISLE_A = -4;
export const AISLE_B = 2.5;
export const GAPS = [-6.75, 10.75];
export const AISLE_A_MIN_X = -10.5;

export type ZoneKind = 'dept' | 'lounge' | 'break' | 'decor';
export interface Zone {
  id: string;
  label: string | null;
  rect: Rect;
  rug: string;
  ink: string;
  kind: ZoneKind;
  row: 'back' | 'middle' | 'front';
  /** depth of the lettering band at the front (+z) edge of the rug */
  band: number;
}

// Rug palette: one family of muted, earthy tones so the room reads as one design.
// [pile, lettering ink]
const R = {
  linen: ['#e3d7c3', '#a8977b'],
  terra: ['#c4927a', '#8a5843'],
  sage: ['#a6ae93', '#66705a'],
  charcoal: ['#6f6a62', '#e6dccb'],
  stone: ['#bdb3a4', '#756b5e'],
  ochre: ['#cfae72', '#85662e'],
  moss: ['#8f9b80', '#556049'],
  clay: ['#bf927a', '#7c5641'],
  olive: ['#a29d7a', '#625d3c'],
  blush: ['#d3b4a3', '#8f6b5b'],
  mushroom: ['#b9a993', '#6f604e'],
  fern: ['#9aa58a', '#5b6650'],
  oat: ['#d9caae', '#9a8564'],
  sand: ['#d6c2a0', '#8f7953'],
};

function z(id: string, label: string | null, rect: Rect, c: string[], kind: ZoneKind, row: Zone['row']): Zone {
  return { id, label, rect, rug: c[0], ink: c[1], kind, row, band: row === 'middle' ? 1.05 : 1.1 };
}

export const ZONES: Zone[] = [
  z('Corner Office', 'Corner Office', { x0: -14.7, z0: -9.7, x1: -9.8, z1: -4.75 }, R.linen, 'dept', 'back'),
  z('Product HQ', 'Product HQ', { x0: -9.2, z0: -9.75, x1: -5.6, z1: -4.6 }, R.terra, 'dept', 'back'),
  z('The Big Desk', 'The Big Desk', { x0: -5.2, z0: -9.75, x1: -1.6, z1: -4.6 }, R.sage, 'dept', 'back'),
  z('Deal Room', 'Deal Room', { x0: -1.2, z0: -9.75, x1: 2.2, z1: -4.6 }, R.charcoal, 'dept', 'back'),
  z('Ops Deck', 'Ops Deck', { x0: 2.6, z0: -9.75, x1: 5.6, z1: -4.6 }, R.stone, 'dept', 'back'),
  z('Coin Counting', 'Coin Counting', { x0: 6.0, z0: -9.75, x1: 8.9, z1: -4.6 }, R.ochre, 'dept', 'back'),
  z('Bot Lab', 'Bot Lab', { x0: 9.3, z0: -9.75, x1: 14.75, z1: -4.6 }, R.moss, 'dept', 'back'),
  z('Megaphone Row', 'Megaphone Row', { x0: -14.75, z0: -3.4, x1: -7.2, z1: 1.9 }, R.clay, 'dept', 'middle'),
  z('Gadget Garage', 'Gadget Garage', { x0: -6.3, z0: -3.4, x1: -1.4, z1: 1.9 }, R.olive, 'dept', 'middle'),
  z('Swatch Studio', 'Swatch Studio', { x0: -1.0, z0: -3.4, x1: 3.9, z1: 1.9 }, R.blush, 'dept', 'middle'),
  z('Number Nook', 'Number Nook', { x0: 4.3, z0: -3.4, x1: 6.9, z1: 1.9 }, R.mushroom, 'dept', 'middle'),
  z('Rulebook Room', 'Rulebook Room', { x0: 7.3, z0: -3.4, x1: 10.3, z1: 1.9 }, R.fern, 'dept', 'middle'),
  z('Far-Look Tower', 'Far-Look Tower', { x0: 11.2, z0: -3.4, x1: 14.75, z1: 1.9 }, R.stone, 'dept', 'middle'),
  z('Lounge', 'Lounge', { x0: -14.75, z0: 3.1, x1: -5.2, z1: 9.75 }, R.oat, 'lounge', 'front'),
  z('Break Room', 'Break Room', { x0: -4.8, z0: 3.1, x1: 0.6, z1: 9.75 }, R.sand, 'break', 'front'),
  z('Scoop Station', 'Scoop Station', { x0: 1.0, z0: 3.1, x1: 9.0, z1: 9.75 }, R.sage, 'dept', 'front'),
];

export const zoneById = (id: string) => ZONES.find((zz) => zz.id === id)!;

/** Where the lettering sits. Nothing static may be placed inside this rect. */
export function bandRect(zone: Zone): Rect {
  const r = zone.rect;
  return { x0: r.x0 + 0.15, x1: r.x1 - 0.15, z0: r.z1 - zone.band, z1: r.z1 - 0.12 };
}

export interface Seat {
  pos: P;
  facing: number; // rotation.y, 0 = facing +z
  seatH: number;
  /** waypoints from the seat out to its aisle, last point is on the aisle */
  exit: P[];
  aisle: 'A' | 'B';
  /** where a desk accessory rests while the bot works (world coords) */
  deskItem?: { x: number; y: number; z: number; rot: number };
}

export interface DeskSpec {
  x: number;
  z: number; // desk center
  w: number;
  big?: boolean;
  zone: string;
}

export const DESK_H = 0.42;
export const CHAIR_H = 0.22;

// Back row: desk at z=-7.9, chair at -8.55. Middle row: desk at -1.75, chair at -2.4.
const BACK_DESK_Z = -7.9;
const MID_DESK_Z = -1.75;
const CHAIR_OFF = 0.62;

function spread(x0: number, x1: number, n: number): number[] {
  const step = (x1 - x0) / n;
  return Array.from({ length: n }, (_, i) => x0 + step * (i + 0.5));
}

export const DEPT_DESK_X: Partial<Record<Department, number[]>> = {
  'Product HQ': [-8.3, -6.5],
  'The Big Desk': [-3.4],
  'Deal Room': [0.5],
  'Ops Deck': [4.1],
  'Coin Counting': [7.45],
  'Bot Lab': [9.9, 11.7],
  'Megaphone Row': spread(-14.75, -7.2, 5),
  'Gadget Garage': spread(-6.3, -1.4, 3),
  'Swatch Studio': spread(-1.0, 3.9, 3),
  'Number Nook': [5.6],
  'Rulebook Room': [8.8],
  'Far-Look Tower': [12.6],
  'Scoop Station': [7.3],
};

export const DESKS: DeskSpec[] = [];
export const SEATS = new Map<string, Seat>(); // botId -> desk seat

function deskSeat(dept: Department, x: number, w: number): { desk: DeskSpec; seat: Seat } {
  const zone = zoneById(dept);
  let deskZ: number;
  let seat: Seat;
  if (zone.row === 'back') {
    deskZ = BACK_DESK_Z;
    const sz = deskZ - CHAIR_OFF;
    const side = x + w / 2 + 0.32;
    seat = { pos: { x, z: sz }, facing: 0, seatH: CHAIR_H, exit: [{ x: side, z: sz }, { x: side, z: AISLE_A }], aisle: 'A' };
  } else if (zone.row === 'middle') {
    deskZ = MID_DESK_Z;
    const sz = deskZ - CHAIR_OFF;
    seat = { pos: { x, z: sz }, facing: 0, seatH: CHAIR_H, exit: [{ x, z: AISLE_A }], aisle: 'A' };
  } else {
    // Scoop Station desk sits in the front row, chair faces the camera side.
    deskZ = 5.1;
    const sz = deskZ - CHAIR_OFF;
    seat = { pos: { x, z: sz }, facing: 0, seatH: CHAIR_H, exit: [{ x, z: AISLE_B }], aisle: 'B' };
  }
  seat.deskItem = { x: x - w / 2 + 0.2, y: DESK_H + 0.02, z: deskZ + 0.05, rot: 0.4 };
  const desk: DeskSpec = { x, z: deskZ, w, big: w > 1.4, zone: dept };
  return { desk, seat };
}

{
  const byDept = new Map<Department, string[]>();
  for (const m of TEAM) {
    if (m.lead) continue;
    byDept.set(m.department, [...(byDept.get(m.department) ?? []), m.botId]);
  }
  for (const [dept, ids] of byDept) {
    const xs = DEPT_DESK_X[dept] ?? [0];
    ids.forEach((id, i) => {
      const w = dept === 'The Big Desk' ? 1.8 : 1.2;
      const { desk, seat } = deskSeat(dept, xs[i % xs.length], w);
      DESKS.push(desk);
      SEATS.set(id, seat);
    });
  }
}

// Marco's corner office.
export const GLASS = { x: -9.5, z: -4.5, doorX0: -11.1, doorX1: -10.0 };
export const MARCO_DESK = { x: -12.4, z: -7.6, w: 1.9 };
export const MARCO_SEAT: Seat = {
  pos: { x: MARCO_DESK.x, z: MARCO_DESK.z - CHAIR_OFF - 0.05 },
  facing: 0,
  seatH: CHAIR_H,
  exit: [],
  aisle: 'A',
  deskItem: { x: MARCO_DESK.x + 0.6, y: DESK_H + 0.02, z: MARCO_DESK.z + 0.1, rot: -0.3 },
};
const DOOR: P = { x: -10.55, z: -5.4 };
export const HANDOFF_SPOTS: Seat[] = [-0.75, 0, 0.75].map((dx) => ({
  pos: { x: MARCO_DESK.x + dx, z: MARCO_DESK.z + 0.85 },
  facing: Math.PI,
  seatH: 0,
  exit: [{ x: MARCO_DESK.x + dx, z: -5.9 }, DOOR, { x: DOOR.x, z: AISLE_A }],
  aisle: 'A',
}));

// Lounge: four 5-seat sofas facing each other in pairs across two coffee tables.
export const SOFAS: { x: number; z0: number; z1: number; facing: number }[] = [
  { x: -13.95, z0: 3.95, z1: 7.75, facing: Math.PI / 2 },
  { x: -10.55, z0: 3.95, z1: 7.75, facing: -Math.PI / 2 },
  { x: -9.45, z0: 3.95, z1: 7.75, facing: Math.PI / 2 },
  { x: -6.05, z0: 3.95, z1: 7.75, facing: -Math.PI / 2 },
];
export const COFFEE_TABLES = [
  { x: -12.25, z: 5.85 },
  { x: -7.75, z: 5.85 },
];
export const SOFA_H = 0.24;
export type BreakArea = 'Lounge' | 'Break Room' | 'Reading Nook';
export interface BreakSpot extends Seat {
  area: BreakArea;
  /** stands instead of sitting */
  stand?: boolean;
}
const sofaSeats: BreakSpot[][] = [];
{
  // Four seats per sofa, roomy enough that name tags don't stack up.
  const per = 4;
  for (const s of SOFAS) {
    const list: BreakSpot[] = [];
    const dir = Math.sin(s.facing); // +1 faces +x
    const sx = s.x + dir * 0.08;
    const lane = s.x + dir * 0.78;
    for (let i = 0; i < per; i++) {
      const sz = s.z0 + 0.45 + i * ((s.z1 - s.z0 - 0.9) / (per - 1));
      list.push({ pos: { x: sx, z: sz }, facing: s.facing, seatH: SOFA_H, exit: [{ x: lane, z: sz }, { x: lane, z: AISLE_B }], aisle: 'B', area: 'Lounge' });
    }
    sofaSeats.push(list);
  }
}

// TVs: two low stands in the lounge (between the sofa pairs, facing the room) and one
// in the break room on the left wall, facing the table.
export const TVS: { x: number; z: number; facing: number }[] = [
  { x: -12.25, z: 3.42, facing: 0 },
  { x: -7.75, z: 3.42, facing: 0 },
  { x: -4.45, z: 6.55, facing: Math.PI / 2 },
];

// Lounge standing spots: behind each coffee table, watching that TV.
const loungeStand: BreakSpot[] = [
  { pos: { x: -12.25, z: 7.95 }, facing: Math.PI, seatH: 0, stand: true, area: 'Lounge', exit: [{ x: -11.33, z: 7.95 }, { x: -11.33, z: AISLE_B }], aisle: 'B' },
  { pos: { x: -7.35, z: 8.05 }, facing: Math.PI, seatH: 0, stand: true, area: 'Lounge', exit: [{ x: -6.83, z: 8.05 }, { x: -6.83, z: AISLE_B }], aisle: 'B' },
];

// Reading nook armchairs: exit forward, then straight out to aisle B. Only used when
// the lounge and break room are full.
export const NOOK_CHAIRS = [
  { x: 11.3, z: 7.4, facing: 2.5 },
  { x: 13.3, z: 7.3, facing: -2.5 },
];
const nookSeats: BreakSpot[] = NOOK_CHAIRS.map((c) => {
  const fx = Math.sin(c.facing), fz = Math.cos(c.facing);
  const pos = { x: c.x + fx * 0.08, z: c.z + fz * 0.08 };
  const lane = { x: c.x + fx * 0.7, z: c.z + fz * 0.7 };
  return { pos, facing: c.facing, seatH: SOFA_H, exit: [lane, { x: lane.x, z: AISLE_B }], aisle: 'B', area: 'Reading Nook' };
});

// Break room: three stools around the round table, plus standing spots at the counter,
// by the fridge, and around the TV.
export const BREAK_TABLE = { x: -2.4, z: 6.3 };
export const STOOL_H = 0.34;
export const STOOLS: P[] = [0, 1, 2].map((i) => {
  const a = i * 2.1 + 0.5;
  return { x: BREAK_TABLE.x + Math.cos(a) * 0.85, z: BREAK_TABLE.z + Math.sin(a) * 0.85 };
});
const stoolSeats: BreakSpot[] = STOOLS.map((p) => {
  const facing = Math.atan2(BREAK_TABLE.x - p.x, BREAK_TABLE.z - p.z);
  // step straight back from the table first, then to the walkway by the fridge
  const out = { x: p.x - Math.sin(facing) * 0.45, z: p.z - Math.cos(facing) * 0.45 };
  return { pos: p, facing, seatH: STOOL_H, exit: [out, { x: out.x, z: 5.0 }, { x: -0.85, z: 5.0 }, { x: -0.85, z: AISLE_B }], aisle: 'B', area: 'Break Room' };
});
const standAt = (x: number, z: number, facing: number, exit: P[]): BreakSpot =>
  ({ pos: { x, z }, facing, seatH: 0, stand: true, area: 'Break Room', exit, aisle: 'B' });
const toFridgeLane = (x: number, z: number): P[] => [{ x, z: 5.0 }, { x: -0.85, z: 5.0 }, { x: -0.85, z: AISLE_B }];
const breakStand: BreakSpot[] = [
  standAt(-3.95, 4.35, Math.PI, [{ x: -0.85, z: 4.35 }, { x: -0.85, z: AISLE_B }]),
  standAt(-3.6, 7.75, -2.5, toFridgeLane(-3.6, 7.75)),
  standAt(-0.75, 6.1, -1.45, [{ x: -0.85, z: 6.1 }, { x: -0.85, z: AISLE_B }]),
  standAt(-2.75, 4.35, Math.PI, [{ x: -0.85, z: 4.35 }, { x: -0.85, z: AISLE_B }]),
  standAt(-1.35, 7.85, -1.97, toFridgeLane(-1.35, 7.85)),
];

/**
 * Every spot a bot can take a break in. The order spreads people out: the first few
 * picks land in different corners of the lounge and the break room, and the reading
 * nook only fills up last.
 */
export const BREAK_SPOTS: BreakSpot[] = [];
{
  const groups: BreakSpot[][] = [
    [sofaSeats[0][1], sofaSeats[0][3], sofaSeats[0][0], sofaSeats[0][2]],
    [stoolSeats[0], breakStand[0], stoolSeats[2], breakStand[3]],
    [sofaSeats[3][2], sofaSeats[3][0], sofaSeats[3][3], sofaSeats[3][1]],
    [breakStand[1], stoolSeats[1], breakStand[2], breakStand[4]],
    [sofaSeats[1][2], sofaSeats[1][0], sofaSeats[1][3], sofaSeats[1][1]],
    [loungeStand[0], loungeStand[1]],
    [sofaSeats[2][1], sofaSeats[2][3], sofaSeats[2][0], sofaSeats[2][2]],
  ];
  for (let i = 0; groups.some((g) => i < g.length); i++) for (const g of groups) if (i < g.length) BREAK_SPOTS.push(g[i]);
  BREAK_SPOTS.push(...nookSeats);
}
/** Kept for code that wants every lounge-ish seat (the band check, tests). */
export const LOUNGE_SEATS: Seat[] = BREAK_SPOTS;

const taken = new Map<BreakSpot, string>();
/** Claim the best free break spot for a bot (or keep the one it already has). */
export function claimBreakSpot(botId: string): BreakSpot {
  for (const [spot, id] of taken) if (id === botId) return spot;
  const free = BREAK_SPOTS.find((s) => !taken.has(s)) ?? BREAK_SPOTS[TEAM.findIndex((m) => m.botId === botId) % BREAK_SPOTS.length];
  taken.set(free, botId);
  return free;
}
/** Give a bot's break spot back when it heads to its desk. */
export function releaseBreakSpot(botId: string): void {
  for (const [spot, id] of taken) if (id === botId) taken.delete(spot);
}

/** Path between two seats via the aisles. */
export function pathBetween(from: Seat, to: Seat): P[] {
  const out: P[] = [...from.exit];
  const a = from.exit[from.exit.length - 1] ?? from.pos;
  const b = to.exit[to.exit.length - 1] ?? to.pos;
  if (from.aisle !== to.aisle) {
    // pick the gap that makes the trip shortest
    let best = GAPS[0];
    let bestD = Infinity;
    for (const g of GAPS) {
      const d = Math.abs(a.x - g) + Math.abs(b.x - g);
      if (d < bestD) { bestD = d; best = g; }
    }
    const za = from.aisle === 'A' ? AISLE_A : AISLE_B;
    const zb = to.aisle === 'A' ? AISLE_A : AISLE_B;
    out.push({ x: best, z: za }, { x: best, z: zb });
  }
  out.push({ x: b.x, z: b.z });
  for (let i = to.exit.length - 2; i >= 0; i--) out.push(to.exit[i]);
  out.push(to.pos);
  // drop consecutive duplicates
  return out.filter((p, i) => i === 0 || Math.hypot(p.x - out[i - 1].x, p.z - out[i - 1].z) > 1e-3);
}
