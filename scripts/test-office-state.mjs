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
const {TEAM,ROSTER,byKey,directReports,collaborators,isActiveBot,ACTIVE_BOT_IDS}=await import('../src/team.ts');
const {parseWith,planGatherings}=await import('../src/with.ts');
const {needsOf,withoutLeads,filterCounts,summaryLine}=await import('../src/status-view.ts');
const {classify}=await import('../src/freshness.ts');
const {etMidnight}=await import('../src/time.ts');
const {feedHealth}=await import('../worker/feed.ts');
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
 assert.equal(s.bots.length,12); // Iggy active since 3.5.1
 assert.ok(s.bots.some(b=>b.botId===id('ayanokoji'))); assert.ok(s.bots.every(b=>ROSTER.ids.has(b.botId)));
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
 assert.equal(parseWith(`blockedOn:${id('ayanokoji')}`,id('levi'),ROSTER).ok,true);
 assert.equal(parseWith(`meeting:${id('ayanokoji')}`,id('levi'),ROSTER).ok,true);
 assert.equal(parseWith(`handoff:${id('lelouch')}`,id('ayanokoji'),ROSTER).ok,true);
 assert.equal(parseWith(`handoff:${id('lelouch')}`,id('levi'),ROSTER).ok,true);
 assert.equal(parseWith(`blockedOn:${id('chrome')}`,id('ayanokoji'),ROSTER).ok,false);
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
await t('simulation animates every scenery bot, including a scenery-only meeting and handoff',async()=>{
 const {Simulation}=await import('../src/sim.ts');
 const seen=new Set();
 const sim=new Simulation((botId)=>seen.add(botId));
 const scenery=TEAM.filter(m=>m.scenery);
 const active=TEAM.filter(isActiveBot);
 const visualOrder=TEAM.filter(m=>!m.lead).map(m=>m.botId);
 const activeOrder=active.map(m=>m.botId);
 try{
  sim.start(new Map());
  assert.equal(sim.running,true);
  assert.equal(sim.states.has('marco'),false);
  for(const m of [...scenery,...active]){
   const st=sim.states.get(m.botId);
   assert.ok(st&&st.state!=='idle',`${m.key} should leave idle when Simulate work starts`);
   assert.ok(seen.has(m.botId),m.key);
  }
  assert.equal(scenery.length,16);
  assert.equal(active.length,12);
  sim.handoff('kafka');
  assert.deepEqual(sim.states.get(id('kafka')).with,{mode:'handoff',ids:[id('chrome')]});
  sim.meet('denji');
  const denji=sim.states.get(id('denji'));
  assert.equal(denji.with.mode,'meeting');
  assert.ok(denji.with.ids.length>=1);
  assert.ok(denji.with.ids.every(x=>TEAM.find(m=>m.botId===x).scenery));
  const meetPlan=planGatherings(sim.states,visualOrder);
  assert.equal(meetPlan.get(id('denji'))?.kind,'meeting');
  assert.equal(planGatherings(sim.states,activeOrder).has(id('denji')),false);
  sim.meet('lelouch');
  const lelouch=sim.states.get(id('lelouch'));
  assert.equal(lelouch.with.mode,'meeting');
  assert.ok(lelouch.with.ids.every(x=>ACTIVE_BOT_IDS.has(x)));
  for(let i=0;i<80;i++)sim.step();
  for(const m of TEAM.filter(m=>!m.lead)){
   const w=sim.states.get(m.botId)?.with;
   if(!w)continue;
   assert.notEqual(w.mode,'blocked',m.key);
   if(isActiveBot(m))for(const other of w.ids)assert.equal(TEAM.find(x=>x.botId===other)?.scenery,undefined);
  }
 }finally{sim.stop();assert.equal(sim.running,false);}
});
await t('simulation makes no network calls',async()=>{
 const src=readFileSync(new URL('../src/sim.ts',import.meta.url),'utf8');
 assert.doesNotMatch(src,/\bfetch\s*\(|XMLHttpRequest|WebSocket|\/api\//);
 const calls=[];
 const orig=globalThis.fetch;
 globalThis.fetch=async(...args)=>{calls.push(args);throw new Error('simulation must not fetch');};
 const sim=(await import('../src/sim.ts')).Simulation;
 const run=new sim(()=>{});
 try{
  run.start(new Map());
  for(let i=0;i<30;i++)run.step();
  run.meet('lelouch');run.meet('chrome');run.handoff('yor');run.handoff('kafka');
  assert.equal(calls.length,0);
 }finally{run.stop();globalThis.fetch=orig;}
});
await t('scenery simulation states do not inflate active counts, waiting, filters or health',async()=>{
 const {Simulation}=await import('../src/sim.ts');
 const sim=new Simulation(()=>{});
 try{
  sim.start(new Map());
  let sample=null;
  for(let i=0;i<80&&!sample;i++){
   sim.step();
   const hit=TEAM.some(m=>m.scenery&&['waiting','error'].includes(sim.states.get(m.botId)?.state));
   if(hit)sample=new Map(sim.states);
  }
  assert.ok(sample,'a scenery bot should reach a fake waiting or error pose');
  const clock=Date.now(), day=etMidnight(clock);
  const row=m=>{const e=sample.get(m.botId);return {botId:m.botId,state:e?.state??'idle',updatedAt:e?.updatedAt??null,since:e?.since??e?.updatedAt??null,stale:!!e?.stale};};
  const scenery=TEAM.filter(m=>m.scenery).map(row);
  const active=TEAM.filter(isActiveBot).map(row);
  const kind=r=>classify(r,clock,day).kind;
  const total=c=>Object.values(c).reduce((a,b)=>a+b,0);
  const activeCounts=filterCounts(active.map(kind),true);
  const allCounts=filterCounts([...active,...scenery].map(kind),true);
  assert.equal(total(activeCounts),12);
  assert.ok(total(allCounts)>12);
  const activeNeeds=needsOf(active,clock,true);
  const allNeeds=needsOf([...active,...scenery],clock,true);
  const sceneryIds=new Set(scenery.map(s=>s.botId));
  for(const q of [...activeNeeds.queue,...activeNeeds.errors])assert.equal(sceneryIds.has(q.botId),false);
  assert.ok([...allNeeds.queue,...allNeeds.errors].some(q=>sceneryIds.has(q.botId)));
  const activeLine=summaryLine(active.length,active.map(kind),'ok',false,clock);
  const inflated=summaryLine(active.length,[...active,...scenery].map(kind),'ok',false,clock);
  assert.match(activeLine,/^12 bots/);
  assert.notEqual(activeLine,inflated);
  const quiet=active.map(()=>({updatedAt:clock-5*hour}));
  assert.equal(feedHealth(quiet,clock-24*hour,clock).healthy,false);
  assert.equal(feedHealth([...quiet,...scenery.map(s=>({updatedAt:s.updatedAt}))],clock-24*hour,clock).healthy,true);
 }finally{sim.stop();}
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
await t('Ayanokoji stored history stays until the normal active prune, and a new push is counted',async()=>{
 const {db,sql,o}=office();
 const old=now-hour*24*20, recent=now-hour;
 sql.exec(`INSERT INTO history (bot_id, state, from_state, line, at) VALUES (?, 'working', NULL, ?, ?)`,id('ayanokoji'),'Old brief',old);
 sql.exec(`INSERT INTO history (bot_id, state, from_state, line, at) VALUES (?, 'working', NULL, ?, ?)`,id('ayanokoji'),'Recent brief',recent);
 sql.exec(`INSERT INTO status (bot_id, state, line, updated_at, since_) VALUES (?, 'working', ?, ?, ?)`,id('ayanokoji'),'Recent brief',recent,recent);
 sql.exec(`INSERT INTO history (bot_id, state, from_state, line, at) VALUES (?, 'waiting', NULL, ?, ?)`,id('denji'),'Archive',old);
 const before=sql.exec('SELECT bot_id, line, at FROM history ORDER BY id').toArray();
 const read=await o.snapshot(now);
 assert.deepEqual(sql.exec('SELECT bot_id, line, at FROM history ORDER BY id').toArray(),before);
 assert.equal(read.bots.find(b=>b.botId===id('ayanokoji')).line,'Recent brief');
 assert.equal(read.feed.lastPush,recent);
 await o.setStatus(id('killua'),'working','Active',now);
 const left=sql.exec('SELECT bot_id, line FROM history').toArray();
 assert.ok(left.some(r=>r.bot_id===id('ayanokoji')&&r.line==='Recent brief'));
 assert.ok(left.some(r=>r.bot_id===id('denji')&&r.line==='Archive'));
 assert.equal(left.filter(r=>r.line==='Old brief').length,0);
 await o.setStatus(id('ayanokoji'),'waiting','Needs a source check',now+1000);
 const w=await o.waiting(now+1000);
 assert.ok(w.waiting.some(x=>x.botId===id('ayanokoji')));
 const after=await o.snapshot(now+1000);
 assert.equal(after.bots.find(b=>b.botId===id('ayanokoji')).state,'waiting');
 assert.equal(after.feed.lastPush,now+1000);
 assert.equal(sql.exec('SELECT line FROM history WHERE bot_id = ? AND line = ?',id('ayanokoji'),'Recent brief').toArray().length,1);
 db.close();
});
await t('Ayanokoji status push is accepted and the other scenery bots still get 403',async()=>{
 if(typeof crypto.subtle.timingSafeEqual!=='function') crypto.subtle.timingSafeEqual=(a,b)=>{const x=new Uint8Array(a),y=new Uint8Array(b);if(x.length!==y.length)return false;let d=0;for(let i=0;i<x.length;i++)d|=x[i]^y[i];return d===0;};
 const worker=(await import('../worker/index.ts')).default;
 const calls=[];
 const env={SITE_PASSWORD:'pw',SESSION_SECRET:'unit-test-secret',STATUS_TOKEN:'tok',OFFICE:{idFromName:()=>'office',get:()=>({pushStatus:async(_rules,botId,state,line)=>{calls.push({botId,state,line});return {ok:true};}})}};
 const post=botId=>worker.fetch(new Request('https://office.test/api/status',{method:'POST',headers:{authorization:'Bearer tok','content-type':'application/json'},body:JSON.stringify({botId,state:'working',line:'Research note'})}),env);
 const ok=await post(id('ayanokoji'));
 assert.equal(ok.status,200);
 assert.equal((await ok.json()).botId,id('ayanokoji'));
 assert.deepEqual(calls,[{botId:id('ayanokoji'),state:'working',line:'Research note'}]);
 const scenery=TEAM.filter(m=>m.scenery);
 assert.equal(scenery.length,16);
 assert.equal(ACTIVE_BOT_IDS.has(id('ayanokoji')),true);
 for(const m of scenery){
  const r=await post(m.botId);
  assert.equal(r.status,403,m.key);
  assert.equal((await r.json()).code,'SCENERY_BOT',m.key);
 }
 assert.equal(calls.length,1);
});
await t('3.4.13 revision counter: cheap read, bumps on writes, dashboard matches',async()=>{
 const {db,o}=office();
 const r0=await o.dashboardRevision(now);
 assert.match(r0.revision,/^r\d+$/); assert.equal(r0.approvals,0);
 await o.setStatus(id('yor'),'working','Revision bump',now);
 const r1=await o.dashboardRevision(now);
 assert.notEqual(r1.revision,r0.revision);
 const d=await o.dashboard(now);
 assert.equal(d.revision,r1.revision);
 db.close();
});
await t('3.4.14 prod-like legacy state: migration non-fatal, version gate skips DDL',async()=>{
 const {db,sql,o}=office();
 sql.exec("INSERT INTO meta(key,value) VALUES('sessionVersion','3') ON CONFLICT(key) DO UPDATE SET value='3'");
 sql.exec("DELETE FROM meta WHERE key='schemaVersion'");
 for(const r of sql.exec("SELECT name FROM sqlite_master WHERE type='trigger'").toArray()) sql.exec(`DROP TRIGGER ${r.name}`);
 // legacy object squatting on a non-core table name makes its ensure throw
 sql.exec('DROP TABLE activity_log'); sql.exec('CREATE VIEW activity_log AS SELECT 1 AS id');
 const ctx={storage:{sql,transactionSync:f=>f()}};
 const o2=new OfficeState(ctx,{}); // must not throw: core state readable
 assert.equal(await o2.sessionVersion(),3);
 const rev=await o2.dashboardRevision(now); assert.match(rev.revision,/^r\d+$/);
 db.close();
});
await t('3.4.14 schema version gate: second construction runs no migration DDL',async()=>{
 const {db,sql}=office();
 const ctx={storage:{sql,transactionSync:f=>f()}};
 sql.exec('DROP TRIGGER rev_status_insert');
 const o2=new OfficeState(ctx,{});
 assert.equal(sql.exec("SELECT count(*) n FROM sqlite_master WHERE type='trigger' AND name='rev_status_insert'").one().n,0);
 assert.equal(await o2.sessionVersion(),1);
 db.close();
});
await t('3.4.15 meta unreadable: constructor never throws, auth paths fail safe, health reports it',async()=>{
 const {db,sql}=office();
 sql.exec('DROP TABLE meta'); sql.exec('CREATE VIEW meta AS SELECT 1 AS nope');
 const ctx={storage:{sql,transactionSync:f=>f()}};
 const o2=new OfficeState(ctx,{}); // 3.4.14 rethrew here and bricked every authed route
 assert.equal(await o2.sessionVersion(),1);
 assert.equal(await o2.loginAllowed('1.2.3.4',now),true);
 assert.equal(await o2.loginSucceeded('1.2.3.4'),1);
 const h=await o2.health(); assert.equal(h.ok,true); assert.match(String(h.metaRows),/error/); assert.ok(h.migrationError);
 db.close();
});
console.log(`\nConsolidation: ${n-fails}/${n} passed`);if(fails)process.exitCode=1;
