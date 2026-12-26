import {readFileSync} from 'node:fs';
const cal=readFileSync('src/styles/calendar.css','utf8'),prev=readFileSync('scripts/build-preview.mjs','utf8'),sp=readFileSync('src/spiral-calendar.ts','utf8');
const checks=[
 ['cells explicit themed bg',cal.includes('.sp-cell{background-color:var(--sp-surface);color:var(--sp-ink)}')],
 ['native button chrome off',cal.includes('-webkit-appearance:none;appearance:none;background-image:none;opacity:1')],
 ['shade under content',cal.includes('.sp-page::before{z-index:0}')&&cal.includes('.sp-head,.sp-dow,.sp-grid{position:relative;z-index:1}')],
 ['roll invisible unless animating',cal.includes('.sp-roll{z-index:2;opacity:0;visibility:hidden}')],
 ['contrast no pure black page',!cal.includes('--sp-surface:#000000')&&cal.includes('--sp-surface:#161618')],
 ['forced colors cells',cal.includes('.sp-cell{background:Canvas;color:CanvasText}')],
 ['cache split html vs assets',prev.includes("'/demo/*.html'")&&prev.includes("'/demo/assets/*'")&&!prev.includes("'  Cache-Control: no-store',\n  // 3.6.0")],
 ['row icons no date badge, cell icons keep',sp.includes("const date = size === 'cell'")],
];
let fail=0;for(const[n,ok]of checks){console.log((ok?'ok  ':'FAIL')+' '+n);if(!ok)fail++;}
if(fail)process.exit(1);console.log('phase6 guard pass');
