// Decorative research screens. Purely ambient: no numbers, no axis labels,
// nothing that could be mistaken for a real metric.
import * as THREE from 'three';
import { toTexture, rng } from './textures';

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
 * All three research screens share one small canvas (an atlas), so they cost one texture
 * upload and one draw call. Each panel is laid out at 640 x 400 and stored at half size.
 */
export class ResearchWall {
  static readonly PW = 320;
  static readonly PH = 200;
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  panels: Screen[] = [new ChartScreen(), new MapScreen(), new TerminalScreen()];
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = ResearchWall.PW * 3;
    this.canvas.height = ResearchWall.PH;
    this.g = this.canvas.getContext('2d')!;
    this.texture = toTexture(this.canvas);
    // Redrawn a few times a second: skip mipmaps so each upload stays cheap.
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
  }
  frame(t: number) {
    const g = this.g;
    const s = ResearchWall.PW / 640;
    for (let i = 0; i < 3; i++) {
      g.setTransform(s, 0, 0, s, i * ResearchWall.PW, 0);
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
