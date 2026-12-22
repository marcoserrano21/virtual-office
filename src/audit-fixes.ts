// 3.4.12 audit fixes: pure logic shared by dashboard, office and tests.
export const stripLifecycle = (s:string)=>s.replace(/\s*\((?:sample|spec|sample\/spec|simulation)\)\s*/gi,' ').replace(/\[(?:simulation|sample|spec)\]/gi,' ');
export function canonicalProspectId(name:string, website?:string|null, contact?:string|null):string{
  const host=(website??'').toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split(/[/?#]/)[0];
  const base=stripLifecycle(name).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
    .replace(/['’]/g,'').replace(/\b(llc|inc|co|company|the|and|&)\b/g,' ').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
  const who=(contact??'').toLowerCase().replace(/[^a-z0-9@.]+/g,'');
  return host?`${base}@${host}`:who?`${base}:${who}`:base;
}
export interface DupGroup<T>{canonical:string;rows:T[]}
export function duplicateGroups<T extends {name:string;website?:string|null;contact?:string|null}>(rows:readonly T[]):DupGroup<T>[]{
  const m=new Map<string,T[]>(); for(const r of rows){const k=canonicalProspectId(r.name,r.website,r.contact);m.set(k,[...(m.get(k)??[]),r]);}
  return [...m].filter(([,v])=>v.length>1).map(([canonical,rows])=>({canonical,rows}));
}
/** Merge preview: keep earliest/first, preserve every non-empty field, audit line. */
export function mergePreview<T extends Record<string,unknown>>(rows:readonly T[]){
  const keep=rows[0]; const merged:Record<string,unknown>={...keep};
  for(const r of rows.slice(1)) for(const [k,v] of Object.entries(r)) if((merged[k]==null||merged[k]==='')&&v!=null&&v!=='') merged[k]=v;
  return {keep,merged,audit:`Merged ${rows.length} duplicate records into ${String(keep.name??keep.id??'record')}; fields preserved, duplicates tombstoned.`};
}
export type Sla='ok'|'warn'|'breach'|'unknown';
export function freshnessSla(at:number|null|undefined,now:number,warnH=24,breachH=48):{state:Sla;ageH:number|null}{
  if(!at) return {state:'unknown',ageH:null}; const ageH=Math.max(0,(now-at)/3600000);
  return {state:ageH>=breachH?'breach':ageH>=warnH?'warn':'ok',ageH};
}
export function runnerSla(lastRunAt:number|null|undefined,queueDepth:number|null|undefined,now:number){
  const f=freshnessSla(lastRunAt,now,12,24);
  return {...f,queue:queueDepth??null,blocked:(queueDepth??0)>0&&f.state!=='ok',
    label:!lastRunAt?'Runner not scheduled':f.state==='breach'?'Runner SLA breached':f.state==='warn'?'Runner check-in aging':'Runner within SLA'};
}
export function approvalSla(createdAt:number,now:number){const h=Math.max(0,(now-createdAt)/3600000);
  return {ageH:h,state:(h>=48?'breach':h>=24?'warn':'ok') as Sla,label:h>=48?'Approval SLA breached (48h+)':h>=24?'Approval aging (24h+)':'Within approval SLA'};}
/** Bulk approve preview: only reviewed, non-sample, placeholder-free rows. */
export function bulkApprovePreview<T extends {reviewed?:boolean;test?:boolean;placeholder?:boolean}>(rows:readonly T[]){
  const eligible=rows.filter(r=>r.reviewed&&!r.test&&!r.placeholder);
  return {eligible,blocked:rows.length-eligible.length,summary:`Bulk preview: ${eligible.length} ready to approve and log follow-up, ${rows.length-eligible.length} blocked, nothing sends.`};
}
/** One counts source reconciliation across surfaces. */
export function reconcileCounts(c:{today:number;work:number;messages:number;week:number;calendar:number}){
  const stale=c.calendar!==c.messages;
  return {...c,consistent:!stale,note:stale?'Calendar count differs from Messages; both now read dashboardCounts.':'Counts reconciled from one source.'};
}
export function messengerFallback(channel:string|null|undefined,contact?:string|null){
  if(!/messenger|facebook/i.test(channel??'')) return null;
  return {blocked:true,fallback:/@/.test(contact??'')?'Email':'Instagram DM or email',note:'Facebook Messenger outreach is blocked. Use email or Instagram DM; log the fallback channel.'};
}
export const rateLabel=(num:number,den:number)=>den===0?'Insufficient data (0 denominator)':`${Math.round(num/den*100)}% (${num}/${den}${den<3?', small sample':''})`;
export const US_HOLIDAYS=new Set(['2026-01-01','2026-01-19','2026-02-16','2026-05-25','2026-06-19','2026-07-03','2026-09-07','2026-11-26','2026-11-27','2026-12-25','2027-01-01','2027-01-18','2027-02-15','2027-05-31','2027-06-18','2027-07-05','2027-09-06','2027-11-25','2027-11-26','2027-12-24']);
export const isHoliday=(d:string)=>US_HOLIDAYS.has(d);
/** No follow-up before approval: only Approved/Sent may schedule. */
export const followupEligible=(status:string)=>['Approved','Sent','Follow-up required'].includes(status);
export function truncateLabel(s:string,max=22){return s.length<=max?s:`${s.slice(0,max-1).trimEnd()}…`;}
/** Edit preserve: blank incoming fields never erase stored values. */
export function preserveEdit<T extends Record<string,unknown>>(stored:T,incoming:Partial<T>):T{
  const out={...stored}; for(const [k,v] of Object.entries(incoming)) if(v!==undefined&&v!==null&&v!=='') (out as Record<string,unknown>)[k]=v; return out;
}
export const hasActiveFilters=(f:Record<string,string|undefined>)=>Object.values(f).some(v=>v&&v!=='newest');
