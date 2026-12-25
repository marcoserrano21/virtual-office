// Time-of-day lighting from Marco's clock (America/New_York), plus a manual after-hours look.
// Only light colors, intensities and a few material tints change. No new lights, no new passes.
import * as THREE from 'three';
import { etHour } from '../time';

export type LightMode = 'auto' | 'day' | 'night';
export type Phase = 'morning' | 'afternoon' | 'evening' | 'night';

interface Look {
  sky: string; ground: string; hemi: number;
  sun: string; sunI: number;
  fill: string; fillI: number;
  bg: string; window: string; shade: number; exposure: number;
}

const LOOKS: Record<Phase, Look> = {
  morning: { sky: '#fff3e2', ground: '#bfae97', hemi: 1.22, sun: '#ffe9cf', sunI: 1.55, fill: '#e6ebee', fillI: 0.42, bg: '#f3ede2', window: '#e9e1d2', shade: 0.5, exposure: 0.98 },
  afternoon: { sky: '#fff5e6', ground: '#bfae97', hemi: 1.26, sun: '#fff1de', sunI: 1.65, fill: '#e6eaec', fillI: 0.38, bg: '#f3ede2', window: '#e2dccd', shade: 0.5, exposure: 0.98 },
  // 1.4.0: evening and night keep one warm color temperature indoors (no blue fill), and the
  // night ambient is lifted so the room reads as lamp-lit, never muddy. See docs/CURRENT-STATE.md, Design (full notes: git show f9209e6:docs/DESIGN.md).
  evening: { sky: '#f4d9bf', ground: '#8f6f58', hemi: 0.95, sun: '#ffc796', sunI: 1.25, fill: '#d9cbbf', fillI: 0.3, bg: '#dcc9b4', window: '#d9a98a', shade: 0.95, exposure: 1.0 },
  night: { sky: '#c3bccb', ground: '#54423a', hemi: 0.74, sun: '#bcc4e0', sunI: 0.4, fill: '#ffcf9a', fillI: 0.38, bg: '#27241f', window: '#3a4466', shade: 1.6, exposure: 1.05 },
};

/** Phase keyframes by ET hour. Between two keys the look blends smoothly. */
const KEYS: [number, Phase][] = [
  [5.5, 'night'], [7.5, 'morning'], [11, 'morning'], [13, 'afternoon'], [16.5, 'afternoon'],
  [18.5, 'evening'], [19.5, 'evening'], [21, 'night'],
];

export function phaseAt(hour: number): Phase {
  if (hour >= 20.5 || hour < 6) return 'night';
  if (hour >= 17.5) return 'evening';
  if (hour >= 12) return 'afternoon';
  return 'morning';
}

interface Mixed { sky: THREE.Color; ground: THREE.Color; sun: THREE.Color; fill: THREE.Color; bg: THREE.Color; window: THREE.Color; hemi: number; sunI: number; fillI: number; shade: number; exposure: number }

function blank(): Mixed {
  return { sky: new THREE.Color(), ground: new THREE.Color(), sun: new THREE.Color(), fill: new THREE.Color(), bg: new THREE.Color(), window: new THREE.Color(), hemi: 0, sunI: 0, fillI: 0, shade: 0, exposure: 1 };
}

function mixLooks(a: Look, b: Look, k: number, out: Mixed) {
  const c = new THREE.Color();
  out.sky.set(a.sky).lerp(c.set(b.sky), k);
  out.ground.set(a.ground).lerp(c.set(b.ground), k);
  out.sun.set(a.sun).lerp(c.set(b.sun), k);
  out.fill.set(a.fill).lerp(c.set(b.fill), k);
  out.bg.set(a.bg).lerp(c.set(b.bg), k);
  out.window.set(a.window).lerp(c.set(b.window), k);
  out.hemi = a.hemi + (b.hemi - a.hemi) * k;
  out.sunI = a.sunI + (b.sunI - a.sunI) * k;
  out.fillI = a.fillI + (b.fillI - a.fillI) * k;
  out.shade = a.shade + (b.shade - a.shade) * k;
  out.exposure = a.exposure + (b.exposure - a.exposure) * k;
}

/** The look for an ET hour, blended between keyframes. Also returns how "after hours" it is (0 to 1). */
function lookAt(hour: number, out: Mixed): number {
  const h = hour;
  for (let i = 0; i < KEYS.length; i++) {
    const [h0, p0] = KEYS[i];
    const [h1raw, p1] = KEYS[(i + 1) % KEYS.length];
    const h1 = h1raw <= h0 ? h1raw + 24 : h1raw;
    const hh = h < h0 ? h + 24 : h;
    if (hh >= h0 && hh < h1) {
      const k = (hh - h0) / (h1 - h0);
      const s = k * k * (3 - 2 * k);
      mixLooks(LOOKS[p0], LOOKS[p1], s, out);
      const n0 = p0 === 'night' ? 1 : p0 === 'evening' ? 0.5 : 0;
      const n1 = p1 === 'night' ? 1 : p1 === 'evening' ? 0.5 : 0;
      return n0 + (n1 - n0) * s;
    }
  }
  mixLooks(LOOKS.afternoon, LOOKS.afternoon, 0, out);
  return 0;
}

export interface LightRig {
  hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight; fill: THREE.DirectionalLight;
  scene: THREE.Scene; renderer: THREE.WebGLRenderer;
  sky: THREE.MeshBasicMaterial; shade: THREE.MeshLambertMaterial;
}

export class Lighting {
  mode: LightMode = 'auto';
  /** 0 = full day look, 1 = full after-hours look. Drives the HUD theme. */
  night = 0;
  phase: Phase = 'afternoon';
  private cur = blank();
  private tgt = blank();
  private tgtNight = 0;
  private lastTarget = -Infinity;
  private moving = false;
  onTheme: (night: boolean) => void = () => undefined;

  constructor(private rig: LightRig, private frozen = false) {}

  private retarget(now: number) {
    const hour = this.mode === 'day' ? 14 : this.mode === 'night' ? 23 : etHour(now);
    this.phase = this.mode === 'day' ? 'afternoon' : this.mode === 'night' ? 'night' : phaseAt(hour);
    this.tgtNight = lookAt(hour, this.tgt);
    this.lastTarget = now;
  }

  /** Set the mode. instant skips the blend (first load, reduced motion). */
  setMode(mode: LightMode, instant: boolean, now = Date.now()) {
    this.mode = mode;
    this.retarget(now);
    if (instant) this.snap();
    else this.moving = true;
  }

  private snap() {
    const c = this.cur, t = this.tgt;
    c.sky.copy(t.sky); c.ground.copy(t.ground); c.sun.copy(t.sun); c.fill.copy(t.fill); c.bg.copy(t.bg); c.window.copy(t.window);
    c.hemi = t.hemi; c.sunI = t.sunI; c.fillI = t.fillI; c.shade = t.shade; c.exposure = t.exposure;
    this.setNight(this.tgtNight);
    this.moving = false;
    this.push();
  }

  private setNight(n: number) {
    const was = this.night >= 0.5;
    this.night = n;
    if (was !== n >= 0.5 || !this.themed) { this.themed = true; this.onTheme(n >= 0.5); }
  }
  private themed = false;

  /**
   * Called on the slow ambient tick (and on drawn frames while a blend runs). Checks the
   * clock at most once a minute; blends toward the target over about a second. Returns
   * true when it changed anything, so the caller knows a redraw is worth it.
   */
  tick(now: number, dtMs: number): boolean {
    if (!this.frozen && this.mode === 'auto' && now - this.lastTarget > 60000) {
      this.retarget(now);
      this.moving = true;
    }
    if (!this.moving) return false;
    const k = Math.min(1, dtMs / 350);
    const c = this.cur, t = this.tgt;
    c.sky.lerp(t.sky, k); c.ground.lerp(t.ground, k); c.sun.lerp(t.sun, k); c.fill.lerp(t.fill, k); c.bg.lerp(t.bg, k); c.window.lerp(t.window, k);
    c.hemi += (t.hemi - c.hemi) * k; c.sunI += (t.sunI - c.sunI) * k; c.fillI += (t.fillI - c.fillI) * k;
    c.shade += (t.shade - c.shade) * k; c.exposure += (t.exposure - c.exposure) * k;
    this.setNight(this.night + (this.tgtNight - this.night) * k);
    const done = Math.abs(t.hemi - c.hemi) < 0.002 && Math.abs(t.sunI - c.sunI) < 0.002 && Math.abs(t.shade - c.shade) < 0.002 &&
      Math.abs(c.bg.r - t.bg.r) + Math.abs(c.bg.g - t.bg.g) + Math.abs(c.bg.b - t.bg.b) < 0.003 &&
      Math.abs(c.window.r - t.window.r) + Math.abs(c.window.g - t.window.g) + Math.abs(c.window.b - t.window.b) < 0.003;
    if (done) { this.snap(); return true; }
    this.push();
    return true;
  }

  get blending() { return this.moving; }

  private push() {
    const r = this.rig, c = this.cur;
    r.hemi.color.copy(c.sky); r.hemi.groundColor.copy(c.ground); r.hemi.intensity = c.hemi;
    r.sun.color.copy(c.sun); r.sun.intensity = c.sunI;
    r.fill.color.copy(c.fill); r.fill.intensity = c.fillI;
    (r.scene.background as THREE.Color).copy(c.bg);
    r.sky.color.copy(c.window);
    r.shade.emissiveIntensity = c.shade;
    r.renderer.toneMappingExposure = c.exposure;
  }
}
