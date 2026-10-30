// Turns the hand-built office into a handful of big meshes so the GPU gets a few dozen
// draw calls instead of thousands. Also bakes soft contact shadows and lamp light into
// one floor overlay, which replaces real-time shadow maps and point lights.
import * as THREE from 'three';
import { CPU_2D } from './textures';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** One shared material for everything that is just "a colored, matte surface". */
export const VERTEX_COLOR_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });

const KEEP = new Set(['position', 'normal', 'uv']);
const tmpColor = new THREE.Color();

/**
 * Geometry in the given space, with a plain position/normal/uv layout (+ color when asked).
 * With indexed set, shared corners stay shared (a box is 24 vertices instead of 36), which
 * cuts vertex work on phones; non-indexed sources get a plain 0..n-1 index so they still merge.
 */
export function flatten(mesh: THREE.Mesh, matrix: THREE.Matrix4, color?: THREE.Color, indexed = false): THREE.BufferGeometry {
  const src = mesh.geometry;
  const g = indexed ? src.clone() : src.index ? src.toNonIndexed() : src.clone();
  if (indexed && !g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  for (const k of Object.keys(g.attributes)) if (!KEEP.has(k)) g.deleteAttribute(k);
  const n = g.attributes.position.count;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  g.morphAttributes = {};
  g.clearGroups();
  g.applyMatrix4(matrix);
  if (color) {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = color.r; a[i * 3 + 1] = color.g; a[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(a, 3));
  }
  return g;
}

/** Merge a small built group (an accessory, a prop) into one vertex-colored mesh. */
export function mergeGroup(group: THREE.Object3D, material: THREE.Material = VERTEX_COLOR_MAT): THREE.Mesh {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mt = mesh.material as THREE.MeshLambertMaterial;
    m.multiplyMatrices(inv, mesh.matrixWorld);
    parts.push(flatten(mesh, m, tmpColor.copy(mt.color ?? tmpColor.set('#ffffff'))));
  });
  const out = new THREE.Mesh(mergeGeometries(parts, false)!, material);
  parts.forEach((p) => p.dispose());
  return out;
}

/**
 * Bake every static mesh under root. Meshes inside an object flagged userData.dynamic are
 * left alone (clock hands). Plain colored materials merge into one vertex-colored mesh,
 * textured ones merge per texture, glowing or see-through ones merge per material.
 */
export async function bakeStatic(root: THREE.Object3D, yieldFn?: () => Promise<void>): Promise<{ drawables: number }> {
  root.updateMatrixWorld(true);
  const buckets = new Map<string, { mat: THREE.Material; vc: boolean; parts: THREE.BufferGeometry[]; order: number }>();
  const remove: THREE.Mesh[] = [];
  const isDynamic = (o: THREE.Object3D | null): boolean => {
    for (let p = o; p && p !== root; p = p.parent) if (p.userData.dynamic) return true;
    return false;
  };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh || isDynamic(mesh) || !mesh.visible) return;
    if (Array.isArray(mesh.material)) return;
    const mt = mesh.material as THREE.MeshLambertMaterial;
    const lambert = mt.type === 'MeshLambertMaterial';
    const plain = lambert && !mt.transparent && mt.emissiveIntensity * (mt.emissive?.getHSL({ h: 0, s: 0, l: 0 }).l ?? 0) === 0 && mt.side === THREE.FrontSide && mt.alphaTest === 0 && !mt.userData.own;
    let key: string, vc: boolean;
    if (plain) {
      key = 'vc:' + (mt.map ? mt.map.uuid : 'none');
      vc = true;
    } else {
      key = 'm:' + mt.uuid;
      vc = false;
    }
    let b = buckets.get(key);
    if (!b) {
      let m: THREE.Material = mt;
      if (vc && mt.map) m = new THREE.MeshLambertMaterial({ map: mt.map, vertexColors: true });
      else if (vc) m = VERTEX_COLOR_MAT;
      b = { mat: m, vc, parts: [], order: mesh.renderOrder };
      buckets.set(key, b);
    }
    b.parts.push(flatten(mesh, mesh.matrixWorld, vc ? tmpColor.copy(mt.color) : undefined, true));
    remove.push(mesh);
  });
  for (const m of remove) m.removeFromParent();
  // Drop groups that are now empty.
  const prune = (o: THREE.Object3D) => {
    for (const c of [...o.children]) prune(c);
    if (o !== root && o.children.length === 0 && !(o as THREE.Mesh).isMesh && !o.userData.keep) o.removeFromParent();
  };
  prune(root);
  let drawables = 0;
  let work = 0;
  for (const b of buckets.values()) {
    // merging is the heaviest part of the build; hand the thread back every so often
    work += b.parts.length;
    if (yieldFn && work > 400) { work = 0; await yieldFn(); }
    const geo = mergeGeometries(b.parts, false);
    b.parts.forEach((p) => p.dispose());
    if (!geo) continue;
    if (b.vc) dropUndersides(geo);
    const mesh = new THREE.Mesh(geo, b.mat);
    mesh.renderOrder = b.order;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    root.add(mesh);
    drawables++;
  }
  return { drawables };
}

/**
 * The camera never goes below the walls (it stays well above 3 m), so a face pointing
 * straight down is always facing away and gets culled anyway. Dropping those faces up
 * front saves the vertex work for them (the undersides of every box on the floor).
 */
const DOWN = -0.9;
function dropUndersides(geo: THREE.BufferGeometry) {
  const idx = geo.index;
  if (!idx) return;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const keep: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const i0 = idx.getX(i), i1 = idx.getX(i + 1), i2 = idx.getX(i + 2);
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    c.sub(b); b.sub(a);
    const n = b.cross(c);
    const len = n.length();
    if (len > 0 && n.y / len < DOWN) continue;
    keep.push(i0, i1, i2);
  }
  // unused vertices stay in the buffer but cost nothing: only indexed ones get shaded
  geo.setIndex(keep);
}

// ---------- floor overlay: contact shadows + light pools ----------

export interface Footprint { x: number; z: number; w: number; d: number; ry: number; h: number }
export interface Pool { x: number; z: number; r: number; a: number; color?: string }
export interface Spill { x0: number; z0: number; x1: number; z1: number; a: number }

/** Footprint of a placed object on the floor, measured in its own rotated frame. */
export function footprintOf(o: THREE.Object3D): Footprint | null {
  const ry = o.rotation.y;
  o.rotation.y = 0;
  o.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o);
  o.rotation.y = ry;
  o.updateMatrixWorld(true);
  if (b.isEmpty() || b.min.y > 0.12) return null;
  const cx = (b.min.x + b.max.x) / 2 - o.position.x;
  const cz = (b.min.z + b.max.z) / 2 - o.position.z;
  const c = Math.cos(ry), s = Math.sin(ry);
  return {
    x: o.position.x + cx * c + cz * s,
    z: o.position.z - cx * s + cz * c,
    w: b.max.x - b.min.x,
    d: b.max.z - b.min.z,
    ry,
    h: b.max.y,
  };
}

/**
 * Paint one canvas that sits just above the floor and rugs: dark soft blots under furniture,
 * a soft darkening where floor meets wall, warm pools under lamps and pale spill from windows.
 */
export function floorOverlay(
  bounds: { x0: number; z0: number; x1: number; z1: number },
  feet: Footprint[],
  pools: Pool[],
  spills: Spill[],
  walls: { x0: number; z0: number; x1: number; z1: number }[],
  ppu: number,
): THREE.Mesh {
  const W = Math.round((bounds.x1 - bounds.x0) * ppu);
  const H = Math.round((bounds.z1 - bounds.z0) * ppu);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', CPU_2D)!;
  const X = (x: number) => (x - bounds.x0) * ppu;
  const Z = (z: number) => (z - bounds.z0) * ppu;
  // window spill first so shadows sit on top
  for (const s of spills) {
    const gr = g.createLinearGradient(0, Z(s.z0), 0, Z(s.z1));
    gr.addColorStop(0, `rgba(255,246,226,${s.a})`);
    gr.addColorStop(1, 'rgba(255,246,226,0)');
    g.fillStyle = gr;
    g.beginPath();
    const spread = (s.z1 - s.z0) * 0.35;
    g.moveTo(X(s.x0), Z(s.z0));
    g.lineTo(X(s.x1), Z(s.z0));
    g.lineTo(X(s.x1 + spread), Z(s.z1));
    g.lineTo(X(s.x0 + spread), Z(s.z1));
    g.closePath();
    g.fill();
  }
  // wall base occlusion
  for (const w of walls) {
    const horiz = w.x1 - w.x0 > w.z1 - w.z0;
    const gr = horiz ? g.createLinearGradient(0, Z(w.z0), 0, Z(w.z1)) : g.createLinearGradient(X(w.x0), 0, X(w.x1), 0);
    gr.addColorStop(0, 'rgba(60,40,25,0.20)');
    gr.addColorStop(1, 'rgba(60,40,25,0)');
    g.fillStyle = gr;
    g.fillRect(X(w.x0), Z(w.z0), (w.x1 - w.x0) * ppu, (w.z1 - w.z0) * ppu);
  }
  // contact shadows. shadowBlur works in every browser (ctx.filter does not in Safari),
  // so draw the shape far off canvas and let only its blurred shadow land.
  const OFF = 10000;
  for (const f of feet) {
    const h = Math.min(f.h, 1.6);
    const blur = (0.06 + h * 0.07) * ppu;
    const a = Math.min(0.42, 0.2 + h * 0.12);
    g.save();
    g.translate(X(f.x), Z(f.z));
    g.rotate(-f.ry);
    g.shadowColor = `rgba(55,36,22,${a})`;
    g.shadowBlur = blur;
    g.shadowOffsetX = OFF;
    g.fillStyle = '#000';
    const w = f.w * ppu * 0.92, d = f.d * ppu * 0.92;
    g.beginPath();
    g.roundRect(-w / 2 - OFF, -d / 2, w, d, Math.min(w, d) * 0.25);
    g.fill();
    g.restore();
  }
  // warm light pools
  for (const p of pools) {
    const gr = g.createRadialGradient(X(p.x), Z(p.z), 0, X(p.x), Z(p.z), p.r * ppu);
    const col = p.color ?? '255,214,160';
    gr.addColorStop(0, `rgba(${col},${p.a})`);
    gr.addColorStop(0.55, `rgba(${col},${p.a * 0.45})`);
    gr.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = gr;
    g.fillRect(X(p.x - p.r), Z(p.z - p.r), p.r * 2 * ppu, p.r * 2 * ppu);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(bounds.x1 - bounds.x0, bounds.z1 - bounds.z0),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((bounds.x0 + bounds.x1) / 2, 0.012, (bounds.z0 + bounds.z1) / 2);
  mesh.renderOrder = 1;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}
