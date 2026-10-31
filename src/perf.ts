// Picks a quality tier for this device and keeps an eye on frame times.
// Tiers only ever go down at runtime, never up, so the picture never "pops" back.

export type Tier = 'high' | 'medium' | 'low';

export interface TierSettings {
  /** Upper limit for the device pixel ratio. */
  dprCap: number;
  antialias: boolean;
  /** Milliseconds between ambient redraws while nothing is moving. */
  ambientMs: number;
  /** Frame cap while something moves. */
  fpsCap: number;
  /** Rug texture pixels per world unit. */
  rugPpu: number;
  /** Ambient motion loops (look busy, relax). Off on weak devices; status is unaffected. */
  ambientLoops: boolean;
  /** Art atlas size in pixels (one texture for every artwork and living wall). */
  artPx: number;
}

export const TIERS: Record<Tier, TierSettings> = {
  high: { dprCap: 1.5, antialias: true, ambientMs: 333, fpsCap: 60, rugPpu: 112, ambientLoops: true, artPx: 1024 },
  medium: { dprCap: 1.25, antialias: true, ambientMs: 500, fpsCap: 60, rugPpu: 88, ambientLoops: true, artPx: 1024 },
  low: { dprCap: 1.0, antialias: false, ambientMs: 1000, fpsCap: 30, rugPpu: 64, ambientLoops: false, artPx: 512 },
};

/** After this long with no interaction, ambient redraws slow to once a second. */
export const DEEP_IDLE_AFTER_MS = 8000;
export const DEEP_IDLE_MS = 1000;

const ORDER: Tier[] = ['high', 'medium', 'low'];

export function isMobileDevice(): boolean {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || Math.min(screen.width, screen.height) < 600;
}

export function detectTier(): Tier {
  const forced = new URLSearchParams(location.search).get('tier');
  if (forced === 'high' || forced === 'medium' || forced === 'low') return forced;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
  if (cores <= 2 || mem <= 2) return 'low';
  if (isMobileDevice()) return cores <= 4 || mem <= 4 ? 'low' : 'medium';
  return cores <= 4 || mem <= 4 ? 'medium' : 'high';
}

/**
 * Watches frame intervals during busy stretches (camera moving, people walking).
 * Calls onDowngrade when the average is too slow. Idle frames are not counted.
 */
export class FrameMonitor {
  private sum = 0;
  private n = 0;
  private probing = true;
  constructor(public tier: Tier, private onChange: (tier: Tier, dprScale: number) => void) {}
  private dprScale = 1;

  /** Feed the gap between two consecutive busy frames, in ms. */
  sample(gapMs: number) {
    if (gapMs <= 0 || gapMs > 250) return; // a pause, not a slow frame
    this.sum += gapMs;
    this.n++;
    const window = this.probing ? 45 : 120;
    if (this.n < window) return;
    const avg = this.sum / this.n;
    this.sum = 0;
    this.n = 0;
    const limit = this.probing ? 33 : 40;
    this.probing = false;
    if (avg <= limit) return;
    const i = ORDER.indexOf(this.tier);
    if (i < ORDER.length - 1) {
      this.tier = ORDER[i + 1];
      this.onChange(this.tier, this.dprScale);
    } else if (avg > 50 && this.dprScale > 0.75) {
      this.dprScale = 0.75;
      this.onChange(this.tier, this.dprScale);
    }
  }
}
