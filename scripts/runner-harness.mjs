import { chromium } from 'playwright'; import fs from 'node:fs';
const out='/home/hatch/workspace/your_files/virtual-office-runner-sync/'; fs.mkdirSync(out,{recursive:true});
const row=(s,l,r)=>`<li style="padding:14px 0;border-bottom:1px solid #8884"><strong>${s}</strong><br>${l}<br><span style="opacity:.75">${r}</span></li>`;
const page=theme=>`<!doctype html><html><head><meta charset="utf8"><style>body{font-family:sans-serif;margin:0;background:${theme==='dark'?'#141416':'#fff'};color:${theme==='dark'?'#f2f2f2':'#161616'}}main{max-width:720px;margin:auto;padding:24px}ul{list-style:none;padding:0}</style></head><body><main>
<h1>Auto-sync health</h1><p>Runner every 10 minutes. Records older than 15 minutes say so, plainly. Nothing sends.</p><ul>
${row('Fresh','Records 4m old','Runner checked in')}
${row('Stale','Records stale, 16m old, auto-sync overdue','Runner quiet 20m, check schedule')}
${row('Never','Records not synced yet','Runner not scheduled')}
</ul><button id="b" style="min-height:48px;padding:0 20px">Sync now</button> <span id="s" role="status"></span>
<script>document.getElementById('b').onclick=()=>document.getElementById('s').textContent='Sync requested, runner picks it up next run. Nothing sent.'</script>
</main></body></html>`;
const b=await chromium.launch(); const qa={console:[]};
for(const [name,w,h,theme] of [['desktop-dark',1280,800,'dark'],['desktop-light',1280,800,'light'],['mobile390-dark',390,844,'dark']]){
 const p=await b.newPage({viewport:{width:w,height:h}});
 p.on('console',m=>{if(m.type()==='error')qa.console.push(m.text())});
 await p.setContent(page(theme)); await p.click('#b');
 qa[name]={overflowX:await p.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)),status:await p.textContent('#s')};
 await p.screenshot({path:out+name+'.png'}); await p.close();
}
const p=await b.newPage({viewport:{width:1280,height:800}}); await p.setContent(page('dark'));
for(let i=0;i<3;i++){ if(i===1)await p.click('#b'); if(i===2)await p.evaluate(()=>scrollBy(0,200)); await p.waitForTimeout(400); await p.screenshot({path:out+'frame'+i+'.png'}); }
fs.writeFileSync(out+'qa.json',JSON.stringify(qa,null,2)); console.log(JSON.stringify(qa)); await b.close();
