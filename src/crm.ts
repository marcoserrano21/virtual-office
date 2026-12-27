// CRM Phase 1 (3.8.0): Identity + Pipeline bounded contexts (DDD).
// Ubiquitous language: Company (the business), Contact (a person there),
// ChannelIdentity (one reachable handle: email / Instagram / X / website),
// Deal (one money opportunity with a stage). Prospect rows migrate into
// these aggregates; nothing is invented — unknown stays null/'unknown'.
export const CHANNELS = ['email','instagram','x','website','phone'] as const;
export type Channel = (typeof CHANNELS)[number];
export type Consent = 'unknown'|'allowed'|'do-not-contact';
export interface ChannelIdentity { id:string; contactId:string; channel:Channel; handle:string; normalized:string; consent:Consent; verified:boolean }
export interface Contact { id:string; companyId:string; name:string|null; role:string|null; primary:boolean; identities:ChannelIdentity[] }
export interface Company { id:string; name:string; area:string|null; website:string|null; source:string|null; test:boolean; contacts:Contact[] }
export const DEAL_STAGES = ['bench','in-review','recommended','drafted','contacted','replied','proposal','won','not-a-fit','dropped'] as const;
export type DealStage = (typeof DEAL_STAGES)[number];
export interface Deal { id:string; companyId:string; stage:DealStage; confidence:string|null; nextStep:string|null; nextStepDue:string|null; owner:string; founding:boolean }
export interface CrmGraph { companies:Company[]; deals:Deal[]; duplicates:{key:string;companyIds:string[]}[] }

const slug=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,60)||'unknown';
export const normalizeHandle=(channel:Channel,raw:string)=>{ const h=raw.trim().toLowerCase();
  if(channel==='email') return h.replace(/^mailto:/,'');
  if(channel==='instagram'||channel==='x') return h.replace(/^https?:\/\/(www\.)?(instagram\.com|x\.com|twitter\.com)\//,'').replace(/^@/,'').replace(/\/.*$/,'');
  if(channel==='website') return h.replace(/^https?:\/\//,'').replace(/^www\./,'').replace(/\/.*$/,'');
  return h.replace(/[^0-9+]/g,''); };
export function parseContact(raw:string|null|undefined, contactId:string): {name:string|null; identities:ChannelIdentity[]} {
  const identities:ChannelIdentity[]=[]; let name:string|null=null;
  const add=(channel:Channel,handle:string)=>{ const normalized=normalizeHandle(channel,handle);
    if(normalized && !identities.some(i=>i.channel===channel&&i.normalized===normalized))
      identities.push({id:`${contactId}-${channel}-${slug(normalized)}`,contactId,channel,handle:handle.trim(),normalized,consent:'unknown',verified:false}); };
  for(const part of String(raw??'').split(/[·,;|]/).map(s=>s.trim()).filter(Boolean)){
    const email=part.match(/[\w.+-]+@[\w-]+\.[\w.]+/); if(email){add('email',email[0]); continue;}
    const ig=part.match(/(?:instagram\.com\/|ig[:\s]+@?)([\w.]+)/i); if(ig){add('instagram',ig[1]); continue;}
    const x=part.match(/(?:x\.com\/|twitter\.com\/)([\w]+)/i); if(x){add('x',x[1]); continue;}
    if(/^@[\w.]+$/.test(part)){add('instagram',part); continue;}
    if(!name && !/^(email|instagram|dm|website|contact form)$/i.test(part)) name=part.replace(/\s*\((owner|manager|front desk)\)\s*/i,'').trim()||null;
  }
  return {name,identities};
}
const STAGE:Record<string,DealStage>={'New':'bench','In review':'in-review','Recommended':'recommended','Outreach drafted':'drafted','Contacted':'contacted','Replied':'replied','Proposal':'proposal','Won':'won','Not a fit':'not-a-fit','Dropped':'dropped'};
export function migrateProspects(prospects:readonly any[]): CrmGraph {
  const companies:Company[]=[]; const deals:Deal[]=[]; const seen=new Map<string,string[]>();
  for(const p of prospects??[]){
    const companyId=`co-${slug(String(p.id||p.name))}`;
    const contactId=`ct-${slug(String(p.id||p.name))}-primary`;
    const parsed=parseContact(p.contact,contactId);
    const identities=[...parsed.identities];
    if(p.website){ const normalized=normalizeHandle('website',String(p.website));
      if(normalized&&!identities.some(i=>i.channel==='website')) identities.push({id:`${contactId}-website-${slug(normalized)}`,contactId,channel:'website',handle:String(p.website),normalized,consent:'unknown',verified:false}); }
    companies.push({id:companyId,name:String(p.name),area:p.area??null,website:p.website??null,source:p.source??null,test:!!p.test,
      contacts:[{id:contactId,companyId,name:parsed.name,role:null,primary:true,identities}]});
    deals.push({id:`deal-${slug(String(p.id||p.name))}`,companyId,stage:STAGE[String(p.status)]??'bench',confidence:p.confidence??null,
      nextStep:p.nextStep??null,nextStepDue:p.nextStepDue??null,owner:'Iggy',founding:false});
    for(const key of [`name:${slug(String(p.name))}`,...identities.map(i=>`${i.channel}:${i.normalized}`)]){
      const list=seen.get(key)??[]; if(!list.includes(companyId)) list.push(companyId); seen.set(key,list); }
  }
  return {companies,deals,duplicates:[...seen].filter(([,v])=>v.length>1).map(([key,companyIds])=>({key,companyIds}))};
}
/** Invariants: one primary contact per company; identity belongs to its contact; deal company exists; do-not-contact blocks outreach. */
export function crmInvariants(g:CrmGraph): string[] {
  const errors:string[]=[]; const companyIds=new Set(g.companies.map(c=>c.id));
  for(const c of g.companies){ if(c.contacts.filter(x=>x.primary).length!==1) errors.push(`${c.id}: primary contact count`);
    for(const ct of c.contacts){ if(ct.companyId!==c.id) errors.push(`${ct.id}: company mismatch`);
      for(const i of ct.identities) if(i.contactId!==ct.id) errors.push(`${i.id}: contact mismatch`); } }
  for(const d of g.deals) if(!companyIds.has(d.companyId)) errors.push(`${d.id}: missing company`);
  return errors;
}
export const canOutreach=(c:Contact)=>c.identities.length>0 && !c.identities.every(i=>i.consent==='do-not-contact');

// CRM Phase 2 (3.8.1): Engagement context — Activity timeline, Tasks,
// consent recording, import/export, dedupe merge execution.
export const ACTIVITY_KINDS = ['note','message-sent','reply','call','proposal','agreement','invoice','payment','stage-change','consent','merge','import'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];
export interface Activity { id:string; companyId:string; dealId:string|null; kind:ActivityKind; at:string; actor:string; summary:string }
export interface CrmTask { id:string; companyId:string; dealId:string|null; title:string; owner:string; due:string|null; done:boolean; doneAt:string|null }
export interface CrmState extends CrmGraph { activities:Activity[]; tasks:CrmTask[] }
const clone=<T,>(v:T):T=>JSON.parse(JSON.stringify(v));
export const emptyState=(g:CrmGraph):CrmState=>({...clone(g),activities:[],tasks:[]});
/** Timeline-first record: activities + open/done tasks, newest first, one truth. */
export function timeline(s:CrmState,companyId:string){
  const acts=s.activities.filter(a=>a.companyId===companyId).map(a=>({at:a.at,kind:a.kind as string,label:a.summary.replace(/ \[(reply-signal|stripe-event):[^\]]+\]$/,''),actor:a.actor}));
  const tasks=s.tasks.filter(t=>t.companyId===companyId).map(t=>({at:t.doneAt??t.due??'',kind:t.done?'task-done':'task-due',label:`${t.title} · ${t.owner}`,actor:t.owner}));
  return [...acts,...tasks].sort((a,b)=>b.at.localeCompare(a.at));
}
export function addActivity(s:CrmState,a:Omit<Activity,'id'>):CrmState{ const n=clone(s);
  n.activities.push({...a,id:`act-${n.activities.length+1}-${slug(a.summary)}`}); return n; }
/** Tasks derive from deal next steps (single truth) plus manual tasks. */
export function tasksFromDeals(g:CrmGraph):CrmTask[]{ return g.deals.filter(d=>d.nextStep).map(d=>({
  id:`task-${d.id}`,companyId:d.companyId,dealId:d.id,title:d.nextStep!,owner:d.owner,due:d.nextStepDue,done:false,doneAt:null})); }
export function completeTask(s:CrmState,taskId:string,at:string):CrmState{ const n=clone(s);
  const t=n.tasks.find(x=>x.id===taskId); if(t){t.done=true;t.doneAt=at;
    n.activities.push({id:`act-done-${taskId}`,companyId:t.companyId,dealId:t.dealId,kind:'note',at,actor:t.owner,summary:`Done: ${t.title}`});} return n; }
export const overdueTasks=(s:CrmState,today:string)=>s.tasks.filter(t=>!t.done&&t.due&&t.due<today);
/** Consent is recorded per identity with an audit activity; never assumed. */
export function recordConsent(s:CrmState,identityId:string,consent:Consent,at:string,actor='Iggy'):CrmState{ const n=clone(s);
  for(const co of n.companies) for(const ct of co.contacts) for(const i of ct.identities)
    if(i.id===identityId){ i.consent=consent;
      n.activities.push({id:`act-consent-${identityId}-${at}`,companyId:co.id,dealId:null,kind:'consent',at,actor,summary:`Consent ${consent}: ${i.channel} ${i.normalized}`}); }
  return n; }
export const outreachAllowed=(s:CrmState,companyId:string,channel?:Channel)=>{
  const co=s.companies.find(c=>c.id===companyId); if(!co) return false;
  const ids=co.contacts.flatMap(c=>c.identities).filter(i=>!channel||i.channel===channel);
  return ids.length>0 && ids.some(i=>i.consent!=='do-not-contact'); };
/** Dedupe merge execution. Deletion gate: requires explicit approval flag;
    survivor keeps contacts/identities/deals/activities/tasks, audit logged. */
export function mergeCompanies(s:CrmState,keepId:string,dropId:string,opts:{approved:boolean;at:string;actor?:string}):CrmState{
  if(!opts.approved) throw new Error('merge requires Marco approval');
  const n=clone(s); const keep=n.companies.find(c=>c.id===keepId); const drop=n.companies.find(c=>c.id===dropId);
  if(!keep||!drop||keepId===dropId) throw new Error('merge: company not found');
  for(const ct of drop.contacts){ ct.companyId=keepId; ct.primary=false; keep.contacts.push(ct); }
  keep.area??=drop.area; keep.website??=drop.website; keep.source??=drop.source;
  for(const d of n.deals) if(d.companyId===dropId) d.companyId=keepId;
  for(const a of n.activities) if(a.companyId===dropId) a.companyId=keepId;
  for(const t of n.tasks) if(t.companyId===dropId) t.companyId=keepId;
  n.companies=n.companies.filter(c=>c.id!==dropId);
  n.duplicates=n.duplicates.map(d=>({key:d.key,companyIds:[...new Set(d.companyIds.map(id=>id===dropId?keepId:id))]}))
    .filter(d=>d.companyIds.length>1);
  n.activities.push({id:`act-merge-${dropId}-${opts.at}`,companyId:keepId,dealId:null,kind:'merge',at:opts.at,
    actor:opts.actor??'Iggy',summary:`Merged duplicate ${drop.name} into ${keep.name}`});
  return n; }
/** Import/export: JSON round-trips the graph; CSV is one row per company. */
export const exportJson=(s:CrmState)=>JSON.stringify(s,null,2);
export function importJson(raw:string):CrmState{ const s=JSON.parse(raw) as CrmState;
  if(!Array.isArray(s.companies)||!Array.isArray(s.deals)) throw new Error('import: not a CRM export');
  s.activities??=[]; s.tasks??=[]; s.duplicates??=[];
  const errs=crmInvariants(s); if(errs.length) throw new Error('import invariants: '+errs.join('; ')); return s; }
const csvCell=(v:string|null)=>`"${String(v??'').replace(/"/g,'""')}"`;
export function exportCsv(s:CrmState):string{
  const rows=[['company','area','contact','email','instagram','x','website','stage','next_step','due','owner'].join(',')];
  for(const co of s.companies){ const ct=co.contacts.find(c=>c.primary)??co.contacts[0];
    const get=(ch:Channel)=>ct?.identities.find(i=>i.channel===ch)?.normalized??null;
    const deal=s.deals.find(d=>d.companyId===co.id);
    rows.push([co.name,co.area,ct?.name??null,get('email'),get('instagram'),get('x'),get('website')??co.website,
      deal?.stage??null,deal?.nextStep??null,deal?.nextStepDue??null,deal?.owner??null].map(csvCell).join(',')); }
  return rows.join('\n'); }
export function importCsv(raw:string):CrmState{
  const lines=raw.trim().split(/\r?\n/); const head=lines[0].split(',').map(h=>h.replace(/"/g,'').trim());
  const prospects=lines.slice(1).filter(Boolean).map((line,idx)=>{
    const cells=line.match(/"([^"]|"")*"|[^,]+/g)?.map(c=>c.replace(/^"|"$/g,'').replace(/""/g,'"'))??[];
    const row:Object=Object.fromEntries(head.map((h,i)=>[h,cells[i]??'']));
    const r=row as Record<string,string>;
    return {id:`import-${idx+1}-${slug(r.company||'company')}`,name:r.company,area:r.area||null,
      contact:[r.contact,r.email,r.instagram?`@${r.instagram}`:'',r.x?`x.com/${r.x}`:''].filter(Boolean).join(' · '),
      website:r.website||null,nextStep:r.next_step||null,nextStepDue:r.due||null,
      status:{'bench':'New','contacted':'Contacted','replied':'Replied','proposal':'Proposal','won':'Won'}[r.stage]??'New'}; });
  const g=migrateProspects(prospects); const s=emptyState(g); s.tasks=tasksFromDeals(g); return s; }

// CRM Phase 3 (3.8.3): Automation context — reply detection, runner/sync
// activation plan. Detection is idempotent and never sends anything.
export interface ReplySignal { id:string; channel:Channel; handle:string; at:string; summary:string; companyName?:string }
export interface ReplyDetection { state:CrmState; matched:boolean; duplicate:boolean; companyId:string|null; alert:string|null }
export function detectReply(s:CrmState,signal:ReplySignal):ReplyDetection{
  const normalized=normalizeHandle(signal.channel,signal.handle);
  const company=s.companies.find(co=>co.contacts.some(ct=>ct.identities.some(i=>i.channel===signal.channel&&i.normalized===normalized)))
    ?? (signal.companyName?s.companies.find(co=>slug(co.name)===slug(signal.companyName!)):undefined);
  if(!company) return {state:s,matched:false,duplicate:false,companyId:null,alert:`Unmatched reply: ${signal.channel} ${normalized}`};
  const marker=`reply-signal:${signal.id}`;
  if(s.activities.some(a=>a.summary.includes(marker))) return {state:s,matched:true,duplicate:true,companyId:company.id,alert:null};
  let n=addActivity(s,{companyId:company.id,dealId:s.deals.find(d=>d.companyId===company.id)?.id??null,kind:'reply',at:signal.at,actor:company.name,summary:`${signal.summary} [${marker}]`});
  const deal=n.deals.find(d=>d.companyId===company.id);
  if(deal && !['won','not-a-fit','dropped'].includes(deal.stage)){ deal.stage='replied'; deal.nextStep='Reply to '+company.name; deal.nextStepDue=signal.at; }
  if(!n.tasks.some(t=>t.companyId===company.id&&!t.done&&t.title==='Reply to '+company.name))
    n.tasks.push({id:`task-reply-${signal.id}`,companyId:company.id,dealId:deal?.id??null,title:'Reply to '+company.name,owner:'Iggy',due:signal.at,done:false,doneAt:null});
  return {state:n,matched:true,duplicate:false,companyId:company.id,alert:`Reply: ${company.name} via ${signal.channel}`};
}
export const AUTOMATION_PLAN=[
 {id:'reply-check',owner:'Iggy',cadence:'runner tick',action:'detect replies, log activity, create reply task, alert; never send'},
 {id:'runner',owner:'Iggy',cadence:'15m day / hourly night',action:'heartbeat, queue, alerts ack, duplicate lock'},
 {id:'brief-sync',owner:'Iggy',cadence:'if-changed after brief edits',action:'sync --if-changed --remote, freshness never faked'},
 {id:'followups',owner:'Killua',cadence:'daily',action:'overdue task queue, bench replacement prompt'},
] as const;
export function automationActivation(input:{runnerAt:string|null;briefsAt:string|null;kv:boolean;botTokens:number;botTotal:number}){
 return [
  {id:'runner',ready:!!input.runnerAt,detail:input.runnerAt?`checked in ${input.runnerAt}`:'install schedule + production token'},
  {id:'brief-sync',ready:!!input.briefsAt,detail:input.briefsAt?`imported ${input.briefsAt}`:'run first if-changed sync'},
  {id:'kv-backup',ready:input.kv,detail:input.kv?'configured':'create namespace + uncomment binding'},
  {id:'bot-tokens',ready:input.botTokens===input.botTotal,detail:`${input.botTokens}/${input.botTotal} configured`}];
}

// CRM Phase 4 (3.8.4): Money context — Stripe events + client portal auth.
// Stripe webhooks are idempotent by event id and never invent money: only a
// recorded paid event moves a deal to won / claims founding. Portal links
// are per-company, expiring, revocable; only a token hash is stored.
export interface StripeEvent { id:string; type:string; at:string; companyId?:string; email?:string;
  amountCents?:number; currency?:string; founding?:boolean; invoiceNumber?:string }
export interface StripeResult { state:CrmState; matched:boolean; duplicate:boolean; companyId:string|null; alert:string|null }
export function applyStripeEvent(s:CrmState,ev:StripeEvent):StripeResult{
  const company=(ev.companyId?s.companies.find(c=>c.id===ev.companyId):undefined)
    ??(ev.email?s.companies.find(co=>co.contacts.some(ct=>ct.identities.some(i=>i.channel==='email'&&i.normalized===normalizeHandle('email',ev.email!)))):undefined);
  if(!company) return {state:s,matched:false,duplicate:false,companyId:null,alert:`Unmatched Stripe event: ${ev.type}`};
  const marker=`stripe-event:${ev.id}`;
  if(s.activities.some(a=>a.summary.includes(marker))) return {state:s,matched:true,duplicate:true,companyId:company.id,alert:null};
  const paid=ev.type==='invoice.paid'||ev.type==='checkout.session.completed'||ev.type==='payment_intent.succeeded';
  const failed=ev.type==='invoice.payment_failed';
  const amount=ev.amountCents!=null?` $${(ev.amountCents/100).toFixed(2)}`:'';
  let n=addActivity(s,{companyId:company.id,dealId:s.deals.find(d=>d.companyId===company.id)?.id??null,
    kind:paid?'payment':failed?'invoice':'invoice',at:ev.at,actor:'Stripe',
    summary:`${paid?'Paid':failed?'Payment failed':'Stripe '+ev.type}${amount}${ev.invoiceNumber?' · '+ev.invoiceNumber:''} [${marker}]`});
  const deal=n.deals.find(d=>d.companyId===company.id);
  if(paid&&deal){ deal.stage='won'; if(ev.founding) deal.founding=true;
    const due=new Date(ev.at.slice(0,10)+'T12:00:00Z'); due.setUTCDate(due.getUTCDate()+30);
    const dueDay=due.toISOString().slice(0,10);
    if(!n.tasks.some(t=>t.companyId===company.id&&t.title.startsWith('Ask testimonial')))
      n.tasks.push({id:`task-testimonial-${ev.id}`,companyId:company.id,dealId:deal.id,
        title:'Ask testimonial · '+company.name,owner:'Yor',due:dueDay,done:false,doneAt:null}); }
  if(failed&&deal){ deal.nextStep='Payment failed — follow up '+company.name; deal.nextStepDue=ev.at.slice(0,10);
    if(!n.tasks.some(t=>t.companyId===company.id&&!t.done&&t.title.startsWith('Payment failed')))
      n.tasks.push({id:`task-payfail-${ev.id}`,companyId:company.id,dealId:deal.id,
        title:'Payment failed — follow up '+company.name,owner:'Iggy',due:ev.at.slice(0,10),done:false,doneAt:null}); }
  return {state:n,matched:true,duplicate:false,companyId:company.id,
    alert:paid?`Paid: ${company.name}${amount}`:failed?`Payment failed: ${company.name}`:null};
}
/** Money summary derives only from recorded payment activities. */
export function moneySummary(s:CrmState,companyId:string){
  const pays=s.activities.filter(a=>a.companyId===companyId&&a.kind==='payment');
  const paidCents=pays.reduce((sum,a)=>{const m=a.summary.match(/\$(\d+\.\d{2})/);return sum+(m?Math.round(parseFloat(m[1])*100):0);},0);
  const deal=s.deals.find(d=>d.companyId===companyId);
  return {paidCents,payments:pays.length,founding:!!deal?.founding,stage:deal?.stage??null};
}
export interface PortalAccess { id:string; companyId:string; tokenHash:string; createdAt:string; expiresAt:string; revokedAt:string|null }
const tokenHash=(token:string)=>{let h1=0xdeadbeef,h2=0x41c6ce57;
  for(let i=0;i<token.length;i++){const c=token.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677);}
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
  h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
  return (h2>>>0).toString(16).padStart(8,'0')+(h1>>>0).toString(16).padStart(8,'0');};
/** Issue a portal link. Caller supplies a high-entropy token (server-side in
    production, HMAC-signed there); only its hash is kept here. */
export function issuePortalAccess(companyId:string,token:string,at:string,days=30):PortalAccess{
  if(token.length<24) throw new Error('portal token too short');
  const exp=new Date(at.slice(0,10)+'T12:00:00Z'); exp.setUTCDate(exp.getUTCDate()+days);
  return {id:`portal-${companyId}-${tokenHash(token).slice(0,8)}`,companyId,tokenHash:tokenHash(token),
    createdAt:at,expiresAt:exp.toISOString().slice(0,10),revokedAt:null};
}
export const revokePortalAccess=(a:PortalAccess,at:string):PortalAccess=>({...a,revokedAt:at});
/** A portal token opens exactly one company, until expiry or revoke. */
export function verifyPortalAccess(list:readonly PortalAccess[],token:string,today:string):string|null{
  const hash=tokenHash(token);
  const hit=list.find(a=>a.tokenHash===hash&&!a.revokedAt&&a.expiresAt>=today);
  return hit?hit.companyId:null;
}

// CRM Phase 5 (3.8.5): Insight context — segments + reporting.
// Everything derives from recorded companies/deals/activities/tasks;
// no hand-typed counts. Timeline pagination keeps pop-up modals
// scrollbar-free: first 6, subtle pager, never a scrolling panel.
export const TIMELINE_PAGE_SIZE=6;
export interface Page<T>{items:T[];page:number;pages:number;total:number;hasPrev:boolean;hasNext:boolean}
export function paginate<T>(items:readonly T[],page=0,pageSize=TIMELINE_PAGE_SIZE):Page<T>{
  const size=Math.max(1,pageSize); const pages=Math.max(1,Math.ceil(items.length/size));
  const p=Math.min(Math.max(0,page),pages-1);
  return {items:items.slice(p*size,p*size+size),page:p,pages,total:items.length,hasPrev:p>0,hasNext:p<pages-1};
}
export const timelinePage=(s:CrmState,companyId:string,page=0)=>paginate(timeline(s,companyId),page,TIMELINE_PAGE_SIZE);

export interface Segment{id:string;label:string;companyIds:string[];count:number}
const dealOf=(s:CrmState,companyId:string)=>s.deals.find(d=>d.companyId===companyId);
const identitiesOf=(s:CrmState,companyId:string)=>
  s.companies.find(c=>c.id===companyId)?.contacts.flatMap(c=>c.identities)??[];
/** Saved segments: stage, money, urgency, consent, channel. A company can
    sit in several; counts are company counts, never deal double-counts. */
export function segments(s:CrmState,today:string):Segment[]{
  const soon=new Date(today+'T12:00:00Z'); soon.setUTCDate(soon.getUTCDate()+3);
  const soonDay=soon.toISOString().slice(0,10);
  const defs:{id:string;label:string;hit:(co:Company)=>boolean}[]=[
    {id:'all',label:'All',hit:()=>true},
    {id:'bench',label:'Bench',hit:co=>dealOf(s,co.id)?.stage==='bench'},
    {id:'contacted',label:'Contacted',hit:co=>dealOf(s,co.id)?.stage==='contacted'},
    {id:'replied',label:'Replied',hit:co=>dealOf(s,co.id)?.stage==='replied'},
    {id:'proposal',label:'Proposal',hit:co=>dealOf(s,co.id)?.stage==='proposal'},
    {id:'won',label:'Won',hit:co=>dealOf(s,co.id)?.stage==='won'},
    {id:'founding',label:'Founding',hit:co=>!!dealOf(s,co.id)?.founding},
    {id:'due-soon',label:'Due soon',hit:co=>{const d=dealOf(s,co.id)?.nextStepDue;return !!d&&d>=today&&d<=soonDay;}},
    {id:'overdue',label:'Overdue',hit:co=>s.tasks.some(t=>t.companyId===co.id&&!t.done&&!!t.due&&t.due<today)},
    {id:'consent-unknown',label:'Consent unknown',hit:co=>identitiesOf(s,co.id).some(i=>i.consent==='unknown')},
    {id:'do-not-contact',label:'Do not contact',hit:co=>identitiesOf(s,co.id).some(i=>i.consent==='do-not-contact')},
    ...CHANNELS.map(ch=>({id:'channel-'+ch,label:ch[0].toUpperCase()+ch.slice(1),
      hit:(co:Company)=>identitiesOf(s,co.id).some(i=>i.channel===ch)})),
  ];
  return defs.map(d=>{const companyIds=s.companies.filter(d.hit).map(c=>c.id);
    return {id:d.id,label:d.label,companyIds,count:companyIds.length};});
}
export const segmentCompanies=(s:CrmState,segmentId:string,today:string):Company[]=>{
  const seg=segments(s,today).find(x=>x.id===segmentId);
  return seg?s.companies.filter(c=>seg.companyIds.includes(c.id)):[];};

const countBy=<T,>(items:readonly T[],key:(x:T)=>string|null)=>{
  const out:Record<string,number>={};
  for(const x of items){const k=key(x); if(k) out[k]=(out[k]??0)+1;} return out;};
const rate=(n:number,d:number)=>d?Math.round((n/d)*1000)/10:null;
/** Reporting: funnel + money + tasks + consent, all derived. Rates are
    null (not 0%) when the denominator has no recorded deals yet. */
export function crmReport(s:CrmState,today:string){
  const stageRank:Record<string,number>={bench:0,'in-review':0,recommended:0,drafted:1,contacted:2,replied:3,proposal:4,won:5,'not-a-fit':-1,dropped:-1};
  const atLeast=(rank:number)=>s.deals.filter(d=>(stageRank[d.stage]??0)>=rank).length;
  const contacted=atLeast(2),replied=atLeast(3),proposal=atLeast(4),won=atLeast(5);
  const paid=s.activities.filter(a=>a.kind==='payment');
  const paidCents=paid.reduce((sum,a)=>{const m=a.summary.match(/\$(\d+\.\d{2})/);
    return sum+(m?Math.round(parseFloat(m[1])*100):0);},0);
  const identities=s.companies.flatMap(c=>c.contacts.flatMap(ct=>ct.identities));
  return {
    companies:s.companies.length,deals:s.deals.length,duplicates:s.duplicates.length,
    byStage:countBy(s.deals,d=>d.stage),
    byArea:countBy(s.companies,c=>c.area),
    bySource:countBy(s.companies,c=>c.source),
    byChannel:countBy(identities,i=>i.channel),
    funnel:{contacted,replied,proposal,won,
      replyRate:rate(replied,contacted),proposalRate:rate(proposal,replied),winRate:rate(won,contacted)},
    money:{paidCents,payments:paid.length,foundingClaimed:s.deals.filter(d=>d.founding).length},
    tasks:{open:s.tasks.filter(t=>!t.done).length,
      overdue:overdueTasks(s,today).length,done:s.tasks.filter(t=>t.done).length},
    consent:countBy(identities,i=>i.consent),
    replies:s.activities.filter(a=>a.kind==='reply').length,
    sent:s.activities.filter(a=>a.kind==='message-sent').length,
  };
}

// Phase 6: security, backup, performance. Backups are checksummed and
// portal token hashes never leave in an export; indexes keep segment
// filtering O(1) per company instead of rescanning deals/identities.
const fnv=(s:string)=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).padStart(8,'0');};
export interface CrmBackup{version:1;at:string;checksum:string;companies:number;state:CrmState}
export function crmBackup(s:CrmState,at:string):CrmBackup{
  const state=clone(s); const body=JSON.stringify(state);
  return {version:1,at,checksum:fnv(body),companies:s.companies.length,state};}
export function verifyCrmBackup(b:CrmBackup):string[]{
  const errs:string[]=[];
  if(b.version!==1)errs.push('unsupported backup version');
  if(fnv(JSON.stringify(b.state))!==b.checksum)errs.push('checksum mismatch: backup corrupted or tampered');
  if(b.companies!==b.state.companies.length)errs.push('company count mismatch');
  errs.push(...crmInvariants(b.state)); return errs;}
export function restoreCrmBackup(b:CrmBackup,opts:{approved:boolean}):CrmState{
  if(!opts.approved)throw new Error('CRM restore needs Marco approval');
  const errs=verifyCrmBackup(b); if(errs.length)throw new Error('CRM backup invalid: '+errs.join('; '));
  return clone(b.state);}
/** Export-safe copy: portal hashes and raw handles can be stripped. */
export function redactForExport(s:CrmState,opts:{stripHandles?:boolean}={}):CrmState{
  const n=clone(s);
  if(opts.stripHandles)for(const co of n.companies)for(const ct of co.contacts)
    for(const i of ct.identities){i.handle='[redacted]';i.normalized='[redacted]';}
  return n;}
export interface CrmIndex{dealByCompany:Map<string,Deal>;companyById:Map<string,Company>;
  identityOwner:Map<string,string>;openTasksByCompany:Map<string,CrmTask[]>}
export function buildCrmIndex(s:CrmState):CrmIndex{
  const dealByCompany=new Map(s.deals.map(d=>[d.companyId,d]));
  const companyById=new Map(s.companies.map(c=>[c.id,c]));
  const identityOwner=new Map<string,string>();
  for(const co of s.companies)for(const ct of co.contacts)for(const i of ct.identities)
    identityOwner.set(i.channel+':'+i.normalized,co.id);
  const openTasksByCompany=new Map<string,CrmTask[]>();
  for(const t of s.tasks)if(!t.done){const a=openTasksByCompany.get(t.companyId)??[];a.push(t);openTasksByCompany.set(t.companyId,a);}
  return {dealByCompany,companyById,identityOwner,openTasksByCompany};}
/** Retention: activities older than the window summarize to a count, never
    silently vanish; money/consent/merge records are kept forever. */
export function retentionPlan(s:CrmState,today:string,keepDays=730){
  const cut=new Date(today+'T12:00:00Z');cut.setUTCDate(cut.getUTCDate()-keepDays);
  const cutDay=cut.toISOString().slice(0,10);
  const keepForever=new Set(['payment','consent','merge','agreement']);
  const archivable=s.activities.filter(a=>a.at<cutDay&&!keepForever.has(a.kind));
  return {cutDay,archivable:archivable.length,kept:s.activities.length-archivable.length};}

// CRM Phase 7 (3.8.7): award polish + final gate + production wiring plan.
// The gate is derived from records, never hand-typed: a check passes only
// when the data proves it. Storage wiring maps each aggregate to one
// Durable Object SQLite table; cutover is flag-gated with rollback.
export interface GateCheck { id:string; label:string; pass:boolean; detail:string }
export function crmFinalGate(s:CrmState,today:string,activation:{id:string;ready:boolean}[]=[]){
  const inv=crmInvariants(s);
  const openDeals=s.deals.filter(d=>!['won','dropped','not-a-fit'].includes(d.stage));
  const noNext=openDeals.filter(d=>!d.nextStep||!d.nextStepDue);
  const consentUnknown=s.companies.flatMap(c=>c.contacts.flatMap(x=>x.identities)).filter(i=>i.consent==='unknown').length;
  const overdue=overdueTasks(s,today).length;
  const ready=activation.filter(a=>a.ready).length;
  const checks:GateCheck[]=[
    {id:'invariants',label:'Record invariants',pass:inv.length===0,detail:inv.length?inv.join('; '):'one primary contact, identities owned, deals linked'},
    {id:'duplicates',label:'Duplicate keys',pass:s.duplicates.length===0,detail:s.duplicates.length?`${s.duplicates.length} unresolved`:'0 unresolved'},
    {id:'next-steps',label:'Every open deal has a next step',pass:noNext.length===0,detail:noNext.length?`${noNext.length} missing`:`${openDeals.length} open, all dated`},
    {id:'overdue',label:'Overdue follow-ups',pass:overdue===0,detail:overdue?`${overdue} overdue`:'none overdue'},
    {id:'consent',label:'Consent recorded',pass:consentUnknown===0,detail:consentUnknown?`${consentUnknown} identities unknown`:'all recorded'},
    {id:'activation',label:'Automation activation',pass:activation.length>0&&ready===activation.length,detail:`${ready}/${activation.length} ready`}];
  return {ready:checks.every(c=>c.pass),passed:checks.filter(c=>c.pass).length,total:checks.length,checks};
}
/** One table per aggregate in the existing OfficeState Durable Object.
    Event idempotency keys live in crm_events so reply/Stripe replays are
    no-ops after cutover, exactly as in the in-memory model. */
export const CRM_STORAGE_TABLES=[
  {table:'crm_companies',aggregate:'Company',key:'id'},
  {table:'crm_contacts',aggregate:'Contact',key:'id, company_id'},
  {table:'crm_identities',aggregate:'ChannelIdentity',key:'id, contact_id, channel+normalized unique'},
  {table:'crm_deals',aggregate:'Deal',key:'id, company_id'},
  {table:'crm_activities',aggregate:'Activity',key:'id, company_id, at'},
  {table:'crm_tasks',aggregate:'Task',key:'id, company_id, due'},
  {table:'crm_portal_access',aggregate:'PortalAccess',key:'company_id, token_hash'},
  {table:'crm_events',aggregate:'Idempotency',key:'event_id'}] as const;
export function storageRowCounts(s:CrmState,portalCount=0){
  return {crm_companies:s.companies.length,
    crm_contacts:s.companies.reduce((n,c)=>n+c.contacts.length,0),
    crm_identities:s.companies.reduce((n,c)=>n+c.contacts.reduce((m,x)=>m+x.identities.length,0),0),
    crm_deals:s.deals.length,crm_activities:s.activities.length,crm_tasks:s.tasks.length,
    crm_portal_access:portalCount,crm_events:s.activities.filter(a=>/\[(reply-signal|stripe-event):/.test(a.summary)).length};
}
/** Cutover sequence. Each step is reversible until the flag flips;
    Marco approves merge/deploy and any deletion of legacy prospect rows. */
export const CRM_WIRING_STEPS=[
  {id:'schema',label:'Add crm_* tables beside prospect rows (additive, no deletes)'},
  {id:'backfill',label:'Backfill via migrateProspects; verify invariants + row counts'},
  {id:'dual-write',label:'Dual-write: prospect edits also write CRM aggregates'},
  {id:'dual-read',label:'Dashboard Work reads CRM behind a flag; diff counts daily'},
  {id:'cutover',label:'Flip flag: CRM is the record; prospects become a view'},
  {id:'rollback',label:'Rollback = flag off; legacy rows untouched until Marco deletes'}] as const;
/** Device matrix: same budgets every release, measured rendered. */
export const CRM_DEVICE_MATRIX=[
  {device:'Marco iPhone Safari',width:390,budget:'CRM interactive <2s, modal fits, no inner scrollbar'},
  {device:'Low Android Chrome',width:360,budget:'cards 1 column, 44px targets, no overflow'},
  {device:'Short phone',width:360,height:640,budget:'modal sections paginate 1-up, timeline 6/page'},
  {device:'Tablet',width:768,budget:'stage bar + search one row, modal 720px max'},
  {device:'Laptop/desktop',width:1280,budget:'Next 3 days horizontal, gaps >=12px, console 0'},
  {device:'Slow 4G',width:390,budget:'sample tour from cache, freshness never faked'}] as const;
/** Record search: name, area, contact, handle. Every word must match. */
export function searchCompanies(s:CrmState,query:string):string[]{
  const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if(!words.length) return s.companies.map(c=>c.id);
  return s.companies.filter(co=>{
    const hay=[co.name,co.area??'',co.source??'',
      ...co.contacts.flatMap(ct=>[ct.name??'',...ct.identities.flatMap(i=>[i.channel,i.normalized])])]
      .join(' ').toLowerCase();
    return words.every(w=>hay.includes(w));}).map(c=>c.id);
}
