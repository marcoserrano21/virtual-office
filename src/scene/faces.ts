// 3.6.1 chibi faces: detailed anime faces, drawn procedurally per character
// into one texture atlas and mapped onto a curved patch that hugs the front
// of the head sphere (the way a chibi figure gets a printed face decal).
// One instanced mesh for the whole team: one extra draw call, no per-bot
// geometry, and the detail (gradient iris, highlights, lash line, brows,
// mouth, blush) stays crisp at close-up and cheap on weak GPUs.
//
// Proportions follow chibi reference: eyes low on the face (below head
// center), tall ovals wider than the gap between them, iris filling most of
// the eye, darker at the top and lighter at the bottom, one large highlight
// and one small on the same side in both eyes, thick upper lash line, tiny
// or absent nose, small mouth near the chin, blush below the eyes, ears
// level with the eyes. Every face is an original drawing inspired by the
// character's design language (eye color, expression, hair framing); no
// copyrighted artwork is traced or copied.
import { BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Material, MeshLambertMaterial, SRGBColorSpace, Vector3 } from 'three';
import { CPU_2D } from './textures';

export type EyeShape = 'round' | 'sharp' | 'sleepy' | 'gentle' | 'determined';
export type Mouth = 'smile' | 'smirk' | 'flat' | 'open' | 'grin' | 'cat';
export interface FaceSpec {
  /** skin tone for the head/body (overrides the hash pick) */
  skin: string;
  /** iris gradient: dark top, mid, light bottom */
  iris: [string, string, string];
  eyes: EyeShape;
  /** brow angle: -1 raised/soft, 0 neutral, 1 angled/determined */
  brow: number;
  browThick?: number;
  mouth: Mouth;
  /** 0 none, 1 strong with hatch lines */
  blush: number;
  lash?: number;
  freckles?: boolean;
  /** hair color override when the roster entry has no look (Marco) */
  hair?: string;
}

const F = (skin: string, iris: [string, string, string], eyes: EyeShape, brow: number, mouth: Mouth, blush: number, extra: Partial<FaceSpec> = {}): FaceSpec =>
  ({ skin, iris, eyes, brow, mouth, blush, ...extra });

// Per-character identity: eye color and expression inspired by each real
// character, drawn original. Marco and Iggy get warm, friendly faces.
export const FACES: Record<string, FaceSpec> = {
  marco:    F('#c08a5e', ['#2a1608', '#5a3418', '#a06a34'], 'round', -0.3, 'smile', 0.25, { hair: '#241a16' }),
  iggy:     F('#e8b48c', ['#5a1e04', '#c85a18', '#f2a03d'], 'round', -0.55, 'smile', 0.85),
  lelouch:  F('#f3d9bf', ['#2c1445', '#5b2a86', '#9a6ad0'], 'sharp', 0.4, 'smirk', 0.05),
  senku:    F('#f0d2ae', ['#4a1408', '#9a3418', '#d97a3a'], 'sharp', 0.6, 'grin', 0.1),
  erwin:    F('#eecfae', ['#14283f', '#2f5a86', '#6a9ac4'], 'determined', 0.7, 'flat', 0, { browThick: 1.5 }),
  denji:    F('#e8c39a', ['#3a2408', '#7a5218', '#c49a3a'], 'round', 0.2, 'open', 0.2),
  chrome:   F('#d9a878', ['#241408', '#54341a', '#8a5f34'], 'round', -0.2, 'smile', 0.2),
  frieren:  F('#f6e3d3', ['#1e3a24', '#3f7a4a', '#8ac49a'], 'sleepy', -0.5, 'flat', 0.35, { lash: 0.8 }),
  armin:    F('#f3d9bf', ['#16324f', '#346a9e', '#7ab2dd'], 'round', -0.6, 'smile', 0.4),
  tenya:    F('#eecfae', ['#101c33', '#274a7a', '#5a86b8'], 'determined', 0.8, 'flat', 0, { browThick: 1.4 }),
  ayanokoji:F('#eecfae', ['#2e1c0c', '#6a4a22', '#b08a4a'], 'sleepy', 0, 'flat', 0),
  yuta:     F('#f0d2ae', ['#141a2e', '#2e3a5f', '#5f74a8'], 'gentle', -0.4, 'smile', 0.25),
  killua:   F('#f6e3d3', ['#14304f', '#2f6aa8', '#7ab8e8'], 'sharp', 0.3, 'smirk', 0.1),
  kurapika: F('#f3d9bf', ['#26303f', '#4a6076', '#8aa4ba'], 'gentle', -0.2, 'smile', 0.3),
  nami:     F('#eec39a', ['#3a1e08', '#7a4418', '#c4823a'], 'round', -0.3, 'smirk', 0.45, { lash: 1.3 }),
  yor:      F('#f6e3d3', ['#4a0e14', '#9e2432', '#dd6a76'], 'gentle', -0.85, 'smile', 0.95, { lash: 1.3 }),
  momo:     F('#eecfae', ['#2e1a0c', '#6a3f1e', '#aa743f'], 'round', -0.2, 'grin', 0.4, { lash: 1.2 }),
  nobara:   F('#f0d2ae', ['#3f1e08', '#8a4a1a', '#c4823f'], 'sharp', 0.5, 'smirk', 0.3, { lash: 1.3 }),
  izuku:    F('#f0d2ae', ['#12351e', '#2f7a3f', '#6ac47a'], 'round', -0.7, 'open', 0.5, { freckles: true }),
  mitsuri:  F('#f6e3d3', ['#1e3a24', '#4a9e5f', '#9addaa'], 'round', -0.8, 'open', 0.9, { lash: 1.3 }),
  jinwoo:   F('#e8c39a', ['#1c1033', '#4a2a86', '#9a6ae8'], 'sharp', 0.6, 'flat', 0),
  hange:    F('#eecfae', ['#2e1c0c', '#6a4a22', '#aa843f'], 'round', -0.9, 'open', 0.35),
  fern:     F('#f6e3d3', ['#2c1a45', '#5f3f86', '#9a7ac4'], 'sleepy', -0.3, 'flat', 0.3, { lash: 1.1 }),
  kafka:   F('#d9a878', ['#241408', '#54341a', '#8a5f34'], 'gentle', -0.4, 'smile', 0.2),
  nanami:   F('#eecfae', ['#2e2410', '#6a5626', '#aa9455'], 'sleepy', 0.3, 'flat', 0),
  will:     F('#f0d2ae', ['#1c2c45', '#3f5f8a', '#7a9ec4'], 'gentle', -0.5, 'smile', 0.3),
  gojo:    F('#f6e3d3', ['#1a4a7a', '#3a9ed9', '#aee4ff'], 'round', -0.4, 'smirk', 0.15, { lash: 1.2 }),
  clipbot:  F('#e8c39a', ['#0c3a3f', '#1e8a96', '#6ad9e4'], 'round', -0.6, 'cat', 0.5),
  levi:     F('#f0d2ae', ['#1c2633', '#3f5266', '#7a94aa'], 'sharp', 0.9, 'flat', 0, { browThick: 1.3 }),
};
export const DEFAULT_FACE: FaceSpec = F('#eecfae', ['#2a1608', '#5a3418', '#a06a34'], 'gentle', -0.3, 'smile', 0.3);

const CELL = 256;
const COLS = 8;

/** Darken a hex color toward black by k (0..1) for brows/lashes. */
function shade(hex: string, k: number): string {
  const c = new Color(hex);
  c.multiplyScalar(1 - k);
  return '#' + c.getHexString();
}

function drawEye(g: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, side: 1 | -1, spec: FaceSpec) {
  const droop = spec.eyes === 'sleepy' ? 0.34 : spec.eyes === 'gentle' ? 0.12 : 0;
  const sharp = spec.eyes === 'sharp' || spec.eyes === 'determined';
  const top = cy - h / 2 + h * droop;
  const outerX = cx + side * w / 2, innerX = cx - side * w / 2;
  const outerY = cy - h * (sharp ? 0.16 : 0.02);
  // almond outline
  const almond = () => {
    g.beginPath();
    g.moveTo(innerX, cy + h * 0.08);
    g.quadraticCurveTo(cx - side * w * 0.18, top - h * 0.06, cx + side * w * 0.1, top + h * 0.04);
    g.quadraticCurveTo(outerX - side * w * 0.08, top + h * 0.1, outerX, outerY);
    g.quadraticCurveTo(cx + side * w * 0.22, cy + h * 0.52, cx, cy + h / 2);
    g.quadraticCurveTo(cx - side * w * 0.3, cy + h * 0.5, innerX, cy + h * 0.08);
    g.closePath();
  };
  almond();
  g.fillStyle = '#fffaf2';
  g.fill();
  g.save();
  almond();
  g.clip();
  // iris: tall oval filling most of the eye, gradient dark top to light bottom
  const iw = w * 0.8, ih = h * (0.98 - droop * 0.5);
  const grad = g.createLinearGradient(0, cy - ih / 2, 0, cy + ih / 2);
  grad.addColorStop(0, spec.iris[0]);
  grad.addColorStop(0.45, spec.iris[1]);
  grad.addColorStop(1, spec.iris[2]);
  g.beginPath();
  g.ellipse(cx, cy + h * 0.03, iw / 2, ih / 2, 0, 0, Math.PI * 2);
  g.fillStyle = grad;
  g.fill();
  // iris striations radiating from the pupil
  g.strokeStyle = 'rgba(255,255,255,0.16)';
  g.lineWidth = 1.6;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * iw * 0.16, cy + h * 0.03 + Math.sin(a) * ih * 0.16);
    g.lineTo(cx + Math.cos(a) * iw * 0.46, cy + h * 0.03 + Math.sin(a) * ih * 0.46);
    g.stroke();
  }
  // dark rim around the iris
  g.beginPath();
  g.ellipse(cx, cy + h * 0.03, iw / 2, ih / 2, 0, 0, Math.PI * 2);
  g.strokeStyle = 'rgba(20,10,6,0.55)';
  g.lineWidth = 3;
  g.stroke();
  // pupil
  g.beginPath();
  g.ellipse(cx, cy + h * 0.03, iw * 0.17, ih * 0.24, 0, 0, Math.PI * 2);
  g.fillStyle = '#140b06';
  g.fill();
  // upper-lid shadow inside the eye
  const sh = g.createLinearGradient(0, top, 0, cy);
  sh.addColorStop(0, 'rgba(30,16,10,0.42)');
  sh.addColorStop(1, 'rgba(30,16,10,0)');
  g.fillStyle = sh;
  g.fillRect(cx - w / 2, top - 4, w, h * 0.55);
  // highlights: one large, one small, same side in both eyes
  g.fillStyle = 'rgba(255,255,255,0.96)';
  g.beginPath(); g.arc(cx - w * 0.16, cy - h * 0.2, w * 0.15, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(cx + w * 0.18, cy + h * 0.26, w * 0.075, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(cx + w * 0.05, cy - h * 0.34, w * 0.05, 0, Math.PI * 2); g.fill();
  g.restore();
  // thick upper lash line with an outer wing flick
  const lash = (spec.lash ?? 1) * (sharp ? 1.1 : 1);
  g.strokeStyle = '#241611';
  g.lineCap = 'round';
  g.lineWidth = 9.5 * lash;
  g.beginPath();
  g.moveTo(innerX, cy + h * 0.08);
  g.quadraticCurveTo(cx - side * w * 0.18, top - h * 0.06, cx + side * w * 0.1, top + h * 0.04);
  g.quadraticCurveTo(outerX - side * w * 0.08, top + h * 0.1, outerX + side * w * 0.1, outerY - h * 0.1);
  g.stroke();
  // thin lower lash
  g.strokeStyle = 'rgba(36,22,17,0.5)';
  g.lineWidth = 3.2 * lash;
  g.beginPath();
  g.moveTo(cx - side * w * 0.34, cy + h * 0.44);
  g.quadraticCurveTo(cx, cy + h * 0.56, cx + side * w * 0.38, cy + h * 0.4);
  g.stroke();
  // double-eyelid crease
  g.strokeStyle = 'rgba(120,70,45,0.4)';
  g.lineWidth = 2.6;
  g.beginPath();
  g.moveTo(cx - side * w * 0.36, top - h * 0.13);
  g.quadraticCurveTo(cx, top - h * 0.24, cx + side * w * 0.38, top - h * 0.1);
  g.stroke();
}

function drawBrow(g: CanvasRenderingContext2D, cx: number, cy: number, w: number, side: 1 | -1, spec: FaceSpec, hair: string) {
  const thick = 7 * (spec.browThick ?? 1);
  const innerY = cy + spec.brow * 9;
  const outerY = cy - spec.brow * 5 - 3;
  g.fillStyle = shade(hair, 0.25);
  g.beginPath();
  g.moveTo(cx - side * w * 0.52, innerY);
  g.quadraticCurveTo(cx, cy - 13, cx + side * w * 0.54, outerY);
  g.quadraticCurveTo(cx, cy - 13 + thick, cx - side * w * 0.52, innerY + thick * 0.8);
  g.closePath();
  g.fill();
}

function drawMouth(g: CanvasRenderingContext2D, cx: number, cy: number, spec: FaceSpec) {
  g.strokeStyle = '#8a4a3a';
  g.lineCap = 'round';
  if (spec.mouth === 'open' || spec.mouth === 'grin') {
    const w = spec.mouth === 'grin' ? 42 : 34, h = spec.mouth === 'grin' ? 28 : 36;
    g.beginPath();
    g.moveTo(cx - w / 2, cy - h * 0.3);
    g.quadraticCurveTo(cx, cy + h * 0.75, cx + w / 2, cy - h * 0.3);
    g.quadraticCurveTo(cx, cy - h * 0.05, cx - w / 2, cy - h * 0.3);
    g.closePath();
    g.fillStyle = '#7a2e2a';
    g.fill();
    g.beginPath();
    g.ellipse(cx, cy + h * 0.32, w * 0.3, h * 0.2, 0, 0, Math.PI * 2);
    g.fillStyle = '#e88a92';
    g.fill();
    if (spec.mouth === 'grin') {
      g.fillStyle = '#fffaf2';
      g.fillRect(cx - w / 2 + 3, cy - h * 0.3, w - 6, 6);
    }
    return;
  }
  g.lineWidth = 6.5;
  g.beginPath();
  if (spec.mouth === 'flat') { g.moveTo(cx - 15, cy); g.lineTo(cx + 15, cy); }
  else if (spec.mouth === 'smirk') { g.moveTo(cx - 18, cy + 3); g.quadraticCurveTo(cx + 5, cy + 13, cx + 22, cy - 6); }
  else if (spec.mouth === 'cat') {
    g.moveTo(cx - 22, cy - 4); g.quadraticCurveTo(cx - 11, cy + 10, cx, cy - 3);
    g.quadraticCurveTo(cx + 11, cy + 10, cx + 22, cy - 4);
  } else { g.moveTo(cx - 19, cy - 4); g.quadraticCurveTo(cx, cy + 14, cx + 19, cy - 4); }
  g.stroke();
}

/** Draw one face into its atlas cell. Coordinates: eyes low and wide-set. */
function drawFace(g: CanvasRenderingContext2D, ox: number, oy: number, spec: FaceSpec, hair: string) {
  g.save();
  g.translate(ox, oy);
  const eyeY = 140, eyeDX = 43;
  const w = spec.eyes === 'sharp' || spec.eyes === 'determined' ? 60 : 54;
  const h = spec.eyes === 'round' ? 96 : spec.eyes === 'sleepy' ? 78 : 88;
  // blush below the eyes, soft oval plus hatch lines when strong
  if (spec.blush > 0.02) {
    for (const s of [-1, 1] as const) {
      const bx = 128 + s * 74, by = 186;
      const rg = g.createRadialGradient(bx, by, 2, bx, by, 30);
      rg.addColorStop(0, `rgba(244,110,115,${0.88 * spec.blush})`);
      rg.addColorStop(1, 'rgba(244,130,130,0)');
      g.fillStyle = rg;
      g.beginPath(); g.ellipse(bx, by, 32, 17, 0, 0, Math.PI * 2); g.fill();
      if (spec.blush > 0.55) {
        g.strokeStyle = `rgba(230,105,110,${0.55 * spec.blush})`;
        g.lineWidth = 3.4; g.lineCap = 'round';
        for (let i = -1; i <= 1; i++) {
          g.beginPath();
          g.moveTo(bx + i * 13 - 7, by - 6);
          g.lineTo(bx + i * 13 + 7, by + 7);
          g.stroke();
        }
      }
    }
  }
  if (spec.freckles) {
    g.fillStyle = 'rgba(150,90,50,0.55)';
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      g.beginPath(); g.arc(128 + s * (26 + i * 11), 178 + (i % 2) * 7, 2.6, 0, Math.PI * 2); g.fill();
    }
  }
  drawEye(g, 128 - eyeDX, eyeY, w, h, -1, spec);
  drawEye(g, 128 + eyeDX, eyeY, w, h, 1, spec);
  drawBrow(g, 128 - eyeDX, 76, w, -1, spec, hair);
  drawBrow(g, 128 + eyeDX, 76, w, 1, spec, hair);
  // tiny nose shadow
  g.strokeStyle = 'rgba(150,90,55,0.5)';
  g.lineWidth = 3.4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(131, 182); g.quadraticCurveTo(127, 190, 132, 193); g.stroke();
  drawMouth(g, 128, 214, spec);
  g.restore();
}

export interface FaceAtlas { texture: CanvasTexture; cellOf: Map<string, number>; rows: number }

/** One atlas for the given roster keys, in roster order. */
export function buildFaceAtlas(members: { key: string; hair: string }[]): FaceAtlas {
  const rows = Math.ceil(members.length / COLS);
  const c = document.createElement('canvas');
  c.width = COLS * CELL;
  c.height = rows * CELL;
  const g = c.getContext('2d', CPU_2D)!;
  const cellOf = new Map<string, number>();
  members.forEach((m, i) => {
    cellOf.set(m.key, i);
    drawFace(g, (i % COLS) * CELL, Math.floor(i / COLS) * CELL, FACES[m.key] ?? DEFAULT_FACE, m.hair);
  });
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, cellOf, rows };
}

/**
 * Curved face patch in head-joint local space (pre-scale, matching HEAD in
 * bodies.ts): an ellipsoid segment hugging the skin sphere, azimuth +-56
 * degrees, elevation -44..+38 degrees around the head center.
 */
export function facePatchGeometry(): BufferGeometry {
  const RX = 0.162, RY = 0.168, RZ = 0.157, CY = 0.15, K = 1.018;
  const AZ = 0.98, E0 = -0.77, E1 = 0.66, NU = 24, NV = 16;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= NV; j++) {
    const e = E0 + (E1 - E0) * (j / NV);
    for (let i = 0; i <= NU; i++) {
      const a = -AZ + 2 * AZ * (i / NU);
      const x = RX * K * Math.sin(a) * Math.cos(e);
      const y = CY + RY * K * Math.sin(e);
      const z = RZ * K * Math.cos(a) * Math.cos(e);
      pos.push(x, y, z);
      const n = new Vector3(x / RX, (y - CY) / RY, z / RZ).normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(i / NU, j / NV);
    }
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = j * (NU + 1) + i, b = a + 1, c2 = a + NU + 1, d = c2 + 1;
    idx.push(a, b, c2, b, d, c2); // outward winding, front faces the camera
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.scale(1.26, 1.22, 1.26);
  return geo;
}

/** Lambert material reading one atlas cell per instance, fading like the body. */
export function faceMaterial(atlas: FaceAtlas): Material {
  const m = new MeshLambertMaterial({ map: atlas.texture, alphaTest: 0.06, transparent: false });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aCell;\nattribute float aFade;\nvarying float vFade;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = (vMapUv + aCell) / vec2(${COLS}.0, ${atlas.rows}.0);\n vFade = aFade;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n float flum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\n diffuseColor.rgb = mix(vec3(flum * 0.45 + 0.45), diffuseColor.rgb, vFade);`);
  };
  m.customProgramCacheKey = () => 'chibi-face';
  return m;
}
export const FACE_COLS = COLS;
