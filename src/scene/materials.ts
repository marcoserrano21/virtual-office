import { BoxGeometry, CylinderGeometry, Material, Mesh, MeshLambertMaterial, Object3D, Texture } from 'three';
import type { MeshLambertMaterialParameters } from 'three';

// Everything is matte. Lambert shading is a fraction of the cost of the physically based
// material and looks the same on surfaces that are fully rough and non-metal anyway.
const cache = new Map<string, MeshLambertMaterial>();
export function mat(color: string, opts: { map?: Texture; key?: string } = {}): MeshLambertMaterial {
  const key = opts.key ?? color + (opts.map ? ':' + opts.map.uuid : '');
  let m = cache.get(key);
  if (!m) {
    m = new MeshLambertMaterial({ color, map: opts.map ?? null });
    cache.set(key, m);
  }
  return m;
}

/** A material that glows a little (lamp shades, screens). Never cached: callers own it. */
export function glow(color: string, emissive: string, intensity: number, extra: MeshLambertMaterialParameters = {}) {
  return new MeshLambertMaterial({ color, emissive, emissiveIntensity: intensity, ...extra });
}

/**
 * 1.4.0 "oak and evening" palette. A calm base (warm plaster, white oak, linen), greens
 * for plants and living walls, and two small accents: terracotta and a muted lake blue.
 * Light, low-saturation colors cover the big surfaces; saturated colors stay small.
 * Reasoning and sources: docs/CURRENT-STATE.md (Design), git show f9209e6:docs/DESIGN.md, and docs/decisions/0001-palette-and-layout-140.md.
 * Every color in the room comes from this list (art motifs have their own small list).
 */
export const P = {
  wood: '#a98159', // oak
  woodDark: '#5f4632', // smoked walnut
  woodLight: '#cfae86', // white oak
  cream: '#f3eee6',
  linen: '#e6dccb',
  oat: '#d3c4a8',
  wall: '#efe9df', // warm plaster
  wallShade: '#e3dacb',
  terra: '#b8654a', // accent 1, small areas only
  lake: '#5f8294', // accent 2, small areas only
  clay: '#c4917a',
  sage: '#93a386',
  sageDark: '#5f6f55',
  olive: '#7a7d58',
  ink: '#2b2622',
  charcoal: '#33302c', // black metal
  steel: '#6d6862',
  paper: '#f7f2ea',
  folder: '#d9b77a',
  leaf: '#5f7d4f',
  leafDark: '#45603b',
  leafLight: '#88a06a',
  pot: '#c98a6a',
  stoneware: '#ddd4c6',
  brass: '#bf9a5c',
  leather: '#8a5a3c',
  whiteboard: '#fbfaf6',
};

export function box(w: number, h: number, d: number, color: string | Material) {
  return new Mesh(new BoxGeometry(w, h, d), typeof color === 'string' ? mat(color) : color);
}

export function cyl(rt: number, rb: number, h: number, color: string | Material, seg = 12) {
  return new Mesh(new CylinderGeometry(rt, rb, h, seg), typeof color === 'string' ? mat(color) : color);
}

export function at<T extends Object3D>(o: T, x: number, y: number, z: number, ry = 0): T {
  o.position.set(x, y, z);
  o.rotation.y = ry;
  return o;
}
