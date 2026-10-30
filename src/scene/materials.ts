import * as THREE from 'three';

// Everything is matte: roughness 1, metalness 0, no environment map.
const cache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, opts: { map?: THREE.Texture; key?: string } = {}): THREE.MeshStandardMaterial {
  const key = opts.key ?? color + (opts.map ? ':' + opts.map.uuid : '');
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, map: opts.map ?? null });
    cache.set(key, m);
  }
  return m;
}

export const P = {
  wood: '#a8794f',
  woodDark: '#7a5537',
  woodLight: '#c9a27a',
  cream: '#efe6d8',
  wall: '#ece2d2',
  wallShade: '#e2d5c2',
  terra: '#b8664a',
  sage: '#8a9a7b',
  sageDark: '#6b7a5e',
  ink: '#2e2723',
  charcoal: '#3a3430',
  steel: '#6d6862',
  paper: '#f4ede1',
  folder: '#d9b77a',
  leaf: '#6f8a5a',
  leafDark: '#566f45',
  pot: '#c98a6a',
  brass: '#b8955a',
};

export function box(w: number, h: number, d: number, color: string | THREE.Material, opts: { cast?: boolean; receive?: boolean } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? mat(color) : color);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = opts.receive ?? true;
  return m;
}

export function cyl(rt: number, rb: number, h: number, color: string | THREE.Material, seg = 16) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof color === 'string' ? mat(color) : color);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0): T {
  o.position.set(x, y, z);
  o.rotation.y = ry;
  return o;
}
