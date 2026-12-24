// 3.4.24 UI polish + Unslop guard: tokens only, targets, states, badge exceptions.
import { readFileSync } from 'node:fs';
let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const tokens = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
check(tokens.includes('--r-lg: 16px'), 'radius ladder 8/12/16');
for (const f of ['../src/dashboard/dashboard.css', '../src/invoicing/invoicing.css']) {
  const css = readFileSync(new URL(f, import.meta.url), 'utf8');
  check(!/border-radius:\s*(5|6|10|14)px/.test(css), `${f} no stray radii`);
  check(!/font-size:\s*(12|13|20)px|font-size:\s*\.(75|78|85|92)rem/.test(css), `${f} type on scale`);
  check(css.includes('padding: var(--s-3) var(--s-5)'), `${f} button H padding = 2x V`);
  check(css.includes(':disabled'), `${f} disabled state`);
  check(css.includes('.badge.test'), `${f} badge exception is sample/test only`);
  check(css.split('\n').filter(l=>/gradient/.test(l)&&!/bar-track\.unknown|mask-image/.test(l)).length===0, `${f} no gradient decoration (functional hatch/fade only)`);
}
const dash = readFileSync(new URL('../src/dashboard/dashboard.css', import.meta.url), 'utf8');
check(!dash.includes('.kmenu { width: 32px'), 'icon actions are 44px targets');
check(dash.includes('.count-zero'), 'zero counts render no badge');
check(!dash.includes('views of the same work'), 'sidebar explainer deleted');
const view = readFileSync(new URL('../src/dashboard/view.ts', import.meta.url), 'utf8');
check(view.includes('count-zero'), 'queue zero count uses count-zero');
if (fails) process.exit(1);
console.log('ui polish guard pass');
