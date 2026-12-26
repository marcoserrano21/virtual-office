
import { chromium } from 'playwright';
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path'; import { mkdirSync } from 'node:fs';
const root=process.cwd()+'/dist-preview'; const out=process.env.HOME+'/workspace/your_files/virtual-office-preview-audit-phase5-3-7-4'; mkdirSync(out,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const srv=createServer(async(req,res)=>{let p=decodeURIComponent(new URL(req.url,'http://x').pathname);if(p.endsWith('/'))p+='index.html';try{const b=await readFile(join(root,p));res.writeHead(200,{'content-type':types[extname(p)]||'application/octet-stream'});res.end(b);}catch{res.writeHead(404);res.end('nf');}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${srv.address().port}`;
const browser=await chromium.launch();
const probe=async(page,label)=>{
 const r=await page.evaluate(()=>{
  const lum=c=>{const m=c.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2])};
  const ratio=(a,b)=>{const x=lum(a),y=lum(b);return +(((Math.max(x,y)+.05)/(Math.min(x,y)+.05))).toFixed(2)};
  const cs=s=>getComputedStyle(document.querySelector(s));
  const page=cs('.sp-page'),cell=cs('.sp-cell'),nav=cs('.sp-nav-btn'),today=cs('.sp-today-btn'),filt=cs('.sp-filter[aria-pressed="true"]'),row=cs('.sp-row'),sheet=document.querySelector('.sp-sheet')?cs('.sp-sheet'):null;
  return {theme:document.documentElement.dataset.theme,pageBg:page.backgroundColor,
   date:ratio(cell.color,page.backgroundColor),nav:ratio(nav.color,nav.backgroundColor),
   todayBtn:ratio(today.color,today.backgroundColor),filter:ratio(filt.color,filt.backgroundColor),
   row:ratio(row.color,row.backgroundColor),sheet:sheet?ratio(sheet.color,sheet.backgroundColor):null,
   toggleVisible:!!document.querySelector('[data-theme-set="dark"]')?.offsetParent};
 });
 console.log(label,JSON.stringify(r));
 for(const k of ['date','nav','todayBtn','filter','row','sheet']) if(r[k]!==null&&r[k]<4.5) throw new Error(label+' contrast '+k+' '+r[k]);
 if(!r.toggleVisible) throw new Error(label+' toggle not visible');
 return r;
};
for(const [name,w,h,scheme] of [['desktop-light',1280,900,'light'],['desktop-dark',1280,900,'dark'],['mobile-light',390,844,'light'],['mobile-dark',390,844,'dark']]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},colorScheme:scheme,recordVideo:name==='desktop-dark'?{dir:out,size:{width:w,height:h}}:undefined});
 const page=await ctx.newPage(); const errs=[]; page.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); page.on('pageerror',e=>errs.push(String(e)));
 await page.goto(base+'/demo/demo-ops.html#calendar',{waitUntil:'networkidle'});
 await page.locator('#calendar').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
 await probe(page,name+' auto');
 await page.screenshot({path:`${out}/${name}.png`});
 // open a day with events -> day dialog theme
 await page.locator('.sp-cell.is-today').click(); await page.waitForTimeout(350);
 await page.locator('.sp-sheet').scrollIntoViewIfNeeded().catch(()=>{});
 await probe(page,name+' day-dialog');
 await page.screenshot({path:`${out}/${name}-day.png`});
 if(name==='desktop-dark'){
   await page.evaluate(()=>window.scrollTo(0,0)); await page.waitForTimeout(200);
   await page.screenshot({path:`${out}/toggle-dark.png`});
   await page.locator('[data-theme-set="light"]').click(); await page.waitForTimeout(250);
   await page.locator('#calendar').scrollIntoViewIfNeeded(); await probe(page,'toggle->light in dark OS');
   await page.screenshot({path:`${out}/toggle-light.png`});
   await page.locator('[data-theme-set="dark"]').click(); await page.waitForTimeout(250);
   await probe(page,'toggle->dark');
 }
 console.log(name,'errors',errs.length); if(errs.length) throw new Error(name+' console '+errs.join(';'));
 await ctx.close();
}
await browser.close(); srv.close(); console.log('qa phase5 ok');
