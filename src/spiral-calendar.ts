// 3.6.3: Spiral calendar for Serrano Signal (Marco Dec 25, inspired by a
// subscription-calendar video, original design). One spiral-bound month page,
// Mon-Sun with no gridlines, each client/project/business gets its own emoji
// squircle tile with a date badge, today is a black circle, done gets a green
// check, overdue is flagged. Built only from real dated records; sample
// records stay labeled Sample. Pure HTML renderer + tiny delegated handlers
// (keyboard arrows, swipe) shared by Dashboard and the sample ops tour.
import { addCalendarDays, type CalendarEvent, type CalendarEventKind } from './calendar-model.ts';
import type { CalendarState } from './calendar-ui.ts';

export type SpiralFilter = 'all' | 'clients' | 'projects' | 'business';
export type SpiralSort = 'soonest' | 'overdue' | 'az';

export const SPIRAL_FILTERS: readonly { id: SpiralFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'clients', label: 'Clients' },
  { id: 'projects', label: 'Projects' },
  { id: 'business', label: 'Business' },
];

const KIND_CATEGORY: Record<CalendarEventKind, Exclude<SpiralFilter, 'all'>> = {
  'prospect-step': 'clients',
  'message-followup': 'clients',
  'message-sent': 'clients',
  'job-due': 'projects',
  'job-task': 'projects',
  'proposal-valid': 'projects',
  'invoice-due': 'business',
  'invoice-paid': 'business',
  activity: 'business',
};
export const spiralCategory = (ev: CalendarEvent): Exclude<SpiralFilter, 'all'> => KIND_CATEGORY[ev.kind];

// One recognizable emoji per business, from what the business actually is.
// Keyword first (salon, bakery, dental...), then a stable hash pick so the
// same client always keeps the same icon everywhere on the page.
const KEYWORD_ICONS: readonly (readonly [RegExp, string])[] = [
  [/salon|barber|hair|braid/i, '💈'],
  [/bakery|cake|pastry|dessert/i, '🥐'],
  [/dental|dentist|teeth/i, '🦷'],
  [/florist|flower|bloom/i, '🌸'],
  [/realty|real estate|homes?|property/i, '🏠'],
  [/clean|maid/i, '🧹'],
  [/detail|auto|car wash/i, '🚗'],
  [/pilates|yoga|fitness|gym/i, '🧘'],
  [/jiu|bjj|martial|boxing/i, '🥋'],
  [/cafe|coffee/i, '☕'],
  [/law|legal|attorney/i, '⚖️'],
  [/tattoo|ink/i, '🖋️'],
  [/computer|pc |tech|software/i, '💻'],
  [/restaurant|kitchen|grill|taco|pizza/i, '🍽️'],
  [/photo|studio/i, '📸'],
  [/landscap|lawn|garden/i, '🌿'],
  [/pet|paw|dog|vet/i, '🐾'],
  [/invoice|billing/i, '🧾'],
];
const FALLBACK_ICONS = ['⭐', '🌟', '🔶', '🟣', '🟢', '🔵', '🟠', '🌺', '🍋', '🫐'] as const;

export function spiralIcon(ev: CalendarEvent): string {
  const name = `${ev.entity ?? ''} ${ev.title}`;
  for (const [re, icon] of KEYWORD_ICONS) if (re.test(name)) return icon;
  if (ev.kind === 'invoice-due' || ev.kind === 'invoice-paid') return '🧾';
  if (ev.kind === 'activity') return '📣';
  const key = (ev.entity ?? ev.title).toLowerCase();
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return FALLBACK_ICONS[h % FALLBACK_ICONS.length];
}

const DONE_STATUSES = /^(paid|done|completed|published|replied|delivered|closed|sent \(confirmed\)|reply logged)$/i;
export const spiralDone = (ev: CalendarEvent): boolean =>
  ev.tone === 'ok' && (ev.isPast || DONE_STATUSES.test(ev.status));

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const fmtUtc = (day: string, opts: Intl.DateTimeFormatOptions): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...opts }).format(Date.UTC(y, m - 1, d));
};
const fmtShort = (day: string) => fmtUtc(day, { month: 'short', day: 'numeric' });
const fmtFull = (day: string) => fmtUtc(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

function relativeLabel(ev: CalendarEvent, today: string): string {
  if (ev.isOverdue) return `${fmtShort(ev.day)} · Overdue`;
  if (ev.day === today) return ev.timeLabel ? `Today · ${ev.timeLabel}` : 'Today';
  if (ev.day === addCalendarDays(today, 1)) return 'Tomorrow';
  return ev.timeLabel ? `${fmtShort(ev.day)} · ${ev.timeLabel}` : fmtShort(ev.day);
}

function tileHtml(ev: CalendarEvent, size: 'cell' | 'row'): string {
  const dayNum = Number(ev.day.slice(8, 10));
  const badge = ev.isOverdue
    ? '<span class="sp-tile-flag is-overdue" aria-hidden="true">!</span>'
    : spiralDone(ev)
      ? '<span class="sp-tile-flag is-done" aria-hidden="true">✓</span>'
      : '';
  // Marco Dec 26: no date badge on Upcoming/sheet row icons (the row already
  // says Today/Tomorrow/date); calendar cell icons keep theirs.
  const date = size === 'cell' ? `<span class="sp-tile-date">${dayNum}</span>` : '';
  return `<span class="sp-tile sp-tile-${size} cat-${spiralCategory(ev)}${ev.test ? ' is-sample' : ''}" aria-hidden="true"><span class="sp-tile-icon">${spiralIcon(ev)}</span>${date}${badge}</span>`;
}

function rowHtml(ev: CalendarEvent, today: string, _i: number): string {
  const inner = `${tileHtml(ev, 'row')}<span class="sp-row-body"><span class="sp-row-name">${esc(ev.title)}${ev.test ? '<span class="cal-sample-tag">Sample</span>' : ''}</span><span class="sp-row-sub">${esc(ev.sub)}</span></span><span class="sp-row-when${ev.isOverdue ? ' is-overdue' : ''}">${esc(relativeLabel(ev, today))}</span>`;
  const cls = `sp-row${ev.isOverdue ? ' is-overdue' : ''}`;
  if (ev.jobId !== undefined) return `<li><button type="button" class="${cls}" data-job-open="${ev.jobId}">${inner}</button></li>`;
  if (ev.itemKey) return `<li><a class="${cls}" href="#${esc(ev.itemKey)}" data-item="${esc(ev.itemKey)}">${inner}</a></li>`;
  if (ev.invoiceId !== undefined) return `<li><a class="${cls}" href="/invoicing#inv-${ev.invoiceId}">${inner}</a></li>`;
  return `<li><div class="${cls}">${inner}</div></li>`;
}

export function spiralMonthCells(year: number, month0: number): { day: string; dayNum: number; inMonth: boolean }[] {
  const first = Date.UTC(year, month0, 1);
  const offset = (new Date(first).getUTCDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  const rows = Math.ceil((offset + daysInMonth) / 7);
  const start = first - offset * 86_400_000;
  return Array.from({ length: rows * 7 }, (_, i) => {
    const d = new Date(start + i * 86_400_000);
    return { day: d.toISOString().slice(0, 10), dayNum: d.getUTCDate(), inMonth: d.getUTCMonth() === month0 };
  });
}

export function sortSpiralUpcoming(events: readonly CalendarEvent[], sort: SpiralSort): CalendarEvent[] {
  const list = [...events];
  if (sort === 'az') return list.sort((a, b) => (a.entity ?? a.title).localeCompare(b.entity ?? b.title) || a.day.localeCompare(b.day));
  if (sort === 'overdue') return list.sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue) || a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
  return list.sort((a, b) => a.day.localeCompare(b.day) || Number(b.isOverdue) - Number(a.isOverdue) || a.title.localeCompare(b.title));
}

const FILTER_TOTAL_LABEL: Record<SpiralFilter, string> = {
  all: 'dates',
  clients: 'client dates',
  projects: 'project dates',
  business: 'business dates',
};

const FILTER_SAMPLE_LABEL: Record<SpiralFilter, readonly [string, string]> = {
  all: ['date', 'dates'],
  clients: ['client date', 'client dates'],
  projects: ['project date', 'project dates'],
  business: ['business date', 'business dates'],
};

export function renderSpiralCalendarHtml(
  allEvents: readonly CalendarEvent[],
  state: CalendarState,
  opts: { today: string },
): string {
  const { today } = opts;
  const filter: SpiralFilter = state.spiralFilter ?? 'all';
  const [y, m] = state.anchorDay.split('-').map(Number);
  const monthPrefix = state.anchorDay.slice(0, 7);
  const monthName = fmtUtc(`${monthPrefix}-01`, { month: 'long' });
  const filtered = filter === 'all' ? allEvents : allEvents.filter((ev) => spiralCategory(ev) === filter);
  const monthEvents = filtered.filter((ev) => ev.day.startsWith(monthPrefix));
  const total = monthEvents.length;
  const overdueCount = filtered.filter((ev) => ev.isOverdue).length;
  const counts = new Map<SpiralFilter, number>([['all', allEvents.length]]);
  for (const ev of allEvents) counts.set(spiralCategory(ev), (counts.get(spiralCategory(ev)) ?? 0) + 1);
  const sampleTotal = allEvents.filter((ev) => ev.test).length;
  const filteredSampleTotal = filtered.filter((ev) => ev.test).length;
  const filteredRealTotal = filtered.length - filteredSampleTotal;

  const byDay = new Map<string, CalendarEvent[]>();
  for (const ev of filtered) {
    const arr = byDay.get(ev.day);
    if (arr) arr.push(ev); else byDay.set(ev.day, [ev]);
  }

  const cells = spiralMonthCells(y, m - 1);
  const sheetDay = state.spiralSheetDay ?? null;
  const sheetEvents = sheetDay ? (byDay.get(sheetDay) ?? []) : [];

  const odometer = String(total).split('').map((d, i) =>
    `<span class="sp-odo-digit" data-digit="${d}"><span class="sp-odo-strip">${'0123456789'.split('').map((n) => `<span>${n}</span>`).join('')}</span></span>`,
  ).join('');

  const filterBar = `<div class="sp-filters" role="group" aria-label="Filter calendar">${SPIRAL_FILTERS.map((f) =>
    `<button type="button" class="sp-filter" data-spiral-filter="${f.id}" aria-pressed="${filter === f.id}">${f.label} <span class="sp-filter-n">${counts.get(f.id) ?? 0}</span></button>`,
  ).join('')}</div>`;

  const page = `<div class="sp-page${state.spiralDir ? ` flip-${state.spiralDir}` : ''}" data-spiral-page>
    ${state.spiralDir ? '<span class="sp-roll" aria-hidden="true"></span>' : ''}<div class="sp-binding" aria-hidden="true">${'<span class="sp-ring"></span>'.repeat(14)}</div>
    <div class="sp-head">
      <div class="sp-head-main">
        <h3 class="sp-month">${esc(monthName)} <span class="sp-year">${y}</span></h3>
        <p class="sp-total"><span class="sp-odo" aria-label="${total}">${odometer}</span> <span class="sp-total-label">${FILTER_TOTAL_LABEL[filter]}</span></p>
        ${overdueCount ? `<p class="sp-context"><span class="sp-overdue-note">${overdueCount} overdue</span></p>` : ''}
      </div>
      <div class="sp-nav">
        <button type="button" class="sp-nav-btn" data-spiral-nav="prev" aria-label="Previous month"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>
        <button type="button" class="sp-today-btn" data-spiral-nav="today">Today</button>
        <button type="button" class="sp-nav-btn" data-spiral-nav="next" aria-label="Next month"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg></button>
      </div>
    </div>
    <div class="sp-dow" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span>${d}</span>`).join('')}</div>
    <div class="sp-grid" role="grid" aria-label="${esc(monthName)} ${y}">
      ${cells.map((c) => {
        const evs = byDay.get(c.day) ?? [];
        const shown = evs.slice(0, 3);
        const overflow = evs.length - shown.length;
        const cls = ['sp-cell', !c.inMonth ? 'is-out' : '', c.day === today ? 'is-today' : '', c.day === state.selectedDay ? 'is-selected' : '', evs.some((e) => e.isOverdue) ? 'has-overdue' : ''].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-spiral-day="${c.day}" aria-pressed="${sheetDay === c.day}" aria-label="${esc(`${fmtFull(c.day)}${c.day === today ? ', today' : ''}, ${evs.length} ${evs.length === 1 ? 'date' : 'dates'}`)}"><span class="sp-day-num">${c.dayNum}</span><span class="sp-stack${evs.length>1?' is-multi':''}${evs.length>2?' is-crowded':''}">${shown.map((ev) => tileHtml(ev, 'cell')).join('')}${overflow > 0 ? `<span class="sp-overflow" aria-hidden="true">+${overflow}</span>` : ''}</span></button>`;
      }).join('')}
    </div>
  </div>`;

  const sheet = sheetDay ? `<section class="sp-sheet" role="dialog" aria-label="${esc(fmtFull(sheetDay))}">
    <div class="sp-sheet-head"><h4>${esc(fmtFull(sheetDay))}${sheetDay === today ? ' · Today' : ''}</h4><button type="button" class="sp-sheet-close" data-spiral-sheet-close aria-label="Close day">✕</button></div>
    ${sheetEvents.length ? `<ul class="sp-rows">${sheetEvents.map((ev, i) => rowHtml(ev, today, i)).join('')}</ul>` : '<p class="sp-empty">Nothing on this day.</p>'}
  </section>` : '';

  // Marco Dec 25: Upcoming shows today and the next 2 days only.
  const windowEnd = addCalendarDays(today, 2);
  const upcoming = sortSpiralUpcoming(filtered.filter((ev) => ev.day >= today && ev.day <= windowEnd), 'soonest');
  const upcomingHtml = `<section class="sp-upcoming" aria-label="Next 3 days"><div class="sp-upcoming-head"><h4>Next 3 days</h4></div>${
    upcoming.length
      ? `<ul class="sp-rows">${upcoming.map((ev, i) => rowHtml(ev, today, i)).join('')}</ul>`
      : '<p class="sp-empty">Nothing due.</p>'
  }</section>`;

  const sampleNote = sampleTotal > 0
    ? `<p class="note sp-sample-note">${filteredRealTotal} real · ${filteredSampleTotal} sample ${FILTER_SAMPLE_LABEL[filter][filteredSampleTotal === 1 ? 0 : 1]}</p>`
    : '';

  return `<section class="sp-wrap" aria-label="Calendar">${filterBar}${sampleNote}<div class="sp-layout">${page}<div class="sp-side">${sheet}${upcomingHtml}</div></div></section>`;
}

// State transitions (pure, shared by Dashboard + sample tour).
export function applySpiralNav(state: CalendarState, dir: 'prev' | 'today' | 'next', today: string): CalendarState {
  if (dir === 'today') return { ...state, anchorDay: today, selectedDay: today, spiralSheetDay: null, spiralDir: null };
  const [y, m] = state.anchorDay.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1 + (dir === 'next' ? 1 : -1), 1)).toISOString().slice(0, 10);
  return { ...state, anchorDay: next, spiralSheetDay: null, spiralDir: dir };
}
export const applySpiralDay = (state: CalendarState, day: string): CalendarState =>
  ({ ...state, selectedDay: day, anchorDay: day, spiralSheetDay: state.spiralSheetDay === day ? null : day, spiralDir: null });
export const applySpiralFilter = (state: CalendarState, filter: SpiralFilter): CalendarState =>
  ({ ...state, spiralFilter: filter, spiralSheetDay: null, spiralDir: null });
export const applySpiralSort = (state: CalendarState, sort: SpiralSort): CalendarState =>
  ({ ...state, spiralSort: sort, spiralDir: null });

/**
 * Keyboard + swipe for the spiral page, delegated once per root.
 * Arrow keys move day focus (left/right ±1, up/down ±7), PageUp/PageDown
 * flip months, Home jumps to today. Horizontal swipe flips months.
 * Click handling stays with the host page (data-spiral-* buttons).
 */
export function attachSpiralGestures(
  root: HTMLElement,
  handlers: { nav: (dir: 'prev' | 'today' | 'next') => void },
): void {
  if ((root as HTMLElement & { dataset: DOMStringMap }).dataset.spiralGestures) return;
  root.dataset.spiralGestures = '1';
  root.addEventListener('keydown', (e) => {
    const cell = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-spiral-day]');
    if (e.key === 'PageDown') { e.preventDefault(); handlers.nav('next'); return; }
    if (e.key === 'PageUp') { e.preventDefault(); handlers.nav('prev'); return; }
    if (e.key === 'Home' && cell) { e.preventDefault(); handlers.nav('today'); return; }
    if (!cell) return;
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 7 : e.key === 'ArrowUp' ? -7 : 0;
    if (!delta) return;
    e.preventDefault();
    const target = addCalendarDays(cell.dataset.spiralDay!, delta);
    const next = root.querySelector<HTMLButtonElement>(`[data-spiral-day="${target}"]`);
    if (next) next.focus();
    else handlers.nav(delta > 0 ? 'next' : 'prev');
  });
  let startX = 0, startY = 0, startT = 0, tracking = false;
  const pageEl = () => root.querySelector<HTMLElement>('[data-spiral-page]');
  root.addEventListener('pointerdown', (e) => {
    if (!(e.target as HTMLElement).closest('[data-spiral-page]')) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    startX = e.clientX; startY = e.clientY; startT = performance.now(); tracking = true;
  });
  root.addEventListener('pointermove', (e) => {
    if (!tracking) return;
    const dy = e.clientY - startY, dx = e.clientX - startX;
    const el = pageEl(); if (!el) return;
    // Finger drag: page lifts from bottom, rotating around spiral (top origin).
    const lift = Math.max(-64, Math.min(0, dy * 0.45 + (dx < 0 ? dx * 0.12 : 0)));
    el.style.transform = `rotateX(${lift}deg)`;
    el.style.setProperty('--sp-shade', String(Math.min(0.55, Math.abs(lift) / 110)));
  });
  const endDrag = (e: PointerEvent) => {
    if (!tracking) return; tracking = false;
    const el = pageEl(); if (el) { el.style.transform = ''; el.style.removeProperty('--sp-shade'); }
    const dx = e.clientX - startX, dy = e.clientY - startY;
    const velocity = Math.abs(dy) / Math.max(1, performance.now() - startT);
    if (dy < -56 || (dy < -24 && velocity > 0.45)) handlers.nav('next');
    else if (dy > 56 || (dy > 24 && velocity > 0.45)) handlers.nav('prev');
    else if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.6) handlers.nav(dx < 0 ? 'next' : 'prev');
  };
  root.addEventListener('pointerup', endDrag);
  root.addEventListener('pointercancel', () => { tracking = false; const el = pageEl(); if (el) el.style.transform = ''; });
}
