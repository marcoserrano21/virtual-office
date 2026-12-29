import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { P, mat, glow, box, cyl, at } from './materials';
import { woodFloor, rugAtlas, labelAtlas, plasterTexture, fabricTexture, artAtlas, motifKey, MOTIFS, rng, UsageBoard, RUG_PPU, CPU_2D, type RugItem } from './textures';
import { TEAM } from '../team';
import { ResearchWall, TvFeed } from './screens';
import { bakeStatic, flatten, floorOverlay, footprintOf, type Footprint, type Pool, type Spill } from './bake';
import {
  FLOOR, WALL_H, ZONES, DESKS, SEATS, DESK_H, CHAIR_H, GLASS, MARCO_DESK, MARCO_SEAT, SOFAS, COFFEE_TABLES, SOFA_H,
  NOOK_CHAIRS, BREAK_TABLE, STOOLS, STOOL_H, TVS, OFFICES, OFFICE_DESK_Z, KILLUA_OFFICE, KILLUA_CHAIR, YOR_CHAT_SPOT, MEETING_TABLE, OFFICE_W, LOBBY, RECEPTION_DESK, PORTALS,
  type DeskSpec, type Rect,
} from './layout';

export interface World {
  root: THREE.Group;
  usageBoard: UsageBoard;
  /** Set a laptop screen's glow (0 = off). Returns true when anything changed. */
  setScreen(botId: string, level: number, error?: boolean): boolean;
  /** Slow ambient updates (research screens, rack lights, wall clock). Returns true if anything changed. */
  ambient(t: number): boolean;
  /** Objects that sit on a lettering band. Empty means every label is clear. */
  bandViolations: string[];
  drawables: number;
  /** Materials the time-of-day lighting tints: the window sky and the lamp shades. */
  lightMats: { sky: THREE.MeshBasicMaterial; shade: THREE.MeshLambertMaterial };
  /**
   * Dollhouse cutaway for the 360 view. Walls between the camera and the room drop to a
   * low curb, and the C-suite glass and partitions drop to rail height when you look from
   * behind or from the left. Returns true while a wall is still moving (keep drawing).
   */
  cutaway(cam: THREE.Vector3, now: number, instant: boolean): boolean;
  /** Which cut groups are down right now, for tests. */
  cutState(): Record<string, number>;
  /** After-hours lighting: the floor lettering turns light ink (day: dark ink). */
  setFloorLabels(night: boolean): void;
  /** First-person shell: ceiling/beams/lights, front+right walls, readable doors. FP only; birds-eye unchanged. */
  setFirstPerson(on: boolean): void;
}

// ---------- small helpers ----------

function rbox(w: number, h: number, d: number, color: string | THREE.Material, r = 0.03, seg = 1) {
  const m = typeof color === 'string' ? mat(color) : color;
  // A 3 cm round-over is about a pixel at the default zoom, but RoundedBoxGeometry costs
  // 108 triangles to a plain box's 12. Small radii get a plain box, so the baked floor
  // stays cheap for phones (see docs/CURRENT-STATE.md, Perf budget).
  if (r <= 0.03 && seg === 1) return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2)), m);
}
function group(...kids: THREE.Object3D[]) {
  const g = new THREE.Group();
  for (const k of kids) g.add(k);
  return g;
}
function tint(color: string, k: number) {
  return '#' + new THREE.Color(color).multiplyScalar(k).getHexString();
}

const METAL = P.charcoal;

/** 1.5.0: per-office palette and props (the 1.5.0 changelog entry; full notes: git show f9209e6:docs/DESIGN.md). */
interface OfficeStyle { wall: string; trim: string; chair: string; shelf: boolean; plant: boolean; books: boolean; wallPiece?: string }
const OFFICE_STYLE: Record<string, OfficeStyle> = {
  'CEO Office': { wall: '#3b2f4a', trim: '#241d2b', chair: '#2a2230', shelf: true, plant: false, books: true },
  'CMO Office': { wall: '#c9773f', trim: P.charcoal, chair: '#3a3330', shelf: true, plant: true, books: true, wallPiece: 'poster' },
  'COO Office': { wall: '#5f6b4c', trim: P.woodDark, chair: '#6a4e34', shelf: true, plant: false, books: true, wallPiece: 'wallmap' },
  'CFO Office': { wall: '#8f9a84', trim: P.charcoal, chair: '#5a5f55', shelf: true, plant: true, books: false, wallPiece: 'chalkboard' },
  'CTO Office': { wall: '#8a6e52', trim: P.woodDark, chair: '#6b5a48', shelf: true, plant: false, books: false },
  'CDO Office': { wall: '#c9d4dd', trim: P.wood, chair: '#e3dfd6', shelf: true, plant: false, books: false },
  'CIRO Office': { wall: '#e4e4e6', trim: '#9a9a9e', chair: '#8a8a8e', shelf: false, plant: false, books: false },
  'CAIO Office': { wall: '#25304a', trim: '#1a1f2c', chair: '#1f2433', shelf: true, plant: true, books: true },
  'CAO Office': { wall: '#4f7f9a', trim: P.wood, chair: '#d6c8a8', shelf: true, plant: true, books: true, wallPiece: 'seachart' },
  'CCO Office': { wall: '#33405e', trim: P.brass, chair: '#2b3346', shelf: true, plant: true, books: false, wallPiece: 'plaque' },
};
const SHADE_MAT = glow('#f2e4c8', '#ffd9a0', 0.55);
const SCREEN_MARK = new THREE.MeshBasicMaterial({ color: '#000000' });

// ---------- furniture ----------

/** Oak top on a slim black steel frame, oak modesty panel toward the room. */
function desk(w: number, top: string = P.woodLight) {
  const d = 0.62;
  const g = new THREE.Group();
  g.add(at(rbox(w, 0.035, d, top, 0.012), 0, DESK_H - 0.018, 0));
  const legH = DESK_H - 0.035;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) g.add(at(box(0.03, legH, 0.03, METAL), sx * (w / 2 - 0.05), legH / 2, sz * (d / 2 - 0.05)));
    g.add(at(box(0.03, 0.03, d - 0.1, METAL), sx * (w / 2 - 0.05), 0.06, 0));
  }
  g.add(at(box(w - 0.12, 0.2, 0.018, tint(top, 0.86)), 0, DESK_H - 0.15, d / 2 - 0.07));
  return g;
}

/** Upholstered task chair with a black base. Faces +z. */
function chair(color: string) {
  const g = new THREE.Group();
  g.add(at(cyl(0.2, 0.2, 0.025, METAL, 10), 0, 0.02, 0));
  g.add(at(cyl(0.022, 0.022, CHAIR_H - 0.06, METAL, 6), 0, (CHAIR_H - 0.06) / 2 + 0.03, 0));
  g.add(at(rbox(0.44, 0.1, 0.42, color, 0.045, 2), 0, CHAIR_H - 0.02, 0));
  g.add(at(rbox(0.42, 0.36, 0.09, color, 0.04, 2), 0, CHAIR_H + 0.2, -0.2));
  g.add(at(box(0.04, 0.2, 0.03, METAL), 0, CHAIR_H + 0.05, -0.2));
  return g;
}

/** Laptop. The screen is a marker plane, pulled into one shared screens mesh later. */
function laptop(screenId: string | null) {
  const g = new THREE.Group();
  const shell = '#c9c3b9';
  g.add(at(box(0.34, 0.016, 0.23, shell), 0, 0.008, 0));
  const lid = new THREE.Group();
  lid.position.set(0, 0.016, 0.11);
  lid.rotation.x = 0.28;
  lid.add(at(box(0.34, 0.22, 0.012, shell), 0, 0.11, 0));
  if (screenId) {
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.18), SCREEN_MARK);
    screen.position.set(0, 0.11, -0.0075);
    screen.rotation.y = Math.PI;
    screen.userData.screenId = screenId;
    lid.add(screen);
  }
  g.add(lid);
  return g;
}

function mug(color: string) {
  return group(at(cyl(0.035, 0.032, 0.08, color, 10), 0, 0.04, 0));
}

const BOOK_COLS = ['#a8735a', '#8f9c80', '#c4a46a', '#6f7b66', '#d8c9ae', '#6e5a4c', '#ebe2d2', '#9c7b5c'];
function books(seed: number, n = 3) {
  const r = rng(seed);
  const g = new THREE.Group();
  let y = 0;
  for (let i = 0; i < n; i++) {
    const h = 0.03 + r() * 0.02;
    g.add(at(box(0.22 - r() * 0.04, h, 0.16 - r() * 0.03, BOOK_COLS[Math.floor(r() * BOOK_COLS.length)]), (r() - 0.5) * 0.02, y + h / 2, 0, (r() - 0.5) * 0.3));
    y += h;
  }
  return g;
}

/** Leaves share three materials across the whole room. */
const LEAVES = [P.leaf, P.leafDark, P.leafLight];
function leafBall(r: number, color: string) {
  return new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), mat(color));
}

function pot(r: number, h: number, color: string) {
  const g = new THREE.Group();
  g.add(at(cyl(r, r * 0.8, h, color, 10), 0, h / 2, 0));
  g.add(at(cyl(r * 0.92, r * 0.92, 0.012, '#5b4636', 10), 0, h - 0.005, 0));
  return g;
}

/** Big leafy plant (fiddle-leaf feel): layered clusters on a slim trunk. */
function tallPlant(seed: number, potColor: string = P.stoneware, h = 1.55) {
  const r = rng(seed);
  const g = pot(0.2, 0.34, potColor);
  g.add(at(cyl(0.018, 0.024, h * 0.6, P.woodDark, 5), 0, 0.34 + h * 0.3, 0));
  const n = 7;
  for (let i = 0; i < n; i++) {
    const y = 0.34 + h * (0.45 + (i / n) * 0.5);
    const a = r() * Math.PI * 2, d = 0.08 + r() * 0.14;
    g.add(at(leafBall(0.15 + r() * 0.1, LEAVES[i % 3]), Math.cos(a) * d, y, Math.sin(a) * d));
  }
  return g;
}

/** Low, wide bush in a planter. */
function bush(seed: number, potColor: string = P.pot, s = 1) {
  const r = rng(seed);
  const g = pot(0.24 * s, 0.3 * s, potColor);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r();
    g.add(at(leafBall((0.16 + r() * 0.07) * s, LEAVES[i % 3]), Math.cos(a) * 0.12 * s, (0.4 + r() * 0.14) * s, Math.sin(a) * 0.12 * s));
  }
  g.add(at(leafBall(0.2 * s, P.leaf), 0, 0.55 * s, 0));
  return g;
}

/** Snake plant: upright blades. */
function snakePlant(seed: number, potColor: string = P.charcoal) {
  const r = rng(seed);
  const g = pot(0.16, 0.3, potColor);
  for (let i = 0; i < 7; i++) {
    const h = 0.45 + r() * 0.4;
    const blade = box(0.06, h, 0.015, i % 2 ? P.leafDark : P.sageDark);
    const a = r() * Math.PI * 2, d = r() * 0.08;
    blade.position.set(Math.cos(a) * d, 0.3 + h / 2, Math.sin(a) * d);
    blade.rotation.set((r() - 0.5) * 0.3, r() * Math.PI, (r() - 0.5) * 0.3);
    g.add(blade);
  }
  return g;
}

function smallPlant(seed: number, potColor: string = P.stoneware) {
  const r = rng(seed);
  const g = pot(0.06, 0.08, potColor);
  for (let i = 0; i < 3; i++) g.add(at(leafBall(0.05 + r() * 0.02, LEAVES[i]), (r() - 0.5) * 0.06, 0.12 + r() * 0.04, (r() - 0.5) * 0.06));
  return g;
}

/** Sofa along local x, facing +z. One shared fabric material, color baked into vertex colors. */
let FABRIC: THREE.Texture | null = null;
function fabricMat(color: string) {
  FABRIC ??= fabricTexture('#ffffff', 11);
  return mat(color, { map: FABRIC, key: 'fab:' + color });
}
function sofa(len: number, color: string) {
  const fab = fabricMat(color);
  const fabDark = fabricMat(tint(color, 0.88));
  // 3.6.0 cozy pilot: puffy split cushions with deep round-overs, one small
  // terracotta accent pillow. Still baked static geometry, no new materials.
  const g = new THREE.Group();
  g.add(at(rbox(len, 0.18, 0.8, fabDark, 0.07, 2), 0, 0.09, 0));
  const seats = Math.max(1, Math.round(len / 0.85));
  const cw = (len - 0.34) / seats;
  for (let i = 0; i < seats; i++) {
    const x = -((seats - 1) * cw) / 2 + i * cw;
    g.add(at(rbox(cw - 0.03, 0.13, 0.6, fab, 0.06, 2), x, SOFA_H - 0.02, 0.07));
    g.add(at(rbox(cw - 0.03, 0.26, 0.17, fab, 0.07, 2), x, 0.36, -0.29)); // back top ~0.49, below chibi chest
  }
  g.add(at(rbox(0.18, 0.34, 0.8, fabDark, 0.08, 2), -len / 2 + 0.07, 0.28, 0));
  g.add(at(rbox(0.18, 0.34, 0.8, fabDark, 0.08, 2), len / 2 - 0.07, 0.28, 0));
  if (len > 1.4) g.add(at(rbox(0.3, 0.3, 0.11, fabricMat(P.terra), 0.09, 2), -len / 2 + 0.42, 0.44, -0.16));
  return g;
}

function armchair(color: string) {
  return sofa(0.95, color);
}

/** Open shelving: black uprights, oak shelves, books and a few ceramics. */
function shelving(w: number, h: number, seed: number, depth = 0.34) {
  const g = new THREE.Group();
  const r = rng(seed);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.025, h, 0.025, METAL), sx * (w / 2 - 0.015), h / 2, sz * (depth / 2 - 0.015)));
  const shelves = Math.max(2, Math.round(h / 0.42));
  for (let i = 0; i <= shelves; i++) {
    const y = 0.06 + (i / shelves) * (h - 0.1);
    g.add(at(box(w, 0.03, depth, P.wood), 0, y, 0));
    if (i === shelves) break;
    let x = -w / 2 + 0.08;
    while (x < w / 2 - 0.14) {
      const v = r();
      if (v < 0.14) { x += 0.16; continue; }
      if (v < 0.26) {
        const vh = 0.12 + r() * 0.1;
        g.add(at(cyl(0.045, 0.055, vh, r() > 0.5 ? P.stoneware : P.clay, 8), x + 0.06, y + 0.015 + vh / 2, 0));
        x += 0.16;
        continue;
      }
      const run = 3 + Math.floor(r() * 5);
      for (let k = 0; k < run && x < w / 2 - 0.1; k++) {
        const bw = 0.035 + r() * 0.03;
        const bh = 0.18 + r() * 0.12;
        g.add(at(box(bw, bh, 0.22, BOOK_COLS[Math.floor(r() * BOOK_COLS.length)]), x + bw / 2, y + 0.015 + bh / 2, 0.02));
        x += bw + 0.004;
      }
      x += 0.05;
    }
  }
  return g;
}

/** Floor lamp: black stem, linen drum shade that glows a little. No real light. */
function floorLamp(h = 1.5) {
  const g = new THREE.Group();
  g.add(at(cyl(0.16, 0.17, 0.025, METAL, 12), 0, 0.012, 0));
  g.add(at(cyl(0.012, 0.012, h - 0.1, METAL, 5), 0, (h - 0.1) / 2, 0));
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.26, 14), SHADE_MAT), 0, h, 0));
  return g;
}

/** Desk or table lamp with a brass dome. */
function deskLamp() {
  const g = new THREE.Group();
  g.add(at(cyl(0.07, 0.08, 0.02, METAL, 10), 0, 0.01, 0));
  g.add(at(cyl(0.008, 0.008, 0.34, METAL, 5), 0, 0.18, 0));
  g.add(at(cyl(0.03, 0.11, 0.1, P.brass, 12), 0, 0.37, 0));
  g.add(at(new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), SHADE_MAT), 0, 0.319, 0).rotateX(Math.PI / 2));
  return g;
}

function tableLamp() {
  const g = new THREE.Group();
  g.add(at(cyl(0.07, 0.09, 0.22, P.stoneware, 10), 0, 0.11, 0));
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.18, 12), SHADE_MAT), 0, 0.31, 0));
  return g;
}

/**
 * Every piece of art and every living-wall panel samples one atlas through one material,
 * so all of it bakes into a single draw call (see docs/CURRENT-STATE.md, Perf budget).
 */
let ART_MAT: THREE.Material | null = null;
function artPlane(w: number, h: number, key: string) {
  const atlas = artAtlas();
  ART_MAT ??= mat('#ffffff', { map: atlas.texture, key: 'art-atlas' });
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  const q = atlas.cell(key);
  for (let k = 0; k < uv.count; k++) uv.setXY(k, q.u0 + uv.getX(k) * (q.u1 - q.u0), q.v0 + uv.getY(k) * (q.v1 - q.v0));
  return new THREE.Mesh(geo, ART_MAT);
}

/** Framed art: thin black or oak frame with a linen mat. Wall mounted, faces +z. */
function frameArt(w: number, h: number, key: string, frame: string = METAL) {
  const g = new THREE.Group();
  g.add(at(box(w, h, 0.03, frame), 0, 0, 0));
  g.add(at(box(w - 0.04, h - 0.04, 0.01, P.paper), 0, 0, 0.012));
  const pic = artPlane(w * 0.74, h * 0.74, key);
  pic.position.z = 0.019;
  g.add(pic);
  return g;
}

/** Living wall: a planted panel in a slim oak frame with a planter trough. Faces +z. */
function livingWall(w: number, h: number) {
  const g = new THREE.Group();
  g.add(at(box(w + 0.06, h + 0.06, 0.04, P.wood), 0, 0, 0));
  const face = artPlane(w, h, 'living');
  face.position.z = 0.025;
  g.add(face);
  g.add(at(box(w + 0.06, 0.12, 0.16, P.woodDark), 0, -h / 2 - 0.06, 0.06));
  for (let i = 0; i < Math.round(w / 0.3); i++) g.add(at(leafBall(0.09, LEAVES[i % 3]), -w / 2 + 0.15 + i * 0.3, -h / 2 + 0.02, 0.1));
  return g;
}

/** Series for the bot whose desk is in this zone (blank when none). */
const motifFor = (deskZone: string) => {
  const m = TEAM.find((t) => t.desk === deskZone && t.from);
  const k = m ? motifKey(m.from) : '';
  return k in MOTIFS ? k : 'living';
};

/** A wall run with black steel framed windows. Along local x, inner face at z = +0.15. */
function wallRun(len: number, windows: [number, number][], plaster: THREE.Material, sky: THREE.Material) {
  const g = new THREE.Group();
  const sill = 0.85, head = 2.45, T = 0.3;
  const sorted = [...windows].sort((a, b) => a[0] - b[0]);
  let x = -len / 2;
  const seg = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 < 1e-3) return;
    g.add(at(box(x1 - x0, y1 - y0, T, plaster), (x0 + x1) / 2, (y0 + y1) / 2, 0));
  };
  for (const [c, w] of sorted) {
    seg(x, c - w / 2, 0, WALL_H);
    seg(c - w / 2, c + w / 2, 0, sill);
    seg(c - w / 2, c + w / 2, head, WALL_H);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, head - sill), sky);
    pane.position.set(c, (sill + head) / 2, -0.05);
    g.add(pane);
    g.add(at(box(w + 0.04, 0.05, 0.3, P.wood), c, sill + 0.025, 0.04)); // oak sill
    const fy = (sill + head) / 2, fh = head - sill;
    g.add(at(box(w, 0.04, 0.05, METAL), c, head - 0.02, 0.02));
    g.add(at(box(w, 0.03, 0.05, METAL), c, sill + 0.065, 0.02));
    g.add(at(box(0.04, fh, 0.05, METAL), c - w / 2 + 0.02, fy, 0.02));
    g.add(at(box(0.04, fh, 0.05, METAL), c + w / 2 - 0.02, fy, 0.02));
    const cols = Math.max(2, Math.round(w / 0.6));
    for (let i = 1; i < cols; i++) g.add(at(box(0.02, fh, 0.03, METAL), c - w / 2 + (w * i) / cols, fy, 0.02));
    g.add(at(box(w, 0.02, 0.03, METAL), c, sill + fh * 0.68, 0.02));
    x = c + w / 2;
  }
  seg(x, len / 2, 0, WALL_H);
  g.add(at(box(len, 0.1, 0.03, P.wallShade), 0, 0.05, T / 2 + 0.015));
  g.add(at(box(len, 0.04, 0.32, P.wallShade), 0, WALL_H + 0.02, 0));
  return g;
}

function skyMaterial() {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 64;
  const g = c.getContext('2d', CPU_2D)!;
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#cfd8d2');
  grad.addColorStop(0.6, '#e6e1d2');
  grad.addColorStop(1, '#ecdfc8');
  g.fillStyle = grad;
  g.fillRect(0, 0, 8, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, color: '#dcd7cb' });
}

// ---------- flavor props ----------

/**
 * Server rack. The LEDs are marker planes (1.5.0): they join the shared screens mesh and
 * blink by vertex color, so all six LED groups cost no draw calls of their own.
 */
let ledSerial = 0;
function rack(seed: number, ledGroups: number) {
  const g = new THREE.Group();
  g.add(at(box(0.6, 1.7, 0.75, '#3a3632'), 0, 0.85, 0));
  g.add(at(box(0.52, 1.56, 0.01, '#2b2825'), 0, 0.86, 0.38));
  const r = rng(seed);
  for (let i = 0; i < 9; i++) {
    const y = 0.22 + i * 0.16;
    g.add(at(box(0.5, 0.11, 0.012, '#45403b'), 0, y, 0.39));
    for (let k = 0; k < 3; k++) {
      const led = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.018), SCREEN_MARK);
      led.userData.screenId = `led:${ledSerial++}`;
      led.userData.ledGroup = Math.floor(r() * ledGroups);
      led.position.set(0.16 + k * 0.03, y, 0.397);
      g.add(led);
    }
  }
  return g;
}

function stickyBoard(w: number, h: number, seed: number) {
  const g = new THREE.Group();
  g.add(at(box(w, h, 0.03, P.oat), 0, 0, 0));
  g.add(at(box(w + 0.03, 0.03, 0.04, P.wood), 0, h / 2, 0));
  const r = rng(seed);
  const cols = ['#e8d48f', '#d9a98f', '#b9c4a4', '#efe6d8'];
  for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) {
    if (r() < 0.2) continue;
    const n = box(0.13, 0.13, 0.005, cols[Math.floor(r() * cols.length)]);
    n.position.set(-w / 2 + 0.18 + i * ((w - 0.36) / 3), h / 2 - 0.18 - k * ((h - 0.36) / 2), 0.018);
    n.rotation.z = (r() - 0.5) * 0.15;
    g.add(n);
  }
  return g;
}

function trophy() {
  const g = new THREE.Group();
  g.add(at(box(0.12, 0.04, 0.12, P.woodDark), 0, 0.02, 0));
  g.add(at(cyl(0.012, 0.02, 0.07, P.brass, 6), 0, 0.075, 0));
  g.add(at(cyl(0.06, 0.03, 0.08, P.brass, 10), 0, 0.15, 0));
  return g;
}

function clockFace() {
  const g = new THREE.Group();
  g.add(at(cyl(0.34, 0.34, 0.04, METAL, 24), 0, 0, 0).rotateX(Math.PI / 2));
  g.add(at(new THREE.Mesh(new THREE.CircleGeometry(0.31, 24), mat(P.paper)), 0, 0, 0.021));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const tick = box(0.016, i % 3 ? 0.035 : 0.06, 0.004, METAL);
    tick.position.set(Math.sin(a) * 0.26, Math.cos(a) * 0.26, 0.024);
    tick.rotation.z = -a;
    g.add(tick);
  }
  const hour = new THREE.Group();
  hour.add(at(box(0.024, 0.16, 0.005, METAL), 0, 0.07, 0));
  hour.position.z = 0.028;
  const min = new THREE.Group();
  min.add(at(box(0.016, 0.24, 0.005, METAL), 0, 0.1, 0));
  min.position.z = 0.032;
  hour.userData.dynamic = true;
  min.userData.dynamic = true;
  g.add(hour, min, at(cyl(0.02, 0.02, 0.01, P.brass, 8), 0, 0, 0.036).rotateX(Math.PI / 2));
  return { g, hour, min };
}

function speaker() {
  const g = new THREE.Group();
  g.add(at(rbox(0.36, 0.6, 0.3, P.woodDark, 0.02), 0, 0.3, 0));
  g.add(at(cyl(0.11, 0.11, 0.01, METAL, 14), 0, 0.38, 0.152).rotateX(Math.PI / 2));
  g.add(at(cyl(0.05, 0.05, 0.01, METAL, 10), 0, 0.15, 0.152).rotateX(Math.PI / 2));
  return g;
}

function pegboard(w: number) {
  const g = new THREE.Group();
  g.add(at(box(w, 0.7, 0.03, P.woodLight), 0, 1.25, 0));
  g.add(at(box(0.03, 1.6, 0.03, METAL), -w / 2 + 0.02, 0.8, -0.02));
  g.add(at(box(0.03, 1.6, 0.03, METAL), w / 2 - 0.02, 0.8, -0.02));
  g.add(at(box(0.12, 0.2, 0.02, METAL), -0.2, 1.3, 0.03));
  g.add(at(cyl(0.035, 0.035, 0.18, P.terra, 8), 0.05, 1.32, 0.04));
  g.add(at(box(0.18, 0.05, 0.03, P.sageDark), 0.25, 1.18, 0.03));
  return g;
}

function easel() {
  const g = new THREE.Group();
  const l1 = box(0.03, 1.4, 0.03, P.wood); l1.position.set(-0.18, 0.7, 0); l1.rotation.z = -0.1; g.add(l1);
  const l2 = box(0.03, 1.4, 0.03, P.wood); l2.position.set(0.18, 0.7, 0); l2.rotation.z = 0.1; g.add(l2);
  const l3 = box(0.03, 1.3, 0.03, P.wood); l3.position.set(0, 0.65, -0.22); l3.rotation.x = 0.3; g.add(l3);
  g.add(at(box(0.44, 0.03, 0.06, P.wood), 0, 0.62, 0.02));
  g.add(at(box(0.42, 0.52, 0.02, P.paper), 0, 0.9, 0.03));
  g.add(at(box(0.16, 0.16, 0.005, P.sage), -0.08, 0.95, 0.042));
  g.add(at(box(0.12, 0.2, 0.005, P.clay), 0.1, 0.88, 0.042));
  return g;
}

function whiteboard(w: number) {
  const g = new THREE.Group();
  g.add(at(box(w, 0.55, 0.025, P.paper), 0, 1.25, 0));
  g.add(at(box(w + 0.03, 0.02, 0.05, METAL), 0, 0.97, 0.01));
  for (const sx of [-1, 1]) g.add(at(box(0.025, 1.52, 0.025, METAL), sx * (w / 2 - 0.02), 0.76, -0.02));
  g.add(at(box(w * 0.5, 0.012, 0.004, P.sageDark), -0.05, 1.35, 0.014));
  g.add(at(box(w * 0.35, 0.012, 0.004, P.terra), 0.05, 1.27, 0.014));
  g.add(at(box(w * 0.6, 0.012, 0.004, P.ink), 0, 1.18, 0.014));
  return g;
}

function telescope() {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = box(0.025, 0.9, 0.025, METAL);
    leg.position.set(Math.cos(a) * 0.14, 0.44, Math.sin(a) * 0.14);
    leg.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
    g.add(leg);
  }
  const tube = cyl(0.06, 0.05, 0.7, P.brass, 10);
  tube.position.set(0, 0.95, 0.05);
  tube.rotation.x = -1.0;
  g.add(tube);
  return g;
}

function credenza(w: number) {
  const g = new THREE.Group();
  const h = 0.55, d = 0.42;
  g.add(at(rbox(w, h - 0.1, d, P.woodDark, 0.015), 0, 0.1 + (h - 0.1) / 2, 0));
  for (let i = 0; i < 3; i++) g.add(at(box(w / 3 - 0.03, h - 0.16, 0.01, tint(P.woodDark, 1.12)), -w / 3 + (i * w) / 3, 0.1 + (h - 0.1) / 2, d / 2 + 0.003));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.03, 0.1, 0.03, METAL), sx * (w / 2 - 0.06), 0.05, sz * (d / 2 - 0.06)));
  return g;
}

function vase() {
  const g = new THREE.Group();
  g.add(at(cyl(0.05, 0.07, 0.24, P.clay, 10), 0, 0.12, 0));
  for (let i = 0; i < 3; i++) {
    const s = box(0.01, 0.34, 0.01, P.olive);
    s.position.set((i - 1) * 0.03, 0.38, 0);
    s.rotation.z = (i - 1) * 0.25;
    g.add(s);
  }
  return g;
}

// ---------- build ----------

/**
 * Hand the main thread back between build stages so the page stays responsive while the
 * office is put together (keeps long tasks, and with them blocking time, short).
 */
export const pause = (): Promise<void> => new Promise((resolve) => {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (s?.yield) s.yield().then(resolve, () => setTimeout(resolve, 0));
  else setTimeout(resolve, 0);
});

/** Felt acoustic panels: three soft slabs on a wall. */
function acoustic(color: string) {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) g.add(at(rbox(0.32, 0.9, 0.05, color, 0.02), (i - 1) * 0.38, (i % 2) * 0.12, 0));
  return g;
}

/** Long low planter used as a soft divider between pods. */
function planter(len: number, seed: number) {
  const g = new THREE.Group();
  g.add(at(rbox(0.3, 0.34, len, P.woodDark, 0.02), 0, 0.17, 0));
  const r = rng(seed);
  const n = Math.max(2, Math.round(len / 0.45));
  for (let i = 0; i < n; i++) {
    const s = 0.13 + r() * 0.06;
    g.add(at(leafBall(s, LEAVES[i % 3]), (r() - 0.5) * 0.08, 0.36 + s * 0.6, -len / 2 + (len * (i + 0.5)) / n));
  }
  return g;
}

/** 2.3 (spec 1.17): the floor lettering ink follows the room lighting. Rendered unlit, so these are the colors you see. */
const LABEL_DAY = '#171310', LABEL_NIGHT = '#fff6e8';

export async function buildWorld(): Promise<World> {
  let labelMat: THREE.MeshBasicMaterial;
  const root = new THREE.Group();
  const feet: Footprint[] = [];
  const pools: Pool[] = [];
  const names = new Map<THREE.Object3D, string>();

  /** Place a floor-standing object and remember its contact shadow. */
  const put = <T extends THREE.Object3D>(o: T, x: number, z: number, ry = 0, name = '', y = 0): T => {
    at(o, x, y, z, ry);
    root.add(o);
    if (name) names.set(o, name);
    if (y < 0.1) { const f = footprintOf(o); if (f) feet.push(f); }
    return o;
  };

  const W = FLOOR.x1 - FLOOR.x0, D = FLOOR.z1 - FLOOR.z0;
  const CX = (FLOOR.x0 + FLOOR.x1) / 2, CZ = (FLOOR.z0 + FLOOR.z1) / 2;

  // floor, slab, plinth
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat('#ffffff', { map: woodFloor(), key: 'floor' }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(CX, 0, CZ);
  root.add(floor);
  root.add(at(box(W + 0.3, 0.35, D + 0.3, '#8a6a4f'), CX, -0.176, CZ));
  root.add(at(box(W + 0.9, 0.08, D + 0.9, '#ddd0bc'), CX, -0.39, CZ));
  await pause();

  // Every rug, including the round one in the reading nook, comes from one atlas and
  // one material, so they all bake into a single draw call.
  const NOOK = { x: 15.3, z: 6.9, r: 1.45 };
  {
    const items: RugItem[] = ZONES.map((zone) => ({ zone, w: zone.rect.x1 - zone.rect.x0, d: zone.rect.z1 - zone.rect.z0 }));
    items.push({ round: true, w: NOOK.r * 2, d: NOOK.r * 2 });
    const atlas = rugAtlas(items);
    const rugMat = new THREE.MeshLambertMaterial({ map: atlas.texture, alphaTest: 0.5 });
    items.forEach((it, i) => {
      const geo = new THREE.PlaneGeometry(it.w, it.d);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      const q = atlas.uv[i];
      for (let k = 0; k < uv.count; k++) uv.setXY(k, q.u0 + uv.getX(k) * (q.u1 - q.u0), q.v0 + uv.getY(k) * (q.v1 - q.v0));
      const rug = new THREE.Mesh(geo, rugMat);
      rug.rotation.x = -Math.PI / 2;
      if (it.zone) rug.position.set((it.zone.rect.x0 + it.zone.rect.x1) / 2, 0.006, (it.zone.rect.z0 + it.zone.rect.z1) / 2);
      else rug.position.set(NOOK.x, 0.009, NOOK.z);
      root.add(rug);
    });
  }
  // 2.3 (spec 1.17): the floor lettering is a separate unlit layer, tinted by the room lighting (see labelAtlas)
  {
    const labeled = ZONES.filter((zn) => zn.label);
    const la = labelAtlas(labeled);
    labelMat = new THREE.MeshBasicMaterial({ map: la.texture, transparent: true, depthWrite: false, toneMapped: false, color: LABEL_DAY });
    labeled.forEach((zn, i) => {
      const geo = new THREE.PlaneGeometry(zn.rect.x1 - zn.rect.x0 - 0.3, zn.band);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      const q = la.uv[i];
      for (let k = 0; k < uv.count; k++) uv.setXY(k, q.u0 + uv.getX(k) * (q.u1 - q.u0), q.v0 + uv.getY(k) * (q.v1 - q.v0));
      const m = new THREE.Mesh(geo, labelMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((zn.rect.x0 + zn.rect.x1) / 2, 0.011, zn.rect.z1 - zn.band / 2);
      m.renderOrder = 1;
      root.add(m);
    });
  }
  await pause();

  // walls: one window per private office, one in Marco's office
  const plaster = mat('#ffffff', { map: plasterTexture(P.wall, 5, [6, 1]), key: 'plaster' });
  const sky = skyMaterial();
  // 1.4.0: narrower C-suite windows (the offices are narrower), a wider one for Killua
  const backWins: [number, number][] = [[-16.6, 1.4], ...OFFICES.map((o) => [o.cx, 1.0] as [number, number]), [KILLUA_OFFICE.x1 - 1.0, 1.2]];
  const back = wallRun(W + 0.3, backWins, plaster, sky);
  back.position.set(CX, 0, FLOOR.z0 - 0.15);
  // Each outer wall lives in its own group with everything hung on it, so the cutaway can
  // fold the whole wall down in one go (see git show f9209e6:docs/DESIGN.md, "Walls in the 360 view").
  const backWall = new THREE.Group(), leftWall = new THREE.Group(), rightWall = new THREE.Group(), suite = new THREE.Group();
  for (const g of [backWall, leftWall, rightWall, suite]) { g.userData.dynamic = true; g.userData.keep = true; root.add(g); }
  backWall.add(back);
  // left wall runs along z; local x maps to world z = CZ - x
  const left = wallRun(D, [[CZ - 7.0, 2.2], [CZ + 1.8, 2.0], [CZ + 9.6, 1.8]], plaster, sky);
  left.rotation.y = Math.PI / 2;
  left.position.set(FLOOR.x0 - 0.15, 0, CZ);
  leftWall.add(left);
  // 1.4.0: a short right wall closes Killua's corner office (back to the glass front only).
  // Local x maps to world z here (rotation -90 degrees), inner face toward the room.
  const RW_LEN = GLASS.z - FLOOR.z0 + 0.3, RW_Z = (FLOOR.z0 - 0.3 + GLASS.z) / 2;
  const RIGHT_WIN = { z: -8.7, w: 1.3 };
  const right = wallRun(RW_LEN, [[RIGHT_WIN.z - RW_Z, RIGHT_WIN.w]], plaster, sky);
  right.rotation.y = -Math.PI / 2;
  right.position.set(FLOOR.x1 + 0.15, 0, RW_Z);
  rightWall.add(right);
  // Curbs stay put when a wall folds down, so the room still has an edge. They sit inside
  // the wall, so they never show while the wall is up.
  root.add(at(box(W + 0.26, 0.3, 0.27, plaster), CX, 0.15, FLOOR.z0 - 0.15));
  root.add(at(box(W + 0.26, 0.03, 0.28, P.wallShade), CX, 0.31, FLOOR.z0 - 0.15));
  root.add(at(box(0.27, 0.3, D - 0.04, plaster), FLOOR.x0 - 0.15, 0.15, CZ));
  root.add(at(box(0.28, 0.03, D - 0.04, P.wallShade), FLOOR.x0 - 0.15, 0.31, CZ));
  root.add(at(box(0.27, 0.3, RW_LEN - 0.04, plaster), FLOOR.x1 + 0.15, 0.15, RW_Z));
  root.add(at(box(0.28, 0.03, RW_LEN - 0.04, P.wallShade), FLOOR.x1 + 0.15, 0.31, RW_Z));

  // glass: Marco's corner office plus the ten office fronts, black steel frames.
  // One shared glass material, so every pane bakes into one transparent draw call.
  {
    // two-sided, so the glass still reads as glass when the camera comes around behind it
    const glass = new THREE.MeshLambertMaterial({ color: '#dfe7e2', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    const gh = 2.3;
    const g = new THREE.Group();
    const frame = (x0: number, z0: number, x1: number, z1: number, door?: [number, number]) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const run = new THREE.Group();
      const ry = Math.atan2(-(z1 - z0), x1 - x0);
      run.position.set(x0, 0, z0);
      run.rotation.y = ry;
      const spans: [number, number][] = door ? [[0, door[0]], [door[1], len]] : [[0, len]];
      for (const [a, b] of spans) {
        if (b - a < 0.01) continue;
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(b - a, gh - 0.1), glass);
        pane.position.set((a + b) / 2, gh / 2 + 0.02, 0);
        pane.renderOrder = 2;
        run.add(pane);
        run.add(at(box(b - a, 0.04, 0.05, METAL), (a + b) / 2, 0.02, 0));
        const n = Math.max(1, Math.round((b - a) / 1.1));
        for (let i = 0; i <= n; i++) run.add(at(box(0.035, gh, 0.05, METAL), a + ((b - a) * i) / n, gh / 2, 0));
      }
      run.add(at(box(len, 0.045, 0.06, METAL), len / 2, gh, 0));
      g.add(run);
    };
    frame(GLASS.x, FLOOR.z0, GLASS.x, GLASS.z);
    frame(FLOOR.x0, GLASS.z, GLASS.x, GLASS.z, [GLASS.doorX0 - FLOOR.x0, GLASS.doorX1 - FLOOR.x0]);
    for (const o of [...OFFICES, KILLUA_OFFICE]) frame(o.x0, GLASS.z, o.x1, GLASS.z, [o.doorX0 - o.x0, o.doorX1 - o.x0]);
    suite.add(g);
  }

  // Low side partitions between offices: plaster with an oak cap, kept under bot-head
  // height so the default camera always sees into every office.
  {
    const len = GLASS.z - FLOOR.z0;
    const PH = 1.05;
    // the last one (x = 14) is the shared wall with Killua's office
    for (const x of OFFICES.map((o) => o.x1)) {
      const wall = group(at(box(0.1, PH, len, P.wall), 0, PH / 2, 0), at(box(0.15, 0.045, len + 0.04, P.wood), 0, PH + 0.02, 0));
      suite.add(at(wall, x, 0, FLOOR.z0 + len / 2));
    }
  }

  // Marco's office
  const wallZ = FLOOR.z0 + 0.02;
  {
    put(desk(MARCO_DESK.w, P.woodDark), MARCO_DESK.x, MARCO_DESK.z, 0, 'Marco desk');
    put(chair(P.leather), MARCO_SEAT.pos.x, MARCO_SEAT.pos.z, 0, 'Marco chair');
    root.add(at(laptop('marco'), MARCO_DESK.x - 0.15, DESK_H, MARCO_DESK.z - 0.08));
    root.add(at(deskLamp(), MARCO_DESK.x - 0.8, DESK_H, MARCO_DESK.z - 0.18));
    pools.push({ x: MARCO_DESK.x - 0.8, z: MARCO_DESK.z, r: 1.3, a: 0.16 });
    root.add(at(books(91, 3), MARCO_DESK.x + 0.55, DESK_H, MARCO_DESK.z - 0.2, 0.2));
    put(shelving(1.6, 1.9, 4), -17.78, -9.4, Math.PI / 2, 'Marco shelf');
    put(bush(13, P.terra, 0.8), -12.95, -11.55, 0, 'plant');
    put(armchair(P.leather), -13.3, -9.9, -Math.PI / 2, 'Marco armchair');
    put(floorLamp(1.45), -17.35, -8.6, 0, 'lamp');
    pools.push({ x: -17.25, z: -8.55, r: 1.6, a: 0.2 });
    // Founder emphasis (1.4.0): the largest living wall, the founder art piece and two warm
    // lamp pools. Marco's office stays the most prominent space; Killua's is a step below.
    leftWall.add(at(livingWall(1.25, 1.55), FLOOR.x0 + 0.03, 1.45, -11.0, Math.PI / 2));
    put(frameArt(1.5, 0.95, 'founder', P.wood), -12.62, -9.4, -Math.PI / 2, '', 1.55);
    // low smoked-oak credenza under the usage board
    put(credenza(2.2), -14.25, -11.62, 0, 'credenza');
    root.add(at(tableLamp(), -15.05, 0.55, -11.62));
    root.add(at(vase(), -13.45, 0.55, -11.62));
    pools.push({ x: -15.05, z: -11.2, r: 1.2, a: 0.18 });
  }
  const usageBoard = new UsageBoard();
  {
    const bw = 2.4, bh = (bw * 760) / 1400;
    const g = new THREE.Group();
    g.add(at(box(bw + 0.08, bh + 0.08, 0.04, P.wood), 0, 0, 0));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshBasicMaterial({ map: usageBoard.texture, color: '#e8e2d6' }));
    face.position.z = 0.022;
    g.add(face);
    backWall.add(at(g, -14.25, 1.9, wallZ + 0.02));
  }

  // desks and chairs: dark exec desks in the offices, light oak on the open floor
  const CHAIR_BY_ZONE: Record<string, string> = {
    Marketing: P.sage, Product: P.oat, Operations: P.sage, Clients: P.clay, Engineering: P.sageDark, Design: P.olive, 'Bot Lab': P.oat, 'Scoop Station': P.clay,
  };
  DESKS.forEach((spec: DeskSpec) => put(desk(spec.w, spec.big ? P.woodDark : P.woodLight), spec.x, spec.z, 0, 'desk ' + spec.zone));
  let ci = 0;
  for (const [botId, seat] of SEATS) {
    const zone = ZONES.find((zz) => seat.pos.x >= zz.rect.x0 && seat.pos.x <= zz.rect.x1 && seat.pos.z >= zz.rect.z0 - 0.3 && seat.pos.z <= zz.rect.z1);
    put(chair(zone?.kind === 'office' ? OFFICE_STYLE[zone.id]?.chair ?? P.leather : CHAIR_BY_ZONE[zone?.id ?? ''] ?? P.oat), seat.pos.x, seat.pos.z, 0, 'chair ' + botId);
    root.add(at(laptop(botId), seat.pos.x + 0.08, DESK_H, seat.pos.z + 0.55));
    if (ci % 3 === 0) root.add(at(mug(ci % 2 ? P.terra : P.cream), seat.pos.x + 0.45, DESK_H, seat.pos.z + 0.6));
    else if (ci % 3 === 1) root.add(at(smallPlant(ci), seat.pos.x - 0.4, DESK_H, seat.pos.z + 0.72));
    if (ci % 4 === 2) root.add(at(books(ci, 2), seat.pos.x + 0.4, DESK_H, seat.pos.z + 0.72, 0.3));
    ci++;
  }

  // ---- C-suite offices (1.5.0): one personality per office, see git show f9209e6:docs/DESIGN.md "Offices" ----
  // Every prop is plain Lambert geometry, so it bakes into the existing draw calls. Props stay
  // out of the visitor band (z -9.4 to -7), off the owner's path to the door (x cx+0.4 to
  // cx+1.2, z above -10.85) and below the windows (sill at 0.85).
  const clock = clockFace();
  const add = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0) => root.add(at(o, x, y, z, ry));
  const B = (w: number, h: number, d: number, c: string, x: number, y: number, z: number, ry = 0) => add(box(w, h, d, c), x, y, z, ry);
  OFFICES.forEach((o, i) => {
    const st = OFFICE_STYLE[o.id];
    // wainscot panel under the window in the office color, with an oak cap
    backWall.add(at(box(OFFICE_W - 0.14, 0.78, 0.03, st.wall), o.cx, 0.39, wallZ + 0.03));
    backWall.add(at(box(OFFICE_W - 0.12, 0.03, 0.05, st.trim), o.cx, 0.79, wallZ + 0.035));
    if (st.shelf) put(shelving(1.2, 0.9, 100 + i, 0.3), o.x0 + 0.24, -10.9, Math.PI / 2, 'office shelf');
    if (st.plant) put(i % 2 ? snakePlant(110 + i, P.stoneware) : bush(110 + i, P.terra, 0.75), o.x1 - 0.3, -11.6, 0, 'plant');
    root.add(at(deskLamp(), o.cx - 0.8, DESK_H, OFFICE_DESK_Z - 0.16));
    pools.push({ x: o.cx - 0.8, z: OFFICE_DESK_Z, r: 1.1, a: 0.14 });
    // back wall: the occupant's abstract series motif beside the window (1.4.0)
    backWall.add(at(frameArt(0.42, 0.56, motifFor(o.id)), o.cx - 0.85, 1.65, wallZ));
    if (st.wallPiece) backWall.add(at(frameArt(0.46, 0.6, st.wallPiece, st.trim), o.cx + 0.92, 1.45, wallZ));
    if (st.shelf && st.books) root.add(at(books(120 + i, 2), o.x0 + 0.24, 0.94, -10.6, Math.PI / 2));
  });
  const office = (id: string) => OFFICES.find((o) => o.id === id)!;
  const SHELF_TOP = 0.92;
  {
    // CEO, Lelouch: violet and black, a tall chair back, a chess game in progress
    const o = office('CEO Office'), x = o.cx + 0.8, z = -11.4;
    add(trophy(), o.cx + 0.2, DESK_H, OFFICE_DESK_Z - 0.15);
    B(0.4, 0.38, 0.05, '#241d2b', o.cx - 0.3, CHAIR_H + 0.55, -10.47 - 0.21);
    add(cyl(0.2, 0.2, 0.025, '#241d2b', 16), x, 0.5, z);
    add(cyl(0.025, 0.025, 0.49, P.charcoal, 6), x, 0.245, z);
    add(cyl(0.13, 0.15, 0.02, P.charcoal, 12), x, 0.01, z);
    B(0.3, 0.02, 0.3, '#2a2230', x, 0.523, z);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if ((r + c) % 2 === 0) B(0.064, 0.004, 0.064, '#d9cfe8', x - 0.105 + c * 0.07, 0.535, z - 0.105 + r * 0.07);
    const pieces: [number, number, string][] = [[-0.1, -0.1, '#efe6d2'], [0.03, -0.06, '#efe6d2'], [0.1, 0.04, '#efe6d2'], [-0.05, 0.08, '#6b4a8f'], [0.07, 0.1, '#6b4a8f'], [-0.11, 0.02, '#6b4a8f']];
    pieces.forEach(([dx, dz, c], k) => add(cyl(0.012, 0.016, 0.04 + (k % 3) * 0.015, c, 6), x + dx, 0.555 + (k % 3) * 0.0075, z + dz));
    B(0.03, 0.02, 0.03, '#6b4a8f', x + 0.17, 0.51, z + 0.12); // a captured piece beside the board
  }
  {
    // CMO, Denji: a messy desk, toast and jam, a loud orange poster
    const o = office('CMO Office');
    const r = rng(77);
    for (let k = 0; k < 6; k++) B(0.15, 0.003, 0.2, k % 3 ? P.paper : '#f1e2c4', o.cx - 0.35 + r() * 0.6, DESK_H + 0.002 + k * 0.001, OFFICE_DESK_Z - 0.2 + r() * 0.35, r() * 2);
    for (let k = 0; k < 4; k++) B(0.15, 0.003, 0.2, P.paper, o.x0 + 0.5 + r() * 0.5, 0.004 + k * 0.001, -10.9 - r() * 0.7, r() * 3);
    add(cyl(0.09, 0.07, 0.012, P.paper, 14), o.cx + 0.22, DESK_H + 0.006, OFFICE_DESK_Z + 0.02);
    B(0.09, 0.015, 0.09, '#d9a35f', o.cx + 0.2, DESK_H + 0.02, OFFICE_DESK_Z + 0.02, 0.3);
    B(0.07, 0.004, 0.06, '#a8333a', o.cx + 0.2, DESK_H + 0.029, OFFICE_DESK_Z + 0.02, 0.3);
    B(0.07, 0.015, 0.07, '#d9a35f', o.cx + 0.26, DESK_H + 0.02, OFFICE_DESK_Z - 0.03, -0.4);
  }
  {
    // COO, Erwin: a pinned wall map, a field camp table, a coat rack with a green cloak
    const o = office('COO Office');
    const pins: [number, number, string][] = [[-0.1, 0.1, '#a8333a'], [0.08, -0.05, '#a8333a'], [0.02, 0.17, P.charcoal], [-0.12, -0.15, '#2f6688']];
    for (const [dx, dy, c] of pins) backWall.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), mat(c)), o.cx + 0.92 + dx, 1.45 + dy, wallZ + 0.04));
    const x = o.cx + 0.82, z = -11.45;
    B(0.62, 0.02, 0.36, '#6f6a48', x, 0.46, z);
    for (const sx of [-1, 1]) { const l = box(0.02, 0.5, 0.02, P.wood); l.position.set(x + sx * 0.22, 0.23, z); l.rotation.x = 0.5; root.add(l); const l2 = box(0.02, 0.5, 0.02, P.wood); l2.position.set(x + sx * 0.22, 0.23, z); l2.rotation.x = -0.5; root.add(l2); }
    B(0.2, 0.003, 0.15, '#e7dcc6', x - 0.1, 0.472, z, 0.2);
    add(cyl(0.025, 0.025, 0.05, P.brass, 8), x + 0.16, 0.495, z + 0.05);
    const rx = o.x0 + 0.22, rz = -9.85;
    add(cyl(0.12, 0.13, 0.02, P.charcoal, 10), rx, 0.01, rz);
    add(cyl(0.015, 0.015, 1.05, P.woodDark, 6), rx, 0.53, rz);
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; const h = box(0.1, 0.012, 0.012, P.woodDark); h.position.set(rx + Math.cos(a) * 0.05, 1.0, rz + Math.sin(a) * 0.05); h.rotation.y = -a; root.add(h); }
    add(cyl(0.05, 0.14, 0.62, '#3f5a3a', 10), rx, 0.67, rz + 0.02);
    B(0.16, 0.06, 0.12, '#3f5a3a', rx, 0.98, rz + 0.02);
  }
  {
    // CFO, Senku: flasks on the shelf, a chalkboard of formulas, a stone bust
    const o = office('CFO Office');
    const fx = o.x0 + 0.24;
    const flask = (z: number, h: number, c: string) => {
      add(cyl(0.012, 0.045, h * 0.7, '#dfe7e2', 8), fx, SHELF_TOP + h * 0.35, z);
      add(cyl(0.012, 0.012, h * 0.35, '#dfe7e2', 6), fx, SHELF_TOP + h * 0.85, z);
      add(cyl(0.02, 0.043, h * 0.28, c, 8), fx, SHELF_TOP + h * 0.14, z);
    };
    flask(-11.35, 0.2, '#7fbf6a'); flask(-11.15, 0.16, '#e0b84a'); flask(-10.95, 0.22, '#5f9fcf'); flask(-10.75, 0.15, '#c8504a');
    const x = o.cx + 0.85, z = -11.45;
    B(0.26, 0.62, 0.26, '#b9b4aa', x, 0.31, z);
    B(0.3, 0.03, 0.3, '#cfcac0', x, 0.635, z);
    add(cyl(0.11, 0.13, 0.12, '#a9a59c', 10), x, 0.71, z);
    add(cyl(0.035, 0.04, 0.06, '#a9a59c', 8), x, 0.79, z);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), mat('#a9a59c')), x, 0.88, z);
  }
  {
    // CTO, Chrome: a workbench with tools, rocks on the shelf, wires along the floor
    const o = office('CTO Office');
    const x = o.cx + 0.78, z = -11.55;
    B(0.7, 0.04, 0.34, P.wood, x, 0.46, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) B(0.035, 0.44, 0.035, P.charcoal, x + sx * 0.31, 0.22, z + sz * 0.13);
    B(0.66, 0.02, 0.3, P.woodDark, x, 0.12, z);
    B(0.16, 0.025, 0.04, P.steel, x - 0.2, 0.495, z + 0.05, 0.4);
    B(0.04, 0.05, 0.04, P.charcoal, x - 0.13, 0.505, z + 0.08, 0.4);
    B(0.2, 0.012, 0.03, P.steel, x + 0.05, 0.488, z - 0.04, -0.3);
    add(cyl(0.05, 0.06, 0.08, '#c98a3a', 10), x + 0.22, 0.52, z);
    const rr = rng(31);
    for (let k = 0; k < 6; k++) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.035 + rr() * 0.025, 0), mat(['#8a8178', '#6f665c', '#a39a8c', '#b5835a'][k % 4]));
      rock.rotation.set(rr() * 3, rr() * 3, 0);
      add(rock, o.x0 + 0.24, SHELF_TOP + 0.04, -11.4 + k * 0.17);
    }
    for (const [dz, c] of [[0, '#c8504a'], [0.06, '#2f6688'], [0.12, '#e0b84a']] as [number, string][]) {
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x - 0.2, 0.46, z + 0.17), new THREE.Vector3(x - 0.3, 0.02, z + 0.35 + dz), new THREE.Vector3(o.cx - 0.1, 0.012, -10.95 + dz), new THREE.Vector3(o.cx - 0.45, 0.012, -11.0 + dz)]);
      add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.008, 4), mat(c)), 0, 0, 0);
    }
  }
  {
    // CDO, Frieren: grimoires, a bed of small blue flowers under the window, the easel
    const o = office('CDO Office');
    put(easel(), o.cx + 0.85, -11.1, -0.4, 'easel');
    const gx = o.x0 + 0.24;
    ['#3b2f4f', '#5a3a2a', '#2f4a5a', '#4a3a2a'].forEach((c, k) => {
      B(0.2, 0.22, 0.06, c, gx, SHELF_TOP + 0.11, -11.3 + k * 0.075);
      B(0.205, 0.02, 0.062, P.brass, gx, SHELF_TOP + 0.15, -11.3 + k * 0.075);
    });
    B(0.24, 0.05, 0.18, '#5a3a2a', gx, SHELF_TOP + 0.025, -10.8, 0.2);
    const bx = o.cx, bz = -11.78;
    B(0.95, 0.2, 0.3, P.wood, bx, 0.1, bz);
    B(0.9, 0.02, 0.26, '#4a3a2c', bx, 0.205, bz);
    const fr = rng(55);
    for (let k = 0; k < 26; k++) {
      const fx = bx - 0.42 + fr() * 0.84, fz = bz - 0.1 + fr() * 0.2;
      add(cyl(0.004, 0.004, 0.08, P.leaf, 3), fx, 0.25, fz);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), mat(k % 4 ? '#6f8fd6' : '#a9c1ef')), fx, 0.3, fz);
    }
  }
  {
    // CIRO, Ayanokoji: almost empty, white and gray, a window seat with one book
    const o = office('CIRO Office');
    const x = o.cx, z = -11.72;
    B(1.0, 0.36, 0.42, '#d9d9db', x, 0.18, z);
    B(0.96, 0.06, 0.38, '#9a9a9e', x, 0.39, z);
    B(0.12, 0.02, 0.17, '#a8323a', x + 0.25, 0.43, z + 0.03, 0.25);
  }
  {
    // CAIO, Yuta: dark blue, a sword stand, a ring in a small dish
    const o = office('CAIO Office');
    const x = o.cx + 0.82, z = -11.6;
    B(0.5, 0.06, 0.2, '#1f2433', x, 0.03, z);
    for (const sx of [-1, 1]) B(0.05, 0.36, 0.05, '#1f2433', x + sx * 0.18, 0.21, z);
    for (const [y, c] of [[0.3, '#2b2b30'], [0.18, '#3a3f55']] as [number, string][]) {
      B(0.78, 0.02, 0.025, c, x + 0.05, y, z + 0.035);
      B(0.04, 0.03, 0.05, P.brass, x - 0.18, y, z + 0.035);
    }
    add(cyl(0.06, 0.045, 0.02, '#d9dde4', 14), o.cx + 0.22, DESK_H + 0.01, OFFICE_DESK_Z - 0.05);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 14), mat('#e8e4dc'));
    ring.rotation.x = -Math.PI / 2;
    add(ring, o.cx + 0.22, DESK_H + 0.028, OFFICE_DESK_Z - 0.05);
  }
  {
    // CAO, Armin: an ocean-blue rug, piles of books, a sea chart
    const o = office('CAO Office');
    B(1.9, 0.012, 1.15, '#3f6f8f', o.cx - 0.1, 0.013, -10.55);
    B(1.75, 0.013, 1.0, '#4f7f9a', o.cx - 0.1, 0.014, -10.55);
    const pr = rng(91);
    for (const [px, pz, n] of [[o.cx + 0.6, -11.6, 6], [o.cx + 0.95, -11.45, 4], [o.x0 + 0.3, -9.75, 5]] as [number, number, number][]) {
      let y = 0;
      for (let k = 0; k < n; k++) { const h = 0.03 + pr() * 0.02; B(0.2 + pr() * 0.06, h, 0.15, BOOK_COLS[Math.floor(pr() * BOOK_COLS.length)], px, y + h / 2, pz, pr() * 0.5 - 0.25); y += h; }
    }
  }
  {
    // CCO, Tenya: squared away. A desk organizer, labeled binders, the rules plaque, the clock
    const o = office('CCO Office');
    const x = o.cx + 0.22, z = OFFICE_DESK_Z - 0.12;
    B(0.2, 0.08, 0.12, P.charcoal, x, DESK_H + 0.04, z);
    for (let k = 0; k < 3; k++) B(0.012, 0.1, 0.11, P.paper, x - 0.06 + k * 0.06, DESK_H + 0.09, z);
    const bx = o.x0 + 0.24;
    for (let row = 0; row < 2; row++) for (let k = 0; k < 6; k++) {
      const y = row ? SHELF_TOP - 0.43 : SHELF_TOP;
      const bz = -11.42 + k * 0.08;
      B(0.22, 0.25, 0.06, row ? '#2f3f66' : '#3d4a63', bx, y + 0.13, bz);
      B(0.004, 0.06, 0.04, P.paper, bx + 0.112, y + 0.16, bz);
    }
    clock.g.scale.setScalar(0.72);
    backWall.add(at(clock.g, o.cx + 0.92, 2.1, wallZ + 0.02));
  }

  // ---- Killua's corner office (1.4.0): warm and simple, a step below the founder office ----
  // Lake-blue rug and armchair, his feature motif on the back wall, a living wall on the
  // right wall, one tall plant and a reading lamp. No usage board, no second art piece.
  {
    const K = KILLUA_OFFICE;
    backWall.add(at(frameArt(1.1, 0.8, 'feature:' + motifFor('Killua Office'), P.wood), K.x0 + 1.15, 1.65, wallZ));
    rightWall.add(at(livingWall(1.15, 1.25), FLOOR.x1 - 0.03, 1.5, -11.05, -Math.PI / 2));
    put(tallPlant(170, P.stoneware, 1.45), K.x0 + 0.42, -11.5, 0, 'plant');
    put(armchair(P.lake), KILLUA_CHAIR.x, KILLUA_CHAIR.z, KILLUA_CHAIR.facing, 'Killua armchair');
    put(floorLamp(1.4), FLOOR.x1 - 0.42, -9.85, 0, 'lamp');
    pools.push({ x: FLOOR.x1 - 0.6, z: -9.5, r: 1.5, a: 0.18 });
    root.add(at(deskLamp(), K.cx - 0.6, DESK_H, OFFICE_DESK_Z - 0.16));
    pools.push({ x: K.cx - 0.6, z: OFFICE_DESK_Z, r: 1.1, a: 0.14 });
    root.add(at(books(171, 3), K.cx + 0.25, DESK_H, OFFICE_DESK_Z - 0.2, 0.25));
  }

  // ---- open-floor pods: decor in the back area between chair lanes ----
  const LED_COLS = ['#9fd0a4', '#9fd0a4', '#e7c27d', '#9fd0a4', '#c9e0d2', '#9fd0a4'].map((c) => new THREE.Color(c));
  put(tallPlant(23, P.terra, 1.2), -17.4, -4.9, 0, 'plant');
  put(speaker(), -15.97, -4.7, 0, 'speaker');
  put(bush(21, P.stoneware, 0.75), -14.17, -4.7, 0, 'plant');
  put(whiteboard(0.75), -12.39, -4.7, 0, 'whiteboard');
  put(pegboard(0.8), -7.6, -4.7, 0, 'pegboard');
  put(snakePlant(31), -9.3, -4.8, 0, 'plant');
  root.add(at(stickyBoard(0.9, 0.6, 3), -3.8, 1.2, -5.2));
  put(easel(), 0.2, -4.6, 0.2, 'easel');
  put(whiteboard(0.75), 4.73, -4.7, 0, 'whiteboard');
  put(shelving(0.8, 0.9, 61, 0.3), 6.67, -4.7, 0, 'low shelf');
  put(smallPlant(62), 8.3, -4.9, 0, 'plant');
  put(bush(22, P.charcoal, 0.8), 10.1, -4.8, 0, 'plant');
  for (const [i, x] of [13.4, 14.3, 15.2].entries()) put(rack(50 + i, LED_COLS.length), x, -4.9, 0, 'rack');
  put(bush(24, P.stoneware, 0.85), 17.2, -4.8, 0, 'plant');
  // soft dividers between pods, ending well before the lettering band
  for (const [i, x] of [-5.4, -2.2, 2.6].entries()) put(planter(4.6, 140 + i), x, -2.4, 0, 'planter');
  leftWall.add(at(frameArt(0.62, 0.82, motifFor('Marketing')), FLOOR.x0 + 0.02, 1.55, -3.35, Math.PI / 2));
  leftWall.add(at(acoustic(P.sage), FLOOR.x0 + 0.03, 1.5, -4.4, Math.PI / 2));

  // ---- lounge ----
  const sofaColors = [P.oat, P.sage, P.linen, P.clay];
  SOFAS.forEach((s, i) => put(sofa(s.z1 - s.z0, sofaColors[i]), s.x, (s.z0 + s.z1) / 2, s.facing, 'sofa'));
  for (const t of COFFEE_TABLES) {
    const g = new THREE.Group();
    g.add(at(rbox(0.85, 0.05, 2.2, P.wood, 0.02), 0, 0.28, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.04, 0.26, 0.04, METAL), sx * 0.36, 0.13, sz * 1.0));
    g.add(at(books(70, 2), 0.1, 0.305, -0.5, 0.4));
    g.add(at(cyl(0.12, 0.08, 0.08, P.stoneware, 10), -0.1, 0.345, 0.45));
    put(g, t.x, t.z, 0, 'coffee table');
  }
  put(floorLamp(), -16.9, 3.5, 0, 'lamp');
  put(floorLamp(), -10.5, 8.3, 0, 'lamp');
  pools.push({ x: -16.7, z: 3.7, r: 1.8, a: 0.2 }, { x: -10.5, z: 8.1, r: 1.8, a: 0.2 });
  put(tallPlant(25, P.stoneware, 1.7), -16.85, 8.3, 0, 'plant');
  put(bush(26, P.terra, 0.9), -8.1, 3.45, 0, 'plant');
  put(tallPlant(27, P.charcoal, 1.0), -17.4, 2.55, 0, 'plant');
  // Gallery wall (1.4.0): one small framed motif per series, hung salon style in two rows
  // between the left-wall windows. All original abstract compositions, one draw call.
  {
    const keys = Object.keys(MOTIFS);
    // Wall clear between the window at z -2.8..-0.8 and the one at z 5.9..8.1 (frames are 0.4 wide).
    const cols = Math.ceil(keys.length / 2), z0 = 0.0, z1 = 5.6, step = (z1 - z0) / (cols - 0.5);
    keys.forEach((k, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const h = 0.5 + ((i * 7) % 3) * 0.06;
      leftWall.add(at(frameArt(0.4, h, k, row ? P.wood : METAL), FLOOR.x0 + 0.02, row ? 1.4 : 2.06, z0 + col * step + (row ? step / 2 : 0), Math.PI / 2));
    });
  }

  // ---- cafe: a coffee bar (oak top, sage front), stools at a round table ----
  {
    const counter = new THREE.Group();
    counter.add(at(box(3.2, 0.62, 0.62, P.sageDark), 0, 0.31, 0));
    counter.add(at(box(3.24, 0.04, 0.66, P.woodLight), 0, 0.64, 0));
    counter.add(at(box(3.2, 0.06, 0.02, P.brass), 0, 0.08, 0.32));
    put(counter, -5.5, 3.55, Math.PI, 'coffee bar');
    const machine = new THREE.Group();
    machine.add(at(rbox(0.42, 0.34, 0.3, P.cream, 0.04, 2), 0, 0.17, 0));
    machine.add(at(box(0.36, 0.04, 0.2, METAL), 0, 0.02, 0.06));
    machine.add(at(cyl(0.03, 0.03, 0.08, P.brass, 8), -0.08, 0.3, 0.12));
    machine.add(at(cyl(0.03, 0.03, 0.08, P.brass, 8), 0.08, 0.3, 0.12));
    root.add(at(machine, -6.55, 0.66, 3.5));
    const grinder = group(at(cyl(0.07, 0.08, 0.2, METAL, 10), 0, 0.1, 0), at(cyl(0.06, 0.03, 0.12, P.woodDark, 10), 0, 0.26, 0));
    root.add(at(grinder, -6.05, 0.66, 3.45));
    for (const [i, c] of [P.cream, P.terra, P.lake].entries()) root.add(at(mug(c), -5.6 + i * 0.13, 0.66, 3.55));
    const dome = group(at(cyl(0.16, 0.16, 0.02, P.woodLight, 14), 0, 0.01, 0), at(new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(P.cream)), 0, 0.02, 0));
    root.add(at(dome, -5.05, 0.66, 3.5));
    root.add(at(bush(40, P.stoneware, 0.35), -4.4, 0.66, 3.55));
    root.add(at(bush(44, P.terra, 0.3), -3.95, 0.66, 3.5));
    root.add(at(deskLamp(), -4.75, 0.66, 3.4));
    pools.push({ x: -5.5, z: 4.1, r: 1.5, a: 0.14 });
    const fridge = group(at(rbox(0.72, 1.6, 0.68, P.cream, 0.04), 0, 0.8, 0), at(box(0.03, 0.4, 0.03, P.brass), 0.28, 1.1, 0.35));
    put(fridge, -2.38, 4.7, -Math.PI / 2, 'fridge');
    const table = new THREE.Group();
    table.add(at(cyl(0.5, 0.5, 0.04, P.woodLight, 24), 0, 0.5, 0));
    table.add(at(cyl(0.04, 0.04, 0.48, METAL, 6), 0, 0.24, 0));
    table.add(at(cyl(0.25, 0.25, 0.02, METAL, 14), 0, 0.01, 0));
    table.add(at(vase(), 0.1, 0.52, -0.1));
    put(table, BREAK_TABLE.x, BREAK_TABLE.z, 0, 'break table');
    for (const s of STOOLS) {
      const st = new THREE.Group();
      st.add(at(cyl(0.17, 0.17, 0.04, P.wood, 12), 0, STOOL_H - 0.02, 0));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        st.add(at(box(0.025, STOOL_H - 0.04, 0.025, METAL), Math.cos(a) * 0.11, (STOOL_H - 0.04) / 2, Math.sin(a) * 0.11));
      }
      put(st, s.x, s.z, 0, 'stool');
    }
    put(tallPlant(41, P.terra, 1.3), -2.3, 7.7, 0, 'plant');
    pools.push({ x: BREAK_TABLE.x, z: BREAK_TABLE.z, r: 1.5, a: 0.12 });
  }

  // ---- TVs (two in the lounge, one in the cafe) ----
  // A low wood stand with a thin dark set on top. The screens share one material, so all
  // three merge into a single draw call, and the picture is redrawn on the slow tick.
  const tvFeed = new TvFeed();
  {
    const tvMat = new THREE.MeshBasicMaterial({ map: tvFeed.texture, toneMapped: false, color: '#d8d8d2' });
    TVS.forEach((tv, i) => {
      const g = new THREE.Group();
      g.add(at(rbox(1.0, 0.38, 0.36, P.woodDark, 0.02), 0, 0.19, 0));
      g.add(at(box(0.12, 0.05, 0.12, METAL), 0, 0.405, -0.02));
      g.add(at(box(0.04, 0.08, 0.03, METAL), 0, 0.46, -0.03));
      g.add(at(box(0.96, 0.56, 0.04, P.charcoal), 0, 0.78, -0.03));
      const geo = new THREE.PlaneGeometry(0.88, 0.495);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / TvFeed.COUNT);
      const screen = new THREE.Mesh(geo, tvMat);
      screen.position.set(0, 0.78, 0.0);
      g.add(screen);
      put(g, tv.x, tv.z, tv.facing, 'tv');
    });
    pools.push({ x: TVS[0].x, z: TVS[0].z + 0.5, r: 1.0, a: 0.06, color: '205,215,225' }, { x: TVS[1].x, z: TVS[1].z + 0.5, r: 1.0, a: 0.06, color: '205,215,225' });
  }

  // ---- research wall (Scoop Station) ----
  const research = new ResearchWall();
  {
    const g = new THREE.Group();
    g.add(at(box(4.7, 0.5, 0.42, P.woodDark), 0, 0.25, 0.05));
    const disp = new THREE.MeshBasicMaterial({ map: research.texture, toneMapped: false, color: '#d8d8d2' });
    for (let i = 0; i < 3; i++) {
      const x = -1.48 + i * 1.48;
      g.add(at(box(1.4, 0.86, 0.05, METAL), x, 0.83 + 0.43, -0.05));
      const geo = new THREE.PlaneGeometry(1.32, 0.78);
      const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
      for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / 3);
      const screen = new THREE.Mesh(geo, disp);
      screen.position.set(x, 0.83 + 0.43, -0.018);
      g.add(screen);
      g.add(at(box(0.05, 0.36, 0.05, METAL), x, 0.66, -0.06));
    }
    put(g, 1.85, 4.55, 0, 'research wall');
    pools.push({ x: 1.85, z: 5.4, r: 2.2, a: 0.08, color: '205,225,215' });
    const bench = group(at(rbox(1.8, 0.06, 0.42, P.wood, 0.02), 0, 0.3, 0));
    for (const sx of [-1, 1]) bench.add(at(box(0.04, 0.28, 0.36, METAL), sx * 0.8, 0.14, 0));
    put(bench, 1.85, 6.5, 0, 'bench');
    put(bush(42, P.stoneware), -0.5, 7.8, 0, 'plant');
    root.add(at(deskLamp(), 5.85, DESK_H, 5.0));
    pools.push({ x: 5.85, z: 5.3, r: 1.2, a: 0.14 });
    root.add(at(books(43, 3), 4.9, DESK_H, 5.25, -0.2));
  }

  // ---- meeting room (1.4.0): whiteboard wall, a six-seat table, the reserved Yor spot ----
  {
    // Freestanding whiteboard wall, kept low (1.3 m) so it never hides the Bot Lab lettering.
    const wb = new THREE.Group();
    const WB_W = 4.2, WB_H = 1.3;
    wb.add(at(box(WB_W, WB_H, 0.1, P.wallShade), 0, WB_H / 2, 0));
    wb.add(at(box(WB_W + 0.04, 0.04, 0.14, P.wood), 0, WB_H + 0.02, 0));
    wb.add(at(box(2.7, 0.78, 0.02, P.whiteboard), -0.55, 0.82, 0.06));
    wb.add(at(box(2.7, 0.025, 0.05, P.charcoal), -0.55, 0.42, 0.08));
    // marker sketches: plain strokes and boxes, no words
    for (const [x, y, w, c] of [[-1.5, 1.0, 0.6, P.ink], [-1.5, 0.9, 0.42, P.ink], [-0.65, 1.02, 0.5, P.lake], [0.15, 0.92, 0.6, P.terra], [-0.9, 0.72, 1.2, P.sageDark]] as const)
      wb.add(at(box(w, 0.016, 0.004, c), x, y, 0.072));
    for (const x of [-1.65, -0.95, -0.25]) wb.add(at(box(0.32, 0.2, 0.004, P.lake), x, 0.62, 0.071).translateZ(0));
    wb.add(at(livingWall(1.15, 0.95), 1.47, 0.72, 0.06));
    put(wb, 10.1, 3.6, 0, 'whiteboard wall');
    const t = MEETING_TABLE;
    const table = group(at(rbox(t.w, 0.045, t.d, P.woodLight, 0.02), 0, DESK_H - 0.02, 0));
    for (const sx of [-1, 1]) table.add(at(box(0.05, DESK_H - 0.04, t.d - 0.2, METAL), sx * (t.w / 2 - 0.2), (DESK_H - 0.04) / 2, 0));
    table.add(at(vase(), 0.0, DESK_H, 0));
    put(table, t.x, t.z, 0, 'meeting table');
    for (const dx of [-0.7, 0, 0.7]) {
      put(chair(P.oat), t.x + dx, t.z - 0.7, 0, 'meeting chair');
      put(chair(P.oat), t.x + dx, t.z + 0.7, Math.PI, 'meeting chair');
    }
    pools.push({ x: t.x, z: t.z, r: 1.9, a: 0.14 });
    // Reserved for the future web chat with Yor: two lake-blue chairs at a small round table.
    const y = YOR_CHAT_SPOT;
    const small = group(at(cyl(0.32, 0.32, 0.035, P.woodLight, 20), 0, 0.46, 0), at(cyl(0.03, 0.03, 0.44, METAL, 6), 0, 0.22, 0), at(cyl(0.18, 0.18, 0.02, METAL, 12), 0, 0.01, 0));
    small.add(at(mug(P.cream), 0.08, 0.48, 0.05));
    put(small, y.x, y.z, 0, 'yor chat table');
    put(chair(P.lake), y.x - 0.6, y.z, Math.PI / 2, 'yor chat chair');
    put(chair(P.lake), y.x + 0.6, y.z, -Math.PI / 2, 'yor chat chair');
    put(floorLamp(1.45), 7.85, 8.35, 0, 'lamp');
    pools.push({ x: y.x, z: y.z, r: 1.4, a: 0.18 });
    put(bush(160, P.terra, 0.8), 12.2, 8.25, 0, 'plant');
  }

  // ---- library: low shelves with lanes for the nook, a tall bookcase, the quiet nook ----
  {
    put(shelving(1.1, 0.9, 150, 0.3), 13.85, 3.55, 0, 'library shelf');
    put(shelving(1.25, 0.9, 151, 0.3), 16.95, 3.55, 0, 'library shelf');
    put(shelving(1.6, 1.75, 152, 0.34), 17.55, 5.6, -Math.PI / 2, 'library bookcase');
    root.add(at(smallPlant(153), 13.6, 0.96, 3.55));
    root.add(at(vase(), 17.1, 0.96, 3.55));
    NOOK_CHAIRS.forEach((ch, i) => put(armchair(i ? P.sage : P.clay), ch.x, ch.z, ch.facing, 'nook chair'));
    const side = group(at(cyl(0.28, 0.28, 0.04, P.wood, 16), 0, 0.42, 0), at(cyl(0.025, 0.025, 0.4, METAL, 6), 0, 0.2, 0), at(cyl(0.18, 0.18, 0.02, METAL, 12), 0, 0.01, 0));
    side.add(at(books(80, 2), 0, 0.44, 0, 0.5));
    put(side, NOOK.x, NOOK.z + 0.55, 0, 'side table');
    // the nook is a refuge: one low lamp, a softer pool than the lounge
    put(floorLamp(1.35), 17.3, 8.25, 0, 'lamp');
    pools.push({ x: 15.6, z: 7.6, r: 1.9, a: 0.15 });
    put(tallPlant(81, P.stoneware, 1.6), 13.45, 8.2, 0, 'plant');
    put(snakePlant(83, P.stoneware), 17.45, 7.1, 0, 'plant');
  }

  // ---- main door and lobby (1.5.0) ----
  // A small stone lobby on the +z side, in front of the Scoop Station: glass double doors with
  // brass pulls, the "Serrano Signal" sign above them, a reception desk, a door mat, plants
  // and a bench. Kept low (fascia top 2.55) and deep enough (3.2 m) that it never hides the
  // Scoop Station lettering from the default camera. Everything bakes except the glass,
  // which is one extra transparent draw call (see docs/CURRENT-STATE.md, Perf budget).
  {
    const L = LOBBY, lw = L.x1 - L.x0, ld = L.z1 - L.z0, lcx = (L.x0 + L.x1) / 2, lcz = (L.z0 + L.z1) / 2;
    const STONE = '#d8d1c5', STONE2 = '#cdc5b7';
    B(lw, 0.35, ld + 0.02, STONE, lcx, -0.173, lcz + 0.01);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) if ((r + c) % 2) B(lw / 5 - 0.02, 0.004, ld / 4 - 0.02, STONE2, L.x0 + (c + 0.5) * (lw / 5), 0.003, L.z0 + (r + 0.5) * (ld / 4));
    B(lw + 0.3, 0.35, 0.15, '#8a6a4f', lcx, -0.176, L.z1 + 0.075);
    B(lw + 0.9, 0.08, ld + 0.45, '#ddd0bc', lcx, -0.39, lcz + 0.22);
    // low side walls with an oak cap, so the lobby reads as a room without hiding anything
    // Side walls carry the Dashboard / Invoicing door gaps: solid segments only,
    // so Marco walks through an opening, never through the wall itself.
    for (const x of [L.x0 - 0.07, L.x1 + 0.07]) {
      for (const [z0, z1] of [[L.z0, 11.35], [12.25, L.z1]] as const) {
        B(0.14, 0.95, z1 - z0, P.wall, x, 0.475, (z0 + z1) / 2);
        B(0.18, 0.04, z1 - z0 + 0.02, P.wood, x, 0.97, (z0 + z1) / 2);
      }
    }
    // storefront: steel frame, two fixed sidelights and two glass door leaves
    const gz = L.z1, DH = 2.1, FT = 2.55;
    const lobbyGlass = new THREE.MeshLambertMaterial({ color: '#dfe9ec', transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
    const pane = (w: number, h: number, x: number, y: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lobbyGlass); m.position.set(x, y, gz); m.renderOrder = 2; root.add(m); };
    const doorL = lcx - 0.85, doorR = lcx + 0.85;
    for (const x of [L.x0, doorL, lcx, doorR, L.x1]) B(0.07, DH, 0.08, METAL, x, DH / 2, gz);
    for (const x of [(L.x0 + doorL) / 2, (doorR + L.x1) / 2]) B(0.035, DH, 0.05, METAL, x, DH / 2, gz);
    B(lw + 0.07, 0.06, 0.08, METAL, lcx, DH, gz);
    B(lw + 0.07, 0.05, 0.08, METAL, lcx, 0.025, gz);
    pane(doorL - L.x0 - 0.06, DH - 0.06, (L.x0 + doorL) / 2, DH / 2);
    pane(L.x1 - doorR - 0.06, DH - 0.06, (doorR + L.x1) / 2, DH / 2);
    for (const sx of [-1, 1]) {
      const cx = lcx + sx * 0.425;
      pane(0.78, DH - 0.08, cx, DH / 2);
      B(0.84, 0.1, 0.05, METAL, cx, 0.09, gz); // kick plate
      // vertical brass pulls on both faces, near the meeting stiles
      for (const fz of [0.07, -0.07]) {
        B(0.025, 0.55, 0.025, P.brass, lcx + sx * 0.1, 1.05, gz + fz);
        for (const y of [0.8, 1.3]) B(0.02, 0.02, 0.05, P.brass, lcx + sx * 0.1, y, gz + fz / 2);
      }
    }
    // fascia with the sign, facing out toward the default camera
    B(lw + 0.2, FT - DH - 0.03, 0.16, '#2b211b', lcx, (FT + DH + 0.03) / 2, gz);
    B(lw + 0.26, 0.04, 0.22, P.brass, lcx, FT + 0.02, gz);
    const sign = artPlane(2.55, 0.42, 'sign');
    sign.position.set(lcx, (FT + DH + 0.03) / 2, gz + 0.085);
    root.add(sign);
    const back = artPlane(2.0, 0.33, 'sign');
    back.position.set(lcx, (FT + DH + 0.03) / 2, gz - 0.085);
    back.rotation.y = Math.PI;
    root.add(back);
    // door mat just inside the doors
    B(1.7, 0.012, 0.85, '#3b3632', lcx, 0.008, gz - 0.55);
    B(1.5, 0.004, 0.68, '#5a524a', lcx, 0.016, gz - 0.55);
    // reception desk on the left, facing the doors (front panel toward +z), oak top, a lamp
    // 1.8.0: the same spot layout.ts uses for Yor's place beside it (RECEPTION_SPOT)
    const rx = RECEPTION_DESK.x, rz = RECEPTION_DESK.z;
    B(1.2, 0.5, 0.42, P.woodDark, rx, 0.25, rz);
    B(1.26, 0.035, 0.5, P.wood, rx, 0.52, rz - 0.02);
    B(1.2, 0.08, 0.3, P.woodDark, rx, 0.58, rz + 0.12);
    B(1.24, 0.02, 0.32, P.brass, rx, 0.63, rz + 0.12);
    add(tableLamp(), rx - 0.4, 0.54, rz - 0.08);
    add(smallPlant(301), rx + 0.42, 0.54, rz - 0.08);
    add(chair(P.leather), rx, 0, rz - 0.55);
    pools.push({ x: rx - 0.4, z: rz, r: 1.0, a: 0.12 });
    // a bench along the right wall and two plants by the doors
    const bx = L.x1 - 0.35, bz = lcz - 1.05; // clear of the Invoicing door
    B(0.4, 0.04, 1.2, P.wood, bx, 0.24, bz);
    for (const dz of [-0.5, 0.5]) B(0.36, 0.22, 0.04, METAL, bx, 0.11, bz + dz);
    add(tallPlant(302, P.stoneware, 1.25), L.x1 - 0.32, 0, gz - 0.38);
    add(bush(303, P.terra, 0.7), L.x0 + 0.32, 0, gz - 0.38);
  }


  // ---- Portal wing rooms: Dashboard (left) and Invoicing (right) off the lobby ----
  // Expanded, staffed interiors visible from outside: low walls with oak caps and
  // glass above on the lobby side, two desks with chairs, a board, shelf, rug and
  // plants. Two scenery bots work inside each room. Walking through the signed
  // door opens that page (marco-control.ts); preview rewrites to the sample tour.
  for (const pt of PORTALS) {
    const r = pt.room, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, w = r.x1 - r.x0, d = r.z1 - r.z0;
    const dir = pt.id === 'dashboard' ? -1 : 1;
    const accent = pt.id === 'dashboard' ? '#d85a38' : '#55708f';
    B(w, 0.04, d, pt.id === 'dashboard' ? '#e8ded2' : '#dde3e6', cx, 0.02, cz);
    B(w - 0.7, 0.015, d - 0.7, pt.id === 'dashboard' ? '#d9c6ae' : '#c3ced4', cx, 0.045, cz);
    // Low perimeter walls (camera sees the interior), oak caps, accent stripe.
    const farX = pt.id === 'dashboard' ? r.x0 : r.x1;
    B(0.14, 1.05, d, P.wall, farX, 0.525, cz);
    B(w, 1.05, 0.14, P.wall, cx, 0.525, r.z0);
    B(w, 1.05, 0.14, P.wall, cx, 0.525, r.z1);
    B(0.2, 0.05, d, P.wood, farX, 1.08, cz);
    B(w, 0.05, 0.2, P.wood, cx, 1.08, r.z0);
    B(w, 0.05, 0.2, P.wood, cx, 1.08, r.z1);
    B(0.16, 0.09, d - 0.3, accent, farX, 0.92, cz);
    // Glass above the low wall on the lobby side, door gap left open.
    const glassMat = new THREE.MeshLambertMaterial({ color: '#dfe9ec', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
    for (const [z0, z1] of [[r.z0, pt.door.z0], [pt.door.z1, r.z1]] as const) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, 1.05), glassMat);
      pane.position.set(pt.door.x, 1.58, (z0 + z1) / 2); pane.rotation.y = Math.PI / 2; pane.renderOrder = 2; root.add(pane);
      B(0.06, 0.05, z1 - z0, METAL, pt.door.x, 2.12, (z0 + z1) / 2);
    }
    // Door frame + sign facing the lobby.
    for (const dz of [pt.door.z0, pt.door.z1]) B(0.16, 2.05, 0.1, P.charcoal, pt.door.x, 1.02, dz);
    B(0.16, 0.12, pt.door.z1 - pt.door.z0 + 0.2, P.charcoal, pt.door.x, 2.08, (pt.door.z0 + pt.door.z1) / 2);
    const cnv = document.createElement('canvas'); cnv.width = 512; cnv.height = 128;
    const g2 = cnv.getContext('2d')!;
    g2.fillStyle = '#141416'; g2.fillRect(0, 0, 512, 128);
    g2.fillStyle = '#f7f6f3'; g2.font = '700 58px system-ui, sans-serif';
    g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.fillText(pt.label, 256, 66);
    const tex = new THREE.CanvasTexture(cnv);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.33), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    sign.position.set(pt.door.x + (pt.id === 'dashboard' ? 0.1 : -0.1), 2.32, (pt.door.z0 + pt.door.z1) / 2);
    sign.rotation.y = pt.id === 'dashboard' ? Math.PI / 2 : -Math.PI / 2;
    root.add(sign);
    // Interior: two workstations, board with bars, shelf, plants, lamp pool.
    for (const [dx, dz] of [[cx + dir * 1.55, 11.8], [cx + dir * 0.35, 10.75]] as const) {
      B(1.24, 0.05, 0.56, P.woodLight, dx, 0.45, dz);
      B(0.06, 0.43, 0.48, METAL, dx - 0.54, 0.22, dz);
      B(0.06, 0.43, 0.48, METAL, dx + 0.54, 0.22, dz);
      B(0.52, 0.34, 0.03, P.charcoal, dx, 0.72, dz - 0.14);
      B(0.46, 0.28, 0.01, accent, dx, 0.72, dz - 0.12);
      add(chair(P.oat), dx, 0, dz + 0.65, Math.PI);
    }
    // Board on the far wall: frame + simple bars, no fake numbers.
    B(0.05, 0.85, 1.5, P.charcoal, farX - dir * 0.1, 1.45, cz);
    [0.28, 0.45, 0.36, 0.58].forEach((h, i) => B(0.03, h, 0.16, accent, farX - dir * 0.14, 1.12 + h / 2, cz - 0.48 + i * 0.32));
    add(bush(pt.id === 'dashboard' ? 401 : 402, P.terra, 0.85), cx - dir * 1.9, 0, 12.75);
    add(tallPlant(pt.id === 'dashboard' ? 403 : 404, P.stoneware, 1.15), cx + dir * 2.05, 0, 10.7);
    pools.push({ x: cx, z: cz, r: 2.0, a: 0.15 });
  }

  // ---- band check: nothing may stand on a lettering band ----
  const bandViolations: string[] = [];
  const bands: { id: string; r: Rect }[] = ZONES.filter((zz) => zz.label).map((zz) => ({ id: zz.id, r: { x0: zz.rect.x0, x1: zz.rect.x1, z0: zz.rect.z1 - zz.band, z1: zz.rect.z1 } }));
  for (const [o, name] of names) {
    const f = footprintOf(o);
    if (!f) continue;
    const c = Math.abs(Math.cos(f.ry)), s = Math.abs(Math.sin(f.ry));
    const hw = (f.w * c + f.d * s) / 2, hd = (f.w * s + f.d * c) / 2;
    for (const b of bands) {
      if (f.x + hw > b.r.x0 + 0.25 && f.x - hw < b.r.x1 - 0.25 && f.z + hd > b.r.z0 && f.z - hd < b.r.z1) bandViolations.push(`${name} on ${b.id}`);
    }
  }

  // ---- pull laptop screens into one dynamic mesh ----
  root.updateMatrixWorld(true);
  const marks: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData.screenId) marks.push(o as THREE.Mesh); });
  const OFF = new THREE.Color('#26231f');
  const ranges = new Map<string, { start: number; count: number; level: number; err: boolean }>();
  /** Rack LED vertex ranges, per blink group, and whether each group is lit. */
  const ledRanges: { start: number; count: number }[][] = LED_COLS.map(() => []);
  const ledOn: (boolean | null)[] = LED_COLS.map(() => null);
  const geos: THREE.BufferGeometry[] = [];
  let vtx = 0;
  for (const m of marks) {
    const g = flatten(m, m.matrixWorld, OFF);
    const range = { start: vtx, count: g.getAttribute('position').count, level: -1, err: false };
    if (m.userData.ledGroup !== undefined) ledRanges[m.userData.ledGroup].push(range);
    else ranges.set(m.userData.screenId, range);
    vtx += g.getAttribute('position').count;
    geos.push(g);
    m.removeFromParent();
  }
  const screensGeo = new THREE.BufferGeometry();
  {
    const pos = new Float32Array(vtx * 3), col = new Float32Array(vtx * 3);
    let o = 0;
    for (const g of geos) {
      pos.set((g.getAttribute('position') as THREE.BufferAttribute).array as Float32Array, o * 3);
      col.set((g.getAttribute('color') as THREE.BufferAttribute).array as Float32Array, o * 3);
      o += g.getAttribute('position').count;
      g.dispose();
    }
    screensGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    screensGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const screens = new THREE.Mesh(screensGeo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  screens.userData.dynamic = true;
  screens.matrixAutoUpdate = false;
  root.add(screens);
  const ON = new THREE.Color('#cfe0d6'), ERR = new THREE.Color('#c98270'), LED_DIM = new THREE.Color('#2b2825'), tmp = new THREE.Color();
  const colAttr = screensGeo.getAttribute('color') as THREE.BufferAttribute;
  function setScreen(botId: string, level: number, error = false): boolean {
    const r = ranges.get(botId);
    if (!r) return false;
    const lv = Math.round(level * 100) / 100;
    if (r.level === lv && r.err === error) return false;
    r.level = lv;
    r.err = error;
    tmp.copy(OFF).lerp(error ? ERR : ON, Math.min(1, lv * 1.4));
    for (let i = r.start; i < r.start + r.count; i++) colAttr.setXYZ(i, tmp.r, tmp.g, tmp.b);
    colAttr.needsUpdate = true;
    return true;
  }

  // ---- bake static geometry, then paint the floor overlay ----
  performance.mark('vo:built');
  // The cut groups bake on their own (a few extra draw calls), the rest of the room as before.
  let cutDraws = 0;
  for (const g of [backWall, leftWall, rightWall, suite]) cutDraws += (await bakeStatic(g, pause)).drawables;
  const { drawables } = await bakeStatic(root, pause);
  performance.mark('vo:merged');
  const spills: Spill[] = backWins.map(([c, w]) => ({ x0: c - w / 2, z0: FLOOR.z0, x1: c + w / 2, z1: FLOOR.z0 + 2.6, a: 0.14 }));
  spills.push({ x0: FLOOR.x1 - 2.4, z0: RIGHT_WIN.z - RIGHT_WIN.w / 2, x1: FLOOR.x1, z1: RIGHT_WIN.z + RIGHT_WIN.w / 2, a: 0.12 });
  const walls = [
    { x0: FLOOR.x0, z0: FLOOR.z0, x1: FLOOR.x1, z1: FLOOR.z0 + 0.6 },
    { x0: FLOOR.x0, z0: FLOOR.z0, x1: FLOOR.x0 + 0.6, z1: FLOOR.z1 },
    { x0: FLOOR.x1 - 0.6, z0: FLOOR.z0, x1: FLOOR.x1, z1: GLASS.z },
  ];
  const overlay = floorOverlay(FLOOR, feet, pools, spills, walls, Math.max(14, Math.round(RUG_PPU / 3.5)));
  root.add(overlay);
  performance.mark('vo:overlay');

  // ---- ambient ----
  let lastMinute = -1;
  let lastResearch = -1;
  let lastTv = -1;
  function ambient(t: number): boolean {
    let changed = false;
    // TVs: once a second is plenty for a calm picture
    if (t - lastTv >= 1) {
      lastTv = t;
      tvFeed.frame(t);
      changed = true;
    }
    // research screens at about 3 updates a second, whatever the caller's rate
    if (t - lastResearch >= 0.33) {
      lastResearch = t;
      research.frame(t);
      changed = true;
    }
    // rack lights: each group breathes on its own slow cycle
    for (let i = 0; i < LED_COLS.length; i++) {
      const on = Math.sin(t * (0.7 + i * 0.37) + i * 1.7) > -0.2;
      if (ledOn[i] === on) continue;
      ledOn[i] = on;
      tmp.copy(LED_COLS[i]);
      if (!on) tmp.lerp(LED_DIM, 0.62);
      for (const r of ledRanges[i]) for (let k = r.start; k < r.start + r.count; k++) colAttr.setXYZ(k, tmp.r, tmp.g, tmp.b);
      colAttr.needsUpdate = true;
      changed = true;
    }
    const now = new Date();
    const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
    if (minute !== lastMinute) {
      lastMinute = minute;
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hour12: false }).formatToParts(now);
      const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 12;
      const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
      clock.hour.rotation.z = -((h + m / 60) / 12) * Math.PI * 2;
      clock.min.rotation.z = -(m / 60) * Math.PI * 2;
      changed = true;
    }
    return changed;
  }
  research.frame(0);
  tvFeed.frame(0);
  ambient(0);

  // ---- cutaway ----
  // A wall goes down when the camera is outside it (with a metre of slack so it does not
  // flicker right at the line). The C-suite glass and partitions drop to rail height when
  // you look from behind the offices or from the left, where they would stand in front of
  // the bots. Scale only: no new materials, no transparency sorting, no extra draw calls.
  const SUITE_LOW = 0.42;
  const cuts = [
    { name: 'backWall', g: backWall, down: 0, s: 1, test: (c: THREE.Vector3, was: boolean) => c.z < FLOOR.z0 + (was ? 1.5 : 0.5), low: 0 },
    { name: 'leftWall', g: leftWall, down: 0, s: 1, test: (c: THREE.Vector3, was: boolean) => c.x < FLOOR.x0 + (was ? 1.5 : 0.5), low: 0 },
    { name: 'rightWall', g: rightWall, down: 0, s: 1, test: (c: THREE.Vector3, was: boolean) => c.x > FLOOR.x1 - (was ? 1.5 : 0.5), low: 0 },
    { name: 'suite', g: suite, down: 0, s: 1, test: (c: THREE.Vector3, was: boolean) => c.z < GLASS.z + (was ? 2 : 1) || c.x < FLOOR.x0 + (was ? 1 : 0) || c.x > FLOOR.x1 - (was ? 1 : 0), low: SUITE_LOW },
  ];
  let lastCut = 0;
  function cutaway(cam: THREE.Vector3, now: number, instant: boolean): boolean {
    const dt = lastCut ? Math.min(0.1, (now - lastCut) / 1000) : 0.016;
    lastCut = now;
    let moving = false;
    for (const c of cuts) {
      c.down = c.test(cam, c.down === 1) ? 1 : 0;
      const want = c.down ? c.low : 1;
      if (c.s === want) continue;
      // about a quarter second for a full fold, instant with reduce motion
      c.s = instant ? want : c.s < want ? Math.min(want, c.s + dt * 4) : Math.max(want, c.s - dt * 4);
      c.g.scale.y = Math.max(0.001, c.s);
      c.g.visible = c.s > 0.02;
      if (c.s !== want) moving = true;
    }
    return moving;
  }
  const cutState = () => Object.fromEntries(cuts.map((c) => [c.name, +c.s.toFixed(2)]));


  // ---- first-person shell (Marco eye-test, Dec 28) ----
  // Birds-eye keeps the dollhouse cutaway. In FP the room must close: ceiling at WALL_H
  // with beams + light panels, front/right walls, door frames with open leaves, and
  // textured partition faces so nothing reads as dark void or blank slab up close.
  const fpShell = new THREE.Group();
  fpShell.visible = false;
  {
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.6, D + 3.6), new THREE.MeshBasicMaterial({ color: '#e9e0cf' }));
    ceil.rotation.x = Math.PI / 2; ceil.position.set(CX, WALL_H, CZ + 1.5); fpShell.add(ceil);
    for (let x = FLOOR.x0 + 3; x < FLOOR.x1; x += 6) fpShell.add(at(box(0.14, 0.1, D, P.wood), x, WALL_H - 0.05, CZ));
    const panel = glow('#fff6e0', '#ffe9b8', 0.85);
    for (let x = -15; x <= 15; x += 6) for (const z of [-9.5, -3.5, 2.5, 7.5]) fpShell.add(at(box(2.4, 0.05, 0.7, panel), x, WALL_H - 0.04, z));
    // front wall (z = FLOOR.z1) with lobby opening, right wall remainder
    const fwMat = new THREE.MeshBasicMaterial({ color: '#e6dccb' });
    const fw = (x0: number, x1: number) => fpShell.add(at(box(x1 - x0, WALL_H, 0.24, fwMat), (x0 + x1) / 2, WALL_H / 2, FLOOR.z1 + 0.12));
    fw(FLOOR.x0, LOBBY.x0); fw(LOBBY.x1, FLOOR.x1);
    fpShell.add(at(box(LOBBY.x1 - LOBBY.x0, WALL_H - 2.3, 0.24, fwMat), (LOBBY.x0 + LOBBY.x1) / 2, 2.3 + (WALL_H - 2.3) / 2, FLOOR.z1 + 0.12));
    fpShell.add(at(box(0.24, WALL_H, FLOOR.z1 - GLASS.z, fwMat), FLOOR.x1 + 0.12, WALL_H / 2, (GLASS.z + FLOOR.z1) / 2));
    // readable doors: charcoal frame + open oak leaf + brass handle at every glass door gap
    const doorGaps: [number, number][] = [[GLASS.doorX0, GLASS.doorX1], ...OFFICES.map((o): [number, number] => [o.doorX0, o.doorX1]), [KILLUA_OFFICE.doorX0, KILLUA_OFFICE.doorX1]];
    for (const [a, b] of doorGaps) {
      fpShell.add(at(box(0.09, 2.3, 0.12, P.charcoal), a, 1.15, GLASS.z));
      fpShell.add(at(box(0.09, 2.3, 0.12, P.charcoal), b, 1.15, GLASS.z));
      fpShell.add(at(box(b - a + 0.18, 0.1, 0.12, P.charcoal), (a + b) / 2, 2.32, GLASS.z));
      const leaf = at(box(b - a - 0.06, 2.2, 0.05, P.woodLight), a + (b - a) / 2, 1.1, GLASS.z);
      leaf.geometry.translate(-(b - a) / 2 + 0.03, 0, 0); leaf.position.x = a + 0.03; leaf.rotation.y = -1.15; // swung open into office
      fpShell.add(leaf);
      fpShell.add(at(box(0.16, 0.035, 0.035, P.brass), a + 0.22, 1.02, GLASS.z - 0.55));
    }
    // partition faces: felt slabs both sides, no blank brown wall at close range
    for (const o of OFFICES) for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
      fpShell.add(at(box(0.03, 0.72, 1.35, i % 2 ? P.sage : P.oat), o.x1 + side * 0.07, 0.58, FLOOR.z0 + 1.1 + i * 1.7));
    }
  }
  root.add(fpShell);
  const setFirstPerson = (on: boolean) => { fpShell.visible = on; };

  return { root, usageBoard, setFirstPerson, setScreen, ambient, bandViolations, drawables: drawables + cutDraws + 2, lightMats: { sky, shade: SHADE_MAT }, cutaway, cutState, setFloorLabels: (night) => labelMat.color.set(night ? LABEL_NIGHT : LABEL_DAY) };
}
