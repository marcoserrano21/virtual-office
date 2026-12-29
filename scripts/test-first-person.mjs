import { readFileSync } from 'node:fs';
const fp = readFileSync('src/scene/first-person.ts', 'utf8');
const css = readFileSync('src/style.css', 'utf8');
const main = readFileSync('src/main.ts', 'utf8');
const fail = (m) => { console.error('FAIL', m); process.exit(1); };
for (const s of ['requestPointerLock', "'w'", "'shift'", 'jump()', "k === 'e'", 'fov', 'setJoystick', 'LOBBY', 'colliders']) {
  if (!fp.includes(s)) fail('first-person missing ' + s);
}
if (!fp.includes('non-inverted')) fail('non-inverted look note missing');
for (const s of ['max-height:35vh', 'max-height:45vh', 'min(640px', 'safe-area-inset-bottom']) {
  if (!css.includes(s)) fail('dialogue CSS missing ' + s);
}
if (!main.includes("e.key.toLowerCase() === 'v'")) fail('V toggle missing');
if (/\.marco-talk\{[^}]*border-(left|top):[^}]*var\(--accent/.test(css)) fail('accent border on dialogue');
const world = readFileSync('src/scene/world.ts', 'utf8');
for (const t of ['FP_EYE = 1.08', 'mouseDrag', 'arrowleft', 'doors.some', 'onNear']) if (!fp.includes(t)) fail('fp fix missing ' + t);
for (const t of ['setFirstPerson', 'fpShell', 'WALL_H - 0.05']) if (!world.includes(t)) fail('world shell missing ' + t);
if (!main.includes('fp.active) { pointers.delete')) fail('FP click-walk block missing');
for (const s of ['fp-topbar','body.fp-on :is(.hud-top','fp-vignette','body:not(.fp-on) .marco-joy']) if (!css.includes(s)) fail('mobile shell CSS missing ' + s);
for (const s of ['talkTarget','onBump','fp-recenter']) if (!main.includes(s)) fail('mobile shell main missing ' + s);
for (const t of ['coyote','jumpBuffer','landDip','fovBase','onStep','invertY']) if (!fp.includes(t)) fail('game feel missing ' + t);
const outfits = readFileSync('src/scene/outfits.ts', 'utf8');
for (const k of ['marco','iggy','killua','yor','senku','levi','lelouch','frieren','gojo','kafka','momo','fern']) if (!outfits.includes(k + ':')) fail('outfit missing ' + k);
if (!outfits.includes('blank')) fail('kafka blank patch note missing');
for (const t of ['fp-minimap','fp-objective','fp-pause','drawMinimap','showObjective','navigator.vibrate']) if (!main.includes(t) && !readFileSync('index.html','utf8').includes(t)) fail('game shell missing ' + t);
console.log('first-person guard ok');

const registry = readFileSync('src/scene/model-registry.ts', 'utf8');
for (const t of ['ChibiGlbSwap','MAX_GLB_VISIBLE','GLB_PRIORITY','procedural']) if (!registry.includes(t)) fail('glb registry missing ' + t);
for (const t of ['N','drawMinimap','f7f3ea']) if (!main.includes(t)) fail('minimap missing ' + t);
console.log('glb+minimap guard ok');
