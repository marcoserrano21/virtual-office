// Draws every bot's rounded blob body with five instanced meshes (torso, head, thighs, shins, arms) plus one instanced
// face-decal mesh (faces.ts) and one instanced hair mesh (hair.ts), so the
// whole team costs seven draw calls no matter how many bots there are.
// Each part's vertices carry a "slot" saying which of the bot's colors it uses
// (fixed, skin, shirt, pants, hair, hair tips). The bot's colors ride along per instance.
// Optional hair pieces carry a feature bit; a bot's style mask switches them on, and the
// ones that are off collapse to a point, so every hairstyle shares the same draw call.
// A per-bot build value narrows the torso (he 1, they 0.93, she 0.87).
import * as THREE from 'three';
import { CPU_2D } from './textures';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Avatar } from './bot';
import { hairParams } from './hair';
import { buildFaceAtlas, facePatchGeometry, faceMaterial, FACE_COLS } from './faces';
import { LEG } from './bot';
import { layerMask, PROP_CODE } from './outfits';

const FIXED = 0, SKIN = 1, SHIRT = 2, PANTS = 3, HAIR = 4, HAIR2 = 5, ACCENT = 6, SHOE = 7;
type Part = [w: number, h: number, d: number, x: number, y: number, z: number, slot: number, fixed?: string, feat?: number, rz?: number];

function partGeometry(parts: Part[]): THREE.BufferGeometry {
  const geos = parts.map(([w, h, d, x, y, z, slot, fixed, feat = 0, rz = 0]) => {
    // indexed: 24 vertices a box instead of 36, same look (faces keep their own corners)
    const g = new THREE.BoxGeometry(w, h, d);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const c = new THREE.Color(fixed ?? '#ffffff');
    const col = new Float32Array(n * 3);
    // slot and feature bit share one attribute (WebGL caps a program at 16)
    const sl = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; sl[i * 2] = slot; sl[i * 2 + 1] = feat; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('slot', new THREE.Float32BufferAttribute(sl, 2));
    return g;
  });
  const out = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  return out;
}

// 3.6.0 cozy diorama pilot: original blob-capsule characters inspired by the
// reference video's DNA (rounded body, stub limbs), never a copy of its
// mascot. Rounded forms ride the same instanced meshes, so draw calls stay
// flat. Segment counts stay low for weak GPUs; identity comes from each
// bot's colors, hair clumps, and drawn face (3.6.1, faces.ts).
type Shape = [geo: THREE.BufferGeometry, x: number, y: number, z: number, slot: number, fixed?: string, feat?: number, rz?: number, sx?: number, sy?: number, sz?: number, rx?: number];
function shapeGeometry(shapes: Shape[]): THREE.BufferGeometry {
  const geos = shapes.map(([g, x, y, z, slot, fixed, feat = 0, rz = 0, sx = 1, sy = 1, sz = 1, rx = 0]) => {
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const c = new THREE.Color(fixed ?? '#ffffff');
    const col = new Float32Array(n * 3);
    const sl = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; sl[i * 2] = slot; sl[i * 2 + 1] = feat; }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('slot', new THREE.Float32BufferAttribute(sl, 2));
    return g;
  });
  const out = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  return out;
}
const blob = (r: number) => new THREE.SphereGeometry(r, 18, 14);
const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 12);

// Chibi proportions (researched, original designs): about 2.5 head-units tall,
// head near 40% of height, short wide torso, stub limbs, eyes low on the face (faces.ts).
// Hair shape, outfit colors, and silhouette carry each bot's identity; no
// copyrighted character design is copied.
const TORSO = shapeGeometry([
  [capsule(0.21, 0.1), 0, 0.2, 0, SHIRT, undefined, 0, 0, 1, 1, 0.8],
  [blob(0.2), 0, 0.045, 0, PANTS, undefined, 0, 0, 1.02, 0.42, 0.82],
  [blob(0.13), 0, 0.375, 0, ACCENT, undefined, 0, 0, 1.15, 0.32, 0.95],
  [blob(0.09), 0, 0.41, 0, SKIN, undefined, 0, 0, 1, 0.45, 0.9],
]);
const cone = (r: number, h: number) => new THREE.ConeGeometry(r, h, 10);
// 3.6.1: skin head with ears; the detailed drawn face (faces.ts) rides a
// curved patch on the sphere. Hair is its own instanced mesh below.
const HEAD = shapeGeometry([
  [blob(0.165), 0, 0.15, 0, SKIN, undefined, 0, 0, 0.98, 1.02, 0.95],
  [blob(0.038), -0.158, 0.125, 0, SKIN, undefined, 0, 0, 0.5, 1, 0.72],
  [blob(0.038), 0.158, 0.125, 0, SKIN, undefined, 0, 0, 0.5, 1, 0.72],
]);
HEAD.scale(1.26, 1.22, 1.26);

// 3.6.2 unique hair: one shared clump topology, reshaped per character in
// the vertex shader from hair.ts specs, so no two silhouettes match and the
// whole team still costs one hair draw call. Each piece carries a role in
// slot.y: 0/1 cap, 2-8 fringe clumps, 10-13 side locks, 14/15 back fall,
// 20-28 spikes, 30-38 spike tips, 40-43 twin/braid tails, 44/45/49 pony,
// 46/47 braids, 50-55 accessories (ornaments, band, glasses, butterfly,
// headband, clip). Pieces a spec does not use collapse to a point.
const fringe: Shape[] = Array.from({ length: 7 }, (_, i) =>
  [cone(0.041, 0.13), -0.126 + i * 0.042, 0.255, 0.125, HAIR, undefined, 2 + i, Math.PI, 1.12, 1, 0.5]);
const spikes: Shape[] = Array.from({ length: 9 }, (_, i) => {
  const x = -0.14 + i * 0.035;
  return [cone(0.05, 0.22), x, 0.36, -0.01, HAIR, undefined, 20 + i, -x * 3.2, 1, 1, 0.8] as Shape;
});
const spikeTips: Shape[] = Array.from({ length: 9 }, (_, i) => {
  const x = -0.14 + i * 0.035;
  return [cone(0.028, 0.11), x * 1.3, 0.47, -0.01, HAIR2, undefined, 30 + i, -x * 3.2, 1, 1, 0.8] as Shape;
});
const braid = (side: 1 | -1, role: number): Shape[] =>
  [0, 1, 2, 3].map((i) => [blob(0.042), side * (i % 2 ? 0.215 : 0.19), 0.08 - i * 0.11, -0.1,
    i === 3 ? HAIR2 : HAIR, undefined, role, 0, 0.9, 1.15, 0.9] as Shape);
const HAIR_GEO = shapeGeometry([
  // cap: crown volume plus back, forehead skin left showing
  [blob(0.17), 0, 0.248, -0.05, HAIR, undefined, 0, 0, 1.02, 0.74, 0.98],
  [blob(0.13), 0.03, 0.3, -0.02, HAIR, undefined, 0, 0, 1.1, 0.55, 0.9],
  [blob(0.15), 0, 0.1, -0.085, HAIR, undefined, 1, 0, 1.02, 1.05, 0.62],
  ...fringe,
  // blunt fringe band: straight hime edge, only for blunt specs (role 9)
  [capsule(0.045, 0.2), 0, 0.262, 0.122, HAIR, undefined, 9, Math.PI / 2, 1, 1, 0.55],
  // side locks framing the face, pointed tips
  [capsule(0.034, 0.09), -0.157, 0.105, 0.008, HAIR, undefined, 10, 0, 0.62, 1, 1.25],
  [capsule(0.034, 0.09), 0.157, 0.105, 0.008, HAIR, undefined, 11, 0, 0.62, 1, 1.25],
  [cone(0.028, 0.09), -0.154, -0.035, 0.03, HAIR, undefined, 12, Math.PI, 0.6, 1, 1.1],
  [cone(0.028, 0.09), 0.154, -0.035, 0.03, HAIR, undefined, 13, Math.PI, 0.6, 1, 1.1],
  // back fall, tips in the second hair color
  [capsule(0.145, 0.17), 0, -0.02, -0.125, HAIR, undefined, 14, 0, 1.08, 1, 0.4],
  [cone(0.13, 0.17), 0, -0.235, -0.125, HAIR2, undefined, 15, Math.PI, 1.1, 1, 0.36],
  ...spikes, ...spikeTips,
  // twin tails, tapered and angled out
  [capsule(0.037, 0.16), -0.205, 0.02, -0.115, HAIR, undefined, 40, 0.16, 0.85, 1, 0.85],
  [capsule(0.037, 0.16), 0.205, 0.02, -0.115, HAIR, undefined, 41, -0.16, 0.85, 1, 0.85],
  [cone(0.031, 0.1), -0.23, -0.155, -0.115, HAIR2, undefined, 42, Math.PI - 0.16, 0.85, 1, 0.85],
  [cone(0.031, 0.1), 0.23, -0.155, -0.115, HAIR2, undefined, 43, Math.PI + 0.16, 0.85, 1, 0.85],
  // pony: bun plus tapered tail
  [blob(0.062), 0, 0.27, -0.15, HAIR, undefined, 44],
  [capsule(0.046, 0.14), 0, 0.08, -0.185, HAIR, undefined, 45, 0, 0.8, 1, 0.7],
  ...braid(-1, 46), ...braid(1, 47),
  [cone(0.035, 0.09), 0, -0.08, -0.185, HAIR2, undefined, 49, Math.PI, 0.8, 1, 0.7],
  // gold hair ornaments: side spikes, rings, center gem (Yor)
  [cone(0.026, 0.13), -0.175, 0.27, 0.02, FIXED, '#e3b83c', 50, 0.7, 1, 1, 0.7],
  [cone(0.026, 0.13), 0.175, 0.27, 0.02, FIXED, '#e3b83c', 50, -0.7, 1, 1, 0.7],
  [new THREE.TorusGeometry(0.032, 0.009, 8, 18), -0.168, 0.205, 0.045, FIXED, '#e3b83c', 50],
  [new THREE.TorusGeometry(0.032, 0.009, 8, 18), 0.168, 0.205, 0.045, FIXED, '#e3b83c', 50],
  [blob(0.02), 0, 0.315, 0.115, FIXED, '#e3b83c', 50, 0, 1, 1.35, 0.6],
  // blindfold band (Gojo)
  [new THREE.CylinderGeometry(0.172, 0.172, 0.085, 20, 1, true), 0, 0.14, 0, FIXED, '#24232a', 51, 0, 1, 1, 0.95],
  // glasses: rings aligned to the drawn eyes, bridge, temples
  [new THREE.TorusGeometry(0.04, 0.0055, 8, 20), -0.047, 0.132, 0.152, FIXED, '#2a2421', 52],
  [new THREE.TorusGeometry(0.04, 0.0055, 8, 20), 0.047, 0.132, 0.152, FIXED, '#2a2421', 52],
  [new THREE.BoxGeometry(0.03, 0.008, 0.008), 0, 0.142, 0.155, FIXED, '#2a2421', 52],
  [new THREE.BoxGeometry(0.008, 0.008, 0.13), -0.09, 0.145, 0.09, FIXED, '#2a2421', 52],
  [new THREE.BoxGeometry(0.008, 0.008, 0.13), 0.09, 0.145, 0.09, FIXED, '#2a2421', 52],
  // butterfly at the back of the half-up (Fern)
  [blob(0.045), -0.055, 0.3, -0.16, FIXED, '#b8c4d8', 53, 0.5, 1.3, 0.8, 0.35],
  [blob(0.045), 0.055, 0.3, -0.16, FIXED, '#b8c4d8', 53, -0.5, 1.3, 0.8, 0.35],
  [capsule(0.012, 0.05), 0, 0.3, -0.165, FIXED, '#5a4a72', 53],
  // rope headband (Chrome)
  [new THREE.TorusGeometry(0.175, 0.02, 8, 24), 0, 0.245, -0.01, FIXED, '#8a6a4a', 54, 0, 1, 1, 0.95, 1.35],
  // star clip (Clip Bot)
  [cone(0.032, 0.07), 0.13, 0.27, 0.1, FIXED, '#f2c94c', 55, -0.6, 1, 1, 0.45],
  [blob(0.02), 0.145, 0.235, 0.105, FIXED, '#f2c94c', 55, 0, 1, 1, 0.5],
  // twin buns (Momo) role 56
  [blob(0.075), -0.15, 0.32, -0.03, HAIR, undefined, 56, 0, 1, 0.92, 1],
  [blob(0.075), 0.15, 0.32, -0.03, HAIR, undefined, 56, 0, 1, 0.92, 1],
  // green round goggles (Nanami) role 57
  [new THREE.TorusGeometry(0.042, 0.011, 8, 20), -0.047, 0.132, 0.155, FIXED, '#3f7a4a', 57],
  [new THREE.TorusGeometry(0.042, 0.011, 8, 20), 0.047, 0.132, 0.155, FIXED, '#3f7a4a', 57],
  [blob(0.038), -0.047, 0.132, 0.15, FIXED, '#7ac49a', 57, 0, 1, 1, 0.25],
  [blob(0.038), 0.047, 0.132, 0.15, FIXED, '#7ac49a', 57, 0, 1, 1, 0.25],
  // elf ears + gold bows (Frieren) role 58
  [cone(0.032, 0.16), -0.21, 0.16, 0, SKIN, undefined, 58, 1.25, 0.55, 1, 0.8],
  [cone(0.032, 0.16), 0.21, 0.16, 0, SKIN, undefined, 58, -1.25, 0.55, 1, 0.8],
  [blob(0.032), -0.19, 0.26, -0.08, FIXED, '#e3b83c', 58, 0.6, 1.4, 0.7, 0.5],
  [blob(0.032), 0.19, 0.26, -0.08, FIXED, '#e3b83c', 58, -0.6, 1.4, 0.7, 0.5],
  // ahoge curl (Will) role 59
  [new THREE.TorusGeometry(0.045, 0.013, 6, 14, Math.PI * 1.25), 0.01, 0.4, 0.02, HAIR, undefined, 59, 0.4, 1, 1, 0.7],
]);
HAIR_GEO.scale(1.26, 1.22, 1.26);

function hairMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 slot;
attribute vec3 iHair; attribute vec3 iHair2; attribute vec3 iMisc;
attribute vec4 iP1; attribute vec4 iP2; attribute vec4 iP3; attribute vec4 iP4;
float hhash(float i) { return fract(sin(iP4.w * 91.7 + i * 47.3) * 43758.5453); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float role = slot.y;
  float tailCode = mod(iP3.y, 8.0);
  float fringeType = floor(iP3.y / 8.0);
  bool hide = false;
  if (role >= 50.0 && role - 49.0 != iP4.z) hide = true;
  if ((role == 40.0 || role == 41.0) && tailCode != 1.0) hide = true;
  if ((role == 42.0 || role == 43.0) && tailCode != 1.0 && tailCode != 3.0) hide = true;
  if ((role == 44.0 || role == 45.0 || role == 49.0) && tailCode != 2.0) hide = true;
  if ((role == 46.0 || role == 47.0) && tailCode != 3.0) hide = true;
  if (role >= 20.0 && role < 40.0 && mod(role, 10.0) >= iP2.z) hide = true;
  if (role == 9.0) hide = true; // blunt band retired: wide uniform cones read better
  if (hide) { transformed = vec3(0.0); }
  else {
    if (role < 50.0) transformed.x *= iP1.x;
    if (role < 2.0) {
      transformed.y = 0.183 + (transformed.y - 0.183) * iP1.y;
      transformed.x += iP1.w * 0.025;
      transformed.z += max(0.0, 0.92 - iP1.y) * 0.35;
      transformed.y -= max(0.0, 0.92 - iP1.y) * 0.12;
      if (role == 1.0) {
        transformed.x *= 1.0 - iP4.y * 0.3;
        transformed.z *= 1.0 - iP4.y * 0.25;
        transformed.y += iP4.y * 0.05;
      }
    } else if (role < 9.0) {
      float idx = role - 2.0; float t = idx / 6.0; float len = 1.0;
      if (fringeType == 1.0) len = 0.72 + 0.55 * hhash(idx);
      else if (fringeType == 2.0) len = 0.45 + 0.85 * abs(2.0 * t - 1.0);
      else if (fringeType == 3.0) len = 0.35 + 0.6 * (iP1.w >= 0.0 ? t : 1.0 - t);
      else if (fringeType == 4.0) len = 0.75 + 0.45 * cos((t - 0.5) * 12.566);
      else if (fringeType == 5.0) len = 1.25 - 0.55 * abs(2.0 * t - 1.0);
      else if (fringeType == 6.0) len = 0.0;
      len *= iP1.z;
      transformed.y = 0.372 + (transformed.y - 0.372) * len;
      transformed.x += iP1.w * 0.03 * (0.5 + abs(t - 0.5));
      transformed.x += sin(transformed.y * 22.0 + iP4.w * 20.0 + idx) * iP3.w * 0.012;
    } else if (role == 9.0) {
      transformed.y = 0.372 + (transformed.y - 0.372) * iP1.z;
      transformed.x += iP1.w * 0.02;
    } else if (role < 14.0) {
      transformed.x *= 1.0 - iP4.y * 0.3;
      float left = mod(role, 2.0) == 0.0 ? 1.0 : -1.0;
      float len = iP2.x * (1.0 + left * iP4.x);
      transformed.y = 0.293 + (transformed.y - 0.293) * len;
      transformed.x += sin(transformed.y * 18.0 + iP4.w * 24.0) * iP3.w * 0.02 * max(0.0, 0.293 - transformed.y) * 4.0;
    } else if (role < 16.0) {
      float keep = iP2.y < 0.4 ? 1.0 - iP4.y : 1.0;
      if (keep < 0.35) transformed = vec3(0.0);
      transformed.y = 0.171 + (transformed.y - 0.171) * iP2.y;
      transformed.x *= 0.35 + 0.65 * min(1.0, iP2.y);
      transformed.x += sin(transformed.y * 15.0 + iP4.w * 18.0) * iP3.w * 0.025 * max(0.0, 0.171 - transformed.y) * 3.0;
    } else if (role < 40.0) {
      float idx = mod(role, 10.0);
      float len = iP2.w * (0.75 + 0.5 * hhash(idx + 20.0));
      transformed.y = 0.366 + (transformed.y - 0.366) * len;
      transformed.z += iP3.x * (transformed.y - 0.366) * 0.55;
    } else if (role < 50.0) {
      float len = role == 44.0 ? clamp(iP3.z, 0.7, 1.2) : iP3.z;
      transformed.y = 0.244 + (transformed.y - 0.244) * len;
      transformed.x += sin(transformed.y * 16.0 + iP4.w * 30.0) * iP3.w * 0.03;
    }
  }
}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
 float sl = slot.x;
 vColor.rgb = sl < 0.5 ? color : (sl < 4.5 ? iHair : iHair2);\n if (iMisc.y > 0.5 && sl >= 3.5) vColor.rgb = position.x < 0.0 ? iHair2 : iHair;
 float lum = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
 vColor.rgb = mix(vec3(lum * 0.45 + 0.45), vColor.rgb, iMisc.x);`);
  };
  m.customProgramCacheKey = () => 'bot-hair';
  return m;
}
const THIGH = shapeGeometry([[capsule(0.072, LEG - 0.1), 0, -LEG / 2, 0, PANTS, undefined, 0, 0, 1, 1, 0.9]]);
const SHIN = shapeGeometry([
  [capsule(0.066, LEG - 0.1), 0, -LEG / 2, 0, PANTS, undefined, 0, 0, 1, 1, 0.9],
  [blob(0.07), 0, -LEG + 0.01, 0.035, SHOE, undefined, 0, 0, 0.95, 0.42, 1.45],
]);
const ARM = shapeGeometry([
  [capsule(0.062, 0.07), 0, -0.085, 0, SHIRT],
  [blob(0.056), 0, -0.225, 0, SKIN],
]);

function bodyMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 slot;\nattribute vec3 iSkin;\nattribute vec3 iShirt;\nattribute vec3 iPants;\nattribute vec3 iAccent;\nattribute vec3 iShoe;\nattribute vec3 iMisc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n if (slot.y > 0.5 && mod(floor(iMisc.y / slot.y), 2.0) < 0.5) transformed = vec3(0.0);\n transformed.x *= iMisc.z;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n float sl = slot.x;\n vColor.rgb = sl < 0.5 ? color : (sl < 1.5 ? iSkin : (sl < 2.5 ? iShirt : (sl < 3.5 ? iPants : (sl < 6.5 ? iAccent : iShoe))));\n float lum = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));\n vColor.rgb = mix(vec3(lum * 0.45 + 0.45), vColor.rgb, iMisc.x);');
  };
  m.customProgramCacheKey = () => 'bot-body';
  return m;
}

// Outfit layers + props (outfits.ts): one instanced mesh on the hips joint.
// slot.y role: 1..20 layers (bitmask), 30+prop props. Colors per instance:
// shirt/accent/pants/shoe/skin. Silhouette differs per character.
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const OUTFIT_GEO = shapeGeometry([
  // 1 coat tails: two back panels + front points
  [box(0.17, 0.34, 0.035), -0.1, -0.06, -0.17, SHIRT, undefined, 1, 0.06],
  [box(0.17, 0.34, 0.035), 0.1, -0.06, -0.17, SHIRT, undefined, 1, -0.06],
  [cone(0.07, 0.2), -0.13, -0.02, 0.15, SHIRT, undefined, 1, Math.PI],
  [cone(0.07, 0.2), 0.13, -0.02, 0.15, SHIRT, undefined, 1, Math.PI],
  // 2 skirt / dress cone + hem
  [new THREE.CylinderGeometry(0.19, 0.31, 0.3, 18, 1, true), 0, -0.02, 0, SHIRT, undefined, 2],
  [new THREE.TorusGeometry(0.3, 0.018, 6, 24), 0, -0.17, 0, ACCENT, undefined, 2, 0, 1, 1, 1, Math.PI / 2],
  // 3 apron panel + straps + pocket
  [box(0.3, 0.42, 0.025), 0, 0.02, 0.185, ACCENT, undefined, 3],
  [box(0.05, 0.2, 0.02), -0.1, 0.32, 0.16, ACCENT, undefined, 3],
  [box(0.05, 0.2, 0.02), 0.1, 0.32, 0.16, ACCENT, undefined, 3],
  [box(0.11, 0.09, 0.015), -0.07, -0.08, 0.2, ACCENT, undefined, 3],
  // 4 hood down shell behind neck
  [blob(0.17), 0, 0.34, -0.13, SHIRT, undefined, 4, 0, 1.05, 0.72, 0.72],
  [new THREE.TorusGeometry(0.15, 0.035, 8, 20), 0, 0.38, -0.05, SHIRT, undefined, 4, 0, 1, 1, 1, 1.1],
  // 5 cloak back panel + shoulder drape
  [box(0.42, 0.5, 0.035), 0, 0.02, -0.2, FIXED, '#4a5e3a', 5],
  [blob(0.2), 0, 0.34, -0.08, FIXED, '#4a5e3a', 5, 0, 1.25, 0.5, 0.8],
  // 6 high collar
  [new THREE.CylinderGeometry(0.14, 0.16, 0.13, 16, 1, true), 0, 0.42, 0, SHIRT, undefined, 6],
  [new THREE.TorusGeometry(0.145, 0.014, 6, 20), 0, 0.485, 0, ACCENT, undefined, 6, 0, 1, 1, 1, Math.PI / 2],
  // 7 tie / cravat
  [cone(0.055, 0.22), 0, 0.2, 0.185, ACCENT, undefined, 7, Math.PI, 1, 1, 0.4],
  [blob(0.045), 0, 0.34, 0.16, ACCENT, undefined, 7, 0, 1.1, 0.8, 0.7],
  // 8 belt + buckle
  [new THREE.CylinderGeometry(0.215, 0.225, 0.055, 18, 1, true), 0, 0.08, 0, FIXED, '#2b2118', 8],
  [box(0.07, 0.045, 0.02), 0, 0.08, 0.21, ACCENT, undefined, 8],
  // 9 tabard front/back panels + trim
  [box(0.26, 0.44, 0.03), 0, 0.08, 0.175, SHIRT, undefined, 9],
  [box(0.26, 0.44, 0.03), 0, 0.08, -0.175, SHIRT, undefined, 9],
  [box(0.28, 0.035, 0.035), 0, -0.13, 0.175, ACCENT, undefined, 9],
  // 10 epaulettes
  [blob(0.075), -0.24, 0.36, 0, ACCENT, undefined, 10, 0, 1.15, 0.45, 1],
  [blob(0.075), 0.24, 0.36, 0, ACCENT, undefined, 10, 0, 1.15, 0.45, 1],
  // 11 backpack + straps + pocket
  [blob(0.16), 0, 0.16, -0.24, FIXED, '#2b2b30', 11, 0, 1, 1.25, 0.72],
  [box(0.16, 0.1, 0.03), 0, 0.08, -0.35, FIXED, '#3a3a40', 11],
  [box(0.045, 0.3, 0.02), -0.13, 0.22, 0.17, FIXED, '#2b2b30', 11],
  [box(0.045, 0.3, 0.02), 0.13, 0.22, 0.17, FIXED, '#2b2b30', 11],
  // 12 satchel + diagonal strap
  [box(0.17, 0.14, 0.07), 0.24, 0.02, 0.08, FIXED, '#7a5a38', 12],
  [box(0.04, 0.46, 0.02), 0.02, 0.22, 0.185, FIXED, '#7a5a38', 12, 0.7],
  // 13 harness X straps
  [box(0.045, 0.42, 0.02), 0, 0.2, 0.185, FIXED, '#4a3626', 13, 0.65],
  [box(0.045, 0.42, 0.02), 0, 0.2, 0.19, FIXED, '#4a3626', 13, -0.65],
  // 14 armor chest + shoulder/knee pads
  [blob(0.2), 0, 0.24, 0.06, ACCENT, undefined, 14, 0, 1.05, 0.95, 0.72],
  [blob(0.08), -0.25, 0.34, 0, ACCENT, undefined, 14, 0, 1, 0.8, 1],
  [blob(0.08), 0.25, 0.34, 0, ACCENT, undefined, 14, 0, 1, 0.8, 1],
  // 15 hoodie kangaroo pocket + drawstrings
  [box(0.24, 0.13, 0.04), 0, 0.02, 0.18, SHIRT, undefined, 15],
  [capsule(0.012, 0.09), -0.05, 0.28, 0.19, ACCENT, undefined, 15],
  [capsule(0.012, 0.09), 0.05, 0.28, 0.19, ACCENT, undefined, 15],
  // 16 stripes / sweater ribs
  [new THREE.CylinderGeometry(0.222, 0.228, 0.045, 18, 1, true), 0, 0.26, 0, ACCENT, undefined, 16],
  [new THREE.CylinderGeometry(0.228, 0.234, 0.045, 18, 1, true), 0, 0.13, 0, ACCENT, undefined, 16],
  // 17 front bow
  [blob(0.07), -0.08, 0.16, 0.2, SHIRT, undefined, 17, 0.5, 1.25, 0.75, 0.5],
  [blob(0.07), 0.08, 0.16, 0.2, SHIRT, undefined, 17, -0.5, 1.25, 0.75, 0.5],
  [blob(0.035), 0, 0.16, 0.21, ACCENT, undefined, 17],
  // 18 scarf wrap + tail
  [new THREE.TorusGeometry(0.135, 0.034, 8, 20), 0, 0.4, 0, SHIRT, undefined, 18, 0, 1, 1, 1, Math.PI / 2],
  [box(0.11, 0.34, 0.03), 0.09, 0.16, 0.18, SHIRT, undefined, 18, 0.08],
  // 19 open front: accent inner panel (tee/shirt under coat)
  [box(0.2, 0.36, 0.03), 0, 0.18, 0.175, ACCENT, undefined, 19],
  // 20 shorts cuffs over thighs
  [new THREE.CylinderGeometry(0.105, 0.11, 0.14, 12, 1, true), -0.075, -0.06, 0, PANTS, undefined, 20],
  [new THREE.CylinderGeometry(0.105, 0.11, 0.14, 12, 1, true), 0.075, -0.06, 0, PANTS, undefined, 20],
  // props 31..41 (30+code)
  [capsule(0.016, 0.62), 0.3, 0.18, 0.05, FIXED, '#7a5a38', 31], // staff
  [blob(0.04), 0.3, 0.56, 0.05, ACCENT, undefined, 31],
  [capsule(0.018, 0.2), 0.28, 0.02, 0.1, FIXED, '#7a5a38', 32, 0.5], // hammer
  [box(0.11, 0.06, 0.06), 0.34, 0.16, 0.1, FIXED, '#8a929e', 32],
  [capsule(0.02, 0.52), 0, 0.22, -0.24, FIXED, '#2b2b30', 33, 0.7], // katana back
  [capsule(0.016, 0.34), 0.26, -0.02, 0.02, FIXED, '#c8ccd2', 34, 0.25], // sword hip
  [box(0.15, 0.2, 0.04), -0.26, 0.1, 0.12, FIXED, '#5e6b52', 35, 0.2], // book
  [new THREE.CylinderGeometry(0.045, 0.038, 0.09, 14), 0, 0.18, 0.24, FIXED, '#f7f2e8', 36], // cup
  [blob(0.09), 0.3, -0.32, 0.18, FIXED, '#e08a3c', 37, 0, 1, 0.85, 1.2], // plush
  [blob(0.045), 0.3, -0.2, 0.26, FIXED, '#e08a3c', 37],
  [new THREE.TorusGeometry(0.05, 0.01, 6, 16), 0.27, 0.14, 0.12, FIXED, '#c8ccd2', 38], // chain
  [cone(0.045, 0.14), 0.03, 0.24, 0.215, SHIRT, undefined, 39, Math.PI, 0.7, 1, 0.3], // bolt emblem
  [box(0.09, 0.07, 0.02), -0.24, 0.32, 0.1, ACCENT, undefined, 40], // blank patch
  [capsule(0.015, 0.56), 0.3, 0.16, 0.05, FIXED, '#6a5138', 41], // crystal staff
  [cone(0.05, 0.12), 0.3, 0.54, 0.05, FIXED, '#9a7ae0', 41],
  [cone(0.05, 0.1), 0.3, 0.44, 0.05, FIXED, '#7a5ac9', 41, Math.PI],
]);

function outfitMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 slot;\nattribute vec3 iSkin;\nattribute vec3 iShirt;\nattribute vec3 iPants;\nattribute vec3 iAccent;\nattribute vec3 iShoe;\nattribute vec3 iMisc;\nattribute vec2 iOutfit;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float role = slot.y;
  bool hide = false;
  if (role >= 1.0 && role <= 20.0) {
    float bit = pow(2.0, role);
    if (mod(floor(iOutfit.x / bit), 2.0) < 0.5) hide = true;
  } else if (role >= 31.0) {
    if (role - 30.0 != iOutfit.y) hide = true;
  }
  if (hide) transformed = vec3(0.0);
  transformed.x *= iMisc.z;
}`)
      .replace('#include <color_vertex>', '#include <color_vertex>\n float sl = slot.x;\n vColor.rgb = sl < 0.5 ? color : (sl < 1.5 ? iSkin : (sl < 2.5 ? iShirt : (sl < 3.5 ? iPants : (sl < 6.5 ? iAccent : iShoe))));\n float lum = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));\n vColor.rgb = mix(vec3(lum * 0.45 + 0.45), vColor.rgb, iMisc.x);');
  };
  m.customProgramCacheKey = () => 'bot-outfit';
  return m;
}

export class BodyBatch {
  private meshes: { mesh: THREE.InstancedMesh; joints: THREE.Object3D[]; fade: THREE.InstancedBufferAttribute; per: number }[] = [];
  private shadows: THREE.InstancedMesh;
  private faceMesh: THREE.InstancedMesh;
  private faceFade: THREE.InstancedBufferAttribute;
  private hairMesh: THREE.InstancedMesh;
  private hairFade: THREE.InstancedBufferAttribute;
  private outfitMesh: THREE.InstancedMesh;
  private outfitFade: THREE.InstancedBufferAttribute;
  private shadowMat = new THREE.Matrix4();
  /** Avatars whose GLB model is showing: procedural instances collapse. */
  private hidden = new Set<number>();
  private zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  setHidden(index: number, hide: boolean): void {
    if (hide) this.hidden.add(index); else this.hidden.delete(index);
  }
  isHidden(index: number): boolean { return this.hidden.has(index); }
  group = new THREE.Group();

  constructor(private avatars: Avatar[]) {
    const mat = bodyMaterial();
    const add = (geo: THREE.BufferGeometry, pick: (a: Avatar) => THREE.Object3D[], widen = false) => {
      const joints = avatars.flatMap(pick);
      const per = joints.length / avatars.length;
      const mesh = new THREE.InstancedMesh(geo, mat, joints.length);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const attr = (k: 'skin' | 'shirt' | 'pants' | 'hair' | 'hair2' | 'accent' | 'shoe') => {
        const a = new Float32Array(joints.length * 3);
        avatars.forEach((av, i) => {
          for (let j = 0; j < per; j++) av.colors[k].toArray(a, (i * per + j) * 3);
        });
        return new THREE.InstancedBufferAttribute(a, 3);
      };
      geo.setAttribute('iSkin', attr('skin'));
      geo.setAttribute('iShirt', attr('shirt'));
      geo.setAttribute('iPants', attr('pants'));
      geo.setAttribute('iAccent', attr('accent'));
      geo.setAttribute('iShoe', attr('shoe'));
      // iMisc: x = fade (1 full color, 0 faded by a filter), y unused, z = torso build.
      // Packed into one attribute because WebGL caps a program at 16.
      const misc = new Float32Array(joints.length * 3);
      avatars.forEach((av, i) => {
        for (let j = 0; j < per; j++) { const o = (i * per + j) * 3; misc[o] = 1; misc[o + 1] = 0; misc[o + 2] = widen ? av.build : 1; }
      });
      const fade = new THREE.InstancedBufferAttribute(misc, 3);
      geo.setAttribute('iMisc', fade);
      this.meshes.push({ mesh, joints, fade, per });
      this.group.add(mesh);
    };
    add(TORSO, (a) => [a.hips], true);
    add(HEAD, (a) => [a.head]);
    add(THIGH, (a) => [a.legL.hip, a.legR.hip]);
    add(SHIN, (a) => [a.legL.knee, a.legR.knee]);
    add(ARM, (a) => [a.armL, a.armR]);

    // Chibi face decals: one instanced curved patch per bot, one atlas cell
    // each (faces.ts). Same head-joint matrices as the HEAD mesh.
    const atlas = buildFaceAtlas(avatars.map((a) => ({ key: a.member.key, hair: '#' + a.colors.hair.getHexString() })));
    const faceGeo = facePatchGeometry();
    const cells = new Float32Array(avatars.length * 2);
    const fades = new Float32Array(avatars.length).fill(1);
    avatars.forEach((a, i) => {
      const cell = atlas.cellOf.get(a.member.key) ?? 0;
      cells[i * 2] = cell % FACE_COLS;
      cells[i * 2 + 1] = atlas.rows - 1 - Math.floor(cell / FACE_COLS);
    });
    faceGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2));
    this.faceFade = new THREE.InstancedBufferAttribute(fades, 1);
    faceGeo.setAttribute('aFade', this.faceFade);
    this.faceMesh = new THREE.InstancedMesh(faceGeo, faceMaterial(atlas), avatars.length);
    this.faceMesh.frustumCulled = false;
    this.faceMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.faceMesh);

    // Unique hair per character (hair.ts): one instanced mesh, spec params
    // per instance, same head-joint matrices as the HEAD mesh.
    const hairGeo = HAIR_GEO;
    const hAttr = (k: 'hair' | 'hair2') => {
      const a = new Float32Array(avatars.length * 3);
      avatars.forEach((av, i) => av.colors[k].toArray(a, i * 3));
      return new THREE.InstancedBufferAttribute(a, 3);
    };
    hairGeo.setAttribute('iHair', hAttr('hair'));
    hairGeo.setAttribute('iHair2', hAttr('hair2'));
    const hMisc = new Float32Array(avatars.length * 3);
    avatars.forEach((av, i) => { hMisc[i * 3] = 1; hMisc[i * 3 + 1] = av.member.key === 'iggy' ? 1 : 0; });
    this.hairFade = new THREE.InstancedBufferAttribute(hMisc, 3);
    hairGeo.setAttribute('iMisc', this.hairFade);
    for (let q = 0; q < 4; q++) {
      const a = new Float32Array(avatars.length * 4);
      avatars.forEach((av, i) => {
        const params = hairParams(av.member.key);
        for (let j = 0; j < 4; j++) a[i * 4 + j] = params[q * 4 + j];
      });
      hairGeo.setAttribute('iP' + (q + 1), new THREE.InstancedBufferAttribute(a, 4));
    }
    this.hairMesh = new THREE.InstancedMesh(hairGeo, hairMaterial(), avatars.length);
    this.hairMesh.frustumCulled = false;
    this.hairMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.hairMesh);

    // Outfit layers + props: one instanced mesh on hips (outfits.ts).
    const oGeo = OUTFIT_GEO;
    const oAttr = (k: 'skin' | 'shirt' | 'pants' | 'accent' | 'shoe') => {
      const a = new Float32Array(avatars.length * 3);
      avatars.forEach((av, i) => av.colors[k].toArray(a, i * 3));
      return new THREE.InstancedBufferAttribute(a, 3);
    };
    oGeo.setAttribute('iSkin', oAttr('skin'));
    oGeo.setAttribute('iShirt', oAttr('shirt'));
    oGeo.setAttribute('iPants', oAttr('pants'));
    oGeo.setAttribute('iAccent', oAttr('accent'));
    oGeo.setAttribute('iShoe', oAttr('shoe'));
    const oMisc = new Float32Array(avatars.length * 3);
    avatars.forEach((av, i) => { oMisc[i * 3] = 1; oMisc[i * 3 + 2] = av.build; });
    this.outfitFade = new THREE.InstancedBufferAttribute(oMisc, 3);
    oGeo.setAttribute('iMisc', this.outfitFade);
    const oSpec = new Float32Array(avatars.length * 2);
    avatars.forEach((av, i) => { oSpec[i * 2] = layerMask(av.outfit); oSpec[i * 2 + 1] = PROP_CODE[av.outfit.prop]; });
    oGeo.setAttribute('iOutfit', new THREE.InstancedBufferAttribute(oSpec, 2));
    this.outfitMesh = new THREE.InstancedMesh(oGeo, outfitMaterial(), avatars.length);
    this.outfitMesh.frustumCulled = false;
    this.outfitMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(this.outfitMesh);

    // Soft round blob under each bot, standing in for a real shadow.
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d', CPU_2D)!;
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(50,32,20,0.42)');
    gr.addColorStop(0.6, 'rgba(50,32,20,0.18)');
    gr.addColorStop(1, 'rgba(50,32,20,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const plane = new THREE.PlaneGeometry(0.62, 0.62);
    plane.rotateX(-Math.PI / 2);
    this.shadows = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }), avatars.length);
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.group.add(this.shadows);
    this.group.matrixAutoUpdate = false;
  }

  /** Fade a bot out (0) or back to full color (1). Returns true when anything changed. */
  setFade(index: number, value: number): boolean {
    let any = false;
    if (this.faceFade.array[index] !== value) {
      (this.faceFade.array as Float32Array)[index] = value;
      this.faceFade.needsUpdate = true;
      any = true;
    }
    if (this.hairFade.array[index * 3] !== value) {
      (this.hairFade.array as Float32Array)[index * 3] = value;
      this.hairFade.needsUpdate = true;
      any = true;
    }
    if (this.outfitFade.array[index * 3] !== value) {
      (this.outfitFade.array as Float32Array)[index * 3] = value;
      this.outfitFade.needsUpdate = true;
      any = true;
    }
    for (const { fade, per } of this.meshes) {
      let changed = false;
      for (let j = 0; j < per; j++) {
        const k = (index * per + j) * 3;
        if (fade.array[k] !== value) { (fade.array as Float32Array)[k] = value; changed = true; }
      }
      if (changed) { fade.needsUpdate = true; any = true; }
    }
    return any;
  }

  /** Copy joint transforms into the instance buffers. Call after updateMatrixWorld, before render. No allocations. */
  sync() {
    for (const { mesh, joints, per } of this.meshes) {
      for (let i = 0; i < joints.length; i++) {
        mesh.setMatrixAt(i, this.hidden.has(Math.floor(i / per)) ? this.zeroMat : joints[i].matrixWorld);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.avatars.length; i++) this.faceMesh.setMatrixAt(i, this.hidden.has(i) ? this.zeroMat : this.avatars[i].head.matrixWorld);
    this.faceMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.avatars.length; i++) this.hairMesh.setMatrixAt(i, this.hidden.has(i) ? this.zeroMat : this.avatars[i].head.matrixWorld);
    this.hairMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.avatars.length; i++) this.outfitMesh.setMatrixAt(i, this.hidden.has(i) ? this.zeroMat : this.avatars[i].hips.matrixWorld);
    this.outfitMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.avatars.length; i++) {
      const p = this.avatars[i].root.position;
      this.shadowMat.makeTranslation(p.x, 0.016, p.z);
      this.shadows.setMatrixAt(i, this.shadowMat);
    }
    this.shadows.instanceMatrix.needsUpdate = true;
  }
}
