import * as THREE from 'three';
import type { Zone } from './layout';

export let MAX_ANISO = 1;
export function setMaxAniso(n: number) { MAX_ANISO = n; }

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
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
  const S = 2048;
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
      for (let i = 0; i < 14; i++) {
        g.strokeStyle = `rgba(80,48,24,${0.035 + r() * 0.05})`;
        g.lineWidth = 0.6 + r() * 1.4;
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
      g.fillStyle = 'rgba(70,42,22,0.45)';
      g.fillRect(x, row * plankW, 2, plankW);
      x += len;
    }
    g.fillStyle = 'rgba(70,42,22,0.4)';
    g.fillRect(0, row * plankW, S, 2);
  }
  return toTexture(c, { repeat: [5, 10 / 3] });
}

/** Woven rug with its department name lettered into the pile along the front edge. */
export function rugTexture(zone: Zone): THREE.CanvasTexture {
  const w = zone.rect.x1 - zone.rect.x0;
  const d = zone.rect.z1 - zone.rect.z0;
  const ppu = Math.min(256, Math.floor(4096 / Math.max(w, d)));
  const W = Math.round(w * ppu);
  const H = Math.round(d * ppu);
  const { c, g } = canvas(W, H);
  const r = rng(zone.id.length * 97 + W);
  const rad = 0.22 * ppu;
  g.save();
  g.beginPath();
  g.roundRect(0, 0, W, H, rad);
  g.clip();
  g.fillStyle = zone.rug;
  g.fillRect(0, 0, W, H);
  // pile texture: lots of tiny fibers
  const fibers = Math.floor(W * H * 0.02);
  for (let i = 0; i < fibers; i++) {
    const v = r();
    g.fillStyle = v > 0.5 ? 'rgba(255,248,236,0.07)' : 'rgba(40,24,12,0.07)';
    g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
  // borders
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
  // lettering band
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
      g.font = `600 ${size}px Inter, sans-serif`;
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
    g.globalAlpha = 1;
    // fibers over the letters so they read as woven, not printed
    for (let i = 0; i < fibers * 0.25; i++) {
      g.fillStyle = 'rgba(255,248,236,0.08)';
      g.fillRect(r() * W, bandTop + r() * (H - bandTop), 1 + r() * 2, 1);
    }
  }
  g.restore();
  return toTexture(c);
}

export function plasterTexture(base: string, seed: number, repeat: [number, number]) {
  const S = 1024;
  const { c, g } = canvas(S, S);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  const r = rng(seed);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(90,60,40,0.03)';
    const s = 1 + r() * 4;
    g.fillRect(r() * S, r() * S, s, s);
  }
  return toTexture(c, { repeat });
}

export function fabricTexture(base: string, seed: number) {
  const S = 512;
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
  return toTexture(c, { repeat: [2, 2] });
}

/** Abstract framed art: soft shapes in the palette. */
export function artTexture(seed: number, w = 600, h = 800) {
  const { c, g } = canvas(w, h);
  const r = rng(seed);
  const pal = ['#c27c5f', '#a3ad8f', '#e6d9c2', '#cfa864', '#8e9ba4', '#d4b2a1', '#6f7b5e', '#2e2723'];
  g.fillStyle = '#efe5d3';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 4; i++) {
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

/** Wall-mounted usage board. Redrawn only when the reading changes. */
export class UsageBoard {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  private key = '';
  constructor() {
    const { c } = canvas(1400, 760);
    this.canvas = c;
    this.texture = toTexture(c);
    this.draw(null);
  }
  draw(u: UsageData | null) {
    const key = JSON.stringify(u);
    if (key === this.key) return;
    this.key = key;
    this.texture.needsUpdate = true;
    const g = this.canvas.getContext('2d')!;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.fillStyle = '#2f3a33';
    g.fillRect(0, 0, W, H);
    // chalkboard grain
    const r = rng(3);
    for (let i = 0; i < 6000; i++) {
      g.fillStyle = `rgba(255,255,255,${r() * 0.025})`;
      g.fillRect(r() * W, r() * H, 2, 2);
    }
    g.fillStyle = '#d9cdb6';
    g.font = '600 46px Inter, sans-serif';
    g.textBaseline = 'alphabetic';
    const title = 'WEEKLY USAGE LEFT';
    let x = 90;
    for (const ch of title) { g.fillText(ch, x, 130); x += g.measureText(ch).width + 7; }
    if (!u) {
      g.fillStyle = '#efe6d8';
      g.font = '400 128px Fraunces, Georgia, serif';
      g.fillText('No reading yet', 86, 380);
      g.fillStyle = '#a8a08f';
      g.font = '400 40px Inter, sans-serif';
      g.fillText('Shows up here after the first usage push.', 92, 470);
      return;
    }
    const pct = Math.max(0, Math.min(100, u.percentLeft));
    g.fillStyle = '#efe6d8';
    g.font = '400 230px Fraunces, Georgia, serif';
    const pctText = `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
    g.fillText(pctText, 80, 400);
    // bar
    const bx = 92, by = 460, bw = W - 184, bh = 26;
    g.fillStyle = 'rgba(239,230,216,0.16)';
    g.beginPath(); g.roundRect(bx, by, bw, bh, 13); g.fill();
    g.fillStyle = pct < 15 ? '#c98a6a' : '#b9c4a4';
    g.beginPath(); g.roundRect(bx, by, Math.max(bh, (bw * pct) / 100), bh, 13); g.fill();
    g.fillStyle = '#d9cdb6';
    g.font = '500 44px Inter, sans-serif';
    g.fillText(`Resets ${formatET(u.resetsAt)}`, 92, 590);
    g.fillStyle = '#a8a08f';
    g.font = '400 36px Inter, sans-serif';
    g.fillText(`Read ${formatET(u.readAt)}`, 92, 660);
  }
}
