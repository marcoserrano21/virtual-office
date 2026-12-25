// Picks a quality tier for this device and keeps an eye on frame times.
// Tiers only ever go down at runtime, never up, so the picture never "pops" back.

export type Tier = 'high' | 'medium' | 'low';

export interface TierSettings {
  /** Pixel-ratio cap while the camera or the people are moving. */
  dprCap: number;
  /**
   * Pixel-ratio cap while the picture is sitting still. The framebuffer grows
   * toward the screen's real pixels, then drops back to dprCap for motion so
   * walking and the simulation keep the cheaper buffer.
   */
  dprStill: number;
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
  /** Anisotropic filtering cap. Floors and rugs are seen at a slant, so this is what keeps their lettering from smearing. */
  aniso: number;
  /** Research-wall storage scale. 1 keeps the 640×400 layout. */
  screen: number;
  /** Lounge TV storage scale. 1 is 128×72 per screen. */
  tv: number;
  /** Usage-board storage scale. 1 is the 1400×760 layout. */
  usage: number;
}

export const TIERS: Record<Tier, TierSettings> = {
  high: { dprCap: 1.5, dprStill: 2, antialias: true, ambientMs: 333, fpsCap: 60, rugPpu: 128, ambientLoops: true, artPx: 1024, aniso: 8, screen: 1, tv: 2, usage: 1 },
  medium: { dprCap: 1.25, dprStill: 1.75, antialias: true, ambientMs: 500, fpsCap: 60, rugPpu: 112, ambientLoops: true, artPx: 1024, aniso: 8, screen: 0.75, tv: 2, usage: 1 },
  low: { dprCap: 1.0, dprStill: 1.25, antialias: false, ambientMs: 1000, fpsCap: 30, rugPpu: 96, ambientLoops: false, artPx: 512, aniso: 4, screen: 0.75, tv: 2, usage: 1024 / 1400 },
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
  // deviceMemory is missing on Safari and Firefox. Treating the gap as 4 GB
  // used to pin every iPhone, and every many-core Mac, a tier too low.
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  // Save-Data is the user asking for cheap: never start above medium.
  const saveData = (navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData === true;
  const tiny = mem != null && mem <= 2;
  const modest = mem != null && mem <= 4;
  if (cores <= 2 || tiny) return 'low';
  if (saveData) return isMobileDevice() ? 'low' : 'medium';
  if (isMobileDevice()) return cores <= 4 || modest ? 'low' : 'medium';
  return cores <= 4 || modest ? 'medium' : 'high';
}

/**
 * Pixel ratio for this moment. While the picture is still, follow the screen
 * up to dprStill. While something moves, stay on the cheaper cap (and never
 * above 1.25 on a phone). dprScale is the frame monitor's last-resort trim.
 */
export function pixelRatioFor(o: {
  device: number;
  settings: TierSettings;
  mobile: boolean;
  still: boolean;
  dprScale: number;
}): number {
  let cap = o.still ? o.settings.dprStill : o.settings.dprCap;
  if (o.mobile) cap = Math.min(cap, o.still ? 1.75 : 1.25);
  const device = o.device > 0 ? o.device : 1;
  const scale = o.dprScale > 0 ? o.dprScale : 1;
  return Math.max(0.5, Math.round(Math.min(device, cap) * scale * 100) / 100);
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
    const window = this.probing ? 30 : 120;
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
