// 3.4 remote/international settings, saved in this browser only.
import { allTimeZones, detectTimeZone, formatInZone, timeZoneOr } from './intl.ts';
const K='vo.remote.v1', Q='vo.draftQueue.v1';
export interface RemoteSettings{homeTz:string;travelTz:string;travelLabel:string;travelOn:boolean}
export function remoteSettings():RemoteSettings{
  try{const v=JSON.parse(localStorage.getItem(K)||'{}');return{homeTz:timeZoneOr(v.homeTz),travelTz:timeZoneOr(v.travelTz,detectTimeZone()),travelLabel:String(v.travelLabel||'').slice(0,80),travelOn:v.travelOn===true}}catch{return{homeTz:'America/New_York',travelTz:detectTimeZone(),travelLabel:'',travelOn:false}}
}
export const marcoTz=()=>{const s=remoteSettings();return s.travelOn?s.travelTz:s.homeTz};
function save(s:RemoteSettings){try{localStorage.setItem(K,JSON.stringify(s))}catch{}}
export interface QueuedDraft{id:string;kind:string;label:string;data:Record<string,string>;at:number}
export function queueDraft(kind:string,label:string,data:Record<string,string>){
  try{const q=JSON.parse(localStorage.getItem(Q)||'[]');q.push({id:String(Date.now()),kind,label,data,at:Date.now()});localStorage.setItem(Q,JSON.stringify(q.slice(-20)))}catch{}
}
export function queuedDrafts():QueuedDraft[]{try{return JSON.parse(localStorage.getItem(Q)||'[]')}catch{return[]}}
export function clearQueued(id:string){try{localStorage.setItem(Q,JSON.stringify(queuedDrafts().filter(x=>x.id!==id)))}catch{}}
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function initRemote(){
  if(document.getElementById('remote-banner'))return;
  const bar=document.createElement('div');bar.id='remote-banner';bar.className='remote-banner';bar.setAttribute('role','status');
  const main=document.querySelector('main')||document.body;main.prepend(bar);
  const dlg=document.createElement('dialog');dlg.id='remote-settings';dlg.className='goal-dialog';
  document.body.append(dlg);
  const render=()=>{
    const s=remoteSettings(),tz=marcoTz(),q=queuedDrafts();
    // Marco Dec 24: timezone lives in Settings, not on the main screen. The banner only
    // appears when something needs attention: travel mode, offline, or queued drafts.
    const show=s.travelOn||!navigator.onLine||q.length>0;
    bar.hidden=!show;
    bar.innerHTML=show?`<span class="remote-compact" title="${esc(s.travelOn?(s.travelLabel||tz):'Orlando / '+s.homeTz)} \u00b7 ${esc(formatInZone(Date.now(),tz))}">${s.travelOn?'Remote \u00b7 '+esc(formatInZone(Date.now(),tz)):''}${navigator.onLine?'':' Offline'}${q.length?` \u00b7 ${q.length} queued`:''}</span>${q.length?' <button type="button" class="btn btn-sm" id="remote-retry">Retry drafts</button>':''}`:'';
    bar.querySelector('#remote-retry')?.addEventListener('click',()=>{
      if(!navigator.onLine){alert('Still offline. Drafts stay queued on this device.');return}
      const first=queuedDrafts()[0];if(first){alert(`Queued draft ready to re-enter: ${first.label}. Open that form and submit; values were kept locally.`);clearQueued(first.id);render()}
    });
  };
  const open=()=>{
    const s=remoteSettings(),zones=allTimeZones();
    const opts=(sel:string)=>zones.map(z=>`<option ${z===sel?'selected':''}>${esc(z)}</option>`).join('');
    dlg.innerHTML=`<form method="dialog" class="goal-box" id="remote-form"><h2>Remote and timezone</h2>
    <p class="note">Work from anywhere. Home stays Orlando time unless travel mode is on. Detected here: ${esc(detectTimeZone())}. Iggy checks freshness, approvals, follow-ups and stale work; nothing sends itself.</p>
    <label class="field"><span>Home timezone</span><select name="homeTz">${opts(s.homeTz)}</select></label>
    <label class="field"><span>Travel timezone</span><select name="travelTz">${opts(s.travelTz)}</select></label>
    <label class="field"><span>Travel location label</span><input name="travelLabel" maxlength="80" value="${esc(s.travelLabel)}" placeholder="Berlin, Tokyo, Sydney…"></label>
    <label class="switch"><input type="checkbox" name="travelOn" ${s.travelOn?'checked':''}> <span>Travel mode on</span></label>
    <p class="note">Install: browser menu, Add to Home Screen / Install app. Poor connection: form drafts queue locally and retry from the banner.</p>
    <div class="goal-actions"><button class="btn btn-primary" value="save">Save</button><button class="btn" value="cancel" formnovalidate>Cancel</button></div></form>`;
    dlg.showModal();
    dlg.querySelector('form')?.addEventListener('submit',e=>{
      const fd=new FormData(e.target as HTMLFormElement);
      if((e as SubmitEvent).submitter?.getAttribute('value')==='save')save({homeTz:String(fd.get('homeTz')),travelTz:String(fd.get('travelTz')),travelLabel:String(fd.get('travelLabel')||''),travelOn:fd.get('travelOn')==='on'});
      setTimeout(render,0);
    });
  };
  addEventListener('online',render);addEventListener('offline',render);
  document.addEventListener('open-remote-settings',open);
  document.addEventListener('click',e=>{const b=(e.target as HTMLElement).closest('[data-open-remote]');if(b){b.closest('details')?.removeAttribute('open');open()}});
  // Persist key form drafts locally so poor connections do not lose work.
  document.addEventListener('input',e=>{
    const form=(e.target as HTMLElement).closest?.('form') as HTMLFormElement|null;
    if(!form||!['padd-form','proposal-form','note-form','compose-form'].includes(form.id))return;
    const data:Record<string,string>={};new FormData(form).forEach((v,k)=>{if(typeof v==='string')data[k]=v});
    try{localStorage.setItem('vo.formDraft.'+form.id,JSON.stringify(data))}catch{}
    if(!navigator.onLine)queueDraft(form.id,form.id,data);
  });
  render();setInterval(render,60000);
}
