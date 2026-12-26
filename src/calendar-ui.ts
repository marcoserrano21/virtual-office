// 3.4.6: Pure HTML renderer for the original Serrano Signal History / Calendar view.
// Zero inline style attributes (strict CSP), accessible buttons/labels, calm motion
// via src/styles/calendar.css, honest empty states when no dated records exist.
import {
  addCalendarDays,
  CALENDAR_KIND_LABEL,
  CALENDAR_PRESET_GROUPS,
  CALENDAR_PRESETS,
  dayAgenda,
  filterCalendarEvents,
  monthGrid,
  presetAnchorDay,
  rangeAgenda,
  resolvePresetRange,
  shiftAnchor,
  upcomingSchedule,
  weekGrid,
  type CalendarEvent,
  type CalendarEventKind,
  type CalendarMode,
  type CalendarPresetId,
  type CalendarRange,
  type CalendarScope,
} from './calendar-model.ts';

export interface CalendarState {
  mode: CalendarMode;
  anchorDay: string;
  selectedDay: string;
  kindFilter: CalendarEventKind | '';
  activePreset: CalendarPresetId | null;
  range: CalendarRange;
  /** 3.6.3 spiral calendar (Work): category filter, upcoming sort, open day sheet, flip direction. */
  spiralFilter?: 'all' | 'clients' | 'projects' | 'business';
  spiralSort?: 'soonest' | 'overdue' | 'az';
  spiralSheetDay?: string | null;
  spiralDir?: 'next' | 'prev' | null;
}

export const defaultCalendarState = (today: string): CalendarState => ({
  mode: 'month',
  anchorDay: today,
  selectedDay: today,
  kindFilter: '',
  activePreset: 'today',
  range: { start: today, end: today },
});

export function applyCalendarPreset(state: CalendarState, preset: CalendarPresetId, today: string): CalendarState {
  const range = resolvePresetRange(preset, today);
  const anchorDay = presetAnchorDay(preset, range);
  return { ...state, mode: 'month', activePreset: preset, range, anchorDay, selectedDay: anchorDay };
}

export function applyCalendarDay(state: CalendarState, day: string, today: string): CalendarState {
  const activePreset: CalendarPresetId | null =
    day === today ? 'today'
      : day === addCalendarDays(today, -1) ? 'yesterday'
        : day === addCalendarDays(today, 1) ? 'tomorrow'
          : null;
  return { ...state, selectedDay: day, anchorDay: day, range: { start: day, end: day }, activePreset };
}

export function applyCalendarNav(state: CalendarState, dir: 'prev' | 'today' | 'next', today: string): CalendarState {
  if (dir === 'today') return applyCalendarPreset(state, 'today', today);
  return { ...state, anchorDay: shiftAnchor(state.anchorDay, state.mode, dir === 'prev' ? -1 : 1) };
}

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const DOW = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const DOW_FULL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const fmtUtc = (day: string, opts: Intl.DateTimeFormatOptions): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...opts }).format(Date.UTC(y, m - 1, d));
};
const fmtShort = (day: string): string => fmtUtc(day, { month: 'short', day: 'numeric' });
const fmtHead = (day: string): string => fmtUtc(day, { weekday: 'short', month: 'short', day: 'numeric' });
const fmtFull = (day: string): string => fmtUtc(day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const fmtMonth = (day: string): string => fmtUtc(`${day.slice(0, 7)}-01`, { month: 'long', year: 'numeric' });

const SCOPE_KINDS: Record<CalendarScope, readonly CalendarEventKind[]> = {
  work: ['prospect-step', 'job-due', 'job-task', 'proposal-valid'],
  messages: ['activity', 'message-followup', 'message-sent', 'prospect-step'],
  invoices: ['invoice-due', 'invoice-paid'],
};

const SCOPE_EMPTY: Record<CalendarScope, string> = {
  work: 'No dated work items yet — add a prospect next-step due date, job due date, task due date, or proposal.',
  messages: 'No activity, sent messages, or follow-up dates logged yet — log activity to populate this timeline.',
  invoices: 'No invoice due dates or paid dates recorded yet — create an invoice to populate this calendar.',
};

const SCOPE_ADD_LABEL: Record<CalendarScope, string> = {
  work: 'Add prospect for this date',
  messages: 'Log activity for this date',
  invoices: 'New invoice for this date',
};

const PRESET_LABELS = new Map<CalendarPresetId, string>(CALENDAR_PRESETS.map((p) => [p.id, p.label]));

const ic = (d: string) => `<svg class="cal-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const CHEV_PREV = ic('M15 18l-6-6 6-6');
const CHEV_NEXT = ic('M9 18l6-6-6-6');
const PLUS_IC = ic('M12 5v14M5 12h14');

const DUE_KINDS = new Set<CalendarEventKind>(['invoice-due', 'job-due', 'job-task', 'prospect-step', 'message-followup']);
function eventTimeLabel(ev: CalendarEvent, showDate: boolean): string {
  if (ev.timeLabel) return showDate ? `${fmtShort(ev.day)} · ${ev.timeLabel}` : ev.timeLabel;
  if (showDate) return ev.isOverdue ? `${fmtShort(ev.day)} · Overdue` : fmtShort(ev.day);
  if (ev.isOverdue) return 'Overdue';
  if (ev.kind === 'invoice-paid') return 'Paid';
  return DUE_KINDS.has(ev.kind) ? 'Due' : 'All day';
}

function eventRowHtml(ev: CalendarEvent, mode: 'dashboard' | 'invoicing', showDate = false): string {
  const inner = `<span class="cal-ev-dot tone-${ev.tone}${ev.test ? ' is-sample' : ''}" aria-hidden="true"></span>`
    + `<span class="cal-ev-body"><span class="cal-ev-name">${esc(ev.title)}${ev.test ? '<span class="cal-sample-tag">Sample</span>' : ''}</span><span class="cal-ev-sub">${esc(`${CALENDAR_KIND_LABEL[ev.kind]} · ${ev.sub}`)}</span></span>`
    + `<span class="cal-ev-time">${esc(eventTimeLabel(ev, showDate))}</span>`;
  const cls = `cal-ev-row tone-${ev.tone}${ev.test ? ' is-sample' : ''}`;
  if (ev.jobId !== undefined && mode === 'dashboard') return `<li><button type="button" class="${cls}" data-job-open="${ev.jobId}">${inner}</button></li>`;
  if (ev.itemKey && mode === 'dashboard') return `<li><a class="${cls}" href="#${esc(ev.itemKey)}" data-item="${esc(ev.itemKey)}">${inner}</a></li>`;
  if (ev.invoiceId !== undefined) {
    return mode === 'invoicing'
      ? `<li><button type="button" class="${cls}" data-cal-inv="${ev.invoiceId}">${inner}</button></li>`
      : `<li><a class="${cls}" href="/invoicing#inv-${ev.invoiceId}">${inner}</a></li>`;
  }
  return `<li><div class="${cls}">${inner}</div></li>`;
}

function presetsRailHtml(scope: CalendarScope, activePreset: CalendarPresetId | null): string {
  const groups = CALENDAR_PRESET_GROUPS.map((group) => {
    const items = CALENDAR_PRESETS.filter((p) => p.group === group).map((p) => {
      const on = activePreset === p.id;
      return `<button type="button" class="cal-preset${on ? ' is-active' : ''}" data-cal-preset="${scope}:${p.id}" aria-pressed="${on}"><span class="cal-preset-dot" aria-hidden="true"></span><span class="cal-preset-lbl">${esc(p.label)}</span></button>`;
    }).join('');
    return `<div class="cal-preset-group"><span class="cal-preset-group-lbl">${esc(group)}</span>${items}</div>`;
  }).join('');
  return `<nav class="cal-presets" role="group" aria-label="Date range presets">${groups}</nav>`;
}

export function renderCalendarHtml(
  allEvents: readonly CalendarEvent[],
  state: CalendarState,
  opts: { scope: CalendarScope; today: string; tz: string; linkMode?: 'dashboard' | 'invoicing' },
): string {
  const { scope, today, tz, linkMode = scope === 'invoices' ? 'invoicing' : 'dashboard' } = opts;
  const filtered = filterCalendarEvents(allEvents, { kind: state.kindFilter });
  const kinds = SCOPE_KINDS[scope];
  const counts = new Map<CalendarEventKind, number>();
  for (const ev of allEvents) counts.set(ev.kind, (counts.get(ev.kind) ?? 0) + 1);
  const sampleTotal = allEvents.filter((ev) => ev.test).length;
  const realTotal = allEvents.length - sampleTotal;

  const [y, m] = state.anchorDay.split('-').map(Number);
  const periodTitle = state.mode === 'month'
    ? fmtMonth(state.anchorDay)
    : state.mode === 'day'
      ? fmtFull(state.anchorDay)
      : (() => {
          const wk = weekGrid(state.anchorDay, filtered, today, state.selectedDay, state.range);
          return `${fmtShort(wk[0].day)} – ${fmtShort(wk[6].day)}`;
        })();

  const modeBtn = (val: CalendarMode, label: string) =>
    `<button type="button" class="fchip" data-cal-mode="${scope}:${val}" aria-pressed="${state.mode === val}">${label}</button>`;
  const chipBtn = (val: CalendarEventKind | '', label: string, n: number) =>
    `<button type="button" class="fchip" data-cal-kind="${scope}:${val}" aria-pressed="${state.kindFilter === val}">${esc(label)} <span class="n">${n}</span></button>`;

  const topBar = `<div class="cal-bar">
    <div class="cal-meta">
      <div class="chips" role="group" aria-label="Calendar view">
        ${modeBtn('month', 'Month')}${modeBtn('week', 'Week')}${modeBtn('day', 'Day')}
      </div>
    </div>
    ${state.mode !== 'month' ? `<div class="cal-nav">
      <button type="button" class="btn btn-sm" data-cal-nav="${scope}:prev" aria-label="Previous ${state.mode}">← Prev</button>
      <button type="button" class="btn btn-sm" data-cal-nav="${scope}:today">Today</button>
      <button type="button" class="btn btn-sm" data-cal-nav="${scope}:next" aria-label="Next ${state.mode}">Next →</button>
      <h3 class="cal-title">${esc(periodTitle)}</h3>
    </div>` : ''}
  </div>
  <div class="cal-filters" role="group" aria-label="Filter calendar events">
    ${chipBtn('', 'All', allEvents.length)}
    ${kinds.map((k) => chipBtn(k, CALENDAR_KIND_LABEL[k], counts.get(k) ?? 0)).join('')}
  </div>${sampleTotal > 0 ? `\n  <p class="note cal-sample-note">${realTotal} real · ${sampleTotal} sample ${sampleTotal === 1 ? 'event' : 'events'}</p>` : ''}`;

  const sched = upcomingSchedule(filtered, today, 10);
  const next3 = sched.upcoming.filter((ev) => ev.day <= addCalendarDays(today, 2));
  const upcomingInner = `${sched.overdue.length ? `<div class="cal-card"><h3>Overdue (${sched.overdue.length})</h3><ul class="cal-ev-list">${sched.overdue.map((ev) => eventRowHtml(ev, linkMode, true)).join('')}</ul></div>` : ''}
    <div class="cal-card">
      <h3>Next 3 days</h3>
      ${next3.length
        ? `<ul class="cal-ev-list">${next3.map((ev) => eventRowHtml(ev, linkMode, true)).join('')}</ul>`
        : '<p class="cal-empty">Nothing due.</p>'}
    </div>
    ${sched.recentHistory.length ? `<details class="cal-fold"><summary>Recent history (${sched.recentHistory.length})</summary><ul class="cal-ev-list">${sched.recentHistory.map((ev) => eventRowHtml(ev, linkMode, true)).join('')}</ul></details>` : ''}`;

  let body = '';
  if (state.mode === 'month') {
    const isMultiRange = state.range.start !== state.range.end;
    const isSingleDay = !isMultiRange;
    const cells = monthGrid(y, m - 1, filtered, today, state.selectedDay, state.range);
    const rows = cells.length / 7;
    const agenda = rangeAgenda(state.range, filtered);
    const heading = isMultiRange
      ? `${PRESET_LABELS.get(state.activePreset ?? 'today') ?? 'Selected range'} · ${fmtShort(state.range.start)} – ${fmtShort(state.range.end)}`
      : `${fmtHead(state.selectedDay)}${state.selectedDay === today ? ' · Today' : ''}`;
    const addLabel = SCOPE_ADD_LABEL[scope];

    const shell = `<div class="cal-shell">
      ${presetsRailHtml(scope, state.activePreset)}
      <div class="cal-main">
        <div class="cal-head">
          <button type="button" class="cal-chev" data-cal-nav="${scope}:prev" aria-label="Previous month">${CHEV_PREV}</button>
          <h3 class="cal-month-title">${esc(periodTitle)}</h3>
          <button type="button" class="cal-chev" data-cal-nav="${scope}:next" aria-label="Next month">${CHEV_NEXT}</button>
        </div>
        <div class="cal-dow" aria-hidden="true">${DOW.map((d) => `<span>${d}</span>`).join('')}</div>
        <div class="cal-grid" data-rows="${rows}" role="grid" aria-label="${esc(periodTitle)}">
          ${cells.map((c) => {
            const cls = [
              'cal-cell',
              !c.inMonth ? 'is-out' : '',
              c.isToday ? 'is-today' : '',
              isSingleDay && c.isSelected ? 'is-selected' : '',
              isMultiRange && c.inRange ? 'is-in-range' : '',
              isMultiRange && c.isRangeStart ? 'is-range-start' : '',
              isMultiRange && c.isRangeEnd ? 'is-range-end' : '',
              isMultiRange && c.inRange && c.isRowStart ? 'is-row-start' : '',
              isMultiRange && c.inRange && c.isRowEnd ? 'is-row-end' : '',
              c.events.length ? 'has-events' : '',
            ].filter(Boolean).join(' ');
            const dots = (c.sampleOnly
              ? c.tones.map((t) => `<span class="cal-dot tone-${t} is-sample" aria-hidden="true"></span>`).join('')
              : c.tones.slice(0, c.hasSample ? 2 : 3).map((t) => `<span class="cal-dot tone-${t}" aria-hidden="true"></span>`).join('')
                + (c.hasSample ? `<span class="cal-dot is-sample" aria-hidden="true"></span>` : ''))
              + (c.events.length > 3 ? `<span class="cal-dot-more" aria-hidden="true">+${c.events.length - 3}</span>` : '');
            const pressed = c.isSelected || (isMultiRange && (c.isRangeStart || c.isRangeEnd));
            const sampleAria = c.hasSample ? `, ${c.sampleCount} sample` : '';
            return `<button type="button" class="${cls}" data-cal-day="${scope}:${c.day}" aria-pressed="${pressed}" aria-label="${esc(`${fmtFull(c.day)}, ${c.events.length} ${c.events.length === 1 ? 'event' : 'events'}${sampleAria}`)}"><span class="cal-day-num">${c.dayNum}</span><span class="cal-dots">${dots}</span></button>`;
          }).join('')}
        </div>
        <div class="cal-lower">
          <div class="cal-lower-head">
            <h4 class="cal-selected-head">${esc(heading)}</h4>
            <button type="button" class="cal-add-btn" data-cal-add="${scope}:${state.selectedDay}" aria-label="${esc(addLabel)}" title="${esc(addLabel)}">${PLUS_IC}</button>
          </div>
          ${agenda.length
            ? `<ul class="cal-ev-list">${agenda.map((ev) => eventRowHtml(ev, linkMode, isMultiRange)).join('')}</ul>`
            : `<p class="cal-empty">${esc(allEvents.length ? (isMultiRange ? 'Nothing scheduled.' : 'Nothing scheduled.') : SCOPE_EMPTY[scope])}</p>`}
        </div>
      </div>
    </div>`;

    body = `<div class="cal-layout is-month cal-stage">${shell}<section class="cal-upcoming" aria-label="Next 3 days">${upcomingInner}</section></div>`;
  } else if (state.mode === 'week') {
    const cols = weekGrid(state.anchorDay, filtered, today, state.selectedDay, state.range);
    body = `<div class="cal-week cal-stage">${cols.map((c, i) => `
      <div class="cal-week-col${c.isToday ? ' is-today' : ''}">
        <div class="cal-week-head"><span>${DOW_FULL[i]}</span><span>${c.dayNum}</span></div>
        ${c.events.length
          ? `<ul class="cal-ev-list">${c.events.map((ev) => eventRowHtml(ev, linkMode)).join('')}</ul>`
          : `<p class="cal-empty">Open</p>`}
      </div>`).join('')}</div>
      <section class="cal-upcoming" aria-label="Next 3 days">${upcomingInner}</section>`;
  } else {
    const agenda = dayAgenda(state.anchorDay, filtered);
    const addLabel = SCOPE_ADD_LABEL[scope];
    body = `<div class="cal-card cal-stage">
      <div class="cal-lower-head">
        <h3>${esc(fmtFull(state.anchorDay))}</h3>
        <button type="button" class="cal-add-btn" data-cal-add="${scope}:${state.anchorDay}" aria-label="${esc(addLabel)}" title="${esc(addLabel)}">${PLUS_IC}</button>
      </div>
      ${agenda.length
        ? `<ul class="cal-ev-list">${agenda.map((ev) => eventRowHtml(ev, linkMode)).join('')}</ul>`
        : `<p class="cal-empty">${esc(allEvents.length ? 'Nothing scheduled.' : SCOPE_EMPTY[scope])}</p>`}
    </div>
    <section class="cal-upcoming" aria-label="Next 3 days">${upcomingInner}</section>`;
  }

  return `<section class="cal-wrap" data-cal-scope="${scope}" aria-label="${esc(scope)} history and calendar">${topBar}${body}</section>`;
}
