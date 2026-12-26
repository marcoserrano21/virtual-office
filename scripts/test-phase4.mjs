import {readFileSync} from 'node:fs';
const css=readFileSync('src/styles/calendar.css','utf8'), ts=readFileSync('src/spiral-calendar.ts','utf8'), demo=readFileSync('src/demo-ops/demo-ops.css','utf8'), gate=readFileSync('docs/FINAL-AUDIT-GATE.md','utf8');
const checks=[['cluster wrap',css.includes('.sp-stack{flex-wrap:wrap')],['multi shrink',css.includes('.sp-stack.is-multi .sp-tile-cell')],['crowded class',ts.includes('is-crowded')],['roll page anchored',css.includes('bottom:calc(100% - 8px)')],['no vh roll in phase4 block',!css.slice(css.indexOf('Phase 4')).includes('translateY(46vh)')],['portal contrast',demo.includes('#45433f')&&demo.includes('#d6d3cc')],['gate schedules',gate.includes('every 15m')],['gate never automate',gate.includes('Never automate')]];
let fail=0; for(const [n,ok] of checks){console.log((ok?'ok  ':'FAIL')+' '+n); if(!ok)fail++;}
if(fail)process.exit(1); console.log('phase4 guard pass');
