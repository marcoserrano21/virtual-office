// 3.2: public sample ops tour. Fictional data only, baked in at build time.
// This page never calls the API and holds no auth data.
import './demo-ops.css';
import '../styles/debox.css';
import '../styles/surfaces.css';
import '../styles/modal-system.css';
import { initTheme } from '../theme';
initTheme();
import { renderTemplate } from '../ops';

const body = document.getElementById('demo-body') as HTMLTextAreaElement | null;
const select = document.getElementById('demo-template') as HTMLSelectElement | null;
const fill = () => {
  if (body && select) body.value = renderTemplate(select.value, { name: 'Alex', project: 'the Harbor Dental booking flow (fictional)' });
};
select?.addEventListener('change', fill);
fill();

const note = document.getElementById('demo-note');
let timer = 0;
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-demo-note]');
  if (!b || !note) return;
  note.textContent = b.dataset.demoNote ?? '';
  note.hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => { note.hidden = true; }, 6000);
});

// 3.6.3: spiral calendar sample. Fictional records only, dated relative to
// today so Marco always sees overdue, today, stacking, and upcoming states.
import { addCalendarDays, todayInTz, type CalendarEvent } from '../calendar-model';
import { defaultCalendarState } from '../calendar-ui';
import {
  applySpiralDay, applySpiralFilter, applySpiralNav, applySpiralSort, attachSpiralGestures,
  renderSpiralCalendarHtml, type SpiralFilter, type SpiralSort,
} from '../spiral-calendar';

const calRoot = document.getElementById('spiral-calendar');
if (calRoot) {
  const today = todayInTz(Date.now(), 'America/New_York');
  const ev = (
    id: string, offset: number, kind: CalendarEvent['kind'], entity: string,
    title: string, sub: string, tone: CalendarEvent['tone'], status: string,
  ): CalendarEvent => {
    const day = addCalendarDays(today, offset);
    return {
      id, day, kind, scope: 'work', title, sub, tone, href: null, entity, status,
      isPast: day < today, isOverdue: status === 'Overdue', test: true,
    };
  };
  const sampleEvents: CalendarEvent[] = [
    ev('s1', -4, 'message-followup', 'Sunset Realty', 'Follow-up due: Sunset Realty', 'Email · listing page', 'alert', 'Overdue'),
    ev('s2', -2, 'invoice-paid', 'Lake Nona Bakery', 'INV-SAMPLE-1 paid · Lake Nona Bakery', 'Paid', 'ok', 'paid'),
    ev('s3', -1, 'message-sent', 'Harbor Dental', 'Sent (confirmed): Harbor Dental', 'Email · booking flow', 'ok', 'Sent (confirmed)'),
    ev('s4', 0, 'prospect-step', 'Harbor Dental', 'Harbor Dental: Review booking flow findings', 'Replied', 'warn', 'Replied'),
    ev('s5', 0, 'job-task', 'River Florist', 'Findings report v3', 'River Florist · Iggy · doing', 'plain', 'doing'),
    ev('s6', 1, 'prospect-step', 'Lake Nona Bakery', 'Lake Nona Bakery: Send menu page preview', 'Contacted', 'warn', 'Contacted'),
    ev('s7', 2, 'job-due', 'River Florist', 'River Florist · Discovery sprint due', 'Active · Findings', 'info', 'Active'),
    ev('s8', 2, 'invoice-due', 'Lake Nona Bakery', 'INV-SAMPLE-2 due · Lake Nona Bakery', 'Sent', 'warn', 'sent'),
    ev('s9', 2, 'prospect-step', 'Sunset Realty', 'Sunset Realty: Call about listing photos', 'Contacted', 'warn', 'Contacted'),
    ev('s10', 2, 'proposal-valid', 'Harbor Dental', 'Proposal valid until: Harbor Dental booking flow', 'Harbor Dental · sent', 'info', 'sent'),
    ev('s11', 2, 'activity', 'Serrano Signal', 'Post: Spiral calendar build notes', 'X · Scheduled', 'warn', 'Scheduled'),
    ev('s12', 5, 'prospect-step', 'Palm Pilates Studio', 'Palm Pilates Studio: Send class schedule preview', 'New', 'warn', 'New'),
    ev('s13', 7, 'job-task', 'Harbor Dental', 'Booking flow wireframe', 'Harbor Dental · Marco · todo', 'plain', 'todo'),
    ev('s14', 9, 'invoice-due', 'River Florist', 'INV-SAMPLE-3 due · River Florist', 'Draft', 'plain', 'draft'),
    ev('s15', 12, 'activity', 'Serrano Signal', 'Business event: Scorecard review', 'Internal · Scheduled', 'warn', 'Scheduled'),
  ];
  let calState = defaultCalendarState(today);
  const renderCal = () => { calRoot.innerHTML = renderSpiralCalendarHtml(sampleEvents, calState, { today }); };
  renderCal();
  attachSpiralGestures(calRoot, { nav: (dir) => { calState = applySpiralNav(calState, dir, today); renderCal(); } });
  calRoot.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const nav = t.closest<HTMLButtonElement>('[data-spiral-nav]');
    if (nav) { calState = applySpiralNav(calState, nav.dataset.spiralNav as 'prev' | 'today' | 'next', today); renderCal(); calRoot.querySelector<HTMLButtonElement>(`[data-spiral-nav="${nav.dataset.spiralNav}"]`)?.focus({ preventScroll: true }); return; }
    const day = t.closest<HTMLButtonElement>('[data-spiral-day]');
    if (day) { calState = applySpiralDay(calState, day.dataset.spiralDay!); renderCal(); calRoot.querySelector<HTMLButtonElement>(`[data-spiral-day="${day.dataset.spiralDay}"]`)?.focus({ preventScroll: true }); return; }
    const filter = t.closest<HTMLButtonElement>('[data-spiral-filter]');
    if (filter) { calState = applySpiralFilter(calState, filter.dataset.spiralFilter as SpiralFilter); renderCal(); calRoot.querySelector<HTMLButtonElement>(`[data-spiral-filter="${filter.dataset.spiralFilter}"]`)?.focus({ preventScroll: true }); return; }
    if (t.closest('[data-spiral-sheet-close]')) { calState = { ...calState, spiralSheetDay: null, spiralDir: null }; renderCal(); }
  });
  calRoot.addEventListener('change', (e) => {
    const t = e.target as HTMLSelectElement;
    if (t.matches('[data-spiral-sort]')) { calState = applySpiralSort(calState, t.value as SpiralSort); renderCal(); calRoot.querySelector<HTMLSelectElement>('[data-spiral-sort]')?.focus({ preventScroll: true }); }
  });
}

// Founding sections disappear once all 3 spots are claimed (Marco Dec 26).
import { foundingState, foundingVisible } from '../founding';
const demoFounding=foundingState({});
document.querySelectorAll<HTMLElement>('[data-founding]').forEach(el=>{el.hidden=!foundingVisible(demoFounding);});
const demoSearch=document.getElementById('demo-search') as HTMLInputElement|null;
const demoOut=document.getElementById('demo-search-out');
demoSearch?.addEventListener('input',()=>{const q=demoSearch.value.trim().toLowerCase(); const rows=['Harbor Dental founding Discovery $400','River Florist follow-up']; const hits=q?rows.filter(r=>q.split(/\s+/).every(w=>r.toLowerCase().includes(w))):rows; if(demoOut) demoOut.textContent=hits.length?`${hits.length} sample ${hits.length===1?'message':'messages'} shown: ${hits.join(' · ')}`:'Nothing matches. Clear search to see sample messages.';});

// CRM sample: segments, reporting, clickable records + paginated modal.
// Fictional only. Timeline pages 6 at a time; the dialog never scrolls.
import { migrateProspects, crmInvariants, emptyState, tasksFromDeals, addActivity, timelinePage, detectReply, automationActivation, applyStripeEvent, moneySummary, issuePortalAccess, verifyPortalAccess, segments, crmReport, paginate, crmFinalGate, searchCompanies } from '../crm';
const crmRoot=document.getElementById('crm-record');
if(crmRoot){ const g=migrateProspects([
 {id:'harbor',name:'Harbor Dental',area:'Lake Nona',source:'Instagram',status:'Replied',contact:'Alex (owner) · alex@harbor.example · instagram.com/harbordental',website:'https://harbordental.example',nextStep:'Review booking flow findings',nextStepDue:'2026-12-28',confidence:'high'},
 {id:'river',name:'River Florist',area:'Orlando',source:'Google',status:'Contacted',contact:'@riverflorist',nextStep:'Follow up',nextStepDue:'2026-12-29',confidence:'medium'},
 {id:'bakery',name:'Lake Nona Bakery',area:'Lake Nona',source:'Referral',status:'Proposal',contact:'Maya · maya@bakery.example',nextStep:'Send menu page preview',nextStepDue:'2026-12-27',confidence:'high'},
 {id:'sunset',name:'Sunset Realty',area:'Winter Garden',source:'Google',status:'New',contact:'hello@sunset.example',nextStep:'Call about listing photos',nextStepDue:'2026-12-22',confidence:'low'},
 {id:'palm',name:'Palm Pilates',area:'Lake Nona',source:'Instagram',status:'Replied',contact:'@palmpilates',nextStep:'Send class schedule preview',nextStepDue:'2026-12-31',confidence:'medium'}]);
 const esc=(v:string)=>v.replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]!));
 const TODAY='2026-12-26';
 let s=emptyState(g); s.tasks=tasksFromDeals(g);
 s=detectReply(s,{id:'sample-harbor-reply',channel:'instagram',handle:'@harbordental',at:'2026-12-26',summary:'Replied: send findings'}).state;
 s=applyStripeEvent(s,{id:'evt_sample_harbor_paid',type:'invoice.paid',at:'2026-12-26',companyId:'co-harbor',amountCents:40000,founding:true,invoiceNumber:'INV-SAMPLE-1'}).state;
 // Extra fictional touches so Harbor's timeline really paginates (6/page).
 for(const [kind,at,actor,summary] of [
  ['note','2026-12-15','Iggy','Leak: booking button hides below the fold on mobile'],
  ['message-sent','2026-12-16','Iggy','Sent preview: booking flow fix'],
  ['call','2026-12-18','Marco','Call: owner confirmed front-desk pain'],
  ['proposal','2026-12-20','Iggy','Proposal sent: Discovery $400 founding'],
  ['agreement','2026-12-23','Alex','Agreement signed: Discovery Sprint'],
  ['invoice','2026-12-24','Iggy','Invoice sent: INV-SAMPLE-1 $400.00'],
  ['note','2026-12-25','Iggy','Findings draft ready for review'],
  ['stage-change','2026-12-26','Iggy','Stage: replied → won on payment'],
 ] as const) s=addActivity(s,{companyId:'co-harbor',dealId:'deal-harbor',kind,at,actor,summary});
 const portal=[issuePortalAccess('co-harbor','sample-portal-token-harbor-0123456789','2026-12-26')];
 const activation=automationActivation({runnerAt:null,briefsAt:null,kv:false,botTokens:0,botTotal:12});
 const segs=segments(s,TODAY); const report=crmReport(s,TODAY);
 const emoji=(id:string)=>({'co-harbor':'🦷','co-river':'🌸','co-bakery':'🥐','co-sunset':'🏠','co-palm':'🌴'} as Record<string,string>)[id]??'•';
 const dealFor=(id:string)=>s.deals.find(d=>d.companyId===id)!;
 const card=(co:any)=>{const ct=co.contacts[0];const deal=dealFor(co.id);return `<button type="button" class="item crm-card" data-crm-open="${esc(co.id)}" aria-haspopup="dialog"><span class="crm-card-top"><span class="crm-avatar" aria-hidden="true">${emoji(co.id)}</span><span class="crm-card-head"><span class="title">${esc(co.name)}</span><span class="sub">${esc(co.area??'')} · ${esc(ct.name??'Contact unknown')}</span></span><span class="crm-stage">${esc(deal.stage)}</span></span><span class="sub">Next: ${esc(deal.nextStep??'—')} · ${esc(deal.nextStepDue??'')}</span><span class="crm-open">Open record →</span></button>`};
 const pct=(v:number|null)=>v==null?'—':v+'%';
 const stageIds=['all','bench','contacted','replied','proposal','won'];
 const stageSegs=segs.filter(x=>stageIds.includes(x.id));
 const moreSegs=segs.filter(x=>!stageIds.includes(x.id)&&x.count>0);
 crmRoot.innerHTML=
  `<div class="crm-filterbar"><div class="crm-stagebar" role="group" aria-label="Stage">${stageSegs.map(x=>`<button type="button" data-crm-seg="${esc(x.id)}" aria-pressed="${x.id==='all'}">${esc(x.label)} <span>${x.count}</span></button>`).join('')}</div>`
  +`<label class="crm-search"><span class="sr-only">Search companies</span><input type="search" data-crm-search placeholder="Search companies" autocomplete="off"></label>`
  +`<details class="crm-more"><summary>More filters <span class="crm-more-count" hidden></span></summary><div class="crm-more-pop">${moreSegs.map(x=>`<label><input type="checkbox" data-crm-more="${esc(x.id)}"> ${esc(x.label)} <span>${x.count}</span></label>`).join('')}<button type="button" class="crm-more-clear" data-crm-clear hidden>Clear ×</button></div></details><span class="crm-count" data-crm-count aria-live="polite"></span></div>`
  +`<div class="crm-cards" id="crm-cards">${s.companies.map(card).join('')}</div>`
  +`<article class="item"><p class="title">Reporting</p><p class="sub">Funnel: contacted ${report.funnel.contacted} · replied ${report.funnel.replied} (${pct(report.funnel.replyRate)}) · proposal ${report.funnel.proposal} · won ${report.funnel.won} (${pct(report.funnel.winRate)} win)</p><p class="sub">Money: $${(report.money.paidCents/100).toFixed(2)} paid · ${report.money.payments} payment · founding claimed ${report.money.foundingClaimed}/3 · tasks ${report.tasks.open} open · ${report.tasks.overdue} overdue</p><p class="sub">By area: ${Object.entries(report.byArea).map(([k,v])=>esc(k)+' '+v).join(' · ')} · By channel: ${Object.entries(report.byChannel).map(([k,v])=>esc(k)+' '+v).join(' · ')}</p></article>`
  +`<article class="item"><p class="title">Automation</p><p class="sub">Reply check · runner 15m day / hourly night · brief sync if-changed · follow-ups daily. Never sends.</p><p class="sub">Activation: ${activation.map(x=>esc(x.id)+' — '+esc(x.detail)).join(' · ')}</p></article>`
  +(()=>{const gate=crmFinalGate(s,TODAY,activation);return `<article class="item"><p class="title">Final gate · ${gate.passed}/${gate.total}</p>${gate.checks.map(c=>`<p class="sub">${c.pass?'✓':'○'} <strong>${esc(c.label)}</strong> · ${esc(c.detail)}</p>`).join('')}</article>`;})()
  +`<dialog class="crm-dialog" id="crm-dialog" aria-labelledby="crm-dialog-title"><div class="crm-modal" id="crm-modal"></div></dialog>`;
 const dialog=document.getElementById('crm-dialog') as HTMLDialogElement;
 const modal=document.getElementById('crm-modal')!;
 const cardsRoot=document.getElementById('crm-cards')!;
 let stageId='all'; const moreIds=new Set<string>(); let query='';
 const applyFilters=()=>{const stage=segs.find(x=>x.id===stageId);
  const more=[...moreIds].map(id=>segs.find(x=>x.id===id)).filter(Boolean);
  const found=new Set(searchCompanies(s,query));
  const hits=s.companies.filter(co=>found.has(co.id)&&(stage?.companyIds.includes(co.id)??true)
   &&more.every(m=>m!.companyIds.includes(co.id)));
  cardsRoot.innerHTML=hits.map(card).join('')||'<div class="crm-empty"><p class="title">No companies match</p><button type="button" data-crm-reset>Clear search and filters</button></div>';
  const count=crmRoot.querySelector<HTMLElement>('[data-crm-count]');
  if(count)count.textContent=`${hits.length} ${hits.length===1?'company':'companies'}`;
  const badge=crmRoot.querySelector<HTMLElement>('.crm-more-count');
  if(badge){badge.hidden=moreIds.size===0;badge.textContent=moreIds.size?String(moreIds.size):'';}
  const clear=crmRoot.querySelector<HTMLElement>('[data-crm-clear]');
  if(clear)clear.hidden=moreIds.size===0;};
 crmRoot.addEventListener('click',e=>{const t=e.target as HTMLElement;
  const seg=t.closest<HTMLElement>('[data-crm-seg]');
  if(seg){stageId=seg.dataset.crmSeg!;
   crmRoot.querySelectorAll('[data-crm-seg]').forEach(b=>b.setAttribute('aria-pressed',String(b===seg)));
   applyFilters();return;}
  if(t.closest('[data-crm-reset]')){query='';stageId='all';moreIds.clear();
   const inp=crmRoot.querySelector<HTMLInputElement>('[data-crm-search]');if(inp)inp.value='';
   crmRoot.querySelectorAll('[data-crm-seg]').forEach(b=>b.setAttribute('aria-pressed',String((b as HTMLElement).dataset.crmSeg==='all')));
   crmRoot.querySelectorAll<HTMLInputElement>('[data-crm-more]').forEach(c=>{c.checked=false;});
   applyFilters();return;}
  if(t.closest('[data-crm-clear]')){moreIds.clear();
   crmRoot.querySelectorAll<HTMLInputElement>('[data-crm-more]').forEach(c=>{c.checked=false;});
   applyFilters();}});
 crmRoot.addEventListener('input',e=>{const c=e.target as HTMLInputElement;
  if(c.matches('[data-crm-search]')){query=c.value;applyFilters();}});
 crmRoot.addEventListener('change',e=>{const c=e.target as HTMLInputElement;
  if(c.matches('[data-crm-more]')){c.checked?moreIds.add(c.dataset.crmMore!):moreIds.delete(c.dataset.crmMore!);applyFilters();}});
 applyFilters();
 let returnFocus:HTMLElement|null=null; let openId:string|null=null; let tlPage=0; let taskPage=0; let secPage=0;
 const close=()=>{dialog.close();openId=null;returnFocus?.focus({preventScroll:true});};
 const pager=(kind:string,page:number,pages:number)=>pages>1
  ?`<span class="crm-pager"><button type="button" data-crm-page="${kind}:prev" aria-label="Previous ${kind} page" ${page===0?'disabled':''}>‹</button><span aria-live="polite">${page+1} / ${pages}</span><button type="button" data-crm-page="${kind}:next" aria-label="Next ${kind} page" ${page>=pages-1?'disabled':''}>›</button></span>`:'';
 const renderModal=()=>{const secPages=matchMedia('(max-width:560px) and (max-height:700px)').matches?4:2;secPage=Math.min(secPage,secPages-1);modal.dataset.secPage=String(secPage);modal.dataset.secPages=String(secPages);const id=openId!;const co=s.companies.find(x=>x.id===id)!;const ct=co.contacts[0];const deal=dealFor(id);
  const tl=timelinePage(s,id,tlPage); tlPage=tl.page;
  const tasks=paginate(s.tasks.filter(x=>x.companyId===id),taskPage,3); taskPage=tasks.page;
  modal.innerHTML=`<div class="crm-modal-head"><span class="crm-avatar large" aria-hidden="true">${emoji(id)}</span><div class="crm-modal-title"><p class="crm-eyebrow">CRM record</p><h3 id="crm-dialog-title">${esc(co.name)}</h3><p class="sub">${esc(co.area??'')} · Deal ${esc(deal.stage)} · owner ${esc(deal.owner)}</p></div><button type="button" class="crm-close" data-crm-close aria-label="Close ${esc(co.name)} record">×</button></div>
  <div class="crm-next"><span>Next step</span><strong>${esc(deal.nextStep??'—')}</strong><span>${esc(deal.nextStepDue??'')}</span></div>
  <div class="crm-secbar"><span>Details</span>${pager('sections',secPage,secPages)}</div>
  <div class="crm-modal-grid">
   <section class="crm-panel" data-sec="0"><h4>Contact</h4><p class="title">${esc(ct.name??'Unknown')}</p>${ct.identities.map(x=>`<p class="sub"><strong>${esc(x.channel)}</strong> ${esc(x.normalized)} · consent ${esc(x.consent)}</p>`).join('')||'<p class="sub">No identities recorded.</p>'}</section>
   <section class="crm-panel" data-sec="1"><h4>Money</h4>${(()=>{const m=moneySummary(s,id);return `<p class="sub"><strong>$${(m.paidCents/100).toFixed(2)} paid</strong> · ${m.payments} payment${m.payments===1?'':'s'}${m.founding?' · founding claimed':''}</p><p class="sub">Stripe events idempotent · testimonial ask day 30</p>`;})()}</section>
   <section class="crm-panel" data-sec="2"><h4>Client portal</h4><p class="sub">${verifyPortalAccess(portal,'sample-portal-token-harbor-0123456789','2026-12-26')===id?'Private link active · expires '+portal[0].expiresAt+' · revocable':'No portal link issued'}</p><p class="sub">One company per link · hash only stored</p></section>
   <section class="crm-panel" data-sec="3"><div class="crm-panel-head"><h4>Tasks</h4>${pager('tasks',tasks.page,tasks.pages)}</div>${tasks.items.map(x=>`<p class="sub"><strong>${x.done?'Done':'Open'}</strong> ${esc(x.title)} · ${esc(x.due??'No date')} · ${esc(x.owner)}</p>`).join('')||'<p class="sub">No tasks.</p>'}</section>
  </div>
  <section class="crm-panel crm-timeline"><div class="crm-panel-head"><h4>Timeline</h4>${pager('timeline',tl.page,tl.pages)}</div>${tl.items.map(x=>`<p class="sub crm-tl-row">${esc(x.at)} · <strong>${esc(x.kind)}</strong> · ${esc(x.label)}</p>`).join('')||'<p class="sub">No activity yet.</p>'}</section>
  `;};
 const open=(id:string,trigger:HTMLElement)=>{openId=id;tlPage=0;taskPage=0;secPage=0;renderModal();
  returnFocus=trigger;dialog.showModal();modal.querySelector<HTMLButtonElement>('[data-crm-close]')?.focus({preventScroll:true});};
 crmRoot.addEventListener('click',e=>{const t=e.target as HTMLElement;const opener=t.closest<HTMLElement>('[data-crm-open]');if(opener){open(opener.dataset.crmOpen!,opener);return;}if(t.closest('[data-crm-close]'))close();});
 dialog.addEventListener('click',e=>{const t=e.target as HTMLElement;
  const pg=t.closest<HTMLButtonElement>('[data-crm-page]');
  if(pg&&!pg.disabled){const [kind,dir]=pg.dataset.crmPage!.split(':');
   if(kind==='timeline')tlPage+=dir==='next'?1:-1; else if(kind==='sections')secPage=Math.max(0,secPage+(dir==='next'?1:-1)); else taskPage+=dir==='next'?1:-1;
   renderModal();
   const btns=[...modal.querySelectorAll<HTMLButtonElement>('[data-crm-page]')];
   (btns.find(b=>b.dataset.crmPage===kind+':'+dir&&!b.disabled)
    ??btns.find(b=>b.dataset.crmPage===kind+':'+(dir==='next'?'prev':'next')&&!b.disabled))?.focus({preventScroll:true});
   return;}
  if(e.target===dialog)close();});
 dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}});
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
}

// Signal Room sample: private Marco / Iggy / Killua messages with receipts,
// pinned, attachments, search. Fictional thread, posts stay in this page.
import { emptyRoom, postMessage, markRead, togglePin, pinnedMessages, searchRoom, receiptSummary, unreadCount, SIGNAL_MEMBERS } from '../signal-room';
const signalRoot=document.getElementById('signal-room');
if(signalRoot){
 const esc2=(v:string)=>v.replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]!));
 const nowLabel=()=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}).format(new Date());
 let room=emptyRoom();
 room=postMessage(room,'iggy','Dec 28 bumps are drafted and reviewed. UB by email, Maid by verified email, never Messenger.','2026-12-26 21:12',[{name:'bump-copy-dec28.md',kind:'doc',sizeKb:18}]);
 room=postMessage(room,'killua','Queue checked. No duplicates, founding still 3 open, bench has Orlando Mobile first.','2026-12-26 21:20');
 room=postMessage(room,'marco','Good. Keep the bench warm and tell me only when a reply lands.','2026-12-26 21:24');
 room=markRead(room,'marco'); room=markRead(room,'iggy');
 room=postMessage(room,'iggy','CRM Phase 7 preview is up. Final gate is honest: consent, overdue, activation still open.','2026-12-26 23:05',[{name:'crm-phase7-checklist.pdf',kind:'doc',sizeKb:240},{name:'gate.png',kind:'image',sizeKb:512}]);
 room=togglePin(room,'msg-1');
 const face:Record<string,string>={marco:'M',iggy:'I',killua:'K'};
 const nameOf=(id:string)=>SIGNAL_MEMBERS.find(m=>m.id===id)?.name??id;
 let query='';
 let formErr='';
 let draft='';
 let restoreSel='';
 const row=(m:any)=>{
  const rc=receiptSummary(room,m.id);
  const ticks=rc.startsWith('Read by')?'✓✓ ':'✓ ';
  return `<article class="signal-msg${m.pinned?' pinned':''}">
   <span class="signal-face" aria-hidden="true">${face[m.from]}</span>
   <div class="signal-body"><p class="signal-meta"><strong>${esc2(nameOf(m.from))}</strong><span>${esc2(m.at)}</span>
   <button type="button" class="signal-pin" data-signal-pin="${m.id}" aria-pressed="${m.pinned}">${m.pinned?'Pinned':'Pin'}</button></p>
   <p class="signal-text">${esc2(m.body)}</p>
   ${m.attachments.map((a:any)=>`<button type="button" class="signal-attach" disabled aria-disabled="true" title="Sample attachment (metadata only)"><span aria-hidden="true">${a.kind==='image'?'▦':a.kind==='sheet'?'▤':'▧'}</span> <span class="signal-att-name">${esc2(a.name)}</span> <span class="signal-att-size">${a.sizeKb} KB</span> <span class="signal-att-state">Sample · metadata only</span></button>`).join('')}
   <p class="signal-receipt">${ticks}${esc2(rc)}</p></div></article>`;
 };
 const render=()=>{
  const hits=searchRoom(room,query);
  const pins=query?[]:pinnedMessages(room);
  const mainHits=query?hits:hits.filter(m=>!m.pinned);
  const unread=unreadCount(room,'marco');
  const capText=draft.length>=2000?'2000-character limit reached':draft.length>=1800?`${draft.length} / 2000`:'';
  signalRoot.innerHTML=
   `<div class="signal-head">${SIGNAL_MEMBERS.map(m=>`<span class="signal-member"><span class="signal-face small" aria-hidden="true">${face[m.id]}</span>${m.name}<span>${m.role}</span></span>`).join('')}
    <span class="badge">Sample thread</span>
    <span class="signal-unread" aria-live="polite">${unread} unread for Marco</span>
    <button type="button" class="btn signal-read-btn" data-signal-read${unread?'':' disabled'}>Mark read</button></div>`
   +`<p class="note">Sample thread — fictional data; posts stay in this browser. Production Signal Room lives in Dashboard → Messages.</p>`
   +`<label class="crm-search signal-search"><span class="sr-only">Search Signal Room</span><input type="search" data-signal-search placeholder="Search messages" autocomplete="off" value="${esc2(query)}"></label>`
   +(pins.length?`<div class="signal-pinned"><p class="signal-pinned-title">Pinned (${pins.length})</p>${pins.map(row).join('')}</div>`:'')
   +`<div class="signal-list">${mainHits.map(row).join('')||(!pins.length?'<div class="crm-empty"><p class="title">No messages match</p><button type="button" data-signal-reset>Clear search</button></div>':'')}</div>`
   +`<form class="signal-compose" data-signal-form novalidate><div class="signal-compose-row"><label class="sr-only" for="signal-input">Message as Marco</label>
     <textarea id="signal-input" rows="2" maxlength="2000" placeholder="Message Iggy and Killua" aria-describedby="signal-cap signal-err">${esc2(draft)}</textarea>
     <button type="submit">Send</button></div>
     <div class="signal-compose-meta"><span id="signal-cap" class="note" aria-live="polite">${esc2(capText)}</span><p id="signal-err" class="form-err" role="alert" aria-live="assertive" data-signal-err>${esc2(formErr)}</p></div></form>`;
  if(restoreSel){
   const el=signalRoot.querySelector<HTMLElement>(restoreSel);
   restoreSel='';
   el?.focus({preventScroll:true});
  } else {
   const inp=signalRoot.querySelector<HTMLInputElement>('[data-signal-search]');
   if(inp&&document.activeElement?.id!=='signal-input'&&query){inp.focus({preventScroll:true});inp.setSelectionRange(query.length,query.length);}
  }
 };
 render();
 signalRoot.addEventListener('input',e=>{
  const t=e.target as HTMLInputElement|HTMLTextAreaElement;
  if(t.matches('[data-signal-search]')){query=t.value;render();return;}
  if(t.id==='signal-input'){
   draft=t.value;
   if(formErr&&draft.trim())formErr='';
   const cap=signalRoot.querySelector('#signal-cap');
   if(cap)cap.textContent=draft.length>=2000?'2000-character limit reached':draft.length>=1800?`${draft.length} / 2000`:'';
   const err=signalRoot.querySelector('[data-signal-err]');
   if(err&&!formErr)err.textContent='';
  }
 });
 signalRoot.addEventListener('click',e=>{const t=e.target as HTMLElement;
  const pin=t.closest<HTMLElement>('[data-signal-pin]');
  if(pin){const id=pin.dataset.signalPin!;room=togglePin(room,id);restoreSel=`[data-signal-pin="${id}"]`;render();return;}
  if(t.closest('[data-signal-read]')){room=markRead(room,'marco');restoreSel='[data-signal-search]';render();return;}
  if(t.closest('[data-signal-reset]')){query='';restoreSel='[data-signal-search]';render();}});
 signalRoot.addEventListener('submit',e=>{e.preventDefault();
  const ta=signalRoot.querySelector<HTMLTextAreaElement>('#signal-input');
  if(!ta||!ta.value.trim()){
   formErr='Type a message before sending.';
   const err=signalRoot.querySelector('[data-signal-err]');
   if(err)err.textContent=formErr;
   ta?.focus({preventScroll:true});
   return;
  }
  formErr='';draft='';
  room=postMessage(room,'marco',ta.value,nowLabel());
  room=markRead(room,'marco');
  query='';restoreSel='#signal-input';render();});
}

import { liveOpsHtml, sampleLanes } from '../dashboard/live-ops';
const opsRoot = document.getElementById('live-ops-wall');
if (opsRoot) opsRoot.innerHTML = liveOpsHtml(sampleLanes(Date.now()), { sample: true, now: Date.now() });
