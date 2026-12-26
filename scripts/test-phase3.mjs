import assert from 'node:assert';
const { moneyTimeline, portalSummary } = await import('../src/money-timeline.ts');
const ev = moneyTimeline({proposals:[{clientName:'A',sentDate:'2026-12-20',priceCents:40000}],agreements:[{client:'A',sprint:'discovery',priceCents:40000,status:'accepted',acceptedDate:'2026-12-21'}],invoices:[{number:'INV-1',client:'A',status:'paid',amountCents:20000,sentDate:'2026-12-21',paidDate:'2026-12-22'}]});
assert.equal(ev.map(e=>e.kind).join(','),'proposal,signed,founding,invoice,paid,testimonial');
assert.equal(portalSummary(ev).paidCents,20000);
assert.ok(ev.every(e=>e.owner));
console.log('phase3 money timeline ok', ev.length);
