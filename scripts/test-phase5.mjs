import {readFileSync} from 'node:fs';
const cal=readFileSync('src/styles/calendar.css','utf8'),demo=readFileSync('src/demo-ops/demo-ops.css','utf8'),html=readFileSync('demo-ops.html','utf8'),main=readFileSync('src/demo-ops/main.ts','utf8');
const checks=[
 ['dark sp tokens',cal.includes('html[data-theme="dark"] .sp-wrap{--sp-surface:#1c1c1f')],
 ['light sp tokens',cal.includes('html[data-theme="light"] .sp-wrap{--sp-surface:#ffffff')],
 ['os dark sp tokens',cal.includes('html:not([data-theme="light"]) .sp-wrap')],
 ['no solid black dark page',cal.indexOf('--sp-surface:#000')>cal.indexOf('@media (prefers-contrast:more){\n  html[data-theme="dark"] .sp-wrap')],
 ['day dialog themed',cal.includes('.sp-page,.sp-sheet,.sp-upcoming{color:var(--sp-ink)}')],
 ['sample tokens',demo.includes('html[data-theme="dark"]{color-scheme:dark;--bg:var(--c-char)')],
 ['toggle visible',html.includes('data-theme-set="dark"')&&html.includes('theme-seg')],
 ['toggle wired',main.includes('initTheme()')],
];
let fail=0;for(const[n,ok]of checks){console.log((ok?'ok  ':'FAIL')+' '+n);if(!ok)fail++;}
if(fail)process.exit(1);console.log('phase5 guard pass');
