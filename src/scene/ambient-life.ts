// 1.8.0: ambient life. Now and then one bot with nothing going on strolls somewhere else:
// an idle bot moves from the lounge to the cafe or the library, a scenery bot gets up from
// its desk for a break or heads back. It is motion only. It never changes a status, a tag,
// a count, the feed or the card, and it never moves a bot with real work, a meeting, a
// visit or a handoff (BotAgent.stroll checks all of that).
//
// Cheap on purpose: one decision every 10 to 45 seconds, at most two walkers on the floor at
// once (walking needs smooth frames, which cost battery), and nothing at all while the tab
// is hidden, Reduce motion is on, the device is on the low tier, Simulate work is running,
// or the arrival glide is playing. The caller decides "allowed".

export interface Stroller {
  readonly walking: boolean;
  stroll(pick: (n: number) => number): boolean;
}

export interface LifeTiming {
  /** Shortest and longest gap between two strolls, ms. */
  minGapMs: number;
  maxGapMs: number;
  /** Wait after becoming allowed (after the arrival, after a simulation) before the first stroll. */
  settleMs: number;
  /** Most bots walking at once (any walk counts) before a stroll is skipped. */
  maxWalkers: number;
}

export const DESKTOP_LIFE: LifeTiming = { minGapMs: 9000, maxGapMs: 20000, settleMs: 5000, maxWalkers: 2 };
/** Phones walk less often: smooth frames are the expensive part. */
export const PHONE_LIFE: LifeTiming = { minGapMs: 22000, maxGapMs: 45000, settleMs: 8000, maxWalkers: 1 };

/** Small seeded generator (same LCG as the simulation), so a test can replay a run. */
export function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class AmbientLife {
  private next = -1;
  private wasAllowed = false;
  strolls = 0;

  constructor(private cast: readonly Stroller[], private timing: LifeTiming, private r: () => number = Math.random) {}

  setTiming(t: LifeTiming) { this.timing = t; }

  /** Call from any tick. Returns true when a stroll started (the caller wants frames). */
  tick(now: number, allowed: boolean): boolean {
    const t = this.timing;
    if (!allowed) { this.wasAllowed = false; return false; }
    if (!this.wasAllowed) {
      this.wasAllowed = true;
      this.next = now + t.settleMs;
      return false;
    }
    if (now < this.next) return false;
    this.next = now + t.minGapMs + this.r() * (t.maxGapMs - t.minGapMs);
    let walking = 0;
    for (const c of this.cast) if (c.walking) walking++;
    if (walking >= t.maxWalkers) return false;
    const pick = (n: number) => this.r() * n;
    // a few tries: plenty of bots can't stroll right now (working, on a gathering, home spots)
    for (let i = 0; i < 6; i++) {
      const c = this.cast[Math.floor(this.r() * this.cast.length)];
      if (c && c.stroll(pick)) { this.strolls++; return true; }
    }
    return false;
  }
}
