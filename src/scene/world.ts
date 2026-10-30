import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { P, mat, glow, box, cyl, at } from './materials';
import { woodFloor, rugAtlas, plasterTexture, fabricTexture, artTexture, rng, UsageBoard, RUG_PPU, CPU_2D, type RugItem } from './textures';
import { ResearchWall, TvFeed } from './screens';
import { bakeStatic, flatten, floorOverlay, footprintOf, type Footprint, type Pool, type Spill } from './bake';
import {
  FLOOR, WALL_H, ZONES, DESKS, SEATS, DESK_H, CHAIR_H, GLASS, MARCO_DESK, MARCO_SEAT, SOFAS, COFFEE_TABLES, SOFA_H,
  NOOK_CHAIRS, BREAK_TABLE, STOOLS, STOOL_H, TVS, OFFICES, OFFICE_DESK_Z, type DeskSpec, type Rect,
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
}

// ---------- small helpers ----------

function rbox(w: number, h: number, d: number, color: string | THREE.Material, r = 0.03, seg = 1) {
  const m = typeof color === 'string' ? mat(color) : color;
  // A 3 cm round-over is about a pixel at the default zoom, but RoundedBoxGeometry costs
  // 108 triangles to a plain box's 12. Small radii get a plain box, so the baked floor
  // stays cheap for phones (see docs/perf-budget.md).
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
  g.add(at(rbox(0.42, 0.07, 0.4, color, 0.03), 0, CHAIR_H - 0.02, 0));
  g.add(at(rbox(0.4, 0.32, 0.06, color, 0.03), 0, CHAIR_H + 0.2, -0.2));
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
  const g = new THREE.Group();
  g.add(at(rbox(len, 0.16, 0.8, fabDark, 0.05), 0, 0.12, 0));
  const cushions = Math.max(1, Math.round(len / 1.25));
  const cw = (len - 0.3) / cushions;
  for (let i = 0; i < cushions; i++) g.add(at(rbox(cw - 0.03, 0.09, 0.62, fab, 0.04), -len / 2 + 0.15 + cw * (i + 0.5), SOFA_H - 0.04, 0.06));
  g.add(at(rbox(len, 0.4, 0.2, fab, 0.07), 0, 0.39, -0.31));
  g.add(at(rbox(0.16, 0.28, 0.8, fabDark, 0.06), -len / 2 + 0.06, 0.28, 0));
  g.add(at(rbox(0.16, 0.28, 0.8, fabDark, 0.06), len / 2 - 0.06, 0.28, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(box(0.03, 0.05, 0.03, METAL), sx * (len / 2 - 0.08), 0.025, sz * 0.32));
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

/** Framed art: thin black or oak frame with a linen mat. Wall mounted, faces +z. */
function frameArt(w: number, h: number, seed: number, frame: string = METAL) {
  const g = new THREE.Group();
  g.add(at(box(w, h, 0.03, frame), 0, 0, 0));
  g.add(at(box(w - 0.04, h - 0.04, 0.01, P.paper), 0, 0, 0.012));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, h * 0.7), mat('#ffffff', { map: artTexture(seed, 240, Math.round((240 * h) / w)), key: 'art' + seed }));
  pic.position.z = 0.019;
  g.add(pic);
  return g;
}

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

function rack(seed: number, leds: THREE.Material[]) {
  const g = new THREE.Group();
  g.add(at(box(0.6, 1.7, 0.75, '#3a3632'), 0, 0.85, 0));
  g.add(at(box(0.52, 1.56, 0.01, '#2b2825'), 0, 0.86, 0.38));
  const r = rng(seed);
  for (let i = 0; i < 9; i++) {
    const y = 0.22 + i * 0.16;
    g.add(at(box(0.5, 0.11, 0.012, '#45403b'), 0, y, 0.39));
    for (let k = 0; k < 3; k++) {
      const led = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.018), leds[Math.floor(r() * leds.length)]);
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

/** Art reuses a few seeds so pieces share textures and merge into fewer draw calls. */
const ART_SEEDS = [77, 41, 52, 9];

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

export async function buildWorld(): Promise<World> {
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
  const NOOK = { x: 15.2, z: 6.4, r: 2.1 };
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
      else rug.position.set(NOOK.x, 0.006, NOOK.z);
      root.add(rug);
    });
  }
  await pause();

  // walls: one window per private office, one in Marco's office
  const plaster = mat('#ffffff', { map: plasterTexture(P.wall, 5, [6, 1]), key: 'plaster' });
  const sky = skyMaterial();
  const backWins: [number, number][] = [[-16.6, 1.4], ...OFFICES.map((o) => [o.cx, 1.4] as [number, number])];
  const back = wallRun(W + 0.3, backWins, plaster, sky);
  back.position.set(CX, 0, FLOOR.z0 - 0.15);
  // Each outer wall lives in its own group with everything hung on it, so the cutaway can
  // fold the whole wall down in one go (see docs/DESIGN.md, "Walls in the 360 view").
  const backWall = new THREE.Group(), leftWall = new THREE.Group(), suite = new THREE.Group();
  for (const g of [backWall, leftWall, suite]) { g.userData.dynamic = true; g.userData.keep = true; root.add(g); }
  backWall.add(back);
  // left wall runs along z; local x maps to world z = CZ - x
  const left = wallRun(D, [[CZ - 7.0, 2.2], [CZ + 1.8, 2.0], [CZ + 9.6, 1.8]], plaster, sky);
  left.rotation.y = Math.PI / 2;
  left.position.set(FLOOR.x0 - 0.15, 0, CZ);
  leftWall.add(left);
  // Curbs stay put when a wall folds down, so the room still has an edge. They sit inside
  // the wall, so they never show while the wall is up.
  root.add(at(box(W + 0.26, 0.3, 0.27, plaster), CX, 0.15, FLOOR.z0 - 0.15));
  root.add(at(box(W + 0.26, 0.03, 0.28, P.wallShade), CX, 0.31, FLOOR.z0 - 0.15));
  root.add(at(box(0.27, 0.3, D - 0.04, plaster), FLOOR.x0 - 0.15, 0.15, CZ));
  root.add(at(box(0.28, 0.03, D - 0.04, P.wallShade), FLOOR.x0 - 0.15, 0.31, CZ));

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
    for (const o of OFFICES) frame(o.x0, GLASS.z, o.x1, GLASS.z, [o.doorX0 - o.x0, o.doorX1 - o.x0]);
    suite.add(g);
  }

  // Low side partitions between offices: plaster with an oak cap, kept under bot-head
  // height so the default camera always sees into every office.
  {
    const len = GLASS.z - FLOOR.z0;
    const PH = 1.05;
    for (const x of [...OFFICES.slice(0, -1).map((o) => o.x1), FLOOR.x1 - 0.06]) {
      const wall = group(at(box(0.1, PH, len, P.wall), 0, PH / 2, 0), at(box(0.15, 0.045, len + 0.04, P.wood), 0, PH + 0.02, 0));
      suite.add(at(wall, x, 0, FLOOR.z0 + len / 2));
    }
  }
  await pause();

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
    put(tallPlant(12, P.stoneware), -17.4, -11.55, 0, 'plant');
    put(bush(13, P.terra, 0.8), -12.95, -11.55, 0, 'plant');
    put(armchair(P.leather), -13.3, -9.9, -Math.PI / 2, 'Marco armchair');
    put(floorLamp(1.45), -17.35, -8.6, 0, 'lamp');
    pools.push({ x: -17.25, z: -8.55, r: 1.6, a: 0.2 });
    leftWall.add(at(frameArt(0.8, 0.6, ART_SEEDS[0], P.wood), FLOOR.x0 + 0.02, 1.7, -11.3, Math.PI / 2));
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
    Marketing: P.sage, Product: P.oat, Clients: P.clay, Engineering: P.sageDark, Design: P.olive, 'Bot Lab': P.oat, 'Scoop Station': P.clay,
  };
  DESKS.forEach((spec: DeskSpec) => put(desk(spec.w, spec.big ? P.woodDark : P.woodLight), spec.x, spec.z, 0, 'desk ' + spec.zone));
  let ci = 0;
  for (const [botId, seat] of SEATS) {
    const zone = ZONES.find((zz) => seat.pos.x >= zz.rect.x0 && seat.pos.x <= zz.rect.x1 && seat.pos.z >= zz.rect.z0 - 0.3 && seat.pos.z <= zz.rect.z1);
    put(chair(zone?.kind === 'office' ? P.leather : CHAIR_BY_ZONE[zone?.id ?? ''] ?? P.oat), seat.pos.x, seat.pos.z, 0, 'chair ' + botId);
    root.add(at(laptop(botId), seat.pos.x + 0.08, DESK_H, seat.pos.z + 0.55));
    if (ci % 3 === 0) root.add(at(mug(ci % 2 ? P.terra : P.cream), seat.pos.x + 0.45, DESK_H, seat.pos.z + 0.6));
    else if (ci % 3 === 1) root.add(at(smallPlant(ci), seat.pos.x - 0.4, DESK_H, seat.pos.z + 0.72));
    if (ci % 4 === 2) root.add(at(books(ci, 2), seat.pos.x + 0.4, DESK_H, seat.pos.z + 0.72, 0.3));
    ci++;
  }
  await pause();

  // ---- C-suite offices: cozy and minimal ----
  const clock = clockFace();
  OFFICES.forEach((o, i) => {
    put(shelving(1.2, 0.9, 100 + i, 0.3), o.x0 + 0.24, -10.9, Math.PI / 2, 'office shelf');
    put(i % 2 ? snakePlant(110 + i, P.stoneware) : bush(110 + i, P.terra, 0.75), o.x1 - 0.32, -11.6, 0, 'plant');
    root.add(at(deskLamp(), o.cx - 0.85, DESK_H, OFFICE_DESK_Z - 0.16));
    pools.push({ x: o.cx - 0.85, z: OFFICE_DESK_Z, r: 1.1, a: 0.14 });
    // back wall: a print on one side of the window, felt panels on the other
    if (o.id === 'COO Office') backWall.add(at(clock.g, o.cx - 1.1, 1.75, wallZ + 0.02));
    else if (i % 2 === 0) backWall.add(at(frameArt(0.5, 0.65, ART_SEEDS[i % ART_SEEDS.length]), o.cx - 1.1, 1.6, wallZ));
    else {
      const panels = acoustic(i % 4 === 1 ? P.sage : P.oat);
      panels.scale.x = 0.62;
      backWall.add(at(panels, o.cx - 1.08, 1.55, wallZ + 0.03));
    }
    root.add(at(books(120 + i, 2), o.x0 + 0.24, 0.94, -10.6, Math.PI / 2));
  });
  {
    const cso = OFFICES.find((o) => o.id === 'CSO Office')!;
    put(telescope(), cso.cx + 1.0, -11.25, -0.6, 'telescope');
    const ceo = OFFICES.find((o) => o.id === 'CEO Office')!;
    root.add(at(trophy(), ceo.cx + 0.25, DESK_H, OFFICE_DESK_Z - 0.15));
    const cdo = OFFICES.find((o) => o.id === 'CDO Office')!;
    put(easel(), cdo.cx + 1.0, -11.2, -0.4, 'easel');
  }
  await pause();

  // ---- open-floor pods: decor in the back area between chair lanes ----
  const ledMats = ['#9fd0a4', '#9fd0a4', '#e7c27d', '#9fd0a4', '#c9e0d2', '#9fd0a4'].map((c) => glow(c, c, 0.9));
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
  for (const [i, x] of [13.4, 14.3, 15.2].entries()) put(rack(50 + i, ledMats), x, -4.9, 0, 'rack');
  put(bush(24, P.stoneware, 0.85), 17.2, -4.8, 0, 'plant');
  // soft dividers between pods, ending well before the lettering band
  for (const [i, x] of [-5.4, -2.2, 2.6].entries()) put(planter(4.6, 140 + i), x, -2.4, 0, 'planter');
  leftWall.add(at(frameArt(0.7, 0.9, ART_SEEDS[2]), FLOOR.x0 + 0.02, 1.55, -2.2, Math.PI / 2));
  leftWall.add(at(acoustic(P.sage), FLOOR.x0 + 0.03, 1.5, -4.4, Math.PI / 2));
  await pause();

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
  leftWall.add(at(frameArt(1.2, 0.8, ART_SEEDS[3], P.wood), FLOOR.x0 + 0.02, 1.6, 3.0, Math.PI / 2));
  leftWall.add(at(acoustic(P.oat), FLOOR.x0 + 0.03, 1.5, 5.6, Math.PI / 2));

  // ---- break room ----
  {
    const counter = new THREE.Group();
    counter.add(at(box(3.2, 0.62, 0.62, P.sageDark), 0, 0.31, 0));
    counter.add(at(box(3.24, 0.04, 0.66, P.stoneware), 0, 0.64, 0));
    for (let i = 0; i < 4; i++) counter.add(at(box(0.012, 0.5, 0.005, tint(P.sageDark, 0.85)), -1.2 + i * 0.8, 0.31, 0.312));
    put(counter, -5.5, 3.55, Math.PI, 'counter');
    const machine = new THREE.Group();
    machine.add(at(rbox(0.3, 0.36, 0.3, METAL, 0.03), 0, 0.18, 0));
    machine.add(at(cyl(0.05, 0.05, 0.03, P.brass, 8), 0, 0.37, 0));
    root.add(at(machine, -6.5, 0.66, 3.5));
    root.add(at(mug(P.cream), -6.1, 0.66, 3.45));
    root.add(at(mug(P.terra), -5.95, 0.66, 3.55));
    root.add(at(bush(40, P.stoneware, 0.35), -4.5, 0.66, 3.55));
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

  // ---- TVs (two in the lounge, one in the break room) ----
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
  await pause();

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

  // ---- library corner: low shelves (nothing tall near the aisle), a bench, a lamp ----
  {
    put(shelving(1.8, 0.9, 150, 0.3), 8.9, 4.75, 0, 'library shelf');
    put(shelving(1.8, 0.9, 151, 0.3), 11.3, 4.75, 0, 'library shelf');
    const bench = group(at(rbox(1.6, 0.06, 0.42, P.wood, 0.02), 0, 0.3, 0), at(rbox(1.5, 0.08, 0.36, P.linen, 0.03), 0, 0.37, 0));
    for (const sx of [-1, 1]) bench.add(at(box(0.04, 0.28, 0.36, METAL), sx * 0.7, 0.14, 0));
    put(bench, 10.1, 6.6, 0, 'library bench');
    put(floorLamp(1.5), 8.1, 8.7, 0, 'lamp');
    pools.push({ x: 8.2, z: 8.5, r: 1.7, a: 0.2 });
    put(tallPlant(152, P.terra, 1.5), 12.2, 8.9, 0, 'plant');
    put(smallPlant(153), 7.9, 6.3, 0, 'plant');
  }

  // ---- reading nook ----
  {
    NOOK_CHAIRS.forEach((ch, i) => put(armchair(i ? P.sage : P.clay), ch.x, ch.z, ch.facing, 'nook chair'));
    const side = group(at(cyl(0.28, 0.28, 0.04, P.wood, 16), 0, 0.42, 0), at(cyl(0.025, 0.025, 0.4, METAL, 6), 0, 0.2, 0), at(cyl(0.18, 0.18, 0.02, METAL, 12), 0, 0.01, 0));
    side.add(at(books(80, 2), 0, 0.44, 0, 0.5));
    put(side, NOOK.x + 0.1, NOOK.z - 0.1, 0, 'side table');
    put(floorLamp(1.5), 17.3, 8.6, 0, 'lamp');
    pools.push({ x: 17.0, z: 8.3, r: 1.8, a: 0.2 });
    put(tallPlant(81, P.stoneware, 1.6), 17.4, 4.0, 0, 'plant');
    put(bush(82, P.terra), 13.4, 9.4, 0, 'plant');
    put(snakePlant(83, P.stoneware), 13.3, 3.6, 0, 'plant');
  }
  await pause();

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
  const geos: THREE.BufferGeometry[] = [];
  let vtx = 0;
  for (const m of marks) {
    const g = flatten(m, m.matrixWorld, OFF);
    ranges.set(m.userData.screenId, { start: vtx, count: g.getAttribute('position').count, level: -1, err: false });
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
  const ON = new THREE.Color('#cfe0d6'), ERR = new THREE.Color('#c98270'), tmp = new THREE.Color();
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
  for (const g of [backWall, leftWall, suite]) cutDraws += (await bakeStatic(g, pause)).drawables;
  const { drawables } = await bakeStatic(root, pause);
  performance.mark('vo:merged');
  const spills: Spill[] = backWins.map(([c, w]) => ({ x0: c - w / 2, z0: FLOOR.z0, x1: c + w / 2, z1: FLOOR.z0 + 2.6, a: 0.14 }));
  const walls = [{ x0: FLOOR.x0, z0: FLOOR.z0, x1: FLOOR.x1, z1: FLOOR.z0 + 0.6 }, { x0: FLOOR.x0, z0: FLOOR.z0, x1: FLOOR.x0 + 0.6, z1: FLOOR.z1 }];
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
    for (let i = 0; i < ledMats.length; i++) {
      const on = Math.sin(t * (0.7 + i * 0.37) + i * 1.7) > -0.2 ? 0.95 : 0.25;
      if (ledMats[i].emissiveIntensity !== on) { ledMats[i].emissiveIntensity = on; changed = true; }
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
    { name: 'suite', g: suite, down: 0, s: 1, test: (c: THREE.Vector3, was: boolean) => c.z < GLASS.z + (was ? 2 : 1) || c.x < FLOOR.x0 + (was ? 1 : 0), low: SUITE_LOW },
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

  return { root, usageBoard, setScreen, ambient, bandViolations, drawables: drawables + cutDraws + 2, lightMats: { sky, shade: SHADE_MAT }, cutaway, cutState };
}
