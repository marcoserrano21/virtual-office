// Small settings saved in this browser only (localStorage). Nothing goes to the server.
import type { LightMode } from './scene/lighting';

const K = { light: 'de.light', sound: 'de.sound', motion: 'de.reduceMotion', feed: 'de.feedOpen', filters: 'de.filtersOpen', fp: 'de.fpSettings' };

function get(k: string): string | null {
  try { return localStorage.getItem(k); } catch { return null; }
}
function put(k: string, v: string | null) {
  try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ }
}

const systemReduce = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const prefs = {
  get light(): LightMode { const v = get(K.light); return v === 'day' || v === 'night' ? v : 'auto'; },
  set light(v: LightMode) { put(K.light, v === 'auto' ? null : v); },
  /** Off unless Marco turned it on. */
  get sound(): boolean { return get(K.sound) === '1'; },
  set sound(v: boolean) { put(K.sound, v ? '1' : null); },
  /** Saved choice wins; otherwise follow the system setting. */
  get reduceMotion(): boolean { const v = get(K.motion); return v === null ? systemReduce() : v === '1'; },
  set reduceMotion(v: boolean) { put(K.motion, v === systemReduce() ? null : v ? '1' : '0'); },
  get feedOpen(): boolean | null { const v = get(K.feed); return v === null ? null : v === '1'; },
  set feedOpen(v: boolean | null) { put(K.feed, v === null ? null : v ? '1' : '0'); },
  /** Desktop status chips. Shown unless hidden. */
  get filtersOpen(): boolean { return get(K.filters) !== '0'; },
  get fp(): { sensitivity: number; invertY: boolean; volume: number; x?: number; z?: number; yaw?: number; rooms?: string[] } {
    try { return { sensitivity: 1, invertY: false, volume: 0.8, ...JSON.parse(get(K.fp) || '{}') }; }
    catch { return { sensitivity: 1, invertY: false, volume: 0.8 }; }
  },
  set fp(v: { sensitivity: number; invertY: boolean; volume: number; x?: number; z?: number; yaw?: number; rooms?: string[] }) { put(K.fp, JSON.stringify(v)); },
  set filtersOpen(v: boolean) { put(K.filters, v ? null : '0'); },
};
