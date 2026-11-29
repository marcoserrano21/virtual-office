// 2.2: real-load speed numbers (web-vitals on the office and the dashboard). Pure: the Worker
// validates with it and the page summarizes with it. Numbers only, plus a 100 px width bucket:
// no URL, user agent, IP or names are ever stored.
import type { Result } from './dashboard-model';

export const VITALS_PAGES = ['office', 'dashboard'] as const;
export type VitalsPage = (typeof VITALS_PAGES)[number];
export interface VitalsInput { page: VitalsPage; load: number | null; lcp: number | null; inp: number | null; cls: number | null; draws: number | null; vw: number | null }
export interface Vital extends VitalsInput { at: number }
export const VITALS_KEEP = 200;
export const VITALS_SHOWN = 10;
export const VITALS_MAX_BYTES = 1024;
/** The lines the panel draws: the office's 3 s budget, Google's 2.5 s LCP and 200 ms INP, 100 draws. */
export const VITALS_LIMITS = { load: 3000, lcp: 2500, inp: 200, cls: 0.1, draws: 100 } as const;
const RANGES: Record<Exclude<keyof VitalsInput, 'page'>, [number, number, boolean]> = {
  load: [0, 120_000, false], lcp: [0, 120_000, false], inp: [0, 60_000, false], cls: [0, 100, false], draws: [0, 100_000, true], vw: [1, 10_000, true],
};

export function parseVitals(raw: unknown): Result<VitalsInput> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'body must be a JSON object' };
  const r = raw as Record<string, unknown>;
  if (!(VITALS_PAGES as readonly unknown[]).includes(r.page)) return { ok: false, error: 'page must be office or dashboard' };
  const out = { page: r.page as VitalsPage } as VitalsInput;
  for (const [k, [lo, hi, int]] of Object.entries(RANGES) as [keyof typeof RANGES, [number, number, boolean]][]) {
    const v = r[k];
    if (v === undefined || v === null) { out[k] = null; continue; }
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi || (int && !Number.isInteger(v))) return { ok: false, error: `${k} must be a number from ${lo} to ${hi}` };
    out[k] = k === 'cls' ? Math.round(v * 10_000) / 10_000 : k === 'vw' ? Math.floor(v / 100) * 100 : Math.round(v);
  }
  if (out.load === null && out.lcp === null && out.inp === null && out.cls === null) return { ok: false, error: 'send at least one of load, lcp, inp, cls' };
  return { ok: true, value: out };
}

/** Median and worst of one metric over the rows that have it; null when none do. */
export function summary(rows: Vital[], k: 'load' | 'lcp' | 'inp' | 'cls' | 'draws'): { n: number; median: number; worst: number } | null {
  const xs = rows.map((r) => r[k]).filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (!xs.length) return null;
  const m = xs.length >> 1;
  return { n: xs.length, median: xs.length % 2 ? xs[m] : (xs[m - 1] + xs[m]) / 2, worst: xs[xs.length - 1] };
}
