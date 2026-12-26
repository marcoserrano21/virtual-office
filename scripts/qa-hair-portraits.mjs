// All-29 portrait lineup from the same hair specs as the 3D mesh.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { TEAM } from '../src/team.ts';
import { portrait } from '../src/ui.ts';
import { FACES } from '../src/scene/faces.ts';
import { HAIR_SPECS } from '../src/scene/hair.ts';
const out = process.argv[2] || '/tmp/hair-portraits';
mkdirSync(out, { recursive: true });
const cells = TEAM.map((m) => {
  const skin = FACES[m.key]?.skin ?? '#eecfae';
  const hair = m.look?.hair ?? FACES[m.key]?.hair ?? '#2b2420';
  const hair2 = m.look?.hair2 ?? hair;
  return `<figure>${portrait(m, skin, hair, hair2)}<figcaption>${m.shortName}<br><span>${HAIR_SPECS[m.key]?.note ?? ''}</span></figcaption></figure>`;
}).join('');
writeFileSync(join(out, 'portrait-lineup.html'), `<!doctype html><meta charset="utf-8"><style>
body{font-family:system-ui;background:#f7f6f3;margin:16px}main{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}
figure{margin:0;background:#fff;border-radius:14px;padding:10px;text-align:center}
.portrait svg{width:110px;height:110px}figcaption{font-weight:700;font-size:14px}
figcaption span{font-weight:400;font-size:11px;color:#666}</style><main>${cells}</main>`);
console.log('portraits', TEAM.length, join(out, 'portrait-lineup.html'));
