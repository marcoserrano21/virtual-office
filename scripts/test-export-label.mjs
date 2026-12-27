// 3.9.8 guard: fold labels keep 68px chevron clearance after menu padding.
import { readFileSync } from 'node:fs';
let pass=0; const ok=(c,m)=>{if(!c){console.error('FAIL',m);process.exit(1)}pass++};
for (const f of ['../src/invoicing/invoicing.css','../src/dashboard/dashboard.css']) {
  const css=readFileSync(new URL(f,import.meta.url),'utf8');
  const menuPad=css.lastIndexOf('.menu-pop .menu-act');
  const clear=css.lastIndexOf('.menu-pop .menu-export>summary{justify-content:flex-start;padding:var(--s-3) 68px');
  ok(clear>menuPad, f+' export summary 68px clearance after menu-act padding');
  ok(css.includes('.menu-pop .menu-export>summary>span{min-width:0'), f+' label wraps, never clips');
  ok(css.includes('min-width:min(280px'), f+' settings menu fits label');
}
const inv=readFileSync(new URL('../src/invoicing/invoicing.css',import.meta.url),'utf8');
ok(inv.includes('.void-reissue>summary,.deleted-invoices>summary{padding-right:68px}'),'invoicing void/deleted folds audited');
const dash=readFileSync(new URL('../src/dashboard/dashboard.css',import.meta.url),'utf8');
ok(dash.includes('.runner-check>summary,.goal-log>summary{padding-right:68px}'),'dashboard runner/goal folds audited');
console.log(`export-label ${pass}/${pass}`);
