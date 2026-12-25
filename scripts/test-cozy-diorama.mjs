// 3.6.0 cozy diorama pilot guard: blob characters, puffy furniture, soft
// daylight, adaptive caps, preview security headers. Source-level checks so
// a later pass cannot quietly revert the pilot or weaken the preview.
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
let n = 0;
const ok = (cond, label) => { n++; if (!cond) { console.error('FAIL', label); process.exit(1); } };

const bodies = read('src/scene/bodies.ts');
ok(bodies.includes('CapsuleGeometry'), 'blob capsule body');
ok(bodies.includes("'#26221f'"), 'dark oval face plate');
ok(bodies.includes("'#fff8ee'"), 'white dot eyes');
ok((bodies.match(/SphereGeometry\(r, 18, 14\)/) || []).length === 1, 'low segment blob spheres');
ok(bodies.includes('five instanced meshes'), 'draw calls stay at five');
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
console.log(`cozy diorama guard: ${n} checks passed`);
