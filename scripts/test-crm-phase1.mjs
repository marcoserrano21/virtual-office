import assert from 'node:assert';
const { migrateProspects, crmInvariants, normalizeHandle, canOutreach } = await import('../src/crm.ts');
const g = migrateProspects([
 {id:'harbor',name:'Harbor Dental',area:'Lake Nona',status:'Replied',contact:'Alex (owner) · alex@harbor.example · instagram.com/harbordental',website:'https://www.harbordental.example/book',nextStep:'Review findings',nextStepDue:'2026-12-28',confidence:'high'},
 {id:'harbor-2',name:'Harbor Dental',status:'New',contact:'@harbordental'},
 {id:'river',name:'River Florist',status:'Contacted',contact:'Email'}]);
assert.equal(g.companies.length,3); assert.equal(g.deals[0].stage,'replied'); assert.equal(g.deals[0].nextStepDue,'2026-12-28');
const c=g.companies[0].contacts[0]; assert.equal(c.name,'Alex');
assert.deepEqual(c.identities.map(i=>i.channel),['email','instagram','website']);
assert.equal(c.identities[2].normalized,'harbordental.example');
assert.ok(g.duplicates.some(d=>d.key==='name:harbor-dental'));
assert.ok(g.duplicates.some(d=>d.key==='instagram:harbordental'));
assert.equal(g.companies[2].contacts[0].name,null); // route word never becomes a person
assert.deepEqual(crmInvariants(g),[]);
assert.equal(normalizeHandle('x','https://x.com/Marco_X0001'),'marco_x0001');
assert.equal(canOutreach(c),true);
c.identities.forEach(i=>i.consent='do-not-contact'); assert.equal(canOutreach(c),false);
console.log('crm phase1 ok', g.companies.length, 'companies', g.duplicates.length, 'duplicate keys');
