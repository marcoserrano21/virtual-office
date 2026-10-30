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

// Rug palette: muted terracotta, cream, sage and friends.
const R = {
  terra: ['#c89279', '#9d634b'],
  sage: ['#a3ad8f', '#6f7b5e'],
  cream: ['#e6d9c2', '#b3a185'],
  rose: ['#c9a092', '#94685a'],
  ochre: ['#cfa864', '#8f6e33'],
  slate: ['#8e9ba4', '#5c6a73'],
  olive: ['#9c9670', '#68633f'],
  clay: ['#b98d72', '#7f5a44'],
  oat: ['#d8c8aa', '#a08b68'],
  moss: ['#8c9a7c', '#5a6650'],
  blush: ['#d4b2a1', '#9a7564'],
  sand: ['#d6bf98', '#97805a'],
  stone: ['#b3aa9c', '#7a7064'],
  plum: ['#a58a8e', '#6e5559'],
};

function z(id: string, label: string | null, rect: Rect, c: string[], kind: ZoneKind, row: Zone['row']): Zone {
  return { id, label, rect, rug: c[0], ink: c[1], kind, row, band: row === 'middle' ? 1.05 : 1.1 };
}

export const ZONES: Zone[] = [
  z('Corner Office', 'Corner Office', { x0: -14.7, z0: -9.7, x1: -9.8, z1: -4.75 }, R.oat, 'dept', 'back'),
  z('Product HQ', 'Product HQ', { x0: -9.2, z0: -9.75, x1: -5.6, z1: -4.6 }, R.terra, 'dept', 'back'),
  z('The Big Desk', 'The Big Desk', { x0: -5.2, z0: -9.75, x1: -1.3, z1: -4.6 }, R.sage, 'dept', 'back'),
  z('Coin Counting', 'Coin Counting', { x0: -0.9, z0: -9.75, x1: 2.9, z1: -4.6 }, R.ochre, 'dept', 'back'),
  z('Ops Deck', 'Ops Deck', { x0: 3.3, z0: -9.75, x1: 6.9, z1: -4.6 }, R.slate, 'dept', 'back'),
  z('Bot Lab', 'Bot Lab', { x0: 7.3, z0: -9.75, x1: 14.75, z1: -4.6 }, R.stone, 'dept', 'back'),
  z('Megaphone Row', 'Megaphone Row', { x0: -14.75, z0: -3.4, x1: -7.2, z1: 1.9 }, R.rose, 'dept', 'middle'),
  z('Gadget Garage', 'Gadget Garage', { x0: -6.3, z0: -3.4, x1: -0.9, z1: 1.9 }, R.olive, 'dept', 'middle'),
  z('Swatch Studio', 'Swatch Studio', { x0: -0.5, z0: -3.4, x1: 3.5, z1: 1.9 }, R.blush, 'dept', 'middle'),
  z('Number Nook', 'Number Nook', { x0: 3.9, z0: -3.4, x1: 6.9, z1: 1.9 }, R.clay, 'dept', 'middle'),
  z('Rulebook Room', 'Rulebook Room', { x0: 7.3, z0: -3.4, x1: 10.3, z1: 1.9 }, R.moss, 'dept', 'middle'),
  z('Far-Look Tower', 'Far-Look Tower', { x0: 11.2, z0: -3.4, x1: 14.75, z1: 1.9 }, R.plum, 'dept', 'middle'),
  z('Lounge', 'Lounge', { x0: -14.75, z0: 3.1, x1: -5.2, z1: 9.75 }, R.cream, 'lounge', 'front'),
  z('Break Room', 'Break Room', { x0: -4.8, z0: 3.1, x1: 0.6, z1: 9.75 }, R.sand, 'break', 'front'),
  z('Scoop Station', 'Scoop Station', { x0: 1.0, z0: 3.1, x1: 9.0, z1: 9.75 }, R.terra, 'dept', 'front'),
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
  'Product HQ': [-7.4],
  'The Big Desk': [-3.25],
  'Coin Counting': [1.0],
  'Ops Deck': [5.1],
  'Bot Lab': [8.6, 10.4],
  'Megaphone Row': spread(-14.75, -7.2, 4),
  'Gadget Garage': spread(-6.3, -0.9, 3),
  'Swatch Studio': spread(-0.5, 3.5, 2),
  'Number Nook': [5.4],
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
export const LOUNGE_SEATS: Seat[] = [];
{
  // Fill seats in an order that spreads people over all four sofas.
  const per = 5;
  for (let i = 0; i < per; i++) {
    for (const s of SOFAS) {
      const dir = Math.sin(s.facing); // +1 faces +x
      const sz = s.z0 + 0.38 + i * ((s.z1 - s.z0 - 0.76) / (per - 1));
      const sx = s.x + dir * 0.08;
      const lane = s.x + dir * 0.78;
      LOUNGE_SEATS.push({ pos: { x: sx, z: sz }, facing: s.facing, seatH: SOFA_H, exit: [{ x: lane, z: sz }, { x: lane, z: AISLE_B }], aisle: 'B' });
    }
  }
}

export function loungeSeatFor(botId: string): Seat {
  const idx = TEAM.filter((m) => !m.lead).findIndex((m) => m.botId === botId);
  return LOUNGE_SEATS[(idx < 0 ? 0 : idx) % LOUNGE_SEATS.length];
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
