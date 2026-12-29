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
console.log('first-person guard ok');
