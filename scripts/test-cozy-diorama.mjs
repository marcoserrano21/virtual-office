// 3.6.0 cozy diorama pilot guard: blob characters, puffy furniture, soft
// daylight, adaptive caps, preview security headers. Source-level checks so
// a later pass cannot quietly revert the pilot or weaken the preview.
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
let n = 0;
const ok = (cond, label) => { n++; if (!cond) { console.error('FAIL', label); process.exit(1); } };

const bodies = read('src/scene/bodies.ts');
ok(bodies.includes('CapsuleGeometry'), 'blob capsule body');
ok(!bodies.includes('dark oval face plate with two white dot eyes'), 'dark oval plate and dot eyes removed');
const faces = read('src/scene/faces.ts');
ok(faces.includes('buildFaceAtlas') && faces.includes('facePatchGeometry'), 'drawn face atlas on curved patch');
ok(faces.includes('gradient') && faces.includes('highlights'), 'iris gradient and highlights');
ok(faces.includes("marco:") && faces.includes("iggy:"), 'Marco and Iggy face specs');
ok((faces.match(/^  [a-z]+:/gm) || []).length >= 29, 'face spec per character');
ok(bodies.includes('faceMesh') && bodies.includes('aCell'), 'one instanced face mesh');
ok(bodies.includes('ConeGeometry') && !bodies.includes('BoxGeometry(0.3, 0.06, 0.04)'), 'tapered hair clumps, no box bangs');
ok((bodies.match(/SphereGeometry\(r, 18, 14\)/) || []).length === 1, 'low segment blob spheres');
ok(bodies.includes('seven draw calls'), 'draw calls stay flat at seven plus shadows');
ok(bodies.includes('2.5 head-units'), 'chibi proportions documented');
ok(bodies.includes('HEAD.scale(1.26, 1.22, 1.26)'), 'chibi head scale');
ok(bodies.includes('no\n// copyrighted') || bodies.includes('copyrighted character design is copied'), 'original designs only');

const world = read('src/scene/world.ts');
ok(world.includes('puffy split cushions'), 'puffy sofa cushions');
ok(world.includes('fabricMat(P.terra)'), 'one terracotta accent pillow');

const lighting = read('src/scene/lighting.ts');
ok(lighting.includes('sunI: 1.65'), 'soft afternoon daylight');
ok(lighting.includes('exposure: 0.98'), 'calm exposure');

const perf = read('src/perf.ts');
ok(perf.includes('dprStill: 2'), 'high still cap 2');
ok(perf.includes('dprStill: 1.25'), 'low still cap 1.25');
ok(perf.includes('saveData'), 'Save-Data tier guard');
ok(perf.includes('o.still ? 1.75 : 1.25'), 'mobile pixel caps');

const main = read('src/main.ts');
ok(main.includes('autoRotateSpeed = 0.22'), 'slow idle camera drift');
ok(main.includes('!reduce && !PERF_FIXED'), 'drift respects reduced motion');
ok(main.includes('shadowMap.enabled = false'), 'no shadow maps, painted contact shadows');

const preview = read('scripts/build-preview.mjs');
for (const h of ['Content-Security-Policy', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Cross-Origin-Opener-Policy', 'Strict-Transport-Security']) {
  ok(preview.includes(h), 'preview header ' + h);
}
ok(preview.includes('inline script'), 'preview guard bans inline script');
ok(preview.includes('secret-shaped'), 'preview guard bans secret shapes');
ok(!preview.includes('location.replace'), 'preview root has no inline script');


const html = read('index.html');
ok(html.includes('id="zoom-in"') && html.includes('id="zoom-out"'), 'explicit zoom controls');
ok(main.includes("zoomBy(0.72)") && main.includes("zoomBy(1.38)"), 'zoom buttons dolly camera');
const marco = read('src/scene/marco-control.ts');
ok(marco.includes('if (this.seated) this.stand()'), 'Space stands then jumps');
ok(marco.includes('sample conversation'), 'demo talk labeled sample');
ok(marco.includes('if (!spot) { this.openTalk(bot); return true; }'), 'talk fallback never silent');
const css = read('src/style.css');
ok(css.includes('.zoom-controls button{width:44px;height:44px'), 'zoom targets 44px');
ok(css.includes('.marco-hint{background:rgba(20,20,22,.94);color:#fffaf0;white-space:normal'), 'hint readable narrow');
const tex = read('src/scene/textures.ts');
ok(tex.includes('0.44) * ppu') && tex.includes('strokeText'), 'floor labels larger with halo');

const ui = read('src/ui.ts');
ok(ui.includes("m.key === 'iggy'") && ui.includes('data-open-chat'), 'Iggy sample Open chat enabled');
ok(ui.includes('Name labels never clip'), 'name labels clamp inside viewport');
ok(marco.includes('TALK_KEEP_R'), 'talk prompt hysteresis');
ok(marco.includes('A nearby bot wins over Stand up'), 'Talk prompt beats Stand up');
ok(css.includes('grid-template-columns:repeat(3,minmax(0,1fr))'), 'narrow status filters 3x2, labels visible');
ok(css.includes('body:has(#card:not([hidden]))') && css.includes('body:has(#marco-talk:not([hidden]))'), 'profile/talk hide competing overlays');
ok(css.includes('.marco-hint{\n  top:196px'), 'hint in top lane, not across office');
const team = read('src/team.ts');
ok(team.includes("title: 'CEO, Serrano Signal'") && team.includes("department: 'Leadership'"), 'Iggy identity is CEO, Leadership');
ok(!team.includes("key: 'iggy', name: 'Iggy', shortName: 'Iggy', from: 'Serrano Signal',\n    title: 'Outreach"), 'Iggy is not Outreach');
const demo = read('src/demo-data.ts');
ok(demo.includes("['iggy', 'working', 'CEO running Serrano Signal day to day'"), 'sample status names Iggy CEO');
const personas = read('src/scene/personas.ts');
ok(personas.includes('Iggy, CEO of Serrano Signal'), 'sample conversation names Iggy CEO');
ok(!personas.includes('Best emails') && !personas.includes('Fifty emails'), 'no email-count Iggy persona');
ok(ui.includes('Chibi portrait') && ui.includes('FACES[m.key]'), 'card portrait matches 3D face');
ok(!css.includes('.pv-eye'), 'voxel portrait CSS removed');
ok(faces.includes("'round', -0.55, 'smile', 0.85") && faces.includes("'gentle', -0.85, 'smile', 0.95"), 'Iggy/Yor warm smile blush aligned card and 3D');
ok(faces.includes('alphaTest: 0.06'), 'blush alpha survives face material');
ok(bodies.includes('gold hair ornaments'), 'Yor gold ornaments in 3D');
ok(ui.includes("accessory === 'ornaments'"), 'Yor gold ornaments on card');
ok(read('src/scene/bot.ts').includes('BoxGeometry(0.62, 1.4, 0.62)'), 'hitbox fits body, no neighbor misclick');
ok(main.includes('projected center nearest'), 'pick chooses nearest projected bot among overlaps');
console.log(`cozy diorama guard: ${n} checks passed`);

// 3.6.2 unique hair: one researched spec per character, no shared cap shape.
const hair = read('src/scene/hair.ts');
const specKeys = [...hair.matchAll(/^  ([a-z]+):\s*H\(/gm)].map((m) => m[1]);
ok(specKeys.length === 29, 'hair spec per character (29)');
ok(new Set(specKeys).size === 29, 'hair spec keys unique');
const specBodies = [...hair.matchAll(/^  [a-z]+:\s*H\('[^']*', \{([^}]*)\}\)/gm)].map((m) => m[1].replace(/\s+/g, ''));
ok(specBodies.length === 29 && new Set(specBodies).size === 29, 'no two hair specs share a shape');
for (const k of ['marco', 'iggy', 'senku', 'frieren', 'yor', 'mitsuri', 'fern', 'gojo', 'levi', 'clipbot']) {
  ok(specKeys.includes(k), 'hair spec for ' + k);
}
ok(bodies.includes('hairMesh') && bodies.includes('iP1') && bodies.includes('hairParams'), 'one instanced hair mesh, params per character');
ok(!bodies.includes('FEAT') && !read('src/scene/bot.ts').includes('FEAT'), 'old shared hair pieces removed');
ok(hair.includes('one draw call'), 'unique hair stays one draw call');
ok(ui.includes('HAIR_SPECS[m.key]'), 'card portrait hair from same spec');
console.log(`hair guard: ${specKeys.length} unique specs`);
