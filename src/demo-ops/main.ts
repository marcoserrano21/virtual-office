// 3.2: public sample ops tour. Fictional data only, baked in at build time.
// This page never calls the API and holds no auth data.
import './demo-ops.css';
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

const demoSearch=document.getElementById('demo-search') as HTMLInputElement|null;
const demoOut=document.getElementById('demo-search-out');
demoSearch?.addEventListener('input',()=>{const q=demoSearch.value.trim().toLowerCase(); const rows=['Harbor Dental founding Discovery $400','River Florist follow-up']; const hits=q?rows.filter(r=>q.split(/\s+/).every(w=>r.toLowerCase().includes(w))):rows; if(demoOut) demoOut.textContent=hits.length?`${hits.length} sample ${hits.length===1?'message':'messages'} shown: ${hits.join(' · ')}`:'Nothing matches. Clear search to see sample messages.';});
