import * as THREE from 'three';
import type { Zone } from './layout';

export let MAX_ANISO = 1;
/** Pixels per world unit for rug textures. Set from the quality tier before the world is built. */
export let RUG_PPU = 96;
export function setTextureQuality(maxAniso: number, rugPpu: number) { MAX_ANISO = maxAniso; RUG_PPU = rugPpu; }

/** Font stacks used when drawing text into canvases. Must match style.css. */
export const SANS = "'Source Sans 3', system-ui, sans-serif";
export const SERIF = "'Source Serif 4', Georgia, serif";

// Texture canvases are drawn once (or rarely) and then uploaded to WebGL. Asking for a
// CPU-backed 2D context keeps all that drawing off the GPU process, so it is done the
// moment we draw instead of being queued up and stalling the first frame.
export const CPU_2D: CanvasRenderingContext2DSettings = { willReadFrequently: true };

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d', CPU_2D)! };
}

export function toTexture(c: HTMLCanvasElement, opts: { repeat?: [number, number]; srgb?: boolean } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = MAX_ANISO;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  if (opts.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...opts.repeat);
  }
  return t;
}

// Small deterministic RNG so the office looks the same on every load.
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shade(hex: string, amt: number): string {
  const c = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amt)));
  return '#' + c.getHexString();
}

/** Warm oak planks. One tile covers 6x6 world units. */
export function woodFloor(): THREE.CanvasTexture {
  const S = 1024;
  const { c, g } = canvas(S, S);
  const r = rng(7);
  const plankW = S / 28; // ~0.21 units
  const tones = ['#c8a17c', '#cfa983', '#c19a75', '#d2ae89', '#bc9470', '#caa47f'];
  for (let row = 0; row < 28; row++) {
    let x = -r() * S * 0.3;
    while (x < S) {
      const len = S * (0.2 + r() * 0.22);
      const base = tones[Math.floor(r() * tones.length)];
      g.fillStyle = base;
      g.fillRect(x, row * plankW, len, plankW);
      // grain
      for (let i = 0; i < 9; i++) {
        g.strokeStyle = `rgba(80,48,24,${0.035 + r() * 0.05})`;
        g.lineWidth = 0.5 + r() * 0.9;
        const y = row * plankW + r() * plankW;
        g.beginPath();
        g.moveTo(x, y);
        const amp = r() * 3;
        for (let k = 0; k <= 8; k++) g.lineTo(x + (len * k) / 8, y + Math.sin(k * 1.3 + r()) * amp);
        g.stroke();
      }
      // soft light variation
      const grad = g.createLinearGradient(x, 0, x + len, 0);
      grad.addColorStop(0, 'rgba(255,240,220,0.04)');
      grad.addColorStop(1, 'rgba(60,30,10,0.05)');
      g.fillStyle = grad;
      g.fillRect(x, row * plankW, len, plankW);
      // seams
      g.fillStyle = 'rgba(70,42,22,0.4)';
      g.fillRect(x, row * plankW, 1, plankW);
      x += len;
    }
    g.fillStyle = 'rgba(70,42,22,0.35)';
    g.fillRect(0, row * plankW, S, 1);
  }
  return toTexture(c, { repeat: [5, 10 / 3] });
}

// A small tile of tiny fibers, drawn once and laid over every rug as a pattern.
// Drawing fibers one by one per rug used to be the single biggest chunk of startup work.
let fiberTile: HTMLCanvasElement | null = null;
function fibers(): HTMLCanvasElement {
  if (fiberTile) return fiberTile;
  const S = 384;
  const { c, g } = canvas(S, S);
  const r = rng(4242);
  const n = Math.floor(S * S * 0.02);
  for (let i = 0; i < n; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,248,236,0.07)' : 'rgba(40,24,12,0.07)';
    g.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2);
  }
  fiberTile = c;
  return c;
}

/** Paint one woven rug (pile, borders, lettering band) into a W x H box at the origin. */
function paintRug(g: CanvasRenderingContext2D, zone: Zone, W: number, H: number, ppu: number, pile: CanvasPattern) {
  const rad = 0.22 * ppu;
  g.save();
  g.beginPath();
  g.roundRect(0, 0, W, H, rad);
  g.clip();
  g.fillStyle = zone.rug;
  g.fillRect(0, 0, W, H);
  g.fillStyle = pile;
  g.fillRect(0, 0, W, H);
  const inset = 0.16 * ppu;
  g.strokeStyle = zone.ink;
  g.globalAlpha = 0.55;
  g.lineWidth = 0.05 * ppu;
  g.beginPath();
  g.roundRect(inset, inset, W - inset * 2, H - inset * 2, rad * 0.6);
  g.stroke();
  g.globalAlpha = 0.3;
  g.lineWidth = 0.015 * ppu;
  g.beginPath();
  g.roundRect(inset * 1.7, inset * 1.7, W - inset * 3.4, H - inset * 3.4, rad * 0.4);
  g.stroke();
  g.globalAlpha = 1;
  if (zone.label) {
    const bandTop = H - zone.band * ppu;
    const bandMid = H - zone.band * ppu * 0.5 - 0.04 * ppu;
    g.strokeStyle = zone.ink;
    g.globalAlpha = 0.35;
    g.lineWidth = 0.012 * ppu;
    g.beginPath();
    g.moveTo(inset * 2.4, bandTop + 0.08 * ppu);
    g.lineTo(W - inset * 2.4, bandTop + 0.08 * ppu);
    g.stroke();
    g.globalAlpha = 1;
    const text = zone.label.toUpperCase();
    let size = 0.34 * ppu;
    const maxW = W - inset * 5;
    const tracking = 0.18;
    const measure = () => {
      g.font = `600 ${size}px ${SANS}`;
      return g.measureText(text).width + tracking * size * (text.length - 1);
    };
    while (measure() > maxW && size > 8) size *= 0.95;
    const total = measure();
    g.fillStyle = zone.ink;
    g.globalAlpha = 0.82;
    g.textBaseline = 'middle';
    let x = (W - total) / 2;
    for (const ch of text) {
      g.fillText(ch, x, bandMid);
      x += g.measureText(ch).width + tracking * size;
    }
    // fibers over the letters so they read as woven, not printed
    g.globalAlpha = 1;
    g.fillStyle = pile;
    g.fillRect(0, bandTop, W, H - bandTop);
  }
  g.restore();
}

/** Round reading-nook rug. */
function paintRound(g: CanvasRenderingContext2D, W: number) {
  const R = W / 2;
  g.fillStyle = '#ddd0b8';
  g.beginPath(); g.arc(R, R, R - 2, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(110,90,66,0.35)';
  g.lineWidth = Math.max(2, W / 85);
  g.beginPath(); g.arc(R, R, R * 0.88, 0, Math.PI * 2); g.stroke();
}

export interface RugItem { zone?: Zone; round?: boolean; w: number; d: number }
export interface RugAtlas { texture: THREE.CanvasTexture; uv: { u0: number; v0: number; u1: number; v1: number }[] }

/**
 * Every rug in the room packed into one texture, so all rugs share one material and
 * draw as a single mesh. Shelf packing, tallest first, with a transparent gutter.
 */
export function rugAtlas(items: RugItem[]): RugAtlas {
  const MAX = 4096, PAD = 6;
  let ppu = RUG_PPU;
  type Placed = { x: number; y: number; W: number; H: number };
  let placed: Placed[] = [];
  let width = 0, height = 0;
  const order = items.map((_, i) => i).sort((a, b) => items[b].d - items[a].d);
  for (let tries = 0; tries < 30; tries++) {
    placed = new Array(items.length);
    const rowW = Math.min(MAX, Math.ceil(Math.sqrt(items.reduce((s, it) => s + it.w * it.d, 0)) * ppu * 1.25));
    let x = PAD, y = PAD, rowH = 0;
    width = 0;
    for (const i of order) {
      const W = Math.round(items[i].w * ppu), H = Math.round(items[i].d * ppu);
      if (x + W + PAD > rowW) { x = PAD; y += rowH + PAD; rowH = 0; }
      placed[i] = { x, y, W, H };
      x += W + PAD;
      rowH = Math.max(rowH, H);
      width = Math.max(width, x);
    }
    height = y + rowH + PAD;
    if (height <= MAX && width <= MAX) break;
    ppu *= 0.9;
  }
  const { c, g } = canvas(width, height);
  const pile = g.createPattern(fibers(), 'repeat')!;
  items.forEach((it, i) => {
    const p = placed[i];
    g.save();
    g.translate(p.x, p.y);
    if (it.round) paintRound(g, p.W);
    else paintRug(g, it.zone!, p.W, p.H, ppu, pile);
    g.restore();
  });
  const uv = placed.map((p) => ({ u0: p.x / width, u1: (p.x + p.W) / width, v0: 1 - (p.y + p.H) / height, v1: 1 - p.y / height }));
  return { texture: toTexture(c), uv };
}

export function plasterTexture(base: string, seed: number, repeat: [number, number]) {
  const S = 512;
  const { c, g } = canvas(S, S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const r = rng(seed);
  // soft cloudy lime-wash, then fine grain
  for (let i = 0; i < 26; i++) {
    const x = r() * S, y = r() * S, rad = 40 + r() * 120;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const tone = r() > 0.5 ? '255,250,240' : '150,120,90';
    gr.addColorStop(0, `rgba(${tone},0.05)`);
    gr.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(90,60,40,0.025)';
    const s = 1 + r() * 2;
    g.fillRect(r() * S, r() * S, s, s);
  }
  return toTexture(c, { repeat });
}

export function fabricTexture(base: string, seed: number) {
  const S = 256;
  const { c, g } = canvas(S, S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const r = rng(seed);
  for (let y = 0; y < S; y += 3) {
    g.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.03})`;
    g.fillRect(0, y, S, 1);
  }
  for (let x = 0; x < S; x += 3) {
    g.fillStyle = `rgba(255,255,255,${0.015 + r() * 0.025})`;
    g.fillRect(x, 0, 1, S);
  }
  return toTexture(c, { repeat: [4, 4] });
}

/** Abstract framed art: soft shapes in the palette. */
export function artTexture(seed: number, w = 600, h = 800) {
  const { c, g } = canvas(w, h);
  const r = rng(seed);
  const pal = ['#b9765a', '#9aa688', '#e2d6c1', '#c9a868', '#6f7b5e', '#cfae9b', '#3a3430', '#d8c7a6'];
  g.fillStyle = '#efe7da';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 3; i++) {
    g.fillStyle = pal[Math.floor(r() * pal.length)];
    g.globalAlpha = 0.92;
    const kind = r();
    if (kind < 0.4) {
      g.beginPath();
      g.arc(r() * w, r() * h, (0.15 + r() * 0.25) * w, 0, Math.PI * 2);
      g.fill();
    } else if (kind < 0.7) {
      g.fillRect(r() * w * 0.6, r() * h * 0.6, (0.2 + r() * 0.4) * w, (0.1 + r() * 0.3) * h);
    } else {
      g.beginPath();
      g.arc(w / 2, h * (0.4 + r() * 0.4), w * (0.3 + r() * 0.15), Math.PI, 0);
      g.fill();
    }
  }
  g.globalAlpha = 1;
  return toTexture(c);
}

const ET = 'America/New_York';

export interface UsageData { percentLeft: number; resetsAt: number; readAt: number }

export function formatET(ms: number, withDay = true): string {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: ET,
    weekday: withDay ? 'short' : undefined,
    month: withDay ? 'short' : undefined,
    day: withDay ? 'numeric' : undefined,
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${f.format(new Date(ms))} ET`;
}

/** Today's counts by state, as short bot names. */
export interface TodayNames { done: string[]; waiting: string[]; error: string[] }

/** Wall-mounted usage board. Redrawn only when the reading changes. */
export class UsageBoard {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  private key = '';
  /** Called after the board is redrawn, so the render loop can show it. */
  onDraw: () => void = () => undefined;
  /** Drawn in a 1400 x 760 layout, stored at 1024 px wide. */
  static readonly SCALE = 1024 / 1400;
  constructor() {
    const { c } = canvas(1024, Math.round(760 * UsageBoard.SCALE));
    this.canvas = c;
    this.texture = toTexture(c);
    this.draw(null);
  }
  draw(u: UsageData | null, today: TodayNames | null = null) {
    const key = JSON.stringify([u, today]);
    if (key === this.key) return;
    this.key = key;
    this.texture.needsUpdate = true;
    this.onDraw();
    const g = this.canvas.getContext('2d', CPU_2D)!;
    g.setTransform(UsageBoard.SCALE, 0, 0, UsageBoard.SCALE, 0, 0);
    const W = 1400;
    const H = 760;
    g.fillStyle = '#2f3a33';
    g.fillRect(0, 0, W, H);
    // chalkboard grain
    const r = rng(3);
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = `rgba(255,255,255,${r() * 0.025})`;
      g.fillRect(r() * W, r() * H, 2, 2);
    }
    const label = (text: string, x: number, y: number) => {
      g.fillStyle = '#d9cdb6';
      g.font = `600 40px ${SANS}`;
      g.textBaseline = 'alphabetic';
      for (const ch of text) { g.fillText(ch, x, y); x += g.measureText(ch).width + 6; }
    };
    // left: weekly usage
    const L = 80, LW = 700;
    label('WEEKLY USAGE LEFT', L, 120);
    if (!u) {
      g.fillStyle = '#efe6d8';
      g.font = `600 92px ${SERIF}`;
      g.fillText('No reading yet', L - 4, 330);
      g.fillStyle = '#b3ab9a';
      g.font = `400 36px ${SANS}`;
      g.fillText('Shows up after the first usage push.', L, 410);
    } else {
      const pct = Math.max(0, Math.min(100, u.percentLeft));
      g.fillStyle = '#efe6d8';
      g.font = `600 200px ${SERIF}`;
      g.fillText(`${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`, L - 8, 350);
      const bx = L, by = 400, bw = LW - 40, bh = 24;
      g.fillStyle = 'rgba(239,230,216,0.16)';
      g.beginPath(); g.roundRect(bx, by, bw, bh, 12); g.fill();
      g.fillStyle = pct < 15 ? '#c98a6a' : '#b9c4a4';
      g.beginPath(); g.roundRect(bx, by, Math.max(bh, (bw * pct) / 100), bh, 12); g.fill();
      g.fillStyle = '#d9cdb6';
      g.font = `600 40px ${SANS}`;
      g.fillText(`Resets ${formatET(u.resetsAt)}`, L, 530);
      g.fillStyle = '#b3ab9a';
      g.font = `400 36px ${SANS}`;
      g.fillText(`Read ${formatET(u.readAt)}`, L, 596);
    }
    // divider
    g.fillStyle = 'rgba(239,230,216,0.14)';
    g.fillRect(800, 80, 3, H - 160);
    // right: today, from real status history only
    const R = 860, RW = W - R - 60;
    label('TODAY', R, 120);
    const rows: [string, string[]][] = today ? [['Done', today.done], ['Waiting on Marco', today.waiting], ['Hit a problem', today.error]] : [];
    if (!today || rows.every(([, l]) => !l.length)) {
      g.fillStyle = '#efe6d8';
      g.font = `600 64px ${SERIF}`;
      g.fillText('Nothing logged', R, 260);
      g.fillText('yet today.', R, 336);
      g.fillStyle = '#b3ab9a';
      g.font = `400 34px ${SANS}`;
      g.fillText('Fills in from real status pushes.', R, 420);
      return;
    }
    let y = 220;
    for (const [name, list] of rows) {
      g.fillStyle = '#efe6d8';
      g.font = `600 80px ${SERIF}`;
      const n = String(list.length);
      g.fillText(n, R, y + 20);
      const nw = g.measureText(n).width;
      g.fillStyle = '#d9cdb6';
      g.font = `600 38px ${SANS}`;
      g.fillText(name, R + nw + 26, y - 14);
      g.fillStyle = '#b3ab9a';
      g.font = `400 32px ${SANS}`;
      let names = list.length ? list.join(', ') : 'None';
      const max = RW - nw - 26;
      if (g.measureText(names).width > max) {
        let k = list.length;
        do { k--; names = `${list.slice(0, k).join(', ')} +${list.length - k}`; } while (k > 0 && g.measureText(names).width > max);
      }
      g.fillText(names, R + nw + 26, y + 26);
      y += 170;
    }
  }
}
