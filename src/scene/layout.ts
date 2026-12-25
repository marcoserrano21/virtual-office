// Floor plan. Units are roughly "a person is 1 unit tall".
// Floor spans x -18..18 and z -12..10. Back wall at z=-12, left wall at x=-18.
// Back row: Marco's glass corner office (the founder office, the biggest room), ten
// private C-suite offices with glass fronts at z=-6.9, and Killua's corner office at the
// far right end (1.4.0), a step below Marco's and a step above the C-suite.
// Two walking aisles: A at z=-6.2 (back) and B at z=2.5 (front),
// linked by two gaps through the open-plan pods at x=-10.1 and x=9.1.

import { TEAM, byKey, type DeskZone } from '../team';

export interface P { x: number; z: number }
export interface Rect { x0: number; z0: number; x1: number; z1: number }

export const FLOOR = { x0: -18, z0: -12, x1: 18, z1: 10 };
export const WALL_H = 3;
/** 1.5.0: the lobby and main door, outside the floor on the +z side, in front of the Scoop Station. */
export const LOBBY = { x0: 0.8, x1: 5.2, z0: FLOOR.z1, z1: 13.2 };
export const AISLE_A = -6.2;
export const AISLE_B = 2.5;
export const GAPS = [-10.1, 9.1];

export type ZoneKind = 'dept' | 'office' | 'lounge' | 'break' | 'decor';
export interface Zone {
  id: string;
  label: string | null;
  rect: Rect;
  rug: string;
  ink: string;
  /** 2.3 (spec 1.17): the lettering ink, dark enough for 7:1 on the pile in the texture */
  text: string;
  kind: ZoneKind;
  row: 'back' | 'middle' | 'front';
  /** depth of the lettering band at the front (+z) edge of the rug */
  band: number;
}

// Rug palette: four colors, no more. Zones read by layout, signage and the carpet
// lettering, not by color. Neighbors never share a color. [pile, border ink, lettering ink]
// 2.3 (spec 1.17): the lettering ink is the border ink darkened to 7:1 on the pile (was 2.5 to 3.4:1).
export const RUG = {
  oat: ['#dccfb6', '#7f6a4a', '#473b29'],
  clay: ['#c4927a', '#7e4f3b', '#160e0a'],
  sage: ['#a6ae93', '#5c6650', '#1d2019'],
  stone: ['#bdb3a4', '#6b6154', '#2c2823'],
  /** Killua's office only: a muted lake blue, the one cool accent on the floor */
  lake: ['#a9b7ba', '#4f6268', '#222b2d'],
};
const R = RUG;

function z(id: string, label: string | null, rect: Rect, c: string[], kind: ZoneKind, row: Zone['row']): Zone {
  return { id, label, rect, rug: c[0], ink: c[1], text: c[2] ?? c[1], kind, row, band: row === 'middle' ? 1.05 : kind === 'office' ? 0.95 : 1.1 };
}

// Marco's corner office: glass on the right (x=-12.5) and the front (z=-6.9).
export const GLASS = { x: -12.5, z: -6.9, doorX0: -14.1, doorX1: -13.0 };

// The ten C-suite offices, left to right. Each is 2.65 wide (3.05 before 1.4.0, narrowed
// to make room for Killua's corner office) with a glass front, low side partitions, and a
// door gap on the right of the glass.
export const OFFICE_W = 2.65;
export const OFFICE_X0 = GLASS.x;
export const OFFICE_ORDER: DeskZone[] = ['CEO Office', 'CMO Office', 'COO Office', 'CFO Office', 'CTO Office', 'CDO Office', 'CIRO Office', 'CAIO Office', 'CAO Office', 'CCO Office'];
export const OFFICES = OFFICE_ORDER.map((id, i) => {
  const cx = OFFICE_X0 + OFFICE_W * (i + 0.5);
  return { id, cx, x0: cx - OFFICE_W / 2, x1: cx + OFFICE_W / 2, doorX0: cx + 0.42, doorX1: cx + 1.17 };
});
/** Killua's corner office: from the last C-suite office to the right edge. Door on the left of the glass. */
export const KILLUA_OFFICE = (() => {
  const x0 = OFFICE_X0 + OFFICE_W * OFFICE_ORDER.length, x1 = FLOOR.x1;
  return { id: 'Killua Office' as DeskZone, cx: (x0 + x1) / 2, x0, x1, doorX0: x0 + 0.35, doorX1: x0 + 1.15 };
})();
/** Every walled office with a glass front, for seats and doors. */
export const ALL_OFFICES = [...OFFICES, KILLUA_OFFICE];
const OFFICE_RUGS = [R.clay, R.sage, R.stone, R.oat];

export const ZONES: Zone[] = [
  z('Corner Office', 'Founder', { x0: -17.7, z0: -11.75, x1: -12.8, z1: -7.15 }, R.oat, 'dept', 'back'),
  ...OFFICES.map((o, i) => z(o.id, o.id.replace(' Office', ''), { x0: o.x0 + 0.22, z0: -11.6, x1: o.x1 - 0.22, z1: -7.15 }, OFFICE_RUGS[i % 4], 'office', 'back')),
  z('Killua Office', 'Lead Bot and\nWorkforce Coordinator', { x0: KILLUA_OFFICE.x0 + 0.22, z0: -11.7, x1: KILLUA_OFFICE.x1 - 0.22, z1: -7.15 }, R.lake, 'office', 'back'),
  z('Marketing', 'Marketing', { x0: -17.75, z0: -5.5, x1: -10.6, z1: 1.9 }, R.sage, 'dept', 'middle'),
  // Phase 1: Product splits in two so Izuku gets an Operations desk of his own
  z('Product', 'Product', { x0: -9.6, z0: -5.5, x1: -7.8, z1: 1.9 }, R.clay, 'dept', 'middle'),
  z('Operations', 'Operations', { x0: -7.4, z0: -5.5, x1: -5.6, z1: 1.9 }, R.stone, 'dept', 'middle'),
  z('Clients', 'Clients', { x0: -5.2, z0: -5.5, x1: -2.4, z1: 1.9 }, R.oat, 'dept', 'middle'),
  z('Engineering', 'Engineering', { x0: -2.0, z0: -5.5, x1: 2.4, z1: 1.9 }, R.stone, 'dept', 'middle'),
  z('Design', 'Design', { x0: 2.8, z0: -5.5, x1: 8.6, z1: 1.9 }, R.clay, 'dept', 'middle'),
  z('Bot Lab', 'Bot Lab', { x0: 9.6, z0: -5.5, x1: 17.75, z1: 1.9 }, R.sage, 'dept', 'middle'),
  z('Lounge', 'Lounge', { x0: -17.25, z0: 3.1, x1: -7.7, z1: 9.75 }, R.clay, 'lounge', 'front'),
  z('Cafe', 'Cafe', { x0: -7.3, z0: 3.1, x1: -1.9, z1: 9.75 }, R.oat, 'break', 'front'),
  z('Scoop Station', 'Scoop Station', { x0: -1.0, z0: 3.1, x1: 7.0, z1: 9.75 }, R.sage, 'dept', 'front'),
  // 1.4.0: the meeting room takes the old library corner, the library takes the old nook
  z('Meeting Room', 'Meeting Room', { x0: 7.5, z0: 3.1, x1: 12.6, z1: 9.75 }, R.stone, 'decor', 'front'),
  z('Library', 'Library', { x0: 13.1, z0: 3.1, x1: 17.75, z1: 9.75 }, R.clay, 'decor', 'front'),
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

// Offices: desk at z=-9.85, chair behind it. Pods: desk at -1.0, chair at -1.62.
export const OFFICE_DESK_Z = -9.85;
export const POD_DESK_Z = -1.0;
const CHAIR_OFF = 0.62;

function spread(x0: number, x1: number, n: number): number[] {
  const step = (x1 - x0) / n;
  return Array.from({ length: n }, (_, i) => x0 + step * (i + 0.5));
}

export const POD_DESK_X: Partial<Record<DeskZone, number[]>> = {
  Marketing: spread(-17.75, -10.6, 4),
  Product: [-8.7],
  Operations: [-6.5],
  Clients: [-4.5, -3.1],
  Engineering: [-1.3, 0.1, 1.5],
  Design: spread(2.8, 8.6, 4), // Phase 1: four desks with Clip Bot
  'Bot Lab': [11.2, 14.8],
  'Scoop Station': [5.3],
};

export const DESKS: DeskSpec[] = [];
export const SEATS = new Map<string, Seat>(); // botId -> desk seat

function deskSeat(zoneId: DeskZone, x: number, w: number): { desk: DeskSpec; seat: Seat } {
  const zone = zoneById(zoneId);
  let deskZ: number;
  let seat: Seat;
  if (zone.kind === 'office') {
    const o = ALL_OFFICES.find((oo) => oo.id === zoneId)!;
    deskZ = OFFICE_DESK_Z;
    const sz = deskZ - CHAIR_OFF;
    const door = (o.doorX0 + o.doorX1) / 2;
    seat = { pos: { x, z: sz }, facing: 0, seatH: CHAIR_H, exit: [{ x: door, z: sz }, { x: door, z: AISLE_A }], aisle: 'A' };
  } else if (zone.row === 'middle') {
    deskZ = POD_DESK_Z;
    const sz = deskZ - CHAIR_OFF;
    seat = { pos: { x, z: sz }, facing: 0, seatH: CHAIR_H, exit: [{ x, z: AISLE_A }], aisle: 'A' };
  } else {
    // Scoop Station desk sits in the front row, chair faces the camera side.
    deskZ = 5.1;
    const sz = deskZ - CHAIR_OFF;
    seat = { pos: { x, z: sz }, facing: 0, seatH: CHAIR_H, exit: [{ x, z: AISLE_B }], aisle: 'B' };
  }
  seat.deskItem = { x: x - w / 2 + 0.2, y: DESK_H + 0.02, z: deskZ + 0.05, rot: 0.4 };
  if (zoneId === KILLUA_OFFICE.id) seat.deskItem.x = x + w / 2 - 0.25;
  const desk: DeskSpec = { x, z: deskZ, w, big: zone.kind === 'office', zone: zoneId };
  return { desk, seat };
}

{
  const byZone = new Map<DeskZone, string[]>();
  for (const m of TEAM) {
    if (m.lead) continue;
    byZone.set(m.desk, [...(byZone.get(m.desk) ?? []), m.botId]);
  }
  for (const [zoneId, ids] of byZone) {
    const office = ALL_OFFICES.find((o) => o.id === zoneId);
    const killua = zoneId === KILLUA_OFFICE.id;
    const xs = killua ? [KILLUA_OFFICE.cx + 0.25] : office ? [office.cx - 0.3] : POD_DESK_X[zoneId] ?? [0];
    if (ids.length > xs.length) throw new Error(`Desk capacity exceeded: ${zoneId}`);
    ids.forEach((id, i) => {
      const { desk, seat } = deskSeat(zoneId, xs[i], killua ? 1.55 : office ? 1.3 : 1.2);
      DESKS.push(desk);
      SEATS.set(id, seat);
    });
  }
}

// Marco's desk and the spots where bots stand to hand him work.
export const MARCO_DESK = { x: -15.4, z: -10.0, w: 1.9 };
export const MARCO_SEAT: Seat = {
  pos: { x: MARCO_DESK.x, z: MARCO_DESK.z - CHAIR_OFF - 0.05 },
  facing: 0,
  seatH: CHAIR_H,
  exit: [],
  aisle: 'A',
  deskItem: { x: MARCO_DESK.x + 0.6, y: DESK_H + 0.02, z: MARCO_DESK.z + 0.1, rot: -0.3 },
};
const DOOR: P = { x: (GLASS.doorX0 + GLASS.doorX1) / 2, z: -7.45 };
export const HANDOFF_SPOTS: Seat[] = [-0.75, 0, 0.75].map((dx) => ({
  pos: { x: MARCO_DESK.x + dx, z: MARCO_DESK.z + 0.85 },
  facing: Math.PI,
  seatH: 0,
  exit: [{ x: MARCO_DESK.x + dx, z: -8.25 }, DOOR, { x: DOOR.x, z: AISLE_A }],
  aisle: 'A',
}));

// Lounge: four 5-seat sofas facing each other in pairs across two coffee tables.
export const SOFAS: { x: number; z0: number; z1: number; facing: number }[] = [
  { x: -16.45, z0: 3.95, z1: 7.75, facing: Math.PI / 2 },
  { x: -13.05, z0: 3.95, z1: 7.75, facing: -Math.PI / 2 },
  { x: -11.95, z0: 3.95, z1: 7.75, facing: Math.PI / 2 },
  { x: -8.55, z0: 3.95, z1: 7.75, facing: -Math.PI / 2 },
];
export const COFFEE_TABLES = [
  { x: -14.75, z: 5.85 },
  { x: -10.25, z: 5.85 },
];
export const SOFA_H = 0.24;
export type BreakArea = 'Lounge' | 'Cafe' | 'Library' | 'Killua Office' | 'Reception' | 'Portal';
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
// in the cafe on the left side, facing the table.
export const TVS: { x: number; z: number; facing: number }[] = [
  { x: -14.75, z: 3.42, facing: 0 },
  { x: -10.25, z: 3.42, facing: 0 },
  { x: -6.95, z: 6.55, facing: Math.PI / 2 },
];

// Lounge standing spots: behind each coffee table, watching that TV.
const loungeStand: BreakSpot[] = [
  { pos: { x: -14.75, z: 7.95 }, facing: Math.PI, seatH: 0, stand: true, area: 'Lounge', exit: [{ x: -13.83, z: 7.95 }, { x: -13.83, z: AISLE_B }], aisle: 'B' },
  { pos: { x: -9.85, z: 8.05 }, facing: Math.PI, seatH: 0, stand: true, area: 'Lounge', exit: [{ x: -9.33, z: 8.05 }, { x: -9.33, z: AISLE_B }], aisle: 'B' },
];

// Library quiet nook armchairs: exit forward, then straight out to aisle B. Only used
// when the lounge and cafe are full.
export const NOOK_CHAIRS = [
  { x: 14.3, z: 7.4, facing: 2.5 },
  { x: 16.3, z: 7.3, facing: -2.5 },
];
const nookSeats: BreakSpot[] = NOOK_CHAIRS.map((c) => {
  const fx = Math.sin(c.facing), fz = Math.cos(c.facing);
  const pos = { x: c.x + fx * 0.08, z: c.z + fz * 0.08 };
  const lane = { x: c.x + fx * 0.7, z: c.z + fz * 0.7 };
  return { pos, facing: c.facing, seatH: SOFA_H, exit: [lane, { x: lane.x, z: AISLE_B }], aisle: 'B', area: 'Library' };
});

// Cafe: three stools around the round table, plus standing spots at the coffee bar,
// by the fridge, and around the TV.
export const BREAK_TABLE = { x: -4.9, z: 6.3 };
/** walkway on the right side of the cafe, by the fridge */
const BREAK_LANE = -3.35;
export const STOOL_H = 0.34;
export const STOOLS: P[] = [0, 1, 2].map((i) => {
  const a = i * 2.1 + 0.5;
  return { x: BREAK_TABLE.x + Math.cos(a) * 0.85, z: BREAK_TABLE.z + Math.sin(a) * 0.85 };
});
const stoolSeats: BreakSpot[] = STOOLS.map((p) => {
  const facing = Math.atan2(BREAK_TABLE.x - p.x, BREAK_TABLE.z - p.z);
  // step straight back from the table first, then to the walkway by the fridge
  const out = { x: p.x - Math.sin(facing) * 0.45, z: p.z - Math.cos(facing) * 0.45 };
  return { pos: p, facing, seatH: STOOL_H, exit: [out, { x: out.x, z: 5.0 }, { x: BREAK_LANE, z: 5.0 }, { x: BREAK_LANE, z: AISLE_B }], aisle: 'B', area: 'Cafe' };
});
const standAt = (x: number, z: number, facing: number, exit: P[]): BreakSpot =>
  ({ pos: { x, z }, facing, seatH: 0, stand: true, area: 'Cafe', exit, aisle: 'B' });
const toFridgeLane = (x: number, z: number): P[] => [{ x, z: 5.0 }, { x: BREAK_LANE, z: 5.0 }, { x: BREAK_LANE, z: AISLE_B }];
const breakStand: BreakSpot[] = [
  standAt(-6.45, 4.35, Math.PI, [{ x: BREAK_LANE, z: 4.35 }, { x: BREAK_LANE, z: AISLE_B }]),
  standAt(-6.1, 7.75, -2.5, toFridgeLane(-6.1, 7.75)),
  standAt(-3.25, 6.1, -1.45, [{ x: BREAK_LANE, z: 6.1 }, { x: BREAK_LANE, z: AISLE_B }]),
  standAt(-5.25, 4.35, Math.PI, [{ x: BREAK_LANE, z: 4.35 }, { x: BREAK_LANE, z: AISLE_B }]),
  standAt(-3.85, 7.85, -1.97, toFridgeLane(-3.85, 7.85)),
];

// 1.8.0: standing spots in the library, browsing the low shelves and the tall bookcase, so
// the library gets visitors too (before, only the two nook armchairs, and only when the
// lounge and cafe were full). Exits go through the lane between the low shelves (x 15.35).
const LIB_LANE = 15.35;
const libraryStand: BreakSpot[] = [
  { pos: { x: 13.85, z: 4.3 }, facing: Math.PI, seatH: 0, stand: true, area: 'Library', exit: [{ x: LIB_LANE, z: 4.3 }, { x: LIB_LANE, z: AISLE_B }], aisle: 'B' },
  { pos: { x: 16.95, z: 4.3 }, facing: Math.PI, seatH: 0, stand: true, area: 'Library', exit: [{ x: LIB_LANE, z: 4.3 }, { x: LIB_LANE, z: AISLE_B }], aisle: 'B' },
  { pos: { x: 16.75, z: 5.75 }, facing: Math.PI / 2, seatH: 0, stand: true, area: 'Library', exit: [{ x: LIB_LANE, z: 5.75 }, { x: LIB_LANE, z: AISLE_B }], aisle: 'B' },
];

/**
 * Every spot a bot can take a break in. The order spreads people out: the first few
 * picks land in different corners of the lounge and the cafe, and the reading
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
    // 1.8.0: the library joins the rotation (browsing first, then the nook armchairs)
    [libraryStand[0], nookSeats[0], libraryStand[2], nookSeats[1], libraryStand[1]],
  ];
  for (let i = 0; groups.some((g) => i < g.length); i++) for (const g of groups) if (i < g.length) BREAK_SPOTS.push(g[i]);
}
/**
 * Killua's own armchair, in his corner office. He takes his breaks there instead of the
 * lounge, so his avatar is always in his office unless he is walking a handoff to Marco.
 */
export const KILLUA_ID = byKey('killua')!.botId;
export const KILLUA_CHAIR = { x: FLOOR.x1 - 0.75, z: -8.85, facing: -Math.PI / 2 };
const killuaDoor = (KILLUA_OFFICE.doorX0 + KILLUA_OFFICE.doorX1) / 2;
export const KILLUA_SPOT: BreakSpot = {
  pos: { x: KILLUA_CHAIR.x - 0.08, z: KILLUA_CHAIR.z }, facing: KILLUA_CHAIR.facing, seatH: SOFA_H, area: 'Killua Office', aisle: 'A',
  exit: [{ x: KILLUA_CHAIR.x - 0.75, z: KILLUA_CHAIR.z }, { x: killuaDoor, z: KILLUA_CHAIR.z }, { x: killuaDoor, z: AISLE_A }],
};
/**
 * 1.8.0: Yor's spot at the front desk. The reception desk sits in the lobby just inside the
 * main doors (see world.ts, "main door and lobby"). Yor stands beside it, facing the doors,
 * ready for whoever walks in. Like Killua's armchair, it is where she spends any time she
 * isn't at her own desk for real work: a real working, waiting, blocked or error status
 * still sends her to her Clients desk. Ambient placement only, never a status.
 */
export const YOR_ID = byKey('yor')!.botId;
export const RECEPTION_DESK = { x: LOBBY.x0 + 0.95, z: LOBBY.z0 + 1.4, w: 1.2 };
/** Walkway from the lobby into the floor: up the right of the research wall, past the Scoop Station desk. */
const RECEPTION_LANE_X = 6.45;
export const RECEPTION_SPOT: BreakSpot = {
  pos: { x: RECEPTION_DESK.x + RECEPTION_DESK.w / 2 + 0.27, z: RECEPTION_DESK.z - 0.2 }, facing: 0.2, seatH: 0, stand: true, area: 'Reception', aisle: 'B',
  exit: [{ x: 3.0, z: LOBBY.z0 + 0.3 }, { x: 3.0, z: 9.0 }, { x: RECEPTION_LANE_X, z: 9.0 }, { x: RECEPTION_LANE_X, z: AISLE_B }],
};
/** Bots with a break spot of their own. */
const portalHost = (x: number, z: number, facing: number): BreakSpot => ({ pos: { x, z }, facing, seatH: 0, stand: true, area: 'Portal', aisle: 'B', exit: [{ x: x < LOBBY.x0 ? LOBBY.x0 + 0.55 : LOBBY.x1 - 0.55, z: 11.8 }, { x: 3.0, z: 11.8 }, { x: 3.0, z: AISLE_B }] });
const HOME_SPOTS = new Map<string, BreakSpot>([
  [KILLUA_ID, KILLUA_SPOT], [YOR_ID, RECEPTION_SPOT],
  // Portal rooms are staffed from inside, visible through the glass from the lobby.
  [byKey('fern')!.botId, portalHost(-2.15, 12.05, Math.PI / 2)],
  [byKey('armin')!.botId, portalHost(-3.35, 11.05, Math.PI / 2)],
  [byKey('kafka')!.botId, portalHost(8.15, 12.05, -Math.PI / 2)],
  [byKey('nanami')!.botId, portalHost(9.35, 11.05, -Math.PI / 2)],
]);
/** True when a bot has a spot of its own (Killua's armchair, Yor's front desk). They don't stroll. */
export const hasHomeSpot = (botId: string) => HOME_SPOTS.has(botId);

/**
 * Reserved for the future web chat with Yor (1.4.0): a small two-seat table in the corner
 * of the meeting room, by the whiteboard wall. Only furniture today; no chat is built and
 * nothing here reads or shows messages. See docs/decisions/0001-palette-and-layout-140.md.
 */
export const YOR_CHAT_SPOT = { x: 8.4, z: 7.55 };
/** The meeting table (six chairs) in the meeting room. */
export const MEETING_TABLE = { x: 10.45, z: 5.9, w: 2.2, d: 0.9 };

/** Kept for code that wants every lounge-ish seat (the band check, tests). */
export const LOUNGE_SEATS: Seat[] = [...BREAK_SPOTS, KILLUA_SPOT, RECEPTION_SPOT];

const taken = new Map<BreakSpot, string>();
/** Claim the best free break spot for a bot (or keep the one it already has). */
export function claimBreakSpot(botId: string): BreakSpot {
  const home = HOME_SPOTS.get(botId);
  if (home) return home;
  for (const [spot, id] of taken) if (id === botId) return spot;
  const free = BREAK_SPOTS.find((s) => !taken.has(s)) ?? BREAK_SPOTS[TEAM.findIndex((m) => m.botId === botId) % BREAK_SPOTS.length];
  taken.set(free, botId);
  return free;
}
/**
 * 1.8.0, ambient life: move a bot on a break to a free spot in a different break area
 * (lounge, cafe or library). pick(n) chooses among the n candidates (0..n-1), so callers
 * decide the randomness and tests can pin it. Returns null (and keeps the old spot) when
 * the bot has a home spot or nothing else is free.
 */
export function claimOtherBreakSpot(botId: string, pick: (n: number) => number): BreakSpot | null {
  if (HOME_SPOTS.has(botId)) return null;
  let cur: BreakSpot | null = null;
  for (const [spot, id] of taken) if (id === botId) cur = spot;
  const free = BREAK_SPOTS.filter((s) => !taken.has(s) && s.area !== cur?.area);
  if (!free.length) return null;
  const next = free[Math.max(0, Math.min(free.length - 1, Math.floor(pick(free.length))))];
  if (cur) taken.delete(cur);
  taken.set(next, botId);
  return next;
}
/** Who holds which break spot, for tests. */
export function breakSpotOf(botId: string): BreakSpot | null {
  const home = HOME_SPOTS.get(botId);
  if (home) return home;
  for (const [spot, id] of taken) if (id === botId) return spot;
  return null;
}
/** Give a bot's break spot back when it heads to its desk. */
export function releaseBreakSpot(botId: string): void {
  for (const [spot, id] of taken) if (id === botId) taken.delete(spot);
}

/**
 * 1.8.0: how much sideways room a walker has at a point, for the personal-space sidestep
 * (crowd.ts). The two aisles and the two gaps between them are open floor, corners
 * included, so walkers may drift up to MAX_SIDE there to pass each other. Anywhere else
 * (lanes between furniture, doors) the walker's own segment decides.
 */
export function openFloorAt(x: number, z: number): number {
  const onA = Math.abs(z - AISLE_A) < 0.06 && x > FLOOR.x0 + 0.8 && x < FLOOR.x1 - 0.8;
  const onB = Math.abs(z - AISLE_B) < 0.06 && x > FLOOR.x0 + 0.8 && x < FLOOR.x1 - 0.8;
  const inGap = GAPS.some((g) => Math.abs(x - g) < 0.06) && z > AISLE_A - 0.06 && z < AISLE_B + 0.06;
  return onA || onB ? 0.85 : inGap ? 0.7 : 0;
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

// ---------- 1.5.0: meetings and handoffs (the optional `with` field) ----------

/** East of the meeting table: the lane bots use to reach the chairs from aisle B. */
const MEETING_LANE_X = MEETING_TABLE.x + 2.0;
/** The six meeting chairs as seats, in the order planGatherings hands them out. */
export const MEETING_SEATS: Seat[] = [0, 0.7, -0.7].flatMap((dx) => {
  const t = MEETING_TABLE;
  const x = t.x + dx;
  const back: Seat = {
    pos: { x, z: t.z - 0.7 }, facing: 0, seatH: CHAIR_H, aisle: 'B',
    exit: [{ x, z: t.z - 1.35 }, { x: MEETING_LANE_X, z: t.z - 1.35 }, { x: MEETING_LANE_X, z: AISLE_B }],
  };
  const front: Seat = {
    pos: { x, z: t.z + 0.7 }, facing: Math.PI, seatH: CHAIR_H, aisle: 'B',
    exit: [{ x, z: t.z + 1.35 }, { x: MEETING_LANE_X, z: t.z + 1.35 }, { x: MEETING_LANE_X, z: AISLE_B }],
  };
  return [back, front];
});

/**
 * Visitor places in front of a host's desk. 1.8.0: slot 0 stands at the middle of the desk,
 * slots 1 and 2 a step back and to the sides. The old side-by-side row (0, -0.55, +0.55)
 * put the outer visitors of two neighboring pod desks 0.3 apart, shoulder into shoulder.
 * Slots past 2 (more visitors than places) queue one more row back instead of stacking.
 */
const VISIT_ROWS: { dx: number; dz: number }[] = [{ dx: 0, dz: 0 }, { dx: -0.33, dz: 0.6 }, { dx: 0.33, dz: 0.6 }];
/** Each extra row of three sits this far further back (two of the staggered rows above). */
const VISIT_ROW_STEP = 1.2;
function visitOffset(slot: number): { dx: number; dz: number } {
  const s = Math.max(0, Math.floor(slot));
  const r = VISIT_ROWS[s % VISIT_ROWS.length];
  return { dx: r.dx, dz: r.dz + Math.floor(s / VISIT_ROWS.length) * VISIT_ROW_STEP };
}
/** Where a bot stands to hand Marco a folder. Slots past the three by his desk queue a row back. */
export function handoffSpot(slot: number): Seat {
  const s = Math.max(0, Math.floor(slot));
  const base = HANDOFF_SPOTS[s % HANDOFF_SPOTS.length];
  const back = Math.floor(s / HANDOFF_SPOTS.length) * 0.62;
  if (!back) return base;
  return { ...base, pos: { x: base.pos.x, z: base.pos.z + back }, exit: base.exit };
}

/**
 * Where a visitor stands at a host's desk (slot 0 to 2), facing the host across the desk.
 * Marco's desk uses the existing handoff spots.
 */
export function visitSpot(hostId: string, slot: number): Seat | null {
  if (hostId === 'marco') return handoffSpot(slot);
  const host = SEATS.get(hostId);
  if (!host) return null;
  const desk = DESKS.find((d) => Math.abs(d.x - host.pos.x) < 1e-6 && Math.abs(d.z - (host.pos.z + CHAIR_OFF)) < 1e-6);
  if (!desk) return null;
  const off = visitOffset(slot);
  const x = desk.x + off.dx;
  const z = desk.z + 0.75 + off.dz;
  const office = ALL_OFFICES.find((o) => o.id === desk.zone);
  if (office) {
    const door = (office.doorX0 + office.doorX1) / 2;
    return { pos: { x, z }, facing: Math.PI, seatH: 0, exit: [{ x: door, z }, { x: door, z: AISLE_A }], aisle: 'A' };
  }
  if (desk.z === POD_DESK_Z) return { pos: { x, z }, facing: Math.PI, seatH: 0, exit: [{ x, z: AISLE_B }], aisle: 'B' };
  // Scoop Station: the desk sits between the visitor and aisle B, so step around it.
  const side = desk.x - desk.w / 2 - 0.45;
  return { pos: { x, z }, facing: Math.PI, seatH: 0, exit: [{ x: side, z }, { x: side, z: AISLE_B }], aisle: 'B' };
}

// 3.5.1: places Marco can sit, books he can pick up, and the two portal rooms off the
// lobby. Walking into a portal room opens that page (marco-control.ts); Fern hosts the
// Dashboard door and Kafka the Invoicing door as scenery, so the rooms feel staffed.
export interface SitSpot { id: string; label: string; seat: Seat }
export const MARCO_SIT_SPOTS: SitSpot[] = [
  { id: 'cafe', label: 'Sit in the Cafe', seat: stoolSeats[1] },
  { id: 'library', label: 'Sit in the Library', seat: nookSeats[0] },
  { id: 'meeting', label: 'Sit in the Meeting Room', seat: MEETING_SEATS[0] },
];
export interface BookSpot { id: string; label: string; pos: P; facing: number }
export const BOOK_SPOTS: BookSpot[] = [
  { id: 'library-book', label: 'Pick up a book', pos: { x: 15.35, z: 4.15 }, facing: Math.PI },
  { id: 'office-book', label: 'Pick up a book', pos: { x: -17.05, z: -9.4 }, facing: -Math.PI / 2 },
];
export interface PortalRoom { id: 'dashboard' | 'invoicing'; label: string; href: string; hostKey: string; guestKey: string; room: Rect; door: { x: number; z0: number; z1: number }; trigger: Rect }
export const PORTALS: PortalRoom[] = [
  // Expanded wing rooms. The trigger sits deep inside, past the staffed interior,
  // so stepping through the door is a deliberate walk into the page, never a brush
  // past the lobby wall. Production hrefs are the real pages; the preview bundle
  // rewrites them to the labeled sample ops tour (scripts/build-preview.mjs).
  { id: 'dashboard', label: 'Dashboard', href: '/dashboard', hostKey: 'fern', guestKey: 'armin', room: { x0: -4.2, z0: 10.35, x1: LOBBY.x0, z1: 13.2 }, door: { x: LOBBY.x0, z0: 11.35, z1: 12.25 }, trigger: { x0: -3.95, z0: 10.6, x1: 0.2, z1: 12.95 } },
  { id: 'invoicing', label: 'Invoicing', href: '/invoicing', hostKey: 'kafka', guestKey: 'nanami', room: { x0: LOBBY.x1, z0: 10.35, x1: 10.2, z1: 13.2 }, door: { x: LOBBY.x1, z0: 11.35, z1: 12.25 }, trigger: { x0: 5.8, z0: 10.6, x1: 9.95, z1: 12.95 } },
];
