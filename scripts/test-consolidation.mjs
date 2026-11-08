// Real OfficeState queries exercised against isolated in-memory SQLite (not production).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
registerHooks({
  resolve(spec,ctx,next) {
    if(spec==='cloudflare:workers') return {url:'test:cloudflare',shortCircuit:true};
    try{return next(spec,ctx);}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND'&&/^\.{1,2}\//.test(spec)&& !/\.[a-z]+$/i.test(spec))return next(spec+'.ts',ctx);throw e;}
  },
  load(url,ctx,next){if(url.endsWith('/src/sim.ts'))return {format:'module',source:transformSync(readFileSync(new URL(url),'utf8'),{loader:'ts',format:'esm'}).code,shortCircuit:true};if(url==='test:cloudflare')return {format:'module',source:'export class DurableObject {}',shortCircuit:true};return next(url,ctx);}
});
const {OfficeState}=await import('../worker/office-state.ts');
const {TEAM,ROSTER,byKey,directReports,collaborators}=await import('../src/team.ts');
const {parseWith,planGatherings}=await import('../src/with.ts');
const {needsOf,withoutLeads,filterCounts}=await import('../src/status-view.ts');
const {classify}=await import('../src/freshness.ts');
const {etMidnight}=await import('../src/time.ts');
const id=k=>byKey(k).botId;
const now=Date.UTC(2026,10,7,23), hour=3600000;
function office(){
 const db=new DatabaseSync(':memory:');
 const sql={exec(query,...args){const stmt=db.prepare(query);let rows=[];
 if(stmt.columns().length) rows=stmt.all(...args);else stmt.run(...args);
 return {toArray:()=>rows,one:()=>{assert.equal(rows.length,1);return rows[0];},[Symbol.iterator]:()=>rows[Symbol.iterator]()};}};
 return {db,sql,o:new OfficeState({storage:{sql}}, {})};
}
let n=0,fails=0;
async function t(name,fn){n++;try{await fn();console.log('ok  ',name);}catch(e){fails++;console.log('FAIL',name,e.message);}}
await t('historical scenery records stay in SQLite but not operational snapshots, waiting, today, history or health',async()=>{
 const {db,sql,o}=office();
 await o.setStatus(id('denji'),'waiting','Archived wait',now-hour*25);
 await o.setStatus(id('chrome'),'error','Archived error',now-hour);
 await o.setStatus(id('killua'),'working','Active work',now-hour*3);
 const before=sql.exec('SELECT * FROM status ORDER BY bot_id').toArray();
 const s=await o.snapshot(now),w=await o.waiting(now);
 assert.equal(s.bots.length,10); assert.ok(s.bots.every(b=>ROSTER.ids.has(b.botId)));
 assert.equal(w.waiting.length,0);assert.equal(s.today.error.length,0);assert.equal(s.history.length,1);
 assert.equal(s.feed.lastPush,now-hour*3);assert.equal(s.feed.healthy,false);
 assert.deepEqual(sql.exec('SELECT * FROM status ORDER BY bot_id').toArray(),before);
 assert.equal(sql.exec('SELECT * FROM history').toArray().length,3);db.close();
});
await t('scenery archival history survives normal active status pruning',async()=>{
 const {db,sql,o}=office();await o.setStatus(id('denji'),'waiting','Archive',now-hour*24*20);
 await o.setStatus(id('killua'),'working','Active',now);
 assert.equal(sql.exec('SELECT * FROM history WHERE bot_id = ?',id('denji')).toArray().length,1);db.close();
});
await t('active waiting, error replacement, since, heartbeats and usage retain behavior',async()=>{
 const {db,o}=office();await o.setStatus(id('yor'),'waiting','Draft ready',now-hour*5);
 await o.setStatus(id('yor'),'waiting','Draft still ready',now-hour);
 const w=await o.waiting(now);assert.equal(w.waiting[0].since,now-hour*5);assert.equal(w.waiting[0].level,1);
 await o.setStatus(id('levi'),'error','Test failure',now-hour*24*10);
 assert.equal((await o.snapshot(now)).bots.find(b=>b.botId===id('levi')).state,'error');
 await o.setStatus(id('levi'),'working','Tests fixed',now-1000);
 const s=await o.snapshot(now);await o.heartbeat(now);await o.setUsage({percentLeft:50,resetsAt:now+hour,readAt:now},now);
 const s2=await o.snapshot(now);assert.equal(s2.feed.lastPush,s.feed.lastPush);
 assert.deepEqual(s2.bots,s.bots);assert.equal(s2.bots.find(b=>b.botId===id('levi')).since,now-1000);db.close();
});
await t('blocked, meeting and handoff reject scenery targets, retain valid active targets',()=>{
 for(const mode of ['blockedOn','meeting','handoff'])assert.equal(parseWith(`${mode}:${id('chrome')}`,id('levi'),ROSTER).ok,false);
 assert.equal(parseWith(`blockedOn:${id('gojo')}`,id('levi'),ROSTER).ok,true);
 assert.equal(parseWith(`handoff:${id('lelouch')}`,id('levi'),ROSTER).ok,true);
 assert.equal(parseWith(`blockedOn:${id('levi')}`,id('levi'),ROSTER).ok,false);
 assert.equal(parseWith('blockedOn:marco',id('levi'),ROSTER).ok,false);
 assert.equal(parseWith(`blockedOn:${id('gojo')},${id('yor')}`,id('levi'),ROSTER).ok,false);
});
await t('scenery is not a routing report or collaborator',()=>{
 for(const m of TEAM.filter(m=>!m.scenery)){
 assert.ok(directReports(m).every(b=>!b.scenery));assert.ok(collaborators(m).every(b=>!b.scenery));}
});
await t('read-side defense excludes scenery from banners, filters and today lists',()=>{
 const excluded=new Set(TEAM.filter(m=>m.scenery||m.lead).map(m=>m.botId));
 const snap=withoutLeads({bots:[{botId:id('denji'),state:'waiting',updatedAt:now-hour*25},{botId:id('chrome'),state:'error',updatedAt:now-hour},{botId:id('yor'),state:'waiting',updatedAt:now-hour*5}],history:[],today:{done:[],waiting:[id('denji'),id('yor')],error:[id('chrome')]}},excluded);
 const needs=needsOf(snap.bots,now,true);assert.equal(needs.errors.length,0);assert.equal(needs.queue.length,1);
 const c=filterCounts(snap.bots.map(b=>classify(b,now,etMidnight(now)).kind),true);assert.equal(c.waiting,1);assert.equal(c.error,0);
 assert.deepEqual(snap.today.waiting,[id('yor')]);assert.deepEqual(snap.today.error,[]);
});
await t('simulation ignores explicit scenery meeting and handoff targets',async()=>{
 const {Simulation}=await import('../src/sim.ts');const changes=[];const sim=new Simulation((id)=>changes.push(id));
 try {sim.start(new Map());changes.length=0;sim.meet('chrome');sim.handoff('kafka');assert.equal(changes.length,0);}
 finally{sim.stop();}
});
await t('smaller active simulation pool does not overwrite a staged handoff before the walk can finish',async()=>{
 const {Simulation}=await import('../src/sim.ts');const sim=new Simulation(()=>{});
 try{sim.start(new Map());for(let i=0;i<8;i++)sim.step();sim.meet('lelouch');sim.handoff('yor');
  for(let i=0;i<20;i++){sim.step();assert.deepEqual(sim.states.get(id('yor')).with,{mode:'handoff',ids:[id('killua')]});}
 }finally{sim.stop();}
});
await t('explicit simulated handoff replaces an already protected done handoff',async()=>{
 const {Simulation}=await import('../src/sim.ts');const sim=new Simulation(()=>{});
 try{sim.start(new Map());sim.handoff('yor','done');assert.equal(sim.states.get(id('yor')).state,'done');sim.handoff('yor','waiting');assert.equal(sim.states.get(id('yor')).state,'waiting');}
 finally{sim.stop();}
});
console.log(`\nConsolidation: ${n-fails}/${n} passed`);if(fails)process.exitCode=1;
