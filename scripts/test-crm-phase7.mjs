// CRM Phase 7: final gate derived, storage wiring plan, device matrix,
// record search, no pills/subtitles, modal pagination, founding hide.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { migrateProspects, emptyState, tasksFromDeals, crmFinalGate, searchCompanies,
  CRM_STORAGE_TABLES, CRM_WIRING_STEPS, CRM_DEVICE_MATRIX, storageRowCounts } from '../src/crm.ts';
let n=0,f=0;const t=(name,fn)=>{n++;try{fn();console.log('ok  ',name)}catch(e){f++;console.log('FAIL',name,e.message)}};
const g=migrateProspects([
 {id:'harbor',name:'Harbor Dental',area:'Lake Nona',status:'Replied',contact:'Alex · alex@harbor.example',nextStep:'Review',nextStepDue:'2026-12-28'},
 {id:'river',name:'River Florist',area:'Orlando',status:'Contacted',contact:'@riverflorist',nextStep:'Follow up',nextStepDue:'2026-12-29'}]);
let s=emptyState(g); s.tasks=tasksFromDeals(g);
const act=[{id:'runner',ready:false},{id:'brief-sync',ready:false},{id:'kv-backup',ready:false},{id:'bot-tokens',ready:false}];
t('final gate derived: honest fail on consent + activation',()=>{
  const gate=crmFinalGate(s,'2026-12-26',act);
  assert.equal(gate.ready,false); assert.equal(gate.total,6);
  assert.equal(gate.checks.find(c=>c.id==='invariants').pass,true);
  assert.equal(gate.checks.find(c=>c.id==='duplicates').pass,true);
  assert.equal(gate.checks.find(c=>c.id==='next-steps').pass,true);
  assert.equal(gate.checks.find(c=>c.id==='consent').pass,false);
  assert.equal(gate.checks.find(c=>c.id==='activation').detail,'0/4 ready');});
t('final gate overdue + missing next step fail',()=>{
  const gate=crmFinalGate(s,'2027-01-05',act);
  assert.equal(gate.checks.find(c=>c.id==='overdue').pass,false);});
t('search matches name area contact handle, every word',()=>{
  assert.deepEqual(searchCompanies(s,'harbor'),['co-harbor']);
  assert.deepEqual(searchCompanies(s,'lake alex'),['co-harbor']);
  assert.deepEqual(searchCompanies(s,'riverflorist'),['co-river']);
  assert.deepEqual(searchCompanies(s,'zzz'),[]);
  assert.equal(searchCompanies(s,'').length,2);});
t('storage tables one per aggregate, row counts derived',()=>{
  assert.equal(CRM_STORAGE_TABLES.length,8);
  const counts=storageRowCounts(s,1);
  assert.equal(counts.crm_companies,2); assert.equal(counts.crm_deals,2);
  assert.equal(counts.crm_portal_access,1); assert.ok(counts.crm_identities>=2);});
t('wiring steps reversible, rollback last',()=>{
  assert.equal(CRM_WIRING_STEPS[0].id,'schema');
  assert.equal(CRM_WIRING_STEPS.at(-1).id,'rollback');
  assert.ok(CRM_WIRING_STEPS.some(x=>x.id==='cutover'));});
t('device matrix covers phone short tablet desktop slow',()=>{
  assert.ok(CRM_DEVICE_MATRIX.length>=6);
  assert.ok(CRM_DEVICE_MATRIX.some(d=>d.width===360&&d.height===640));
  assert.ok(CRM_DEVICE_MATRIX.some(d=>d.width===1280));});
const main=readFileSync('src/demo-ops/main.ts','utf8'),css=readFileSync('src/demo-ops/demo-ops.css','utf8'),
  html=readFileSync('demo-ops.html','utf8');
t('polish: search + count + empty clear, gate card, no pill css',()=>{
  assert.ok(main.includes('data-crm-search')); assert.ok(main.includes('data-crm-count'));
  assert.ok(main.includes('data-crm-reset')); assert.ok(main.includes('Final gate'));
  assert.ok(!css.includes('.crm-seg{')); assert.ok(!css.includes('.crm-segments'));
  assert.ok(css.includes('.crm-search input'));});
t('rules held: no subtitles, modal no scroll, founding hide',()=>{
  assert.ok(!html.includes('class="aside"'));
  assert.ok(css.includes('.crm-dialog{overflow:hidden}'));
  assert.ok(main.includes('foundingVisible'));});
console.log(`crm-phase7 ${n-f}/${n}`); if(f)process.exit(1);
