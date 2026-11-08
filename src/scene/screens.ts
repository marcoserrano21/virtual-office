// Decorative research screens. Purely ambient: no numbers, no axis labels,
// nothing that could be mistaken for a real metric.
import * as THREE from 'three';
import { toTexture, rng, CPU_2D, SCREEN_SCALE, TV_SCALE } from './textures';

const BG = '#23211e';
const GRID = 'rgba(239,230,216,0.06)';
const SAGE = '#a9b597';
const TERRA = '#d08b6c';
const CREAM = '#e7dcc8';

// Rough outline of the lower 48, lon/lat.
const US: [number, number][] = [
  [-124.7, 48.4], [-122.8, 49.0], [-95.2, 49.0], [-94.8, 49.4], [-89.5, 48.0], [-84.5, 46.5], [-82.5, 45.3],
  [-82.4, 43.0], [-79.0, 43.3], [-76.8, 43.6], [-75.0, 45.0], [-71.5, 45.0], [-70.0, 46.7], [-67.8, 47.1],
  [-67.0, 44.8], [-70.2, 43.6], [-70.7, 42.2], [-70.0, 41.7], [-71.9, 41.3], [-74.0, 40.6], [-74.1, 39.6],
  [-75.5, 38.5], [-75.9, 37.0], [-75.6, 35.4], [-76.7, 34.7], [-78.5, 33.8], [-79.9, 32.6], [-81.2, 31.5],
  [-81.4, 30.0], [-80.0, 26.8], [-80.4, 25.2], [-81.2, 25.4], [-82.6, 27.5], [-82.8, 29.3], [-84.0, 30.0],
  [-85.4, 29.7], [-87.6, 30.3], [-89.6, 30.2], [-89.4, 29.0], [-90.6, 29.2], [-93.8, 29.7], [-95.0, 29.1],
  [-97.2, 27.6], [-97.4, 25.9], [-99.2, 26.6], [-100.4, 28.5], [-101.7, 29.8], [-103.2, 29.0], [-104.5, 29.7],
  [-106.5, 31.8], [-108.2, 31.8], [-111.1, 31.3], [-114.8, 32.5], [-117.1, 32.5], [-118.5, 34.0], [-120.6, 34.6],
  [-121.9, 36.6], [-122.5, 37.8], [-123.8, 39.8], [-124.2, 41.9], [-124.1, 43.7], [-124.0, 46.3],
];
const DOTS: [number, number][] = [
  [-122.4, 37.8], [-118.2, 34.1], [-122.3, 47.6], [-104.9, 39.7], [-97.7, 30.3], [-95.4, 29.8], [-87.6, 41.9],
  [-84.4, 33.7], [-80.2, 25.8], [-77.0, 38.9], [-74.0, 40.7], [-71.1, 42.4], [-93.3, 45.0], [-112.1, 33.4], [-90.2, 38.6],
];

const LINES = [
  'reading the brief',
  'pulling sources together',
  'skimming the thread',
  'sorting signal from noise',
  'drafting a short summary',
  'checking it twice',
  'tightening the wording',
  'handing it off',
];

/**
 * All three research screens share one canvas (an atlas), so they cost one texture
 * upload and one draw call. Each panel is laid out at 640 x 400. The tier picks how
 * much of that layout is actually stored (half on a weak device, full on a sharp one).
 */
export class ResearchWall {
  readonly pw: number;
  readonly ph: number;
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  panels: Screen[] = [new ChartScreen(), new MapScreen(), new TerminalScreen()];
  constructor() {
    const scale = Math.min(1, Math.max(0.5, SCREEN_SCALE));
    this.pw = Math.round(640 * scale);
    this.ph = Math.round(400 * scale);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.pw * 3;
    this.canvas.height = this.ph;
    this.g = this.canvas.getContext('2d', CPU_2D)!;
    this.texture = toTexture(this.canvas);
    // Redrawn a few times a second: skip mipmaps so each upload stays cheap.
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
  }
  frame(t: number) {
    const g = this.g;
    const s = this.pw / 640;
    for (let i = 0; i < 3; i++) {
      g.setTransform(s, 0, 0, s, i * this.pw, 0);
      g.fillStyle = BG;
      g.fillRect(0, 0, 640, 400);
      this.panels[i].g = g;
      this.panels[i].draw(t, 640, 400);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.texture.needsUpdate = true;
  }
}

abstract class Screen {
  g!: CanvasRenderingContext2D;
  abstract draw(t: number, W: number, H: number): void;
}

export class ChartScreen extends Screen {
  draw(t: number, W: number, H: number) {
    const g = this.g;
    g.strokeStyle = GRID;
    g.lineWidth = 2;
    for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(0, (H * i) / 6); g.lineTo(W, (H * i) / 6); g.stroke(); }
    for (let i = 1; i < 9; i++) { g.beginPath(); g.moveTo((W * i) / 9, 0); g.lineTo((W * i) / 9, H); g.stroke(); }
    const series = [
      { c: SAGE, a: 0.9, f: 1.0, p: 0 },
      { c: TERRA, a: 0.75, f: 1.7, p: 2 },
    ];
    for (const s of series) {
      g.strokeStyle = s.c;
      g.globalAlpha = s.a;
      g.lineWidth = 5;
      g.lineJoin = 'round';
      g.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const u = x / W * 6 + t * 0.6 * s.f + s.p;
        const y = H * 0.55 - Math.sin(u) * H * 0.12 - Math.sin(u * 2.3 + 1) * H * 0.07 - Math.sin(u * 0.4) * H * 0.1;
        x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }
}

export class MapScreen extends Screen {
  draw(t: number, W: number, H: number) {
    const g = this.g;
    const px = (lon: number) => ((lon + 126) / 60) * W * 0.9 + W * 0.05;
    const py = (lat: number) => ((50.5 - lat) / 27) * H * 0.85 + H * 0.08;
    g.strokeStyle = CREAM;
    g.globalAlpha = 0.55;
    g.lineWidth = 3;
    g.beginPath();
    US.forEach(([lo, la], i) => (i ? g.lineTo(px(lo), py(la)) : g.moveTo(px(lo), py(la))));
    g.closePath();
    g.stroke();
    g.globalAlpha = 0.06;
    g.fillStyle = CREAM;
    g.fill();
    DOTS.forEach(([lo, la], i) => {
      const ph = (t * 0.7 + i * 0.37) % 1;
      g.globalAlpha = 0.5 * (1 - ph);
      g.strokeStyle = TERRA;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(px(lo), py(la), 5 + ph * 22, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 0.95;
      g.fillStyle = TERRA;
      g.beginPath();
      g.arc(px(lo), py(la), 5, 0, Math.PI * 2);
      g.fill();
    });
    g.globalAlpha = 1;
  }
}

export class TerminalScreen extends Screen {
  private r = rng(11);
  draw(t: number, W: number, H: number) {
    const g = this.g;
    const cps = 14; // characters per second
    const lineSecs = LINES.map((l) => l.length / cps + 0.9);
    const cycle = lineSecs.reduce((a, b) => a + b, 0);
    let tt = t % cycle;
    let idx = 0;
    while (tt > lineSecs[idx]) { tt -= lineSecs[idx]; idx++; }
    g.font = '600 30px ui-monospace, Menlo, monospace';
    g.textBaseline = 'top';
    const shown = 7;
    const start = Math.max(0, idx - shown + 1);
    for (let i = start; i <= idx; i++) {
      const y = 28 + (i - start) * 48;
      const full = LINES[i];
      const text = i < idx ? full : full.slice(0, Math.floor(tt * cps));
      g.fillStyle = TERRA;
      g.fillText('>', 28, y);
      g.fillStyle = i < idx ? 'rgba(231,220,200,0.55)' : CREAM;
      g.fillText(text, 62, y);
      if (i === idx && Math.floor(t * 2) % 2 === 0) {
        const w = g.measureText(text).width;
        g.fillStyle = SAGE;
        g.fillRect(66 + w, y + 2, 16, 30);
      }
    }
    void this.r;
  }
}

/**
 * The three little TVs in the lounge and cafe share one small canvas. Each TV
 * gets a third of it. Redrawn about once a second from the slow ambient tick, never
 * per frame, and the pictures are just calm moving shapes (no fake numbers or news).
 */
export class TvFeed {
  /** Layout size. The canvas is this times TV_SCALE, so the picture stays the same and the pixels get finer. */
  static readonly LAYOUT_W = 128;
  static readonly LAYOUT_H = 72;
  static readonly COUNT = 3;
  readonly pw: number;
  readonly ph: number;
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  constructor() {
    const scale = Math.min(2, Math.max(1, TV_SCALE));
    this.pw = Math.round(TvFeed.LAYOUT_W * scale);
    this.ph = Math.round(TvFeed.LAYOUT_H * scale);
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.pw * TvFeed.COUNT;
    this.canvas.height = this.ph;
    this.g = this.canvas.getContext('2d', CPU_2D)!;
    this.texture = toTexture(this.canvas);
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
  }
  frame(t: number) {
    const g = this.g;
    const W = TvFeed.LAYOUT_W, H = TvFeed.LAYOUT_H, s = this.pw / W;
    for (let i = 0; i < TvFeed.COUNT; i++) {
      g.setTransform(s, 0, 0, s, i * this.pw, 0);
      g.save();
      g.beginPath(); g.rect(0, 0, W, H); g.clip();
      if (i === 0) this.court(g, t, W, H);
      else if (i === 1) this.sunset(g, t, W, H);
      else this.aquarium(g, t, W, H);
      g.restore();
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.texture.needsUpdate = true;
  }
  /** a basketball court seen from above, a ball drifting between two players */
  private court(g: CanvasRenderingContext2D, t: number, W: number, H: number) {
    g.fillStyle = '#b98a5a'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(245,236,220,0.8)'; g.lineWidth = 1.5;
    g.strokeRect(6, 6, W - 12, H - 12);
    g.beginPath(); g.moveTo(W / 2, 6); g.lineTo(W / 2, H - 6); g.stroke();
    g.beginPath(); g.arc(W / 2, H / 2, 10, 0, Math.PI * 2); g.stroke();
    const u = (Math.sin(t * 0.9) + 1) / 2;
    const ax = 22, bx = W - 22;
    const ay = H / 2 + Math.sin(t * 0.7) * 14, by = H / 2 + Math.cos(t * 0.6) * 14;
    g.fillStyle = '#55708f'; g.beginPath(); g.arc(ax, ay, 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#b0523c'; g.beginPath(); g.arc(bx, by, 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e07a2e';
    g.beginPath(); g.arc(ax + (bx - ax) * u, ay + (by - ay) * u - Math.sin(u * Math.PI) * 10, 2.6, 0, Math.PI * 2); g.fill();
  }
  /** slow sunset over water */
  private sunset(g: CanvasRenderingContext2D, t: number, W: number, H: number) {
    const sky = g.createLinearGradient(0, 0, 0, H * 0.62);
    sky.addColorStop(0, '#3d4a63'); sky.addColorStop(1, '#d99a6c');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const sy = H * 0.45 + Math.sin(t * 0.05) * 6;
    g.fillStyle = '#f2c27b'; g.beginPath(); g.arc(W * 0.62, sy, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2f4256'; g.fillRect(0, H * 0.62, W, H);
    g.strokeStyle = 'rgba(242,194,123,0.55)'; g.lineWidth = 1.2;
    for (let k = 0; k < 5; k++) {
      const y = H * 0.68 + k * 5;
      const off = Math.sin(t * 0.8 + k) * 6;
      g.beginPath(); g.moveTo(W * 0.62 - 14 + off, y); g.lineTo(W * 0.62 + 14 + off, y); g.stroke();
    }
  }
  /** a few fish drifting across a tank */
  private aquarium(g: CanvasRenderingContext2D, t: number, W: number, H: number) {
    g.fillStyle = '#2f5d63'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c9b98f'; g.fillRect(0, H - 8, W, 8);
    const fish = [['#e7a15b', 0.11, 18], ['#d6b04a', 0.07, 34], ['#e7dcc8', 0.15, 48]] as const;
    fish.forEach(([c, sp, y], k) => {
      const x = ((t * sp * W + k * 47) % (W + 30)) - 15;
      const yy = y + Math.sin(t * 0.9 + k) * 3;
      g.fillStyle = c;
      g.beginPath(); g.ellipse(x, yy, 6, 3, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(x - 5, yy); g.lineTo(x - 10, yy - 3); g.lineTo(x - 10, yy + 3); g.fill();
    });
    g.fillStyle = 'rgba(231,220,200,0.5)';
    for (let k = 0; k < 4; k++) { const by = H - 10 - ((t * 9 + k * 17) % (H - 12)); g.beginPath(); g.arc(100 + k * 3, by, 1.4, 0, Math.PI * 2); g.fill(); }
  }
}
