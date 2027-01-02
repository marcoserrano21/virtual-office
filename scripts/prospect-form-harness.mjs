import { chromium } from 'playwright'; import fs from 'node:fs';
const css=['src/styles/tokens.css','src/dashboard/dashboard.css','src/styles/debox.css','src/styles/board.css','src/styles/compact.css','src/styles/notes.css','src/styles/surfaces.css','src/styles/modal-system.css'].map(f=>fs.readFileSync(f,'utf8')).join('\n');
const html=fs.readFileSync('dashboard.html','utf8');
const dialog=html.match(/<dialog id="padd"[\s\S]*?<\/dialog>/)[0];
const page=theme=>`<!doctype html><html data-theme="${theme}"><head><meta charset="utf8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}body{background:var(--bg);color:var(--ink);font-family:sans-serif;margin:0;padding:24px}</style></head><body><h1>Dashboard · Work</h1><button class="btn btn-primary" id="open">Add prospect</button>${dialog}<script>document.getElementById('open').onclick=()=>document.getElementById('padd').showModal();document.querySelector('#padd [data-close]').onclick=()=>document.getElementById('padd').close();</script></body></html>`;
const out='/home/hatch/workspace/your_files/virtual-office-prospect-form/'; fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch(); const qa={console:[]};
for(const [name,w,h,theme,fc] of [['desktop-dark',1280,1000,'dark',false],['desktop-light',1280,1000,'light',false],['mobile390-dark',390,844,'dark',false],['mobile320-light',320,760,'light',false],['desktop-forced',1280,1000,'dark',true]]){
 const ctx=await b.newContext({viewport:{width:w,height:h},forcedColors:fc?'active':'none'});
 const p=await ctx.newPage();
 p.on('console',m=>{if(m.type()==='error')qa.console.push(name+': '+m.text())});
 await p.setContent(page(theme)); await p.click('#open'); await p.waitForTimeout(250);
 await p.screenshot({path:out+name+'.png'});
 qa[name]=await p.evaluate(()=>{
  const r=e=>{const x=e.getBoundingClientRect();return{top:+x.top.toFixed(1),bottom:+x.bottom.toFixed(1),left:+x.left.toFixed(1),right:+x.right.toFixed(1),w:+x.width.toFixed(1),h:+x.height.toFixed(1)}};
  const pairs=[...document.querySelectorAll('#padd .padd-grid')].map(g=>{
   const f=[...g.children].map(c=>({label:r(c.querySelector(':scope>span')),box:r(c.querySelector('input,select'))}));
   const rows={}; f.forEach((x,i)=>{(rows[Math.round(x.label.top)]??=[]).push(i)});
   return {fields:f,rowGroups:Object.values(rows),
     labelTopDelta:f.length>1?Math.abs(f[0].label.top-f[1].label.top):0,
     boxTopDelta:f.length>1?Math.abs(f[0].box.top-f[1].box.top):0,
     boxBottomDelta:f.length>1?Math.abs(f[0].box.bottom-f[1].box.bottom):0,
     boxHeights:f.map(x=>x.box.h)};});
  const controls=[...document.querySelectorAll('#padd .field input:not([type=checkbox]),#padd .field select')].map(r);
  const btns=[...document.querySelectorAll('#padd .goal-actions .btn')].map(r);
  const sw=document.querySelector('#padd .switch'),cb=sw.querySelector('input');
  const fold=document.querySelector('#padd .intl-fold'),fc2=getComputedStyle(fold);
  return {pairs,controlHeights:[...new Set(controls.map(c=>c.h))],
   buttonHeights:btns.map(x=>x.h),buttonTopDelta:Math.abs(btns[0].top-btns[1].top),
   checkboxCenterDelta:+Math.abs((r(cb).top+r(cb).h/2)-(r(sw).top+r(sw).h/2)).toFixed(1),
   intlBorders:{l:fc2.borderLeftWidth,r:fc2.borderRightWidth,t:fc2.borderTopWidth,b:fc2.borderBottomWidth},
   dialog:r(document.querySelector('#padd')),
   overflowX:Math.max(0,document.documentElement.scrollWidth-innerWidth)};});
 await ctx.close();
}
// recording frames: open, fill, expand intl, scroll, close
const p=await b.newPage({viewport:{width:900,height:1000}});
await p.setContent(page('dark')); await p.waitForTimeout(300);
const shots=[async()=>{},async()=>p.click('#open'),
 async()=>{await p.fill('#padd input[name=name]','Harbor Ceramics');await p.fill('#padd input[name=area]','Orlando');},
 async()=>p.click('#padd .intl-fold summary'),
 async()=>p.evaluate(()=>document.querySelector('#padd .goal-box').scrollBy(0,420)),
 async()=>p.keyboard.press('Escape')];
for(let i=0;i<shots.length;i++){await shots[i]();await p.waitForTimeout(450);await p.screenshot({path:out+'frame'+i+'.png'})}
fs.writeFileSync(out+'qa.json',JSON.stringify(qa,null,2)); console.log(JSON.stringify(qa,null,2)); await b.close();
