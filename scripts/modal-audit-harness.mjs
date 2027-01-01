import { chromium } from 'playwright'; import fs from 'node:fs';
const css=['src/styles/tokens.css','src/dashboard/dashboard.css','src/styles/debox.css','src/styles/board.css','src/styles/compact.css','src/styles/notes.css','src/styles/surfaces.css','src/styles/modal-system.css'].map(f=>fs.readFileSync(f,'utf8')).join('\n');
const chev='<span class="fold-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>';
const fold=(t,h,b,open='')=>`<details class="score-fold"${open}><summary class="fold-summary"><span class="fold-label"><span class="fold-title">${t}</span><span class="fold-hint">${h}</span></span>${chev}</summary><div class="score-fold-body">${b}</div></details>`;
const page=theme=>`<!doctype html><html data-theme="${theme}"><head><meta charset="utf8"><style>${css}body{background:var(--bg);color:var(--ink);font-family:sans-serif;margin:0}.wrap{max-width:760px;margin:auto;padding:24px}</style></head><body><main class="wrap">
<h1>Work · Pipeline</h1>
${fold('This week','Full week and past weeks',fold('This week in full','Week of Dec 28, 2026 · outstanding $0.00','<p>Paid only.</p>')+fold('Past weeks','3 active of the last 8 weeks','<p>History rows.</p>'),' open')}
<button class="btn btn-primary" id="open">Dauntless Computers</button>
<dialog id="drawer" class="drawer"><div class="drawer-panel">
<div class="drawer-head"><div class="drawer-titles"><span class="drawer-kind">Prospect</span><h2>Dauntless Computers</h2></div><button class="btn icon" data-close aria-label="Close">×</button></div>
<div class="drawer-scroll">
<section class="drawer-sect"><h3 class="drawer-sect-h">Summary</h3><ul><li><strong>Leak:</strong> own site unreachable, ordering and contact down</li><li><strong>Offer:</strong> $400 Founding Discovery, preview plus plan</li><li><strong>Next:</strong> follow up Jan 2 if no reply</li></ul></section>
<section class="drawer-sect"><h3 class="drawer-sect-h">Notes</h3><ul><li><strong>Evidence:</strong> site checked Dec 29, 2026</li><li><strong>Source:</strong> direct site visit</li></ul></section>
${fold('History','3 entries','<div class="timeline-row">Dec 30 · Outreach sent</div><div class="timeline-row">Dec 29 · Demo built</div><div class="timeline-row">Dec 28 · Researched</div>',' open')}
${fold('Message thread','1 logged','<p class="note">Outreach email logged Dec 30, 2026. Reply pending.</p>')}
</div>
<div class="drawer-foot"><button class="btn btn-primary">Generate Proposal…</button> <button class="btn">Log message</button>
<p class="note">Records and drafts only, nothing sends from here; approved sends go out by email or LinkedIn.</p></div>
</div></dialog></main>
<script>document.getElementById('open').onclick=()=>document.getElementById('drawer').showModal();
document.querySelector('[data-close]').onclick=()=>document.getElementById('drawer').close();</script></body></html>`;
const out='/home/hatch/workspace/your_files/virtual-office-modal-audit/'; fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch(); const qa={console:[]};
for(const [name,w,h,theme] of [['desktop-dark',1280,900,'dark'],['desktop-light',1280,900,'light'],['mobile390-dark',390,844,'dark'],['mobile320-light',320,700,'light']]){
 const p=await b.newPage({viewport:{width:w,height:h}});
 p.on('console',m=>{if(m.type()==='error')qa.console.push(m.text())});
 await p.setContent(page(theme)); await p.waitForTimeout(200);
 await p.click('#open'); await p.waitForTimeout(250);
 await p.screenshot({path:out+name+'-drawer.png'});
 qa[name]=await p.evaluate(()=>{
  const bad=[];
  document.querySelectorAll('.score-fold,.drawer-sect,.timeline-row,.score-fold-body,.drawer-foot,.fold-summary').forEach(e=>{
   const c=getComputedStyle(e);
   for(const s of ['borderLeftWidth','borderRightWidth','borderTopWidth'])
    if(parseFloat(c[s])>0) bad.push(e.className+':'+s+'='+c[s]);});
  const disc=document.querySelector('#drawer .fold-chev'),svg=disc.querySelector('svg');
  const d=disc.getBoundingClientRect(),s=svg.getBoundingClientRect();
  const sect=document.querySelector('.drawer-sect'),sc=getComputedStyle(sect);
  return{sideTopBorders:bad,sectionBottom:sc.borderBottomWidth,
   chevronOffsetX:+(((s.left+s.width/2)-(d.left+d.width/2)).toFixed(2)),
   chevronOffsetY:+(((s.top+s.height/2)-(d.top+d.height/2)).toFixed(2)),
   disc:[Math.round(d.width),Math.round(d.height)],
   overflowX:Math.max(0,document.documentElement.scrollWidth-innerWidth)};});
 await p.keyboard.press('Escape'); await p.screenshot({path:out+name+'-board.png'}); await p.close();
}
const p=await b.newPage({viewport:{width:1280,height:900}}); await p.setContent(page('dark'));
const steps=[async()=>{},async()=>p.click('#open'),async()=>p.evaluate(()=>document.querySelector('.drawer-scroll').scrollBy(0,300)),
 async()=>p.evaluate(()=>{const f=document.querySelectorAll('#drawer details')[1];f.open=true}),
 async()=>p.keyboard.press('Escape')];
for(let i=0;i<steps.length;i++){await steps[i]();await p.waitForTimeout(400);await p.screenshot({path:out+'frame'+i+'.png'})}
fs.writeFileSync(out+'qa.json',JSON.stringify(qa,null,2)); console.log(JSON.stringify(qa,null,2)); await b.close();
