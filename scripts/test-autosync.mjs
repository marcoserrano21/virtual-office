import assert from 'node:assert';
import { POLL_MS, STALE_MS, freshState, freshLabel, nextDelay, conflictAction, revisionOf } from '../src/autosync.ts';
let n=0; const t=(name,fn)=>{fn();n++;console.log('ok  ',name)};
t('poll 30s inside 60s stale budget, retry 15s',()=>{assert.equal(POLL_MS,30000);assert.ok(POLL_MS<STALE_MS);assert.equal(nextDelay(true),15000);assert.equal(nextDelay(false),30000)});
t('fresh states live/stale/offline/update-ready',()=>{
 assert.equal(freshState({lastCheckedAt:1000,now:31000,online:true}),'live');
 assert.equal(freshState({lastCheckedAt:1000,now:62000,online:true}),'stale');
 assert.equal(freshState({lastCheckedAt:1000,now:2000,online:false}),'offline');
 assert.equal(freshState({lastCheckedAt:1000,now:2000,online:true,pendingUpdate:true}),'update-ready');
 assert.match(freshLabel({lastCheckedAt:0,now:5000,online:true}),/Live · checked 5s ago/);});
t('conflict: same revision noop, editing defers, else apply',()=>{
 assert.equal(conflictAction('r1','r1',false),'noop-same-revision');
 assert.equal(conflictAction('r1','r2',true),'defer-editing');
 assert.equal(conflictAction('r1','r2',false),'apply');});
t('revision stable across volatile fields, changes on edit/approval',()=>{
 const a={now:1,revision:'x',bots:[{lastSeen:'1m'}],approvals:[{id:1,status:'draft'}]};
 const b={now:999,revision:'y',bots:[{lastSeen:'2m'}],approvals:[{id:1,status:'draft'}]};
 assert.equal(revisionOf(a),revisionOf(b));
 assert.notEqual(revisionOf(a),revisionOf({...b,approvals:[{id:1,status:'approved'}]}));});
console.log(`autosync: ${n} ok`);
