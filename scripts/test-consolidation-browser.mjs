// Local-only browser regressions with hostile archival rows injected into the read response.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { TEAM, byKey } from '../src/team.ts';
const activeN = TEAM.filter(m => !m.lead && !m.scenery).length;
const sceneryN = TEAM.filter(m => m.scenery).length;
if (activeN !== 11 || sceneryN !== 16) throw new Error(`expected 11 active and 16 scenery, got ${activeN}/${sceneryN}`);
const base=process.env.BASE||'http://127.0.0.1:8797';
const SHOTS=process.env.SHOTS_DIR||'/tmp/office-shots/v3'; mkdirSync(SHOTS,{recursive:true}); // never in the repo
if(!['localhost','127.0.0.1'].includes(new URL(base).hostname))throw new Error('localhost only');
const pw=readFileSync(new URL('../.dev.vars',import.meta.url),'utf8').match(/^SITE_PASSWORD=(.*)$/m)[1].trim().replace(/^"|"$/g,'');
const browser=await chromium.launch({executablePath:existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const results=[];let n=0,fails=0;
for(const view of [{name:'desktop',viewport:{width:1440,height:900}},{name:'phone',viewport:{width:390,height:844},isMobile:true,hasTouch:true}]){
 const ctx=await browser.newContext(view),page=await ctx.newPage();let pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));
 await page.goto(base+'/login');await page.fill('#pw',pw);
 await Promise.all([page.waitForURL(u=>u.pathname==='/'),page.click('button[type=submit]')]);
 const now=Date.now(),id=k=>byKey(k).botId;
 const bots=TEAM.filter(m=>!m.lead).map(m=>({botId:m.botId,state:'idle',line:'',updatedAt:null,since:null,stale:false,with:null}));
 for(const [key,state,h] of [['chrome','error',1],['denji','waiting',25],['yor','waiting',5],['levi','blocked',1]])Object.assign(bots.find(b=>b.botId===id(key)),{state,line:'Local injected fixture',updatedAt:now-h*3600000,since:now-h*3600000,with:key==='levi'?{mode:'blocked',ids:[id('gojo')]}:null});
 const snap={now,bots,history:[{botId:id('chrome'),state:'error',from:'working',line:'Archive',at:now}],today:{since:now-86400000,done:[],error:[id('chrome')],waiting:[id('denji'),id('yor')]},historySince:now-86400000,usage:null,feed:{lastPush:now-3600000,lastUsagePush:null,lastHeartbeat:now,watchingSince:now-86400000,silentForMs:3600000,healthy:true}};
 await page.route('**/api/state',r=>r.fulfill({json:snap}));
 await page.goto(base+'/?perf=fixed');await page.waitForFunction(()=>window.__office?.ready(),null,{timeout:120000});
 await page.waitForFunction(()=>document.querySelectorAll('#roster-list li').length===28);
 async function t(name,fn){n++;try{await fn();results.push({view:view.name,name,pass:true});console.log('ok',view.name,name);}catch(e){fails++;results.push({view:view.name,name,pass:false,error:e.message});console.log('FAIL',view.name,name,e.message);}}
 await t('all 27 bots plus Marco rendered, including Levi and Chrome',async()=>{const rects=await page.evaluate(()=>window.__office.botRects());assert.equal(rects.length,28);assert.ok(rects.some(r=>r.name==='Levi'));assert.ok(rects.some(r=>r.name==='Chrome'));assert.equal(await page.locator('#tags .tag').count(),28);});
 await t('roster labels 16 scenery entries and counts only 11 active',async()=>{assert.equal(await page.locator('#roster-list li').count(),28);assert.equal(await page.locator('#roster-list li').filter({hasText:'Scenery · archival'}).count(),sceneryN);assert.equal(await page.locator('[data-filter=working] .n, [data-filter=waiting] .n, [data-filter=blocked] .n, [data-filter=error] .n, [data-filter=idle] .n, [data-filter=none] .n').evaluateAll(els=>els.reduce((s,e)=>s+Number(e.textContent||0),0)),activeN);});
 await t('archival waiting/error cannot trigger active banner or feed',async()=>{const text=await page.locator('#needs').textContent();assert.ok(text.includes('Yor'));assert.ok(!text.includes('Chrome')&&!text.includes('Denji'));assert.ok(!(await page.locator('#feed-list').textContent()).includes('Chrome'));});
 await t('filters exclude all scenery, including idle/no-update matches',async()=>{
  assert.equal(await page.locator('[data-filter=waiting] .n').textContent(),'1');assert.equal(await page.locator('[data-filter=error] .n').textContent(),'0');
  await page.click('[data-filter=waiting]');assert.equal(await page.locator('#tags .tag:not(.faded)').count(),1);
  await page.click('[data-filter=waiting]');await page.click('[data-filter=none]');assert.equal(await page.locator('#tags .tag:not(.faded)').count(),activeN - 2);
  await page.click('[data-filter=none]');
 });
 await t('long active role cards fit; Levi and scenery cards remain accessible',async()=>{
  for(const key of ['levi','jinwoo','yor','killua','chrome']){
   const m=byKey(key);await page.evaluate(botId=>window.__office.openCard(botId),m.botId);
   await page.waitForFunction(botId=>window.__office.cardFor()===botId,m.botId);await page.waitForTimeout(150);
   const el=page.locator('#card');assert.ok((await el.textContent()).includes(m.title));
   if(key==='chrome'){assert.equal((await el.locator('[data-updated]').textContent()).trim(),'No operational status (scenery)');assert.ok(!(await el.textContent()).includes('never sent a status'));}
   const fit=await el.evaluate(e=>{const r=e.getBoundingClientRect();return r.x>=-1&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1;});assert.ok(fit,key);
   if(['levi','chrome'].includes(key))await page.screenshot({path:`${SHOTS}/v3-final-${view.name}-${key}.png`});
   await page.click('#card [data-close]');
  }
 });
 await t('simulation moves scenery visually while the active summary stays at 11 bots',async()=>{
  const sceneryIds=TEAM.filter(m=>m.scenery).map(m=>m.botId);
  await page.$eval('#sim-btn',b=>b.click());
  assert.equal(await page.$eval('#sim-label',e=>e.hidden),false);
  await page.waitForFunction(ids=>ids.every(id=>{const r=window.__office.botRects().find(x=>x.botId===id);return r&&r.state!=='idle';}),sceneryIds);
  assert.equal(await page.locator('#summary').count(),0); // 2.3 (spec 1.12): no summary line
  const needs=await page.$$eval('#needs [data-bot]',els=>els.map(e=>e.dataset.bot));
  for(const id of sceneryIds)assert.equal(needs.includes(id),false);
  await page.evaluate(()=>{window.__office.simMeet('chrome');window.__office.simHandoff('izuku');});
  await page.$eval('#sim-btn',b=>b.click());
  assert.equal(await page.$eval('#sim-label',e=>e.hidden),true);
  await page.waitForFunction(ids=>ids.every(id=>window.__office.botRects().find(r=>r.botId===id).state==='idle'),sceneryIds);
 });
 await t('active simulated meeting and explicit handoff reach their seats',async()=>{
  await page.evaluate(()=>window.__office.simMeet('lelouch'));
  await page.waitForFunction(()=>window.__office.gathering().filter(g=>g.kind==='meeting'&&!g.walking).length>=4,null,{timeout:60000});
  await page.evaluate(()=>window.__office.simHandoff('yor'));
  await page.waitForFunction(botId=>window.__office.gathering().some(g=>g.botId===botId&&g.kind==='visit'&&!g.walking),id('yor'),{timeout:60000});
  await page.$eval('#sim-btn',b=>b.click());
 });
 await t('no browser runtime errors',async()=>assert.deepEqual(pageErrors,[]));
 await ctx.close();
}
await browser.close();writeFileSync(`${SHOTS}/v3-consolidation-browser.json`,JSON.stringify({base,results,passed:n-fails,total:n},null,2));
console.log(`Browser consolidation: ${n-fails}/${n} passed (local)`);if(fails)process.exitCode=1;
