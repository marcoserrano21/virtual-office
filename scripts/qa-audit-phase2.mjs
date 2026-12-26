import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
const root=process.cwd()+'/dist-preview';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const srv=createServer(async(req,res)=>{let p=decodeURIComponent(new URL(req.url,'http://x').pathname);if(p.endsWith('/'))p+='index.html';try{const b=await readFile(join(root,p));res.writeHead(200,{'content-type':types[extname(p)]||'application/octet-stream'});res.end(b);}catch{res.writeHead(404);res.end('nf');}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${srv.address().port}`;
const browser=await chromium.launch();
for(const [name,w,h] of [['desktop',1280,900],['mobile',390,844]]){
 const page=await browser.newPage({viewport:{width:w,height:h}});const errs=[];page.on('console',m=>{if(m.type()==='error')errs.push(m.text())});page.on('pageerror',e=>errs.push(String(e)));
 await page.goto(base+'/demo/demo-ops.html#calendar',{waitUntil:'networkidle'});
 const text=await page.locator('body').innerText();
 if(!text.includes('no live runner'))throw new Error(name+' sample wording missing');
 if(text.includes('Live · checked'))throw new Error(name+' live wording present');
 const ring=await page.locator('.sp-ring').first().evaluate(e=>{const c=getComputedStyle(e);return{left:c.borderLeftColor,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}});
 console.log(name,ring,'errors',errs.length);
 await page.screenshot({path:`${process.env.HOME}/workspace/your_files/virtual-office-preview-audit-phase2-3-7-1/${name}.png`,fullPage:false});
 await page.close();
}
await browser.close();srv.close();
