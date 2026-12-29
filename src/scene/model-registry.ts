// Chibi GLB registry + swap loader (Marco, Dec 28-29).
// Meshy Killua pilot quality was very good but GLB download is paid-only, so
// $0 route: Blender 4.5.3 headless generator
// (scripts/blender/make_chibi_glb.py) exports one GLB per character from the
// reference-sheet pack: 6 joint parts (Head/Torso/ArmL/ArmR/LegL/LegR),
// one vertex-color material, ~3k polys, ~140 KB each, all 29 characters.
//
// Marco Dec 29: chibi characters must be unmistakably IN the office. The
// old nearest-7-within-11 swap meant overview (camera far) and most of FP
// showed the old procedural bodies, so the GLBs effectively were not there.
// Now EVERY loaded character renders GLB always, overview + FP, mobile +
// desktop. Procedural is only the pre-load / load-failure fallback.
// Performance: 29 x 6 joint draws + office, ~90k tris total, pixel-ratio
// tiers in main.ts; measured in fp6 evidence. stats() reports truth.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Avatar } from './bot';
import type { BodyBatch } from './bodies';

const URLS = import.meta.glob('../assets/chibi/*.glb', {
  query: '?url', import: 'default', eager: true,
}) as Record<string, string>;

export const CHIBI_GLB: Record<string, string | null> = {};
for (const [path, url] of Object.entries(URLS)) {
  const key = path.split('/').pop()!.replace('.glb', '');
  CHIBI_GLB[key] = url;
}
export const glbFor = (key: string): string | null => CHIBI_GLB[key] ?? null;

/** Priority load order: Marco's named six first, then active, then scenery. */
export const GLB_PRIORITY = [
  'marco', 'iggy', 'killua', 'yor', 'senku', 'levi',
  'lelouch', 'frieren', 'ayanokoji', 'kurapika', 'jinwoo', 'gojo', 'nobara',
  'erwin', 'denji', 'chrome', 'armin', 'tenya', 'yuta', 'nami', 'momo',
  'izuku', 'mitsuri', 'hange', 'fern', 'kafka', 'nanami', 'will', 'clipbot',
];
/** Max GLB characters visible at once (6 draws each; budget guard). */
export const MAX_GLB_VISIBLE = 29; // all cast, always (Marco Dec 29)
export const GLB_RANGE = Infinity;

interface Entry {
  key: string;
  index: number;
  avatar: Avatar;
  parts: THREE.Object3D[] | null;
  loaded: boolean;
  failed: boolean;
  showing: boolean;
}

export class ChibiGlbSwap {
  private entries: Entry[] = [];
  private loader = new GLTFLoader();
  loadedCount = 0;
  failedCount = 0;

  constructor(avatars: Avatar[], private bodies: BodyBatch) {
    const byKey = new Map(avatars.map((a, i) => [a.member.key, { a, i }]));
    for (const key of GLB_PRIORITY) {
      const hit = byKey.get(key);
      if (!hit || !glbFor(key)) continue;
      this.entries.push({ key, index: hit.i, avatar: hit.a, parts: null, loaded: false, failed: false, showing: false });
    }
    // Load fast, priority first, 8 in flight: whole cast GLB in ~1s local.
    let next = 0;
    const pump = (): void => {
      while (next < this.entries.length && next < 8 + this.loadedCount + this.failedCount) {
        void this.load(this.entries[next++]).then(pump);
      }
    };
    pump();
  }

  private async load(e: Entry): Promise<void> {
    try {
      const gltf = await this.loader.loadAsync(glbFor(e.key)!);
      const joints: Record<string, THREE.Object3D> = {
        Head: e.avatar.head, Torso: e.avatar.hips,
        ArmL: e.avatar.armL, ArmR: e.avatar.armR,
        LegL: e.avatar.legL.hip, LegR: e.avatar.legR.hip,
      };
      const parts: THREE.Object3D[] = [];
      for (const child of [...gltf.scene.children]) {
        const joint = joints[child.name];
        if (!joint) continue;
        child.position.set(0, 0, 0);
        child.rotation.set(0, 0, 0);
        child.scale.setScalar(1);
        child.visible = false;
        child.traverse((o) => { o.frustumCulled = false; });
        joint.add(child);
        parts.push(child);
      }
      if (!parts.length) throw new Error('no joint parts');
      e.parts = parts;
      e.loaded = true;
      this.loadedCount++;
      e.showing = true;
      parts.forEach((p) => { p.visible = true; });
      this.bodies.setHidden(e.index, true);
      e.avatar.accessory.visible = false; // GLB carries its own prop
    } catch {
      e.failed = true;
      this.failedCount++;
    }
  }

  /** Show GLB for every loaded character, always. Camera args kept for API. */
  tick(_camX: number, _camZ: number): void {
    const show = new Set(this.entries.filter((e) => e.loaded).map((e) => e.key));
    for (const e of this.entries) {
      const want = show.has(e.key);
      if (want === e.showing) continue;
      e.showing = want;
      e.parts?.forEach((p) => { p.visible = want; });
      this.bodies.setHidden(e.index, want);
    }
  }

  stats(): { registered: number; loaded: number; failed: number; showing: string[] } {
    return {
      registered: this.entries.length,
      loaded: this.loadedCount,
      failed: this.failedCount,
      showing: this.entries.filter((e) => e.showing).map((e) => e.key),
    };
  }
}
