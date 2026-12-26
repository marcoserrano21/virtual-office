import { chromium } from 'playwright';
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path'; import { mkdirSync } from 'node:fs';
const root=process.cwd()+'/dist-preview'; const out=process.env.HOME+'/workspace/your_files/virtual-office-preview-audit-phase6-3-7-5'; mkdirSync(out,{recursive:true});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const srv=createServer(async(req,res)=>{let p=decodeURIComponent(new URL(req.url,'http://x').pathname);if(p.endsWith('/'))p+='index.html';try{const b=await readFile(join(root,p));res.writeHead(200,{'content-type':types[extname(p)]||'application/octet-stream','cache-control':'no-store'});res.end(b);}catch{res.writeHead(404);res.end('nf');}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${srv.address().port}`;
const browser=await chromium.launch();
const probe=async(page,label)=>{
 const r=await page.evaluate(()=>{
  const cells=[...document.querySelectorAll('.sp-cell')];
  const pageEl=document.querySelector('.sp-page'), grid=document.querySelector('.sp-grid');
  const cs=e=>getComputedStyle(e);
  const bgs=[...new Set(cells.map(c=>cs(c).backgroundColor))];
  const cols=[...new Set(cells.map(c=>cs(c).color))];
  const before=cs(pageEl,'::before');
  const roll=document.querySelector('.sp-roll');
  return {theme:document.documentElement.dataset.theme||'auto',cells:cells.length,
   cellBgs:bgs,cellColors:cols,
   appearance:[...new Set(cells.map(c=>cs(c).appearance))],
   pageBg:cs(pageEl).backgroundColor,
   shadeZ:before.zIndex,gridZ:cs(grid).zIndex,gridPos:cs(grid).position,
   topAtCell:(()=>{const c=cells[15].getBoundingClientRect();const el=document.elementFromPoint(c.left+c.width/2,c.top+c.height/2);return el?el.className:'offscreen';})(),
   roll:roll?{opacity:cs(roll).opacity,visibility:cs(roll).visibility}:null,
   blackCells:cells.filter(c=>cs(c).backgroundColor==='rgb(0, 0, 0)').length,
   minContrast:(()=>{const lum=s=>{const m=s.match(/[\d.]+/g).map(Number);const f=v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4};return .2126*f(m[0])+.7152*f(m[1])+.0722*f(m[2])};
     return +Math.min(...cells.map(c=>{const a=lum(cs(c).color),b=lum(cs(c).backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)})).toFixed(2);})(),
   transparentCells:cells.filter(c=>cs(c).backgroundColor==='rgba(0, 0, 0, 0)').length,
   rowDateBadges:document.querySelectorAll('.sp-row .sp-tile-date').length,
   cellDateBadges:document.querySelectorAll('.sp-cell .sp-tile-date').length};
 });
 console.log(label,JSON.stringify(r));
 if(r.cells<28) throw new Error(label+' too few cells '+r.cells);
 if(r.minContrast<4.5) throw new Error(label+' unreadable cells contrast '+r.minContrast+' blackCells='+r.blackCells);
 if(r.transparentCells) throw new Error(label+' transparent cells '+r.transparentCells);
 if(r.rowDateBadges) throw new Error(label+' row icons still carry date badges '+r.rowDateBadges);
 if(r.gridZ!=='1'||!/sp-(cell|day-num|stack|tile)|offscreen/.test(r.topAtCell)) throw new Error(label+' overlay stacking shade='+r.shadeZ+' grid='+r.gridZ+' top='+r.topAtCell);
 return r;
};
const run=async(name,opts,setup)=>{
 const ctx=await browser.newContext({viewport:{width:390,height:844},...opts});
 const page=await ctx.newPage(); const errs=[]; page.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); page.on('pageerror',e=>errs.push(String(e)));
 await page.goto(base+'/demo/demo-ops.html#calendar',{waitUntil:'networkidle'});
 if(setup) await setup(page);
 await page.locator('#calendar').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
 await probe(page,name);
 await page.screenshot({path:`${out}/${name}.png`});
 console.log(name,'errors',errs.length); if(errs.length) throw new Error(name+' console '+errs.join(';'));
 await ctx.close();
};
await run('mobile-light',{colorScheme:'light'});
await run('mobile-dark',{colorScheme:'dark'});
await run('mobile-light-contrast',{colorScheme:'light',contrast:'more'});
await run('mobile-dark-contrast',{colorScheme:'dark',contrast:'more'});
await run('mobile-forced-colors',{colorScheme:'dark',forcedColors:'active'});
// Flip: roll must be visible mid-flip, invisible after it settles.
{
 const ctx=await browser.newContext({viewport:{width:390,height:844},colorScheme:'dark',recordVideo:{dir:out,size:{width:390,height:844}}});
 const page=await ctx.newPage();
 await page.goto(base+'/demo/demo-ops.html#calendar',{waitUntil:'networkidle'});
 await page.locator('#calendar').scrollIntoViewIfNeeded();
 await page.locator('[data-spiral-nav="next"]').click(); await page.waitForTimeout(180);
 const mid=await probe(page,'flip-mid');
 await page.screenshot({path:`${out}/flip-mid.png`});
 await page.waitForTimeout(900);
 const settled=await probe(page,'flip-settled');
 await page.screenshot({path:`${out}/flip-settled.png`});
 if(settled.roll && settled.roll.visibility!=='hidden') throw new Error('roll still visible after flip '+JSON.stringify(settled.roll));
 await page.locator('[data-spiral-nav="today"]').click(); await page.waitForTimeout(300);
 await page.locator('.sp-upcoming').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
 await probe(page,'upcoming-no-date-badges');
 await page.screenshot({path:`${out}/upcoming-no-date-badges.png`});
 console.log('flip roll mid',JSON.stringify(mid.roll),'settled',JSON.stringify(settled.roll));
 await ctx.close();
}
await browser.close(); srv.close(); console.log('qa phase6 ok');
