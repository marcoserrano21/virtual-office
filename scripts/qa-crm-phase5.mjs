import { chromium } from 'playwright';
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path'; import { mkdirSync, renameSync, readdirSync } from 'node:fs';
const root=process.cwd()+'/dist-preview';
const out=process.env.HOME+'/workspace/your_files/virtual-office-preview-crm-phase5-3-8-5';
mkdirSync(out,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const srv=createServer(async(req,res)=>{let p=decodeURIComponent(new URL(req.url,'http://x').pathname);if(p.endsWith('/'))p+='index.html';try{const b=await readFile(join(root,p));res.writeHead(200,{'content-type':types[extname(p)]||'application/octet-stream','cache-control':'no-store'});res.end(b);}catch{res.writeHead(404);res.end('nf');}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${srv.address().port}`;
const browser=await chromium.launch();
const run=async(name,viewport,theme)=>{
  const ctx=await browser.newContext({viewport,recordVideo:name==='desktop-light'?{dir:out,size:viewport}:undefined});
  const page=await ctx.newPage(); const errors=[];
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(base+'/demo/demo-ops.html#crm',{waitUntil:'networkidle'});
  await page.evaluate(t=>{document.documentElement.dataset.theme=t;localStorage.setItem('dash-theme',t);},theme);
  await page.waitForTimeout(300);
  await page.locator('#crm-record').scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
  const seg=await page.evaluate(()=>({
    buttons:[...document.querySelectorAll('[data-crm-seg]')].map(b=>b.textContent.trim()),
    cards:document.querySelectorAll('#crm-cards .crm-card').length,
    reporting:document.querySelector('#crm-record').textContent.includes('Reporting'),
    overflow:document.documentElement.scrollWidth-innerWidth}));
  console.log(name,'segments',JSON.stringify(seg));
  if(seg.cards!==5||!seg.reporting||seg.overflow>0)throw new Error(name+' segments/reporting');
  await page.screenshot({path:`${out}/${name}-segments.png`});
  // Segment filter: Won -> only Harbor
  await page.locator('[data-crm-seg="won"]').click(); await page.waitForTimeout(200);
  const won=await page.evaluate(()=>[...document.querySelectorAll('#crm-cards .crm-card .title')].map(e=>e.textContent));
  console.log(name,'won filter',JSON.stringify(won));
  if(won.length!==1||won[0]!=='Harbor Dental')throw new Error(name+' won filter');
  await page.locator('[data-crm-seg="all"]').click(); await page.waitForTimeout(150);
  // Modal: timeline pagination, no scrollbar, fits viewport
  await page.locator('[data-crm-open="co-harbor"]').click(); await page.waitForTimeout(350);
  const m1=await page.evaluate(()=>{const d=document.querySelector('#crm-dialog');const cs=getComputedStyle(d);
    const r=d.getBoundingClientRect();
    return {open:d.open,overflowY:cs.overflowY,scrollH:d.scrollHeight,clientH:d.clientHeight,
      rows:document.querySelectorAll('.crm-tl-row').length,
      pager:document.querySelector('.crm-timeline .crm-pager')?.textContent.trim(),
      nextDisabled:document.querySelector('[data-crm-page="timeline:next"]')?.disabled,
      prevDisabled:document.querySelector('[data-crm-page="timeline:prev"]')?.disabled,
      fits:r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1,
      height:Math.round(r.height),viewportH:innerHeight};});
  console.log(name,'modal p1',JSON.stringify(m1));
  if(!m1.open||m1.rows!==6)throw new Error(name+' timeline first page not 6');
  if(m1.overflowY!=='hidden')throw new Error(name+' dialog overflow '+m1.overflowY);
  if(m1.scrollH>m1.clientH+1)throw new Error(name+' modal content clipped scrollH '+m1.scrollH+' clientH '+m1.clientH);
  if(!m1.fits)throw new Error(name+' modal does not fit viewport');
  if(m1.prevDisabled!==true||m1.nextDisabled!==false)throw new Error(name+' pager state p1');
  await page.screenshot({path:`${out}/${name}-modal.png`});
  const firstRow=await page.locator('.crm-tl-row').first().textContent();
  await page.locator('[data-crm-page="timeline:next"]').click(); await page.waitForTimeout(250);
  const m2=await page.evaluate(()=>({rows:document.querySelectorAll('.crm-tl-row').length,
    pager:document.querySelector('.crm-timeline .crm-pager')?.textContent.trim(),
    first:document.querySelector('.crm-tl-row')?.textContent,
    focused:document.activeElement?.dataset?.crmPage}));
  console.log(name,'modal p2',JSON.stringify(m2));
  if(m2.rows<1||m2.rows>6||m2.first===firstRow)throw new Error(name+' timeline page 2');
  await page.screenshot({path:`${out}/${name}-modal-page2.png`});
  // Page to end, next disabled
  for(let i=0;i<4;i++){const dis=await page.evaluate(()=>document.querySelector('[data-crm-page="timeline:next"]')?.disabled);
    if(dis)break; await page.locator('[data-crm-page="timeline:next"]').click(); await page.waitForTimeout(150);}
  const end=await page.evaluate(()=>({pager:document.querySelector('.crm-timeline .crm-pager')?.textContent.trim(),
    nextDisabled:document.querySelector('[data-crm-page="timeline:next"]')?.disabled,
    rows:document.querySelectorAll('.crm-tl-row').length}));
  console.log(name,'modal end',JSON.stringify(end));
  if(end.nextDisabled!==true)throw new Error(name+' pager end state');
  if(viewport.width<=560){await page.locator('[data-crm-page="sections:next"]').click();await page.waitForTimeout(200);
    const sec=await page.evaluate(()=>({visible:[...document.querySelectorAll('.crm-panel[data-sec]')].filter(e=>getComputedStyle(e).display!=='none').map(e=>e.querySelector('h4').textContent),
      scrollH:document.querySelector('#crm-dialog').scrollHeight,clientH:document.querySelector('#crm-dialog').clientHeight}));
    console.log(name,'sections p2',JSON.stringify(sec));
    if(!sec.visible.length||sec.scrollH>sec.clientH+1)throw new Error(name+' section page');
    await page.screenshot({path:`${out}/${name}-modal-sections.png`});}
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const closed=await page.evaluate(()=>({open:document.querySelector('#crm-dialog').open,
    focus:document.activeElement?.dataset?.crmOpen}));
  if(closed.open||closed.focus!=='co-harbor')throw new Error(name+' esc/focus return '+JSON.stringify(closed));
  if(errors.length)throw new Error(name+' console '+errors.join(';'));
  await ctx.close();
};
await run('desktop-light',{width:1280,height:900},'light');
await run('desktop-dark',{width:1280,height:900},'dark');
await run('mobile-light',{width:390,height:844},'light');
await run('mobile-dark',{width:390,height:844},'dark');
await run('mobile-short',{width:360,height:640},'dark');
await browser.close(); srv.close();
for(const f of readdirSync(out)) if(f.endsWith('.webm')) renameSync(join(out,f),join(out,'recording-crm-phase5.webm'));
console.log('qa crm phase5 ok');
