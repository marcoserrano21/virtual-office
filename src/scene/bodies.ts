// Draws every bot's body with five instanced meshes (torso, head, thighs, shins, arms),
// so the whole team costs five draw calls no matter how many bots there are.
// Each part's vertices carry a "slot" saying which of the bot's colors it uses
// (fixed, skin, shirt, pants, hair). The bot's colors ride along per instance.
import * as THREE from 'three';
import { CPU_2D } from './textures';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Avatar } from './bot';
import { LEG } from './bot';

const FIXED = 0, SKIN = 1, SHIRT = 2, PANTS = 3, HAIR = 4;
type Part = [w: number, h: number, d: number, x: number, y: number, z: number, slot: number, fixed?: string];

function partGeometry(parts: Part[]): THREE.BufferGeometry {
  const geos = parts.map(([w, h, d, x, y, z, slot, fixed]) => {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const c = new THREE.Color(fixed ?? '#ffffff');
    const col = new Float32Array(n * 3);
    const sl = new Float32Array(n);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; sl[i] = slot; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('slot', new THREE.Float32BufferAttribute(sl, 1));
    return g;
  });
  const out = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  return out;
}

const TORSO = partGeometry([
  [0.36, 0.4, 0.21, 0, 0.2, 0, SHIRT],
  [0.2, 0.03, 0.18, 0, 0.41, 0, SKIN],
]);
const HEAD = partGeometry([
  [0.28, 0.27, 0.27, 0, 0.135, 0, SKIN],
  [0.3, 0.07, 0.29, 0, 0.28, -0.005, HAIR],
  [0.3, 0.2, 0.06, 0, 0.17, -0.13, HAIR],
  [0.04, 0.045, 0.01, -0.065, 0.15, 0.137, FIXED, '#2a2421'],
  [0.04, 0.045, 0.01, 0.065, 0.15, 0.137, FIXED, '#2a2421'],
  [0.04, 0.02, 0.01, -0.095, 0.1, 0.136, FIXED, '#d99a83'],
  [0.04, 0.02, 0.01, 0.095, 0.1, 0.136, FIXED, '#d99a83'],
]);
const THIGH = partGeometry([[0.13, LEG, 0.14, 0, -LEG / 2, 0, PANTS]]);
const SHIN = partGeometry([
  [0.125, LEG, 0.135, 0, -LEG / 2, 0, PANTS],
  [0.13, 0.05, 0.19, 0, -LEG + 0.005, 0.03, FIXED, '#2e2723'],
]);
const ARM = partGeometry([
  [0.11, 0.2, 0.12, 0, -0.09, 0, SHIRT],
  [0.1, 0.14, 0.11, 0, -0.26, 0, SKIN],
]);

function bodyMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float slot;\nattribute vec3 iSkin;\nattribute vec3 iShirt;\nattribute vec3 iPants;\nattribute vec3 iHair;\nattribute float iFade;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = slot < 0.5 ? color : (slot < 1.5 ? iSkin : (slot < 2.5 ? iShirt : (slot < 3.5 ? iPants : iHair)));\n float lum = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));\n vColor.rgb = mix(vec3(lum * 0.45 + 0.45), vColor.rgb, iFade);');
  };
  m.customProgramCacheKey = () => 'bot-body';
  return m;
}

export class BodyBatch {
  private meshes: { mesh: THREE.InstancedMesh; joints: THREE.Object3D[]; fade: THREE.InstancedBufferAttribute; per: number }[] = [];
  private shadows: THREE.InstancedMesh;
  private shadowMat = new THREE.Matrix4();
  group = new THREE.Group();

  constructor(private avatars: Avatar[]) {
    const mat = bodyMaterial();
    const add = (geo: THREE.BufferGeometry, pick: (a: Avatar) => THREE.Object3D[]) => {
      const joints = avatars.flatMap(pick);
      const per = joints.length / avatars.length;
      const mesh = new THREE.InstancedMesh(geo, mat, joints.length);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const attr = (k: 'skin' | 'shirt' | 'pants' | 'hair') => {
        const a = new Float32Array(joints.length * 3);
        avatars.forEach((av, i) => {
          for (let j = 0; j < per; j++) av.colors[k].toArray(a, (i * per + j) * 3);
        });
        return new THREE.InstancedBufferAttribute(a, 3);
      };
      geo.setAttribute('iSkin', attr('skin'));
      geo.setAttribute('iShirt', attr('shirt'));
      geo.setAttribute('iPants', attr('pants'));
      geo.setAttribute('iHair', attr('hair'));
      // 1 = full color, 0 = faded out by a filter. Same draw call either way.
      const fade = new THREE.InstancedBufferAttribute(new Float32Array(joints.length).fill(1), 1);
      geo.setAttribute('iFade', fade);
      this.meshes.push({ mesh, joints, fade, per });
      this.group.add(mesh);
    };
    add(TORSO, (a) => [a.hips]);
    add(HEAD, (a) => [a.head]);
    add(THIGH, (a) => [a.legL.hip, a.legR.hip]);
    add(SHIN, (a) => [a.legL.knee, a.legR.knee]);
    add(ARM, (a) => [a.armL, a.armR]);

    // Soft round blob under each bot, standing in for a real shadow.
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d', CPU_2D)!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(50,32,20,0.42)');
    gr.addColorStop(0.6, 'rgba(50,32,20,0.18)');
    gr.addColorStop(1, 'rgba(50,32,20,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const plane = new THREE.PlaneGeometry(0.62, 0.62);
    plane.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }), avatars.length);
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.group.add(this.shadows);
    this.group.matrixAutoUpdate = false;
  }

  /** Fade a bot out (0) or back to full color (1). Returns true when anything changed. */
  setFade(index: number, value: number): boolean {
    let any = false;
    for (const { fade, per } of this.meshes) {
      let changed = false;
      for (let j = 0; j < per; j++) {
        const k = index * per + j;
        if (fade.array[k] !== value) { (fade.array as Float32Array)[k] = value; changed = true; }
      }
      if (changed) { fade.needsUpdate = true; any = true; }
    }
    return any;
  }

  /** Copy joint transforms into the instance buffers. Call after updateMatrixWorld, before render. No allocations. */
  sync() {
    for (const { mesh, joints } of this.meshes) {
      for (let i = 0; i < joints.length; i++) mesh.setMatrixAt(i, joints[i].matrixWorld);
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.avatars.length; i++) {
      const p = this.avatars[i].root.position;
      this.shadowMat.makeTranslation(p.x, 0.016, p.z);
      this.shadows.setMatrixAt(i, this.shadowMat);
    }
    this.shadows.instanceMatrix.needsUpdate = true;
  }
}
