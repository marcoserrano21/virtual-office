import { CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';
import type { Zone } from './layout';
import { formatET } from '../time';
import { WORDMARK } from '../copy';
import { MARK_VIEWBOX, MARK_RIDGE, MARK_SIGNAL, MARK_STROKE } from '../brand-mark';
// Moved to time.ts in 1.1 so node can test the pill text; re-exported for the old callers.
export { formatET };

export let MAX_ANISO = 1;
/** Pixels per world unit for rug textures. Set from the quality tier before the world is built. */
export let RUG_PPU = 96;
let ART_PX = 1024;
/** Research wall, TV and usage-board storage scales. Set before those canvases are created. */
export let SCREEN_SCALE = 0.5;
export let TV_SCALE = 1;
export let USAGE_SCALE = 1024 / 1400;
export function setTextureQuality(
  maxAniso: number,
  rugPpu: number,
  artPx = 1024,
  detail: { screen?: number; tv?: number; usage?: number } = {},
) {
  MAX_ANISO = maxAniso;
  RUG_PPU = rugPpu;
  ART_PX = artPx;
  if (detail.screen) SCREEN_SCALE = detail.screen;
  if (detail.tv) TV_SCALE = detail.tv;
  if (detail.usage) USAGE_SCALE = detail.usage;
}

/** Font stacks used when drawing text into canvases. Must match style.css.
 *  Satoshi is the only house face. There is no separate serif. */
export const SANS = "'Satoshi', system-ui, sans-serif";
export const SERIF = "'Satoshi', system-ui, sans-serif";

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
  const t = new CanvasTexture(c);
  t.colorSpace = opts.srgb === false ? NoColorSpace : SRGBColorSpace;
  t.anisotropy = MAX_ANISO;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  if (opts.repeat) {
    t.wrapS = t.wrapT = RepeatWrapping;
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
  const c = new Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amt)));
  return '#' + c.getHexString();
}

/** Warm oak planks. One tile covers 6x6 world units. */
export function woodFloor(): CanvasTexture {
  const S = 1024;
  const { c, g } = canvas(S, S);
  const r = rng(7);
  const plankW = S / 28; // ~0.21 units
  // 1.4.0: lighter, less orange white oak (git show f9209e6:docs/DESIGN.md, "Materials")
  const tones = ['#d3b38f', '#d9bb98', '#cdac87', '#dcc09e', '#c8a682', '#d6b793'];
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
  }
  g.restore();
}

/**
 * 2.3 (spec 1.17, Frieren M3): the floor lettering is its own layer, white letters on transparent in one small
 * atlas, drawn unlit with a tint that follows the room lighting (dark ink by day, light ink after hours), so the
 * rendered letters hold 4.5:1 on the rugs in either light. One extra draw call. A label may hold one line break
 * (Killua's formal title); two lines share one size.
 */
export function labelAtlas(zones: Zone[]): { texture: CanvasTexture; uv: { u0: number; v0: number; u1: number; v1: number }[] } {
  const ppu = RUG_PPU, PAD = 4, MAX = 2048;
  const sizes = zones.map((zn) => ({ W: Math.round((zn.rect.x1 - zn.rect.x0 - 0.3) * ppu), H: Math.round(zn.band * ppu) }));
  const area = sizes.reduce((sum, s) => sum + (s.W + PAD) * (s.H + PAD), 0);
  const rowW = Math.min(MAX, Math.max(...sizes.map((s) => s.W + PAD * 2), Math.ceil(Math.sqrt(area) * 1.4)));
  let x = PAD, y = PAD, rowH = 0, width = 0;
  const placed = sizes.map(({ W, H }) => {
    if (x + W + PAD > rowW) { x = PAD; y += rowH + PAD; rowH = 0; }
    const p = { x, y, W, H }; x += W + PAD; rowH = Math.max(rowH, H); width = Math.max(width, x); return p;
  });
  const height = y + rowH + PAD;
  const { c, g } = canvas(width, height);
  zones.forEach((zone, i) => {
    const p = placed[i];
    if (!zone.label) return;
    g.save();
    g.translate(p.x, p.y);
    const lines = zone.label.toUpperCase().split('\n');
    const baseSize = (lines.length > 1 ? 0.32 : 0.44) * ppu;
    let size = baseSize;
    const maxW = Math.max(p.W - 0.18 * ppu, (zone.rect.x1 - zone.rect.x0) * ppu - 0.16 * ppu * 5);
    const measureWith = (text: string, tr: number) => { g.font = `700 ${size}px ${SANS}`; return g.measureText(text).width + tr * size * (text.length - 1); };
    const tracking = Math.max(...lines.map((t) => measureWith(t, 0.12))) > maxW ? 0.08 : 0.12;
    const measure = (text: string) => measureWith(text, tracking);
    while (Math.max(...lines.map(measure)) > maxW && size > 8) size *= 0.95;
    g.fillStyle = '#ffffff';
    g.textBaseline = 'middle';
    // same spot as before: the middle of the band, a hair toward the back
    const bandMid = p.H * 0.5 - 0.04 * ppu;
    lines.forEach((text, li) => {
      const total = measure(text);
      const yy = bandMid + (li - (lines.length - 1) / 2) * size * 1.3;
      let xx = (p.W - total) / 2;
      g.lineWidth = Math.max(2, size * 0.09); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineJoin = 'round';
      for (const ch of text) { g.strokeText(ch, xx, yy); g.fillText(ch, xx, yy); xx += g.measureText(ch).width + tracking * size; }
    });
    g.restore();
  });
  const uv = placed.map((p) => ({ u0: p.x / width, u1: (p.x + p.W) / width, v0: 1 - (p.y + p.H) / height, v1: 1 - p.y / height }));
  return { texture: toTexture(c), uv };
}

/** Round reading-nook rug: soft sage, so the nook reads as its own calm island. */
function paintRound(g: CanvasRenderingContext2D, W: number) {
  const R = W / 2;
  g.fillStyle = '#c9cfba';
  g.beginPath(); g.arc(R, R, R - 2, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(110,90,66,0.35)';
  g.lineWidth = Math.max(2, W / 85);
  g.beginPath(); g.arc(R, R, R * 0.88, 0, Math.PI * 2); g.stroke();
}

export interface RugItem { zone?: Zone; round?: boolean; w: number; d: number }
export interface RugAtlas { texture: CanvasTexture; uv: { u0: number; v0: number; u1: number; v1: number }[] }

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

/**
 * Art atlas (1.4.0). Every framed piece and every living-wall panel in the room samples
 * this one texture, so all art bakes into a single draw call.
 *
 * The motifs are ORIGINAL abstract compositions: a color pair and a simple geometric idea
 * loosely inspired by the mood of each bot's series. No official artwork, logos, symbols,
 * emblems or character images are copied or traced. See docs/CURRENT-STATE.md, Design (full notes: git show f9209e6:docs/DESIGN.md, "Art").
 */
type Painter = (g: CanvasRenderingContext2D, w: number, h: number, r: () => number) => void;

const circle = (g: CanvasRenderingContext2D, x: number, y: number, rad: number, fill: string) => {
  g.fillStyle = fill; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
};

/** Series name (before any colon) to an abstract motif. */
export const MOTIFS: Record<string, Painter> = {
  // quick zigzag stripes, pale lilac on charcoal: speed and electricity in general
  'Hunter x Hunter': (g, w, h) => {
    g.fillStyle = '#2f2e36'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#c9c2e6'; g.lineWidth = w * 0.035; g.lineJoin = 'miter';
    for (let k = 0; k < 3; k++) {
      g.globalAlpha = 1 - k * 0.3;
      g.beginPath();
      const y0 = h * (0.3 + k * 0.2);
      for (let i = 0; i <= 8; i++) g.lineTo((w * i) / 8, y0 + (i % 2 ? -1 : 1) * h * 0.05);
      g.stroke();
    }
    g.globalAlpha = 1;
  },
  // one deep red circle on warm black with fine vertical lines: quiet elegance
  'Spy x Family': (g, w, h) => {
    g.fillStyle = '#2a2424'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(240,228,214,0.25)';
    for (let x = w * 0.12; x < w; x += w * 0.09) g.fillRect(x, h * 0.1, 1.5, h * 0.8);
    circle(g, w * 0.5, h * 0.45, w * 0.24, '#a8333a');
  },
  // offset grid of violet and ochre squares: strategy
  'Code Geass': (g, w, h) => {
    g.fillStyle = '#ece4d6'; g.fillRect(0, 0, w, h);
    const n = 5, s = (w * 0.8) / n;
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
      if ((i + k) % 2) continue;
      g.fillStyle = (i * 3 + k) % 4 === 0 ? '#c79a3a' : '#5b3f7a';
      g.fillRect(w * 0.1 + i * s, h * 0.2 + k * s, s * 0.92, s * 0.92);
    }
  },
  // branching green lines on stone grey: growth from simple rules
  'Dr. Stone': (g, w, h, r) => {
    g.fillStyle = '#d6d2c8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#4f7f52'; g.lineCap = 'round';
    const branch = (x: number, y: number, a: number, len: number, d: number) => {
      if (d === 0 || len < 4) return;
      const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
      g.lineWidth = d * 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
      branch(x2, y2, a - 0.45 - r() * 0.2, len * 0.72, d - 1);
      branch(x2, y2, a + 0.4 + r() * 0.2, len * 0.72, d - 1);
    };
    branch(w * 0.5, h * 0.92, -Math.PI / 2, h * 0.26, 6);
  },
  // three nested rings in sand and olive: shelter in layers
  'Attack on Titan': (g, w, h) => {
    g.fillStyle = '#e7dcc6'; g.fillRect(0, 0, w, h);
    const cols = ['#8a7a55', '#b9a77d', '#5f5a44'];
    for (let i = 0; i < 3; i++) {
      g.strokeStyle = cols[i]; g.lineWidth = w * 0.05;
      g.beginPath(); g.arc(w / 2, h / 2, w * (0.38 - i * 0.11), 0, Math.PI * 2); g.stroke();
    }
  },
  // a band of saw teeth in safety orange on charcoal: raw energy
  'Chainsaw Man': (g, w, h) => {
    g.fillStyle = '#2d2a28'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e07a2e';
    g.beginPath(); g.moveTo(0, h * 0.62);
    const n = 7;
    for (let i = 0; i <= n; i++) { g.lineTo((w * (i + 0.5)) / n, h * 0.48); g.lineTo((w * (i + 1)) / n, h * 0.62); }
    g.lineTo(w, h * 0.7); g.lineTo(0, h * 0.7); g.fill();
  },
  // a blue disc and a coral disc overlapping into violet: two forces meeting
  'Jujutsu Kaisen': (g, w, h) => {
    g.fillStyle = '#1f2338'; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'screen';
    circle(g, w * 0.4, h * 0.46, w * 0.25, '#3a6fd1');
    circle(g, w * 0.6, h * 0.54, w * 0.25, '#c8504a');
    g.globalCompositeOperation = 'source-over';
  },
  // bold rising diagonals in green and off-white: momentum
  'My Hero Academia': (g, w, h) => {
    g.fillStyle = '#eee7da'; g.fillRect(0, 0, w, h);
    g.save(); g.translate(w / 2, h / 2); g.rotate(-0.5);
    const cols = ['#2f7a5a', '#4f9a72', '#c8473d'];
    for (let i = 0; i < 3; i++) { g.fillStyle = cols[i]; g.fillRect(-w, -h * 0.22 + i * h * 0.16, w * 2, i === 2 ? h * 0.04 : h * 0.1); }
    g.restore();
  },
  // a soft pink to green gradient wave: gentle strength
  'Demon Slayer': (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#f1c6cf'); gr.addColorStop(1, '#9cc49a');
    g.fillStyle = '#f4ece2'; g.fillRect(0, 0, w, h);
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(0, h * 0.35);
    for (let i = 0; i <= 20; i++) g.lineTo((w * i) / 20, h * 0.45 + Math.sin(i * 0.7) * h * 0.08);
    g.lineTo(w, h); g.lineTo(0, h); g.fill();
  },
  // two overlapping spirals, hot pink and acid green, on near-black: strange energy colliding
  'Dan Da Dan': (g, w, h) => {
    g.fillStyle = '#16141a'; g.fillRect(0, 0, w, h);
    const spiral = (cx: number, cy: number, col: string, dir: number) => {
      g.strokeStyle = col; g.lineWidth = w * 0.03; g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i <= 120; i++) { const t = i / 120, a = dir * t * Math.PI * 5; g.lineTo(cx + Math.cos(a) * t * w * 0.3, cy + Math.sin(a) * t * w * 0.3); }
      g.stroke();
    };
    g.globalCompositeOperation = 'screen';
    spiral(w * 0.42, h * 0.42, '#ef4f9a', 1);
    spiral(w * 0.58, h * 0.6, '#b4e33d', -1);
    g.globalCompositeOperation = 'source-over';
  },
  // a field of tiny white blossoms on sage: patience, a long walk
  Frieren: (g, w, h, r) => {
    g.fillStyle = '#a9b99e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = r() * w, y = h * 0.35 + r() * h * 0.6;
      for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; circle(g, x + Math.cos(a) * 2.4, y + Math.sin(a) * 2.4, 1.8, '#f6f2ea'); }
      circle(g, x, y, 1.2, '#e2c46b');
    }
  },
  // one silver vertical bar over pale blue arcs on deep navy: a blade crossing spell circles
  Wistoria: (g, w, h) => {
    g.fillStyle = '#1b2440'; g.fillRect(0, 0, w, h);
    g.lineWidth = w * 0.022;
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = `rgba(166, 196, 232, ${0.85 - i * 0.17})`;
      g.beginPath(); g.arc(w / 2, h * 0.62, w * (0.16 + i * 0.1), Math.PI * 1.05, Math.PI * 1.95); g.stroke();
    }
    g.fillStyle = '#d9dde4'; g.fillRect(w * 0.47, h * 0.12, w * 0.06, h * 0.74);
    g.fillRect(w * 0.38, h * 0.7, w * 0.24, h * 0.025);
  },
  // a calm grid of grey squares with exactly one off: something hidden in plain sight
  'Classroom of the Elite': (g, w, h) => {
    g.fillStyle = '#ece8e2'; g.fillRect(0, 0, w, h);
    const n = 4, s = (w * 0.7) / n;
    for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) {
      g.fillStyle = i === 2 && k === 3 ? '#a8323a' : '#9a9a9e';
      g.fillRect(w * 0.15 + i * s, h * 0.1 + k * s, s * 0.8, s * 0.8);
    }
  },
  // rising steps lit in violet on black: level by level
  'Solo Leveling': (g, w, h) => {
    g.fillStyle = '#17161d'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = `rgba(122, 104, 230, ${0.35 + i * 0.12})`;
      g.fillRect(w * 0.1 + i * w * 0.13, h * (0.8 - i * 0.11), w * 0.12, h * (0.12 + i * 0.11));
    }
  },
  // rolling sea-blue waves under a tangerine sun: open water
  'One Piece': (g, w, h) => {
    g.fillStyle = '#f2e6d0'; g.fillRect(0, 0, w, h);
    circle(g, w * 0.68, h * 0.3, w * 0.15, '#e88a3a');
    for (let k = 0; k < 3; k++) {
      g.fillStyle = ['#3f7fa3', '#2f6688', '#21506d'][k];
      g.beginPath(); g.moveTo(0, h * (0.55 + k * 0.12));
      for (let i = 0; i <= 16; i++) g.lineTo((w * i) / 16, h * (0.55 + k * 0.12) + Math.sin(i * 1.1 + k) * h * 0.025);
      g.lineTo(w, h); g.lineTo(0, h); g.fill();
    }
  },
  // big hexagon cells in teal on dark slate: armor plates
  'Kaiju No. 8': (g, w, h) => {
    g.fillStyle = '#26302f'; g.fillRect(0, 0, w, h);
    const R = w * 0.14;
    for (let row = 0; row < 6; row++) for (let col = 0; col < 4; col++) {
      const cx = w * 0.12 + col * R * 1.75 + (row % 2) * R * 0.87, cy = h * 0.1 + row * R * 1.5;
      g.fillStyle = (row + col) % 3 ? '#2f7f78' : '#5fae9a';
      g.beginPath();
      for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; g.lineTo(cx + Math.cos(a) * R * 0.86, cy + Math.sin(a) * R * 0.86); }
      g.fill();
    }
  },
};

/** Key for a series name: "Frieren: Beyond Journey's End" and "Frieren" share one motif. */
export const motifKey = (from: string) => from.split(':')[0].trim();

function paintLiving(g: CanvasRenderingContext2D, w: number, h: number, r: () => number) {
  g.fillStyle = '#2c4029'; g.fillRect(0, 0, w, h);
  const greens = ['#45603b', '#5f7d4f', '#88a06a', '#6f8f5a', '#3b5535', '#93a386'];
  for (let i = 0; i < 520; i++) {
    g.fillStyle = greens[Math.floor(r() * greens.length)];
    g.save(); g.translate(r() * w, r() * h); g.rotate(r() * Math.PI);
    g.beginPath(); g.ellipse(0, 0, 5 + r() * 9, 2.5 + r() * 4, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }
  // a few tiny flowers in the accent colors
  for (let i = 0; i < 14; i++) circle(g, r() * w, r() * h, 2.2, r() > 0.5 ? '#e7c9a0' : '#c4917a');
}

/** Founder piece for Marco's office: a quiet grid of small swatches, one per series, the team at a glance. */
function paintTeam(g: CanvasRenderingContext2D, w: number, h: number, r: () => number) {
  g.fillStyle = '#f3eee6'; g.fillRect(0, 0, w, h);
  const keys = Object.keys(MOTIFS);
  const cols = 6, rows = Math.ceil(keys.length / cols);
  const cw = (w * 0.86) / cols, ch = (h * 0.8) / rows;
  keys.forEach((k, i) => {
    const x = w * 0.07 + (i % cols) * cw, y = h * 0.1 + Math.floor(i / cols) * ch;
    g.save(); g.beginPath(); g.rect(x + 3, y + 3, cw - 6, ch - 6); g.clip();
    g.translate(x + 3, y + 3); MOTIFS[k](g, cw - 6, ch - 6, r); g.restore();
  });
}

export interface ArtAtlas { texture: CanvasTexture; cell(key: string): { u0: number; v0: number; u1: number; v1: number } }

let artAtlasCache: ArtAtlas | null = null;
/**
 * One 1024 x 1536 canvas (1.5.0, was 1024 square): 18 portrait cells (6 x 3) for the motifs,
 * a row with three landscape cells (Killua's feature piece, Marco's founder piece, the living
 * wall), then the lobby sign strip and five C-suite wall pieces (chalkboard, wall map, sea
 * chart, poster, rules plaque). Laid out in 1024 units; the low tier stores it at half size.
 */
export function artAtlas(): ArtAtlas {
  if (artAtlasCache) return artAtlasCache;
  const S = 1024, H = 1536;
  const { c, g } = canvas(ART_PX, Math.round((ART_PX * H) / S));
  g.scale(ART_PX / S, ART_PX / S);
  const cells = new Map<string, { x: number; y: number; w: number; h: number }>();
  const pw = Math.floor(S / 6), ph = 256;
  Object.keys(MOTIFS).forEach((k, i) => cells.set(k, { x: (i % 6) * pw, y: Math.floor(i / 6) * ph, w: pw, h: ph }));
  const lw = Math.floor(S / 3), ly = 3 * ph;
  cells.set('feature:Hunter x Hunter', { x: 0, y: ly, w: lw, h: S - ly });
  cells.set('founder', { x: lw, y: ly, w: lw, h: S - ly });
  cells.set('living', { x: 2 * lw, y: ly, w: S - 2 * lw, h: S - ly });
  const sy = S, sh = 170;
  cells.set('sign', { x: 0, y: sy, w: S, h: sh });
  const extra = ['chalkboard', 'wallmap', 'seachart', 'poster', 'plaque'];
  const ew = Math.floor(S / extra.length);
  extra.forEach((k, i) => cells.set(k, { x: i * ew, y: sy + sh, w: ew, h: H - sy - sh }));
  let seed = 1;
  for (const [k, b] of cells) {
    const r = rng(1000 + seed++);
    g.save(); g.beginPath(); g.rect(b.x, b.y, b.w, b.h); g.clip(); g.translate(b.x, b.y);
    if (k === 'living') paintLiving(g, b.w, b.h, r);
    else if (k === 'founder') paintTeam(g, b.w, b.h, r);
    else if (EXTRA[k]) EXTRA[k](g, b.w, b.h, r);
    else MOTIFS[k.replace('feature:', '')](g, b.w, b.h, r);
    g.restore();
  }
  const texture = toTexture(c);
  artAtlasCache = {
    texture,
    cell(key: string) {
      const b = cells.get(key) ?? cells.get('living')!;
      const inset = 3;
      return { u0: (b.x + inset) / S, u1: (b.x + b.w - inset) / S, v0: 1 - (b.y + b.h - inset) / H, v1: 1 - (b.y + inset) / H };
    },
  };
  return artAtlasCache;
}

/** Non-motif atlas pieces (1.5.0). All original: lettering in the house serif, simple shapes. */
const EXTRA: Record<string, Painter> = {
  // The Serrano Signal mark in terracotta, then "Serrano Signal" in off-white on charcoal,
  // terracotta rule. Words are about 17:1. Mark geometry: src/brand-mark.ts.
  sign: (g, w, h) => {
    g.fillStyle = '#141416'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d85a38'; g.lineWidth = 3; g.strokeRect(10, 10, w - 20, h - 20);
    let size = Math.round(h * 0.42);
    g.font = `700 ${size}px ${SERIF}`;
    if ('letterSpacing' in g) (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '4px';
    const markH = h * 0.46, markW = (markH * MARK_VIEWBOX.w) / MARK_VIEWBOX.h, gap = h * 0.28;
    let textW = g.measureText(WORDMARK).width;
    const room = w - 60;
    if (markW + gap + textW > room) { size = Math.floor((size * (room - markW - gap)) / textW); g.font = `700 ${size}px ${SERIF}`; textW = g.measureText(WORDMARK).width; }
    const x0 = (w - (markW + gap + textW)) / 2;
    if (typeof Path2D !== 'undefined') {
      const k = markH / MARK_VIEWBOX.h;
      g.save(); g.translate(x0, (h - markH) / 2 + h * 0.02); g.scale(k, k);
      g.strokeStyle = '#d85a38'; g.lineWidth = MARK_STROKE; g.lineCap = 'butt';
      g.lineJoin = 'miter'; g.miterLimit = 10; g.stroke(new Path2D(MARK_RIDGE));
      g.lineJoin = 'round'; g.stroke(new Path2D(MARK_SIGNAL));
      g.restore();
    }
    g.fillStyle = '#f7f6f3'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(WORDMARK, x0 + markW + gap, h * 0.53);
  },
  // generic chalk formulas and a little flask sketch on slate green
  chalkboard: (g, w, h, r) => {
    g.fillStyle = '#2f3d36'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(236,236,226,0.85)'; g.font = `${Math.round(w * 0.085)}px Georgia, serif`; g.textBaseline = 'top';
    const lines = ['CaCO3 + heat', '  -> CaO + CO2', 'E = mc^2', 'pH 7.0', 'v = d / t', 'H2O x 2', 'n = PV / RT'];
    lines.forEach((t, i) => g.fillText(t, w * 0.08, h * 0.06 + i * h * 0.1));
    g.strokeStyle = 'rgba(236,236,226,0.7)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w * 0.62, h * 0.8); g.lineTo(w * 0.62, h * 0.86); g.lineTo(w * 0.54, h * 0.96); g.lineTo(w * 0.86, h * 0.96); g.lineTo(w * 0.78, h * 0.86); g.lineTo(w * 0.78, h * 0.8); g.stroke();
    for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(230,230,220,${0.05 + r() * 0.08})`; g.fillRect(r() * w, r() * h, 6 + r() * 30, 2); }
  },
  // an invented terrain map: parchment, contour rings, a dashed route
  wallmap: (g, w, h, r) => {
    g.fillStyle = '#d9c9a3'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(110,86,52,0.55)'; g.lineWidth = 1.5;
    for (const [cx, cy] of [[0.3, 0.3], [0.7, 0.62], [0.35, 0.78]]) for (let k = 1; k < 5; k++) { g.beginPath(); g.ellipse(w * cx, h * cy, w * 0.05 * k, h * 0.035 * k, r(), 0, Math.PI * 2); g.stroke(); }
    g.strokeStyle = '#6a3b2a'; g.lineWidth = 2.5; g.setLineDash([6, 5]);
    g.beginPath(); g.moveTo(w * 0.1, h * 0.92); g.bezierCurveTo(w * 0.4, h * 0.6, w * 0.2, h * 0.35, w * 0.85, h * 0.12); g.stroke(); g.setLineDash([]);
    g.strokeStyle = '#4a3a28'; g.lineWidth = 4; g.strokeRect(2, 2, w - 4, h - 4);
  },
  // an invented sea chart: blue water, islands, a compass rose of plain lines
  seachart: (g, w, h, r) => {
    g.fillStyle = '#9cc3d5'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,80,110,0.35)'; g.lineWidth = 1;
    for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (h * i) / 6); g.lineTo(w, (h * i) / 6); g.stroke(); g.beginPath(); g.moveTo((w * i) / 6, 0); g.lineTo((w * i) / 6, h); g.stroke(); }
    for (let i = 0; i < 5; i++) { g.fillStyle = '#e4d6b0'; g.beginPath(); g.ellipse(r() * w, r() * h * 0.8 + h * 0.1, 8 + r() * 18, 6 + r() * 10, r() * 3, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = '#21506d'; g.lineWidth = 2;
    const cx = w * 0.75, cy = h * 0.8, R = w * 0.12;
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R * (k % 2 ? 0.6 : 1), cy + Math.sin(a) * R * (k % 2 ? 0.6 : 1)); g.stroke(); }
  },
  // a loud orange poster: a big black circle and saw-tooth stripe, no words
  poster: (g, w, h) => {
    g.fillStyle = '#e8742a'; g.fillRect(0, 0, w, h);
    circle(g, w * 0.5, h * 0.38, w * 0.3, '#1d1a18');
    g.fillStyle = '#1d1a18'; g.beginPath(); g.moveTo(0, h * 0.86);
    for (let i = 0; i <= 6; i++) { g.lineTo((w * (i + 0.5)) / 6, h * 0.76); g.lineTo((w * (i + 1)) / 6, h * 0.86); }
    g.lineTo(w, h); g.lineTo(0, h); g.fill();
  },
  // a brushed-steel plaque with five numbered rules (generic office rules)
  plaque: (g, w, h) => {
    g.fillStyle = '#d7dadf'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3d4a63'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#1f2a3f'; g.textBaseline = 'top'; g.textAlign = 'center';
    g.font = `600 ${Math.round(w * 0.1)}px Georgia, serif`; g.fillText('RULES', w / 2, h * 0.07);
    g.textAlign = 'left'; g.font = `${Math.round(w * 0.075)}px Georgia, serif`;
    ['1. Be on time', '2. Cite sources', '3. Label files', '4. Ask early', '5. Tidy desk'].forEach((t, i) => g.fillText(t, w * 0.1, h * 0.25 + i * h * 0.14));
  },
};


export interface UsageData { percentLeft: number; resetsAt: number; readAt: number }

/** Today's counts by state, as short bot names. */
export interface TodayNames { done: string[]; waiting: string[]; error: string[] }

/** Wall-mounted usage board. Redrawn only when the reading changes. */
export class UsageBoard {
  canvas: HTMLCanvasElement;
  texture: CanvasTexture;
  private key = '';
  /** Called after the board is redrawn, so the render loop can show it. */
  onDraw: () => void = () => undefined;
  /** Layout size. The stored canvas is this times USAGE_SCALE (1 on high and medium). */
  static readonly LAYOUT_W = 1400;
  static readonly LAYOUT_H = 760;
  constructor() {
    const { c } = canvas(Math.round(UsageBoard.LAYOUT_W * USAGE_SCALE), Math.round(UsageBoard.LAYOUT_H * USAGE_SCALE));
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
    g.setTransform(USAGE_SCALE, 0, 0, USAGE_SCALE, 0, 0);
    const W = UsageBoard.LAYOUT_W;
    const H = UsageBoard.LAYOUT_H;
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
    const rows: [string, string[]][] = today ? [['Done', today.done], ['Waiting on you', today.waiting], ['Hit a problem', today.error]] : [];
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
