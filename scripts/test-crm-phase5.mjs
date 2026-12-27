import assert from 'node:assert';import {readFileSync} from 'node:fs';
const m=await import('../src/crm.ts');
let s=m.emptyState(m.migrateProspects([
 {id:'harbor',name:'Harbor Dental',area:'Lake Nona',source:'Instagram',status:'Replied',contact:'Alex · alex@harbor.example · instagram.com/harbordental',nextStep:'Review',nextStepDue:'2026-12-28'},
 {id:'river',name:'River Florist',area:'Orlando',source:'Google',status:'Contacted',contact:'@riverflorist',nextStep:'Follow up',nextStepDue:'2026-12-29'},
 {id:'sunset',name:'Sunset Realty',area:'Winter Garden',source:'Google',status:'New',contact:'hello@sunset.example',nextStep:'Call',nextStepDue:'2026-12-22'}]));
s.tasks=m.tasksFromDeals(s);
s=m.detectReply(s,{id:'r1',channel:'instagram',handle:'@harbordental',at:'2026-12-26',summary:'Replied'}).state;
s=m.applyStripeEvent(s,{id:'evt_1',type:'invoice.paid',at:'2026-12-26',companyId:'co-harbor',amountCents:40000,founding:true}).state;
// Segments derive, company counts, multi-membership
const segs=Object.fromEntries(m.segments(s,'2026-12-26').map(x=>[x.id,x]));
assert.equal(segs.all.count,3);assert.equal(segs.won.count,1);assert.equal(segs.founding.count,1);
assert.equal(segs.contacted.count,1);assert.equal(segs.bench.count,1);
assert.equal(segs['due-soon'].count,2);assert.equal(segs.overdue.count,1);
assert.equal(segs['channel-instagram'].count,2);assert.equal(segs['channel-email'].count,2);
assert.equal(segs['consent-unknown'].count,3);assert.equal(segs['do-not-contact'].count,0);
assert.deepEqual(m.segmentCompanies(s,'won','2026-12-26').map(c=>c.id),['co-harbor']);
assert.deepEqual(m.segmentCompanies(s,'nope','2026-12-26'),[]);
// Reporting derives; rates honest
const r=m.crmReport(s,'2026-12-26');
assert.equal(r.companies,3);assert.equal(r.funnel.contacted,2);assert.equal(r.funnel.replied,1);
assert.equal(r.funnel.won,1);assert.equal(r.funnel.replyRate,50);assert.equal(r.funnel.winRate,50);
assert.equal(r.money.paidCents,40000);assert.equal(r.money.foundingClaimed,1);
assert.equal(r.tasks.overdue,1);assert.equal(r.byArea['Lake Nona'],1);assert.equal(r.byChannel.instagram,2);
assert.equal(r.replies,1);
const empty=m.crmReport(m.emptyState(m.migrateProspects([])),'2026-12-26');
assert.equal(empty.funnel.replyRate,null,'no denominator -> null, not 0%');
// Timeline pagination: first 6, clamp, pager state
for(let i=0;i<10;i++)s=m.addActivity(s,{companyId:'co-harbor',dealId:'deal-harbor',kind:'note',at:'2026-12-'+String(10+i),actor:'Iggy',summary:'Touch '+i});
const total=m.timeline(s,'co-harbor').length;
const p0=m.timelinePage(s,'co-harbor',0);
assert.equal(m.TIMELINE_PAGE_SIZE,6);assert.equal(p0.items.length,6);
assert.equal(p0.hasPrev,false);assert.equal(p0.hasNext,true);assert.equal(p0.total,total);
const last=m.timelinePage(s,'co-harbor',99);
assert.equal(last.page,last.pages-1);assert.equal(last.hasNext,false);
assert.ok(last.items.length>=1&&last.items.length<=6);
assert.equal(m.timelinePage(s,'co-harbor',-3).page,0);
const seen=[...Array(p0.pages)].flatMap((_,i)=>m.timelinePage(s,'co-harbor',i).items.map(x=>x.at+x.label));
assert.equal(new Set(seen).size,total,'pages cover timeline exactly once');
// Modal never scrolls: dialog overflow hidden, pager wired, 6/page in demo
const css=readFileSync('src/demo-ops/demo-ops.css','utf8');
assert.ok(/\.crm-dialog\{overflow:hidden\}/.test(css),'dialog overflow hidden');
assert.ok(!/\.crm-dialog\{[^}]*overflow:(auto|scroll)/.test(css),'no dialog scroll');
assert.ok(css.includes('.crm-pager'),'subtle pager styles');
const main=readFileSync('src/demo-ops/main.ts','utf8');
for(const x of ['timelinePage','data-crm-page','data-crm-seg','Reporting','segments(s,TODAY)','crmReport'])
  assert.ok(main.includes(x),'demo '+x);
console.log('crm phase5 ok');
