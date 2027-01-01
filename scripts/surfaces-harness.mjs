import { chromium } from 'playwright'; import fs from 'node:fs';
const css=['src/styles/tokens.css','src/dashboard/dashboard.css','src/styles/debox.css','src/styles/board.css','src/styles/compact.css','src/styles/notes.css','src/styles/surfaces.css'].map(f=>fs.readFileSync(f,'utf8')).join('\n');
const page=theme=>`<!doctype html><html data-theme="${theme}"><head><meta charset="utf8"><style>${css}body{background:var(--bg);color:var(--ink);font-family:sans-serif;margin:0;padding-left:236px}@media(max-width:820px){body{padding-left:0;padding-bottom:70px}}.wrap{max-width:900px;margin:auto;padding:24px}</style></head><body>
<nav class="nav" aria-label="Dashboard sections"><div class="wrap"><div class="side-brand"><a class="side-logo" href="#"><span class="side-word">Serrano Signal</span></a><button class="btn icon side-toggle" aria-label="Collapse sidebar">‹‹</button></div>
<div class="tabs" role="tablist">${['Today','Work','Messages','Scorecards'].map((t,i)=>`<a role="tab" href="#${t}" aria-selected="${i==0}"><span class="tab-lbl">${t}</span></a>`).join('')}</div>
<button class="side-sync">Sync today</button><div class="side-foot"><div class="hd-actions"><button class="hd-btn" id="open-palette">Search <span class="kbd">Ctrl K</span></button><button class="hd-btn" id="open-drawer">Prospect</button><button class="hd-btn">Settings</button></div></div></div></nav>
<main class="wrap"><h1 id="view">Today</h1><p>Background text that must never show through a popup. Needs Marco. Bulk actions. Iggy queue.</p>
<label class="field"><span>Stage</span><select id="stage"><option>Contacted</option><option>Replied</option><option>Discovery</option></select></label>
<details class="queue-fold"><summary class="fold-summary">This week in full<span class="fold-chev">⌄</span></summary><div class="score-fold-body">Week of Dec 28, 2026 · outstanding $0.00</div></details>
<button class="btn btn-primary" id="toast-btn">Save</button> <a href="#work" id="link-work">Open Work</a>
<div class="menu-pop" id="menu" hidden><button class="menu-act">Log activity</button><button class="menu-act">Export CSV</button></div>
<button class="btn" id="menu-btn" aria-haspopup="menu">Actions</button></main>
<dialog id="palette" class="palette"><div class="palette-box"><input id="palette-q" placeholder="Search items or type > for commands"><ul id="palette-list" role="listbox">
<li role="option" aria-selected="true"><span class="pal-label">Add prospect…</span><span class="pal-hint">Command · create a new prospect</span></li>
<li role="option" aria-selected="false"><span class="pal-label">Generate proposal… → Care Plan</span><span class="pal-hint">Command · draft a sprint proposal</span></li>
<li role="option" aria-selected="false"><span class="pal-label">Log activity…</span><span class="pal-hint">Command · post, outreach, reply</span></li>
<li role="option" aria-selected="false"><span class="pal-label">Lam's Detailing</span><span class="pal-hint">Prospect · Recommended</span></li></ul>
<p class="palette-foot"><kbd>↑</kbd><kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close</p></div></dialog>
<dialog id="drawer" class="drawer"><div class="drawer-panel"><div class="drawer-head"><div class="drawer-titles"><span class="drawer-kind">Prospect</span><h2>Dauntless Computers</h2></div><button class="btn icon" data-close aria-label="Close">×</button></div>
<div class="drawer-scroll"><section class="drawer-sect"><h3 class="drawer-sect-h">Summary</h3><ul><li><strong>Leak:</strong> site unreachable</li><li><strong>Next:</strong> follow up Jan 2</li></ul></section></div></div></dialog>
<div class="toast" id="toast" hidden>Saved</div>
<nav class="bbar"><a href="#today" aria-current="page">Today</a><a href="#work">Work</a><a href="#messages">Messages</a></nav>
<script>
document.querySelectorAll('[role=tab]').forEach(t=>t.onclick=e=>{e.preventDefault();document.querySelectorAll('[role=tab]').forEach(x=>x.setAttribute('aria-selected',x===t));document.getElementById('view').textContent=t.textContent});
document.getElementById('open-palette').onclick=()=>document.getElementById('palette').showModal();
document.getElementById('open-drawer').onclick=()=>document.getElementById('drawer').showModal();
document.querySelector('[data-close]').onclick=()=>document.getElementById('drawer').close();
document.getElementById('menu-btn').onclick=()=>document.getElementById('menu').hidden=!document.getElementById('menu').hidden;
document.getElementById('toast-btn').onclick=()=>document.getElementById('toast').hidden=false;
</script></body></html>`;
const out='/home/hatch/workspace/your_files/virtual-office-surfaces-fix/'; fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch(); const qa={clicks:[],console:[]};
for(const [name,w,h,theme] of [['desktop-dark',1280,900,'dark'],['desktop-light',1280,900,'light'],['mobile390-dark',390,844,'dark'],['mobile320-light',320,700,'light']]){
 const p=await b.newPage({viewport:{width:w,height:h}}); p.on('console',m=>{if(m.type()==='error')qa.console.push(m.text())});
 await p.setContent(page(theme)); await p.waitForTimeout(200);
 // click every tab, dropdown, fold, menu, link, button
 for(const t of ['Today','Work','Messages','Scorecards']){await p.click(`text=${t}`,{timeout:2000}).catch(()=>{}); qa.clicks.push(name+':tab:'+t+':'+await p.textContent('#view').catch(()=>''));}
 await p.selectOption('#stage','Replied').catch(()=>{}); qa.clicks.push(name+':select:'+await p.inputValue('#stage'));
 await p.click('summary').catch(()=>{}); await p.click('#menu-btn').catch(()=>{}); await p.click('#toast-btn').catch(()=>{});
 await p.screenshot({path:out+name+'-sidebar.png'});
 await p.click('#open-palette').catch(async()=>{await p.evaluate(()=>document.getElementById('palette').showModal())});
 await p.waitForTimeout(200); await p.screenshot({path:out+name+'-palette.png'});
 qa[name]=await p.evaluate(()=>{const g=s=>{const e=document.querySelector(s);const c=getComputedStyle(e);return{bg:c.backgroundColor,color:c.color,w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height)}};
  const tab=document.querySelector('[aria-selected="true"]');const tc=getComputedStyle(tab);
  return{palette:g('#palette'),nav:g('.nav'),selectedTab:{bg:tc.backgroundColor,color:tc.color,text:tab.textContent},overflowX:Math.max(0,document.documentElement.scrollWidth-innerWidth)}});
 await p.keyboard.press('Escape'); await p.evaluate(()=>document.getElementById('drawer').showModal()); await p.waitForTimeout(200);
 await p.screenshot({path:out+name+'-drawer.png'}); await p.close();
}
// recording frames desktop dark
const p=await b.newPage({viewport:{width:1280,height:900}}); await p.setContent(page('dark'));
const steps=[async()=>{},async()=>p.click('text=Work'),async()=>p.click('#open-palette'),async()=>p.keyboard.press('ArrowDown'),async()=>p.keyboard.press('Escape'),async()=>p.evaluate(()=>document.getElementById('drawer').showModal())];
for(let i=0;i<steps.length;i++){await steps[i]();await p.waitForTimeout(350);await p.screenshot({path:out+'frame'+i+'.png'})}
fs.writeFileSync(out+'qa.json',JSON.stringify(qa,null,2)); console.log(JSON.stringify(qa,null,2)); await b.close();
