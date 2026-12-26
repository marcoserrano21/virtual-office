import { chromium } from 'playwright';
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join } from 'node:path';
const root=process.cwd()+'/dist-preview'; const out=process.env.HOME+'/workspace/your_files/virtual-office-preview-audit-phase3-3-7-2';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const srv=createServer(async(req,res)=>{let p=decodeURIComponent(new URL(req.url,'http://x').pathname);if(p.endsWith('/'))p+='index.html';try{const b=await readFile(join(root,p));res.writeHead(200,{'content-type':types[extname(p)]||'application/octet-stream'});res.end(b);}catch{res.writeHead(404);res.end('nf');}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r)); const base=`http://127.0.0.1:${srv.address().port}`;
const browser=await chromium.launch();
for(const [name,w,h,scheme] of [['desktop-light',1280,900,'light'],['desktop-dark',1280,900,'dark'],['mobile-light',390,844,'light'],['mobile-dark',390,844,'dark']]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},colorScheme:scheme,recordVideo:name==='desktop-light'?{dir:out,size:{width:w,height:h}}:undefined});
 const page=await ctx.newPage(); const errs=[]; page.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); page.on('pageerror',e=>errs.push(String(e)));
 await page.goto(base+'/demo/demo-ops.html#calendar',{waitUntil:'networkidle'});
 const center=await page.locator('.sp-row .sp-tile').first().evaluate(e=>{const t=e.getBoundingClientRect(),i=e.querySelector('.sp-tile-icon').getBoundingClientRect(),row=e.closest('.sp-row').getBoundingClientRect();return{dx:+(i.x+i.width/2-(t.x+t.width/2)).toFixed(2),dy:+(i.y+i.height/2-(t.y+t.height/2)).toFixed(2),rowDy:+(t.y+t.height/2-(row.y+row.height/2)).toFixed(2)}});
 console.log(name,'iconCenter',center,'errors',errs.length);
 if(Math.abs(center.dx)>1.5||Math.abs(center.dy)>2||Math.abs(center.rowDy)>1.5) throw new Error(name+' icon off-center '+JSON.stringify(center));
 await page.screenshot({path:`${out}/${name}.png`});
 if(name==='desktop-light'){
   await page.locator('[data-spiral-nav="next"]').click();
   await page.waitForTimeout(260); await page.screenshot({path:`${out}/flip-mid.png`});
   const roll=await page.locator('.sp-roll').count(); console.log('roll present mid-flip',roll);
   await page.waitForTimeout(700); await page.screenshot({path:`${out}/flip-january.png`});
   await page.locator('#portal').scrollIntoViewIfNeeded(); await page.screenshot({path:`${out}/portal.png`});
 }
 await ctx.close();
}
await browser.close(); srv.close(); console.log('qa phase3 ok');
