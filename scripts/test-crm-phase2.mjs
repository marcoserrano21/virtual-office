import assert from 'node:assert';
const m = await import('../src/crm.ts');
let s = m.emptyState(m.migrateProspects([
 {id:'harbor',name:'Harbor Dental',area:'Lake Nona',status:'Replied',contact:'Alex · alex@harbor.example · @harbordental',nextStep:'Review findings',nextStepDue:'2026-12-28'},
 {id:'harbor-2',name:'Harbor Dental',status:'New',contact:'@harbordental',nextStep:'Dedupe me',nextStepDue:'2026-12-27'}]));
s.tasks = m.tasksFromDeals(s);
assert.equal(s.tasks.length,2); assert.equal(m.overdueTasks(s,'2026-12-29').length,2);
s = m.addActivity(s,{companyId:'co-harbor',dealId:null,kind:'reply',at:'2026-12-26',actor:'Alex',summary:'Replied: send findings'});
s = m.completeTask(s,'task-deal-harbor-2','2026-12-26');
assert.ok(m.timeline(s,'co-harbor').some(x=>x.kind==='reply'));
assert.equal(m.timeline(s,'co-harbor')[0].at,'2026-12-28'); // future task due leads timeline
// consent recorded + gate
const emailId=s.companies[0].contacts[0].identities.find(i=>i.channel==='email').id;
s = m.recordConsent(s,emailId,'do-not-contact','2026-12-26');
assert.equal(m.outreachAllowed(s,'co-harbor','email'),false);
assert.equal(m.outreachAllowed(s,'co-harbor','instagram'),true);
assert.ok(s.activities.some(a=>a.kind==='consent'));
// dedupe execution gated, then merged with audit
assert.throws(()=>m.mergeCompanies(s,'co-harbor','co-harbor-2',{approved:false,at:'2026-12-26'}),/approval/);
s = m.mergeCompanies(s,'co-harbor','co-harbor-2',{approved:true,at:'2026-12-26'});
assert.equal(s.companies.length,1); assert.deepEqual(m.crmInvariants(s),[]);
assert.equal(s.duplicates.length,0); assert.ok(s.activities.some(a=>a.kind==='merge'));
assert.ok(s.deals.every(d=>d.companyId==='co-harbor'));
// import/export round trips
const back=m.importJson(m.exportJson(s)); assert.equal(back.companies.length,1);
const csv=m.exportCsv(s); assert.ok(csv.includes('"Harbor Dental"')&&csv.includes('alex@harbor.example'));
const re=m.importCsv(csv); assert.equal(re.companies[0].name,'Harbor Dental');
assert.ok(re.companies[0].contacts[0].identities.some(i=>i.channel==='instagram'&&i.normalized==='harbordental'));
console.log('crm phase2 ok', s.activities.length,'activities',s.tasks.length,'tasks');
