// Phase 3: one money timeline per client + client-portal view model.
// Events derive only from recorded proposals/agreements/jobs/invoices.
export interface MoneyEvent { at: string; kind: 'proposal'|'signed'|'job'|'invoice'|'paid'|'founding'|'testimonial'; label: string; amountCents?: number; owner: string }
export const MONEY_PATH = ['Discovery','Design','Launch','Care Plan'] as const;
export const BOT_OWNERS: Record<string,string> = { proposal:'Killua', signed:'Iggy', job:'Iggy', invoice:'Kafka', paid:'Iggy', founding:'Iggy', testimonial:'Yor' };
export function moneyTimeline(input:{proposals?:readonly any[];agreements?:readonly any[];jobs?:readonly any[];invoices?:readonly any[]}): MoneyEvent[] {
  const ev: MoneyEvent[] = [];
  const push=(at:any,kind:MoneyEvent['kind'],label:string,amountCents?:number)=>{ if(at) ev.push({at:String(at).slice(0,10),kind,label,amountCents,owner:BOT_OWNERS[kind]}); };
  for(const p of input.proposals??[]) push(p.sentDate||p.createdAt,'proposal',`Proposal sent · ${p.company||p.clientName}`,p.priceCents);
  for(const a of input.agreements??[]) if(a.status==='accepted'){ push(a.acceptedDate,'signed',`Agreement signed · ${a.client}`,a.priceCents); if(a.sprint==='discovery'&&a.priceCents===40000) push(a.acceptedDate,'founding',`Founding spot claimed · ${a.client}`,40000); }
  for(const f of input.jobs??[]){ const j=f.job??f; if(!j.test) push(j.createdAt||j.startDate,'job',`Job started · ${j.client}`,j.priceCents); }
  for(const i of input.invoices??[]){ if(i.test||i.deletedAt) continue; push(i.sentDate||i.createdAt,'invoice',`Invoice ${i.number} · ${i.client}`,i.amountCents); if(i.status==='paid'){ push(i.paidDate,'paid',`Paid · ${i.client}`,i.amountCents); if(i.paidDate){ const d=new Date(i.paidDate+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+30); push(d.toISOString(),'testimonial',`Ask testimonial · ${i.client}`); } } }
  return ev.sort((a,b)=>a.at.localeCompare(b.at));
}
export function portalSummary(events: MoneyEvent[]){ const paid=events.filter(e=>e.kind==='paid').reduce((n,e)=>n+(e.amountCents??0),0); const next=events.find(e=>e.kind==='testimonial')??null; return { paidCents:paid, steps:MONEY_PATH, nextAction: next?`Testimonial ask ${next.at}`:'Next step from Marco', eventCount:events.length }; }
