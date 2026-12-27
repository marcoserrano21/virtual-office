// CRM Phase 6: founding auto-hide at 3/3, one honesty banner, no pill
// wall (segmented stage + More filters multi-select), backup/redact/index.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { foundingState, foundingVisible } from '../src/founding.ts';
import { migrateProspects, emptyState, crmBackup, verifyCrmBackup, restoreCrmBackup, redactForExport, buildCrmIndex, retentionPlan, addActivity } from '../src/crm.ts';
let n=0,f=0;const t=(name,fn)=>{n++;try{fn();console.log('ok  ',name)}catch(e){f++;console.log('FAIL',name,e.message)}};
const signed=c=>({client:c,sprint:'discovery',priceCents:40000,status:'accepted',acceptedDate:'2026-12-26'});
t('founding visible while spots open, gone at 3/3',()=>{
  assert.equal(foundingVisible(foundingState({})),true);
  assert.equal(foundingVisible(foundingState({agreements:[signed('A'),signed('B')]})),true);
  const full=foundingState({agreements:[signed('A'),signed('B'),signed('C')]});
  assert.equal(full.open,0);assert.equal(foundingVisible(full),false);});
const html=readFileSync('demo-ops.html','utf8'),main=readFileSync('src/demo-ops/main.ts','utf8'),
  view=readFileSync('src/dashboard/view.ts','utf8'),inv=readFileSync('src/invoicing/main.ts','utf8'),
  office=readFileSync('src/main.ts','utf8');
t('every founding surface hides at 3/3',()=>{
  assert.ok(view.includes('if (!foundingVisible(f)) return'));assert.ok(inv.includes('if (!foundingVisible(f)) return'));
  assert.ok(office.includes('fp.hidden=lastSnap.founding.open<=0'));
  assert.equal((html.match(/data-founding/g)??[]).length,3);
  assert.ok(main.includes("el.hidden=!foundingVisible(demoFounding)"));});
t('one honesty banner, no section subtitles/sample labels',()=>{
  assert.equal((html.match(/sample-banner/g)??[]).length,1);
  assert.ok(!html.includes('class="aside"'));assert.ok(!html.includes('Counted from'));
  assert.ok(!html.includes('Company · Contact'));assert.ok(!main.includes('Reporting · Sample'));
  assert.ok(!main.includes('Sample only. One record'));});
t('no pill wall: segmented stage + More filters multi-select',()=>{
  assert.ok(main.includes('crm-stagebar'));assert.ok(main.includes('More filters'));
  assert.ok(main.includes('data-crm-more'));assert.ok(main.includes('moreIds'));
  assert.ok(!main.includes('crm-segments'));assert.ok(!main.includes('class="crm-seg"'));});
const g=migrateProspects([{id:'a',name:'A Co',area:'Orlando',source:'Google',status:'Replied',contact:'Alex · alex@a.example',nextStep:'Call',nextStepDue:'2026-12-28'}]);
let s=emptyState(g);
t('backup checksum verifies, tamper caught, restore gated',()=>{
  const b=crmBackup(s,'2026-12-26');assert.deepEqual(verifyCrmBackup(b),[]);
  const bad=structuredClone(b);bad.state.companies[0].name='Tampered';
  assert.ok(verifyCrmBackup(bad).some(e=>e.includes('checksum')));
  assert.throws(()=>restoreCrmBackup(b,{approved:false}),/Marco approval/);
  assert.equal(restoreCrmBackup(b,{approved:true}).companies[0].name,'A Co');});
t('redact strips handles, index resolves identity owner',()=>{
  const r=redactForExport(s,{stripHandles:true});
  assert.ok(JSON.stringify(r).includes('[redacted]'));assert.ok(!JSON.stringify(r).includes('alex@a.example'));
  const ix=buildCrmIndex(s);assert.equal(ix.identityOwner.get('email:alex@a.example'),'co-a');
  assert.equal(ix.dealByCompany.get('co-a').stage,'replied');});
t('retention keeps money/consent forever',()=>{
  s=addActivity(s,{companyId:'co-a',dealId:null,kind:'note',at:'2020-01-01',actor:'Iggy',summary:'old note'});
  s=addActivity(s,{companyId:'co-a',dealId:null,kind:'payment',at:'2020-01-01',actor:'Iggy',summary:'Paid $400.00'});
  const plan=retentionPlan(s,'2026-12-26');assert.equal(plan.archivable,1);assert.equal(plan.kept,1);});
console.log(`\ncrm-phase6: ${n-f}/${n} pass`);if(f)process.exit(1);
