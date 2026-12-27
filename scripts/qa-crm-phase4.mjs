import { chromium } from 'playwright';
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path'; import { mkdirSync } from 'node:fs';
const root=process.cwd()+'/dist-preview';
const out=process.env.HOME+'/workspace/your_files/virtual-office-preview-crm-phase4-3-8-4';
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
  await page.goto(base+'/demo/demo-ops.html#calendar',{waitUntil:'networkidle'});
  await page.evaluate(t=>{document.documentElement.dataset.theme=t;localStorage.setItem('dash-theme',t);},theme);
  await page.waitForTimeout(350);
  const cal=await page.evaluate(()=>{
    const pageEl=document.querySelector('.sp-page'),up=document.querySelector('.sp-upcoming');
    const rows=[...document.querySelectorAll('.sp-upcoming .sp-row')];
    const pr=pageEl.getBoundingClientRect(),ur=up.getBoundingClientRect();
    const tops=[...new Set(rows.map(r=>Math.round(r.getBoundingClientRect().top)))];
    const lefts=[...new Set(rows.map(r=>Math.round(r.getBoundingClientRect().left)))];
    return {dateBadges:document.querySelectorAll('.sp-tile-date').length,
      upcomingBelow:ur.top>=pr.bottom-1,upcomingWidth:Math.round(ur.width),pageWidth:Math.round(pr.width),
      rows:rows.length,rowLines:tops.length,rowColumns:lefts.length,
      overflow:document.documentElement.scrollWidth-innerWidth};
  });
  console.log(name,'calendar',JSON.stringify(cal),'errors',errors.length);
  if(cal.dateBadges)throw new Error(name+' date badges remain');
  if(!cal.upcomingBelow)throw new Error(name+' Next 3 days not below calendar');
  if(viewport.width>900&&cal.rows>2&&cal.rowColumns<2)throw new Error(name+' upcoming not horizontal');
  if(cal.overflow>0)throw new Error(name+' overflow '+cal.overflow);
  await page.locator('.sp-upcoming').scrollIntoViewIfNeeded(); await page.waitForTimeout(250);
  await page.screenshot({path:`${out}/${name}-calendar.png`});
  // CRM modal money + portal
  await page.locator('#crm-record').scrollIntoViewIfNeeded();
  await page.locator('[data-crm-open="co-harbor"]').click(); await page.waitForTimeout(350);
  const modal=await page.evaluate(()=>{const d=document.querySelector('#crm-dialog');
    return {open:d.open,text:d.textContent.includes('$400.00 paid')&&d.textContent.includes('founding claimed')
      &&d.textContent.includes('Private link active')&&d.textContent.includes('Client portal')};});
  console.log(name,'modal',JSON.stringify(modal));
  if(!modal.open||!modal.text)throw new Error(name+' modal money/portal missing');
  await page.screenshot({path:`${out}/${name}-modal.png`});
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  if(errors.length)throw new Error(name+' console '+errors.join(';'));
  await ctx.close();
};
await run('desktop-light',{width:1280,height:900},'light');
await run('desktop-dark',{width:1280,height:900},'dark');
await run('mobile-light',{width:390,height:844},'light');
await run('mobile-dark',{width:390,height:844},'dark');
await browser.close(); srv.close();
console.log('qa crm phase4 ok');
