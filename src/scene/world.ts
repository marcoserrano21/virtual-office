import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  ZONES, FLOOR, WALL_H, DESKS, DESK_H, CHAIR_H, SEATS, GLASS, MARCO_DESK, MARCO_SEAT,
  SOFAS, COFFEE_TABLES, SOFA_H, type DeskSpec,
} from './layout';
import { box, cyl, mat, P, at } from './materials';
import { woodFloor, rugTexture, plasterTexture, fabricTexture, artTexture, UsageBoard, rng } from './textures';
import { ChartScreen, MapScreen, TerminalScreen } from './screens';

export interface World {
  root: THREE.Group;
  usageBoard: UsageBoard;
  laptopScreens: Map<string, THREE.MeshStandardMaterial>; // botId -> screen material
  tick: (t: number, dt: number) => void;
}

function rbox(w: number, h: number, d: number, color: string | THREE.Material, r = 0.05) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)), typeof color === 'string' ? mat(color) : color);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function group(...o: THREE.Object3D[]) {
  const g = new THREE.Group();
  o.forEach((x) => g.add(x));
  return g;
}

// ---------- furniture ----------

function desk(spec: { w: number; d?: number }) {
  const d = spec.d ?? 0.62;
  const top = at(rbox(spec.w, 0.045, d, P.woodLight, 0.015), 0, DESK_H - 0.022, 0);
  const legMat = mat(P.woodDark);
  const legs = [-1, 1].map((sx) => at(box(0.05, DESK_H - 0.045, d - 0.08, legMat), sx * (spec.w / 2 - 0.06), (DESK_H - 0.045) / 2, 0));
  const modesty = at(box(spec.w - 0.16, 0.18, 0.02, legMat), 0, DESK_H - 0.16, d / 2 - 0.05);
  return group(top, ...legs, modesty);
}

function chair(color: string) {
  const seat = at(rbox(0.4, 0.06, 0.38, color, 0.025), 0, CHAIR_H - 0.03, 0.06);
  const back = at(rbox(0.38, 0.34, 0.05, color, 0.025), 0, CHAIR_H + 0.18, -0.15);
  const post = at(cyl(0.02, 0.02, CHAIR_H - 0.06, P.charcoal, 8), 0, (CHAIR_H - 0.06) / 2 + 0.02, 0.04);
  const base1 = at(box(0.38, 0.025, 0.05, P.charcoal), 0, 0.02, 0.04);
  const base2 = at(box(0.05, 0.025, 0.38, P.charcoal), 0, 0.02, 0.04);
  return group(seat, back, post, base1, base2);
}

function laptop(screenMat: THREE.Material) {
  const g = new THREE.Group();
  g.add(at(rbox(0.34, 0.016, 0.23, '#cfc8bd', 0.006), 0, 0.008, 0));
  const lid = new THREE.Group();
  lid.position.set(0, 0.016, 0.11);
  lid.rotation.x = 0.28;
  const shell = at(rbox(0.34, 0.22, 0.012, '#cfc8bd', 0.006), 0, 0.11, 0);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.18), screenMat);
  screen.position.set(0, 0.11, -0.0075);
  screen.rotation.y = Math.PI;
  lid.add(shell, screen);
  g.add(lid);
  return g;
}

function mug(color: string) {
  return group(at(cyl(0.035, 0.032, 0.08, color, 12), 0, 0.04, 0));
}

function books(seed: number, n = 4) {
  const r = rng(seed);
  const cols = ['#b8664a', '#8a9a7b', '#c9a227', '#55708f', '#d8c7a6', '#6b5a4e'];
  const g = new THREE.Group();
  let y = 0;
  for (let i = 0; i < n; i++) {
    const h = 0.03 + r() * 0.02;
    const b = at(box(0.18 + r() * 0.06, h, 0.13 + r() * 0.03, cols[Math.floor(r() * cols.length)]), 0, y + h / 2, 0, (r() - 0.5) * 0.3);
    g.add(b);
    y += h;
  }
  return g;
}

function deskLamp() {
  const base = at(cyl(0.05, 0.06, 0.02, P.charcoal, 14), 0, 0.01, 0);
  const arm = at(cyl(0.008, 0.008, 0.28, P.charcoal, 6), 0, 0.15, 0);
  const shadeMat = new THREE.MeshStandardMaterial({ color: '#e9d9bd', roughness: 1, metalness: 0, emissive: '#ffcf96', emissiveIntensity: 0.12 });
  const shade = at(new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.1, 16, 1, true), shadeMat), 0.04, 0.3, 0);
  shadeMat.side = THREE.DoubleSide;
  shade.rotation.z = -0.5;
  return group(base, arm, shade);
}

function plant(kind: 'tall' | 'bush' | 'snake' | 'small', seed: number, potColor = P.pot) {
  const r = rng(seed);
  const g = new THREE.Group();
  const leafA = new THREE.MeshStandardMaterial({ color: P.leaf, roughness: 1, metalness: 0, flatShading: true });
  const leafB = new THREE.MeshStandardMaterial({ color: P.leafDark, roughness: 1, metalness: 0, flatShading: true });
  const potH = kind === 'small' ? 0.16 : 0.32;
  const potR = kind === 'small' ? 0.1 : 0.2;
  g.add(at(cyl(potR, potR * 0.82, potH, potColor, 18), 0, potH / 2, 0));
  g.add(at(cyl(potR * 0.92, potR * 0.92, 0.02, '#5a4433', 18), 0, potH - 0.005, 0));
  if (kind === 'tall') {
    g.add(at(cyl(0.02, 0.025, 1.0, P.woodDark, 6), 0, potH + 0.5, 0));
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17 + r() * 0.08, 0), r() > 0.5 ? leafA : leafB);
      leaf.scale.set(1, 0.6, 1);
      const a = r() * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.2 * r(), potH + 0.7 + r() * 0.7, Math.sin(a) * 0.2 * r());
      leaf.rotation.set(r() * 3, r() * 3, r() * 3);
      leaf.castShadow = true;
      g.add(leaf);
    }
  } else if (kind === 'bush' || kind === 'small') {
    const s = kind === 'small' ? 0.5 : 1;
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry((0.16 + r() * 0.08) * s, 0), r() > 0.5 ? leafA : leafB);
      const a = r() * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.12 * s, potH + (0.12 + r() * 0.2) * s, Math.sin(a) * 0.12 * s);
      leaf.rotation.set(r() * 3, r() * 3, r() * 3);
      leaf.castShadow = true;
      g.add(leaf);
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const h = 0.4 + r() * 0.45;
      const blade = box(0.05, h, 0.02, r() > 0.5 ? leafA : leafB);
      blade.position.set((r() - 0.5) * 0.22, potH + h / 2, (r() - 0.5) * 0.22);
      blade.rotation.set((r() - 0.5) * 0.3, r() * 3, (r() - 0.5) * 0.3);
      g.add(blade);
    }
  }
  return g;
}

function floorLamp(lights: THREE.Group, x: number, z: number, withLight = true) {
  const shadeMat = new THREE.MeshStandardMaterial({ color: '#efe1c8', roughness: 1, metalness: 0, emissive: '#ffcf96', emissiveIntensity: 0.18, side: THREE.DoubleSide });
  const g = group(
    at(cyl(0.16, 0.18, 0.03, P.charcoal, 18), 0, 0.015, 0),
    at(cyl(0.015, 0.015, 1.45, P.charcoal, 8), 0, 0.74, 0),
    at(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.3, 20, 1, true), shadeMat), 0, 1.5, 0),
  );
  g.position.set(x, 0, z);
  if (withLight) {
    const l = new THREE.PointLight('#ffc98a', 2.2, 5, 1.6);
    l.position.set(x, 1.35, z);
    lights.add(l);
  }
  return g;
}

function sofa(len: number, color: string, seed: number) {
  const fab = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, map: fabricTexture('#ffffff', seed) });
  const fabDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.86), roughness: 1, metalness: 0 });
  const g = new THREE.Group();
  // local: length along x, faces +z
  g.add(at(rbox(len, 0.16, 0.8, fabDark, 0.05), 0, 0.1, 0));
  const cushions = Math.round(len / 0.75 / 1.67);
  const cw = (len - 0.3) / cushions;
  for (let i = 0; i < cushions; i++) g.add(at(rbox(cw - 0.03, 0.09, 0.62, fab, 0.04), -len / 2 + 0.15 + cw * (i + 0.5), SOFA_H - 0.04, 0.06));
  g.add(at(rbox(len, 0.42, 0.2, fab, 0.07), 0, 0.38, -0.31));
  g.add(at(rbox(0.16, 0.3, 0.8, fabDark, 0.06), -len / 2 + 0.03, 0.27, 0));
  g.add(at(rbox(0.16, 0.3, 0.8, fabDark, 0.06), len / 2 - 0.03, 0.27, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(at(cyl(0.025, 0.02, 0.05, P.woodDark, 6), sx * (len / 2 - 0.08), 0.025, sz * 0.32));
  return g;
}

function armchair(color: string, seed: number) {
  const g = sofa(1.0, color, seed);
  return g;
}

function bookshelf(w: number, h: number, seed: number) {
  const g = new THREE.Group();
  const wood = mat(P.wood);
  g.add(at(box(w, h, 0.04, wood), 0, h / 2, -0.15));
  g.add(at(box(0.04, h, 0.34, wood), -w / 2, h / 2, 0));
  g.add(at(box(0.04, h, 0.34, wood), w / 2, h / 2, 0));
  const shelves = Math.max(2, Math.round(h / 0.4));
  const r = rng(seed);
  const cols = ['#b8664a', '#8a9a7b', '#c9a227', '#55708f', '#d8c7a6', '#6b5a4e', '#efe6d8', '#9c7b5c'];
  for (let i = 0; i <= shelves; i++) {
    const y = (i / shelves) * (h - 0.04) + 0.02;
    g.add(at(box(w, 0.035, 0.34, wood), 0, y, 0));
    if (i === shelves) break;
    let x = -w / 2 + 0.06;
    while (x < w / 2 - 0.12) {
      const bw = 0.04 + r() * 0.04;
      const bh = 0.2 + r() * 0.12;
      if (r() < 0.15) { x += 0.12; continue; }
      const b = at(box(bw, bh, 0.24, cols[Math.floor(r() * cols.length)]), x + bw / 2, y + 0.02 + bh / 2, 0.02);
      g.add(b);
      x += bw + 0.008;
    }
  }
  return g;
}

function frameArt(w: number, h: number, seed: number) {
  const tex = artTexture(seed, Math.round(w * 400), Math.round(h * 400));
  const g = new THREE.Group();
  g.add(at(box(w + 0.08, h + 0.08, 0.04, P.woodDark), 0, 0, 0));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0 }));
  pic.position.z = 0.021;
  g.add(pic);
  return g;
}

// ---------- walls ----------

function wallRun(len: number, windows: [number, number][], plaster: THREE.Material, sky: THREE.Material) {
  // Wall along local x from -len/2..len/2, inner face at z=+0.15 (thickness 0.3). Windows: [center, width].
  const g = new THREE.Group();
  const sill = 0.85, head = 2.45, T = 0.3;
  const sorted = [...windows].sort((a, b) => a[0] - b[0]);
  let x = -len / 2;
  const seg = (x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 < 1e-3) return;
    const m = box(x1 - x0, y1 - y0, T, plaster);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    g.add(m);
  };
  for (const [c, w] of sorted) {
    seg(x, c - w / 2, 0, WALL_H);
    seg(c - w / 2, c + w / 2, 0, sill);
    seg(c - w / 2, c + w / 2, head, WALL_H);
    // pane + frame
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, head - sill), sky);
    pane.position.set(c, (sill + head) / 2, -0.05);
    g.add(pane);
    const fm = mat('#f3ece0');
    g.add(at(box(w, 0.06, 0.34, fm), c, sill + 0.03, 0.02));
    g.add(at(box(w, 0.05, 0.08, fm), c, head - 0.025, 0.04));
    g.add(at(box(0.05, head - sill, 0.08, fm), c - w / 2 + 0.025, (sill + head) / 2, 0.04));
    g.add(at(box(0.05, head - sill, 0.08, fm), c + w / 2 - 0.025, (sill + head) / 2, 0.04));
    g.add(at(box(0.035, head - sill, 0.05, fm), c, (sill + head) / 2, 0.04));
    g.add(at(box(w, 0.035, 0.05, fm), c, sill + (head - sill) * 0.62, 0.04));
    x = c + w / 2;
  }
  seg(x, len / 2, 0, WALL_H);
  // baseboard + top trim
  g.add(at(box(len, 0.1, 0.03, P.woodDark), 0, 0.05, T / 2 + 0.015));
  g.add(at(box(len, 0.05, 0.34, '#e4d8c6'), 0, WALL_H + 0.025, 0));
  return g;
}

function skyMaterial() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#cfd9d6');
  grad.addColorStop(0.6, '#e8e3d4');
  grad.addColorStop(1, '#efe2cb');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: t, color: '#d9d4c8' });
}

// ---------- build ----------

export function buildWorld(): World {
  const root = new THREE.Group();
  const lights = new THREE.Group();
  root.add(lights);
  const laptopScreens = new Map<string, THREE.MeshStandardMaterial>();
  const ticks: ((t: number, dt: number) => void)[] = [];

  const W = FLOOR.x1 - FLOOR.x0, D = FLOOR.z1 - FLOOR.z0;

  // floor slab
  const wood = woodFloor();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: wood, roughness: 1, metalness: 0 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);
  const slab = box(W + 0.3, 0.35, D + 0.3, '#8f6a4b', { cast: false });
  slab.position.y = -0.176;
  root.add(slab);
  const plinth = box(W + 0.9, 0.08, D + 0.9, '#ddd0bc', { cast: false });
  plinth.position.y = -0.39;
  root.add(plinth);

  // rugs with lettering
  for (const zone of ZONES) {
    const r = zone.rect;
    const tex = rugTexture(zone);
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 1, metalness: 0, alphaTest: 0.5 }),
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set((r.x0 + r.x1) / 2, 0.006, (r.z0 + r.z1) / 2);
    rug.receiveShadow = true;
    root.add(rug);
  }

  // walls
  const plaster = new THREE.MeshStandardMaterial({ map: plasterTexture(P.wall, 5, [4, 1]), roughness: 1, metalness: 0 });
  const sky = skyMaterial();
  const back = wallRun(W + 0.3, [[-12.3, 2.4], [-7.4, 1.9], [-3.25, 1.9], [9.5, 2.0]], plaster, sky);
  back.position.set(0, 0, FLOOR.z0 - 0.15);
  root.add(back);
  const left = wallRun(D, [[-7.3, 2.2], [-0.4, 2.0], [6.4, 2.4]], plaster, sky);
  left.rotation.y = Math.PI / 2;
  left.position.set(FLOOR.x0 - 0.15, 0, 0);
  root.add(left);

  // corner office glass
  const glassMat = new THREE.MeshStandardMaterial({ color: '#dfe7e3', roughness: 1, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  const frameMat = mat('#4a3c32');
  const glassH = 2.3;
  const addPane = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, glassH), glassMat);
    pane.position.set((x0 + x1) / 2, glassH / 2, (z0 + z1) / 2);
    pane.rotation.y = Math.abs(x1 - x0) > 1e-3 ? 0 : Math.PI / 2;
    pane.renderOrder = 2;
    root.add(pane);
    const horiz = Math.abs(x1 - x0) > 1e-3;
    root.add(at(box(horiz ? len : 0.05, 0.05, horiz ? 0.05 : len, frameMat), (x0 + x1) / 2, glassH, (z0 + z1) / 2));
    root.add(at(box(horiz ? len : 0.05, 0.06, horiz ? 0.06 : len, frameMat), (x0 + x1) / 2, 0.03, (z0 + z1) / 2));
  };
  const post = (x: number, z: number) => root.add(at(box(0.06, glassH, 0.06, frameMat), x, glassH / 2, z));
  addPane(GLASS.x, FLOOR.z0, GLASS.x, GLASS.z);
  addPane(FLOOR.x0, GLASS.z, GLASS.doorX0, GLASS.z);
  addPane(GLASS.doorX1, GLASS.z, GLASS.x, GLASS.z);
  for (const [x, z] of [[GLASS.x, GLASS.z], [GLASS.x, -7.25], [-12.5, GLASS.z], [GLASS.doorX0, GLASS.z], [GLASS.doorX1, GLASS.z]]) post(x, z);
  // door header
  root.add(at(box(GLASS.doorX1 - GLASS.doorX0, 0.05, 0.05, frameMat), (GLASS.doorX0 + GLASS.doorX1) / 2, glassH, GLASS.z));

  // Marco's desk
  {
    const d = desk({ w: MARCO_DESK.w, d: 0.8 });
    d.position.set(MARCO_DESK.x, 0, MARCO_DESK.z);
    root.add(d);
    const ch = chair('#6b4f3a');
    ch.position.set(MARCO_SEAT.pos.x, 0, MARCO_SEAT.pos.z);
    root.add(ch);
    const sm = new THREE.MeshStandardMaterial({ color: '#2a2826', roughness: 1, metalness: 0, emissive: '#000000' });
    laptopScreens.set('marco', sm);
    root.add(at(laptop(sm), MARCO_DESK.x - 0.15, DESK_H, MARCO_DESK.z - 0.08));
    root.add(at(deskLamp(), MARCO_DESK.x - 0.8, DESK_H, MARCO_DESK.z - 0.2));
    root.add(at(books(91, 3), MARCO_DESK.x + 0.55, DESK_H, MARCO_DESK.z - 0.22, 0.2));
    root.add(at(bookshelf(1.6, 1.9, 4), -14.75, 0, -6.0, Math.PI / 2));
    root.add(at(plant('tall', 31), -14.4, 0, -9.4));
    root.add(at(plant('bush', 32), -10.0, 0, -9.45));
    const ac = armchair('#c48a6c', 9);
    ac.position.set(-10.35, 0, -8.0);
    ac.rotation.y = -Math.PI / 2;
    root.add(ac);
    // small trophy shelf on wall
    root.add(at(frameArt(0.9, 0.6, 77), -14.83, 1.7, -8.9, Math.PI / 2));
  }

  // department desks
  const chairColors = ['#8a9a7b', '#b8664a', '#d8c7a6', '#55708f', '#9c7b5c', '#6b7a5e'];
  DESKS.forEach((spec: DeskSpec, i) => {
    const d = desk({ w: spec.w });
    d.position.set(spec.x, 0, spec.z);
    root.add(d);
  });
  let ci = 0;
  for (const [botId, seat] of SEATS) {
    const ch = chair(chairColors[ci++ % chairColors.length]);
    ch.position.set(seat.pos.x, 0, seat.pos.z);
    root.add(ch);
    const sm = new THREE.MeshStandardMaterial({ color: '#2a2826', roughness: 1, metalness: 0, emissive: '#000000' });
    laptopScreens.set(botId, sm);
    root.add(at(laptop(sm), seat.pos.x + 0.08, DESK_H, seat.pos.z + 0.55));
    if (ci % 3 === 0) root.add(at(mug(ci % 2 ? P.terra : P.cream), seat.pos.x + 0.45, DESK_H, seat.pos.z + 0.6));
    if (ci % 4 === 1) root.add(at(books(ci, 2), seat.pos.x + 0.4, DESK_H, seat.pos.z + 0.7, 0.3));
  }

  // ---- department flavor (all kept off the lettering bands) ----
  // Product HQ: sticky-note board
  {
    const board = group(at(box(1.4, 0.9, 0.03, '#d8c7a6'), 0, 0, 0));
    const r = rng(21);
    const notes = ['#e8c26b', '#d99a83', '#a9b597', '#e9dfcd'];
    for (let i = 0; i < 12; i++) board.add(at(box(0.16, 0.16, 0.01, notes[Math.floor(r() * 4)]), -0.55 + (i % 6) * 0.22, 0.2 - Math.floor(i / 6) * 0.3 + (r() - 0.5) * 0.04, 0.02));
    board.position.set(-6.1, 1.65, FLOOR.z0 + 0.03);
    root.add(board);
  }
  // Big Desk: trophy
  root.add(at(group(at(cyl(0.05, 0.07, 0.06, P.woodDark, 10), 0, 0.03, 0), at(cyl(0.07, 0.03, 0.12, '#c9a227', 12), 0, 0.12, 0)), -2.6, DESK_H, -7.75));
  // Coin Counting: coin stacks
  for (let i = 0; i < 3; i++) root.add(at(cyl(0.035, 0.035, 0.03 + i * 0.02, '#c9a227', 14), 1.45 + i * 0.08, DESK_H + (0.03 + i * 0.02) / 2, -7.7));
  // Ops Deck: plant + board on wall
  root.add(at(plant('snake', 44), 6.55, 0, -9.4));
  // Bot Lab: server racks
  {
    const ledMats: THREE.MeshStandardMaterial[] = [];
    for (let k = 0; k < 3; k++) {
      const x = 12.2 + k * 0.95;
      const rack = group(at(rbox(0.85, 2.0, 0.8, '#3a3430', 0.03), 0, 1.0, 0));
      for (let u = 0; u < 9; u++) {
        rack.add(at(box(0.7, 0.14, 0.02, '#4a433d'), 0, 0.3 + u * 0.19, 0.405));
        for (let l = 0; l < 3; l++) {
          const m = new THREE.MeshStandardMaterial({ color: '#2f2a26', roughness: 1, metalness: 0, emissive: l === 2 ? '#d9a35a' : '#8fbf8a', emissiveIntensity: 0 });
          ledMats.push(m);
          rack.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 0.01), m), 0.22 + l * 0.05, 0.3 + u * 0.19, 0.42));
        }
      }
      rack.position.set(x, 0, FLOOR.z0 + 0.6);
      root.add(rack);
    }
    const r = rng(5);
    const seeds = ledMats.map(() => ({ rate: 0.6 + r() * 2.2, off: r() * 10, duty: 0.3 + r() * 0.5 }));
    ticks.push((t) => {
      ledMats.forEach((m, i) => {
        const s = seeds[i];
        const on = ((t * s.rate + s.off) % 1) < s.duty;
        m.emissiveIntensity = on ? 0.55 : 0.04;
      });
    });
    root.add(at(plant('bush', 61), 7.75, 0, -9.35));
  }
  // Megaphone Row: speaker + art
  root.add(at(group(at(rbox(0.4, 0.7, 0.35, '#3a3430', 0.04), 0, 0.35, 0), at(cyl(0.12, 0.12, 0.02, '#58504a', 18), 0, 0.45, 0.18).rotateX(Math.PI / 2) as THREE.Object3D, at(cyl(0.07, 0.07, 0.02, '#58504a', 18), 0, 0.2, 0.18).rotateX(Math.PI / 2) as THREE.Object3D), -14.45, 0, -3.0));
  // Gadget Garage: pegboard with tools
  {
    const peg = group(at(box(1.6, 0.5, 0.04, '#c9a27a'), 0, 0, 0));
    const tools = ['#6d6862', '#b8664a', '#55708f', '#3a3430', '#8a9a7b'];
    for (let i = 0; i < 7; i++) peg.add(at(box(0.05, 0.16 + (i % 3) * 0.06, 0.03, tools[i % tools.length]), -0.66 + i * 0.22, 0.02, 0.035));
    const stand = group(at(box(0.05, 0.75, 0.05, P.woodDark), -0.78, -0.38, 0), at(box(0.05, 0.75, 0.05, P.woodDark), 0.78, -0.38, 0));
    peg.add(stand);
    peg.position.set(-3.6, 0.76, -3.2);
    root.add(peg);
  }
  // Swatch Studio: easel with swatches
  {
    const e = new THREE.Group();
    const legA = at(box(0.04, 1.05, 0.04, P.wood), -0.22, 0.52, 0); legA.rotation.z = 0.12;
    const legB = at(box(0.04, 1.05, 0.04, P.wood), 0.22, 0.52, 0); legB.rotation.z = -0.12;
    const canvasB = at(box(0.6, 0.42, 0.03, '#f4ede1'), 0, 0.78, 0.04);
    e.add(legA, legB, canvasB);
    ['#c27c5f', '#a3ad8f', '#cfa864', '#8e9ba4', '#d4b2a1', '#2e2723'].forEach((c, i) => e.add(at(box(0.12, 0.12, 0.01, c), -0.18 + (i % 3) * 0.18, 0.86 - Math.floor(i / 3) * 0.17, 0.06)));
    e.position.set(3.05, 0, -3.0);
    e.rotation.y = -0.3;
    root.add(e);
  }
  // Number Nook: whiteboard with bars (no numbers)
  {
    const wb = group(at(box(1.1, 0.5, 0.04, '#f6f2ea'), 0, 0, 0), at(box(1.16, 0.56, 0.03, '#8a857e'), 0, 0, -0.02));
    [0.12, 0.22, 0.17, 0.32, 0.26].forEach((h, i) => wb.add(at(box(0.11, h, 0.01, ['#8a9a7b', '#b8664a', '#c9a227', '#55708f', '#8a9a7b'][i]), -0.38 + i * 0.19, -0.19 + h / 2, 0.025)));
    wb.add(at(box(0.04, 0.6, 0.04, '#8a857e'), -0.48, -0.55, 0), at(box(0.04, 0.6, 0.04, '#8a857e'), 0.48, -0.55, 0));
    wb.position.set(4.6, 0.82, -3.2);
    root.add(wb);
  }
  // Rulebook Room: bookshelves
  root.add(at(bookshelf(1.2, 0.9, 12), 8.1, 0, -3.15));
  root.add(at(plant('small', 13), 9.9, 0, -3.1));
  // Far-Look Tower: big telescope on tripod + map
  {
    const tel = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const leg = at(box(0.035, 1.1, 0.035, P.woodDark), 0, 0.53, 0);
      leg.rotation.set(0.22 * Math.cos(i * 2.1), i * 2.1, 0.22 * Math.sin(i * 2.1));
      leg.position.set(Math.sin(i * 2.1) * 0.12, 0.53, Math.cos(i * 2.1) * 0.12);
      tel.add(leg);
    }
    const tube = at(cyl(0.07, 0.09, 0.9, P.brass, 16), 0, 1.12, 0);
    tube.rotation.z = Math.PI / 2 - 0.45;
    tel.add(tube);
    tel.position.set(14.2, 0, -2.6);
    root.add(tel);
    root.add(at(plant('bush', 71), 11.6, 0, -3.0));
  }

  // ---- lounge ----
  const sofaColors = ['#a9b08f', '#c48a6c', '#c9b28f', '#8e9ba4'];
  SOFAS.forEach((s, i) => {
    const len = s.z1 - s.z0;
    const so = sofa(len, sofaColors[i], 40 + i);
    so.position.set(s.x - Math.sin(s.facing) * 0.0, 0, (s.z0 + s.z1) / 2);
    so.rotation.y = s.facing;
    root.add(so);
  });
  for (const t of COFFEE_TABLES) {
    const tg = group(
      at(new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.05, 2.2, 3, 0.02), mat(P.woodLight)), 0, 0.28, 0),
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => at(cyl(0.025, 0.025, 0.26, P.woodDark, 8), sx * 0.33, 0.13, sz * 0.95))),
    );
    tg.children.forEach((c) => { c.castShadow = true; c.receiveShadow = true; });
    tg.position.set(t.x, 0, t.z);
    root.add(tg);
    root.add(at(books(t.x * 10, 2), t.x, 0.305, t.z - 0.5, 0.4));
    root.add(at(plant('small', Math.round(t.x * 3)), t.x, 0.305, t.z + 0.55));
    root.add(at(mug(P.cream), t.x + 0.2, 0.305, t.z));
  }
  root.add(floorLamp(lights, -14.4, 3.5));
  root.add(floorLamp(lights, -8.0, 8.3));
  root.add(at(plant('tall', 81), -14.35, 0, 8.3));
  root.add(at(plant('bush', 82), -5.6, 0, 3.45));
  root.add(at(bookshelf(1.8, 1.2, 15), -14.78, 0, 1.1, Math.PI / 2));

  // ---- break room ----
  {
    const counter = group(
      at(box(3.2, 0.62, 0.6, '#d8cbb6'), 0, 0.31, 0),
      at(box(3.26, 0.04, 0.66, P.woodLight), 0, 0.64, 0),
    );
    counter.position.set(-3.0, 0, 3.55);
    root.add(counter);
    // coffee machine
    const cm = group(
      at(rbox(0.36, 0.42, 0.32, '#3a3430', 0.03), 0, 0.21, 0),
      at(box(0.2, 0.04, 0.12, '#58504a'), 0, 0.08, 0.13),
      at(cyl(0.035, 0.03, 0.08, P.cream, 12), 0, 0.14, 0.12),
    );
    cm.position.set(-4.0, 0.66, 3.5);
    root.add(cm);
    root.add(at(mug(P.terra), -3.5, 0.66, 3.6));
    root.add(at(mug(P.sage), -3.35, 0.66, 3.5));
    root.add(at(group(at(cyl(0.16, 0.12, 0.08, P.woodLight, 16), 0, 0.04, 0), at(new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat('#d99a5b')), 0.04, 0.1, 0), at(new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat('#b8664a')), -0.04, 0.1, 0.02), at(new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), mat('#a9b597')), 0, 0.12, -0.04)), -2.4, 0.66, 3.55));
    root.add(at(group(at(cyl(0.08, 0.09, 0.18, '#efe6d8', 14), 0, 0.09, 0), at(cyl(0.012, 0.012, 0.08, '#3a3430', 6), 0.1, 0.12, 0)), -1.9, 0.66, 3.5));
    // fridge
    const fr = group(
      at(rbox(0.72, 1.75, 0.68, '#e8dfcf', 0.05), 0, 0.875, 0),
      at(box(0.02, 0.5, 0.03, '#8a857e'), 0.28, 1.2, 0.35),
      at(box(0.02, 0.3, 0.03, '#8a857e'), 0.28, 0.55, 0.35),
      at(box(0.7, 0.01, 0.01, '#cfc5b4'), 0, 1.0, 0.345),
    );
    fr.position.set(0.12, 0, 4.7);
    fr.rotation.y = -Math.PI / 2;
    root.add(fr);
    // round table + stools
    const tb = group(at(cyl(0.55, 0.55, 0.04, P.woodLight, 28), 0, 0.5, 0), at(cyl(0.04, 0.04, 0.5, P.charcoal, 8), 0, 0.25, 0), at(cyl(0.25, 0.25, 0.02, P.charcoal, 18), 0, 0.01, 0));
    tb.position.set(-2.4, 0, 6.3);
    root.add(tb);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.5;
      root.add(at(group(at(cyl(0.16, 0.16, 0.05, '#c48a6c', 16), 0, 0.34, 0), at(cyl(0.02, 0.02, 0.32, P.charcoal, 6), 0, 0.16, 0), at(cyl(0.12, 0.12, 0.015, P.charcoal, 12), 0, 0.008, 0)), -2.4 + Math.cos(a) * 0.85, 0, 6.3 + Math.sin(a) * 0.85));
    }
    root.add(at(mug(P.cream), -2.3, 0.52, 6.2));
    root.add(at(plant('tall', 91), 0.2, 0, 7.7));
  }

  // ---- research area (Scoop Station) ----
  {
    const panel = new THREE.Group();
    panel.add(at(rbox(4.7, 0.36, 0.42, P.woodDark, 0.03), 0, 0.18, 0.05));
    panel.add(at(box(0.08, 0.95, 0.08, P.woodDark), -2.25, 0.82, -0.05));
    panel.add(at(box(0.08, 0.95, 0.08, P.woodDark), 2.25, 0.82, -0.05));
    panel.add(at(box(4.6, 0.05, 0.08, P.woodDark), 0, 1.3, -0.05));
    const screens = [new ChartScreen(), new MapScreen(), new TerminalScreen()];
    screens.forEach((s, i) => {
      const bezel = at(rbox(1.42, 0.86, 0.06, '#2b2724', 0.02), -1.48 + i * 1.48, 0.83, -0.05);
      const disp = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.78), new THREE.MeshBasicMaterial({ map: s.texture, color: '#e0d8cc' }));
      disp.position.set(-1.48 + i * 1.48, 0.83, -0.018);
      panel.add(bezel, disp);
    });
    panel.position.set(3.85, 0, 4.55);
    root.add(panel);
    let acc = 0;
    ticks.push((t, dt) => {
      acc += dt;
      if (acc < 1 / 12) return;
      acc = 0;
      screens.forEach((s) => s.frame(t));
    });
    screens.forEach((s) => s.frame(0));
    // low bench to watch the screens
    root.add(at(group(at(rbox(1.8, 0.08, 0.45, '#c48a6c', 0.03), 0, 0.3, 0), at(box(0.06, 0.28, 0.4, P.woodDark), -0.8, 0.14, 0), at(box(0.06, 0.28, 0.4, P.woodDark), 0.8, 0.14, 0)), 3.85, 0, 6.5));
    root.add(at(plant('bush', 101), 1.5, 0, 7.8));
    root.add(at(deskLamp(), 7.85, DESK_H, 5.0));
    root.add(at(books(103, 4), 6.9, DESK_H, 5.15, -0.2));
  }

  // ---- front-right corner: reading nook ----
  {
    const rugTex = document.createElement('canvas');
    rugTex.width = rugTex.height = 1024;
    const g = rugTex.getContext('2d')!;
    g.fillStyle = '#c9b28f';
    g.beginPath(); g.arc(512, 512, 505, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#9d8763'; g.lineWidth = 14;
    g.beginPath(); g.arc(512, 512, 440, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 5;
    g.beginPath(); g.arc(512, 512, 410, 0, Math.PI * 2); g.stroke();
    const t = new THREE.CanvasTexture(rugTex);
    t.colorSpace = THREE.SRGBColorSpace;
    const round = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), new THREE.MeshStandardMaterial({ map: t, roughness: 1, metalness: 0, alphaTest: 0.5, transparent: false }));
    rugTex.getContext('2d')!.globalCompositeOperation = 'destination-in';
    round.rotation.x = -Math.PI / 2;
    round.position.set(12.2, 0.006, 6.4);
    round.receiveShadow = true;
    root.add(round);
    const a1 = armchair('#a9b08f', 51); a1.position.set(11.3, 0, 7.4); a1.rotation.y = 2.5; root.add(a1);
    const a2 = armchair('#c48a6c', 52); a2.position.set(13.3, 0, 7.3); a2.rotation.y = -2.5; root.add(a2);
    root.add(at(group(at(cyl(0.3, 0.3, 0.04, P.woodLight, 22), 0, 0.42, 0), at(cyl(0.03, 0.03, 0.42, P.woodDark, 8), 0, 0.21, 0)), 12.3, 0, 6.3));
    root.add(at(books(111, 3), 12.3, 0.44, 6.3));
    root.add(floorLamp(lights, 14.3, 8.6));
    root.add(at(plant('tall', 121), 14.4, 0, 4.0));
    root.add(at(plant('bush', 122), 10.0, 0, 9.3));
    root.add(at(plant('snake', 123), 10.0, 0, 3.6));
  }

  // ---- walls: art, clock, usage board ----
  const usageBoard = new UsageBoard();
  {
    const bw = 3.0, bh = bw * (760 / 1400);
    const frame = at(rbox(bw + 0.12, bh + 0.12, 0.06, P.woodDark, 0.02), 0, 0, 0);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), new THREE.MeshStandardMaterial({ map: usageBoard.texture, roughness: 1, metalness: 0 }));
    face.position.z = 0.032;
    const ub = group(frame, face);
    ub.position.set(1.0, 1.85, FLOOR.z0 + 0.04);
    root.add(ub);
  }
  // clock (real time, America/New_York)
  let hourHand: THREE.Object3D, minHand: THREE.Object3D;
  {
    const c = new THREE.Group();
    c.add(at(cyl(0.34, 0.34, 0.05, P.woodDark, 36), 0, 0, 0).rotateX(Math.PI / 2) as THREE.Object3D);
    c.add(at(cyl(0.3, 0.3, 0.02, '#f4ede1', 36), 0, 0, 0.03).rotateX(Math.PI / 2) as THREE.Object3D);
    for (let i = 0; i < 12; i++) {
      const tk = at(box(0.02, i % 3 === 0 ? 0.06 : 0.035, 0.005, P.ink), Math.sin((i / 12) * Math.PI * 2) * 0.25, Math.cos((i / 12) * Math.PI * 2) * 0.25, 0.045);
      tk.rotation.z = -(i / 12) * Math.PI * 2;
      c.add(tk);
    }
    hourHand = new THREE.Group();
    hourHand.add(at(box(0.025, 0.15, 0.006, P.ink), 0, 0.07, 0));
    hourHand.position.z = 0.05;
    minHand = new THREE.Group();
    minHand.add(at(box(0.016, 0.22, 0.006, P.terra), 0, 0.1, 0));
    minHand.position.z = 0.056;
    c.add(hourHand, minHand);
    c.position.set(5.1, 2.1, FLOOR.z0 + 0.03);
    root.add(c);
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hour12: false });
    let last = -1;
    ticks.push(() => {
      const now = Date.now();
      const minute = Math.floor(now / 60000);
      if (minute === last) return;
      last = minute;
      const parts = fmt.formatToParts(new Date(now));
      const h = Number(parts.find((p) => p.type === 'hour')!.value) % 12;
      const m = Number(parts.find((p) => p.type === 'minute')!.value);
      minHand.rotation.z = -(m / 60) * Math.PI * 2;
      hourHand.rotation.z = -((h + m / 60) / 12) * Math.PI * 2;
    });
  }
  root.add(at(frameArt(1.0, 1.3, 201), -0.9 + 4.0 - 0.9, 1.75, FLOOR.z0 + 0.04));
  root.add(at(frameArt(0.8, 1.0, 202), 7.0, 1.75, FLOOR.z0 + 0.04));
  root.add(at(frameArt(1.2, 0.8, 203), FLOOR.x0 + 0.04, 1.7, 3.0, Math.PI / 2));
  root.add(at(frameArt(0.7, 0.9, 204), FLOOR.x0 + 0.04, 1.75, -3.2, Math.PI / 2));
  root.add(at(plant('bush', 211), -14.35, 0, -2.9));
  root.add(at(plant('bush', 212), -1.1, 0, -9.4));
  root.add(at(plant('snake', 213), 2.6, 0, -9.4));

  return {
    root,
    usageBoard,
    laptopScreens,
    tick: (t, dt) => ticks.forEach((f) => f(t, dt)),
  };
}
