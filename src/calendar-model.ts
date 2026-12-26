// 3.4.6: pure History / Calendar model for Work, Messages, and Invoices.
// Built strictly from real dated records (prospect nextStepDue, job dueDate,
// job task due, proposal validUntil, invoice dueDate/paidDate, message sentDate/replyDue).
// Never invents appointments. Zero DOM, shared by Dashboard, Invoicing, and tests.
import type { DashboardResponse, DashboardSnapshot } from './dashboard-model.ts';
import type { Invoice } from './invoicing-model.ts';
import type { InvoiceFact } from './ops.ts';
const ACTIVITY_TYPE_LABELS: Record<string,string> = { post:'Post', outreach:'Outreach', reply:'Reply', matching:'Matching intro', 'business-event':'Business event', note:'Note' };
const ACTIVITY_STATUS_LABELS: Record<string,string> = { draft:'Draft', scheduled:'Scheduled', sent:'Sent', published:'Published', replied:'Replied', completed:'Completed', cancelled:'Cancelled' };

const invDisplayStatus = (status: string, dueDate: string, today: string): string =>
  status === 'sent' && dueDate < today ? 'overdue' : status;

export type CalendarScope = 'work' | 'messages' | 'invoices';
export type CalendarMode = 'month' | 'week' | 'day';
export type CalendarPresetGroup = 'Days' | 'Weeks' | 'Months';
export type CalendarPresetId =
  | 'today'
  | 'yesterday'
  | 'tomorrow'
  | 'last7'
  | 'next7'
  | 'last30'
  | 'monthToDate'
  | 'lastMonth'
  | 'nextMonth';

export interface CalendarPresetDef {
  id: CalendarPresetId;
  group: CalendarPresetGroup;
  label: string;
}

export interface CalendarRange {
  start: string;
  end: string;
}

export const CALENDAR_PRESET_GROUPS: readonly CalendarPresetGroup[] = ['Days', 'Weeks', 'Months'];
export const CALENDAR_PRESETS: readonly CalendarPresetDef[] = (
  [
    ['today', 'Days', 'Today'],
    ['yesterday', 'Days', 'Yesterday'],
    ['tomorrow', 'Days', 'Tomorrow'],
    ['last7', 'Weeks', 'Last 7 days'],
    ['next7', 'Weeks', 'Next 7 days'],
    ['last30', 'Months', 'Last 30 days'],
    ['monthToDate', 'Months', 'Month to date'],
    ['lastMonth', 'Months', 'Last month'],
    ['nextMonth', 'Months', 'Next month'],
  ] as const
).map(([id, group, label]) => ({ id, group, label }));

export type CalendarEventKind =
  | 'prospect-step'
  | 'job-due'
  | 'job-task'
  | 'proposal-valid'
  | 'message-followup'
  | 'message-sent'
  | 'invoice-due'
  | 'invoice-paid'
  | 'activity';
export type CalendarTone = 'plain' | 'warn' | 'alert' | 'ok' | 'info';

export const CALENDAR_KIND_LABEL: Record<CalendarEventKind, string> = {
  'prospect-step': 'Next step',
  'job-due': 'Job due',
  'job-task': 'Task due',
  'proposal-valid': 'Proposal valid',
  'message-followup': 'Follow-up',
  'message-sent': 'Message sent',
  'invoice-due': 'Invoice due',
  'invoice-paid': 'Invoice paid',
  activity: 'Activity',
};

export interface CalendarEvent {
  id: string;
  day: string;
  kind: CalendarEventKind;
  scope: CalendarScope;
  title: string;
  sub: string;
  tone: CalendarTone;
  href: string | null;
  itemKey?: string;
  jobId?: number;
  invoiceId?: number;
  activityId?: number;
  status: string;
  /** Client/project/business this date belongs to (spiral calendar icon + grouping). */
  entity?: string;
  timeLabel?: string;
  isPast: boolean;
  isOverdue: boolean;
  test: boolean;
}

export interface CalendarDayCell {
  day: string;
  dayNum: number;
  inMonth: boolean;
  isToday: boolean;
  isSelected: boolean;
  inRange: boolean;
  isRangeStart: boolean;
  isRangeEnd: boolean;
  colIndex: number;
  rowIndex: number;
  isRowStart: boolean;
  isRowEnd: boolean;
  events: CalendarEvent[];
  tones: CalendarTone[];
  sampleCount: number;
  hasSample: boolean;
  sampleOnly: boolean;
}

export interface CalendarSchedule {
  overdue: CalendarEvent[];
  upcoming: CalendarEvent[];
  recentHistory: CalendarEvent[];
}

const VALID_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isCalendarDay = (v: unknown): v is string => {
  if (typeof v !== 'string' || !VALID_DAY_RE.test(v)) return false;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

function fmtInTz(ms: number, tz: string | null | undefined, locale: string, opts: Intl.DateTimeFormatOptions): string {
  const safeTz = tz && tz.trim() ? tz.trim() : 'America/New_York';
  try {
    return new Intl.DateTimeFormat(locale, { ...opts, timeZone: safeTz }).format(new Date(ms));
  } catch {
    return new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'America/New_York' }).format(new Date(ms));
  }
}

/** Today's calendar day YYYY-MM-DD in the chosen IANA timezone (safe fallback: America/New_York). */
export const todayInTz = (now: number, tz?: string | null): string =>
  fmtInTz(now, tz, 'en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });

export function addCalendarDays(day: string, delta: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

const isoUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function resolvePresetRange(preset: CalendarPresetId, today: string): CalendarRange {
  const [y, m] = today.split('-').map(Number);
  switch (preset) {
    case 'today': return { start: today, end: today };
    case 'yesterday': { const d = addCalendarDays(today, -1); return { start: d, end: d }; }
    case 'tomorrow': { const d = addCalendarDays(today, 1); return { start: d, end: d }; }
    case 'last7': return { start: addCalendarDays(today, -6), end: today };
    case 'next7': return { start: today, end: addCalendarDays(today, 6) };
    case 'last30': return { start: addCalendarDays(today, -29), end: today };
    case 'monthToDate': return { start: isoUtc(Date.UTC(y, m - 1, 1)), end: today };
    case 'lastMonth': return { start: isoUtc(Date.UTC(y, m - 2, 1)), end: isoUtc(Date.UTC(y, m - 1, 0)) };
    case 'nextMonth': return { start: isoUtc(Date.UTC(y, m, 1)), end: isoUtc(Date.UTC(y, m + 1, 0)) };
  }
}

export function presetAnchorDay(preset: CalendarPresetId, range: CalendarRange): string {
  return preset === 'last7' || preset === 'last30' || preset === 'monthToDate' ? range.end : range.start;
}

export function monthRowCount(year: number, month0: number): 4 | 5 | 6 {
  const startOffset = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  return Math.ceil((startOffset + daysInMonth) / 7) as 4 | 5 | 6;
}

const fmtTimeInTz = (ms: number, tz?: string | null): string =>
  fmtInTz(ms, tz, 'en-US', { hour: 'numeric', minute: '2-digit' });

export function shiftAnchor(anchorDay: string, mode: CalendarMode, delta: -1 | 1): string {
  if (mode === 'day') return addCalendarDays(anchorDay, delta);
  if (mode === 'week') return addCalendarDays(anchorDay, delta * 7);
  const [y, m] = anchorDay.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1 + delta, 1));
  return next.toISOString().slice(0, 10);
}

export interface CalendarBuildInput {
  snapshot?: DashboardSnapshot | null;
  res?: DashboardResponse | null;
  invoices?: readonly (Invoice | InvoiceFact)[];
}

export function buildCalendarEvents(
  input: CalendarBuildInput,
  opts: { scope: 'all' | CalendarScope; showTest: boolean; today: string; tz?: string },
): CalendarEvent[] {
  const { scope, showTest, today, tz } = opts;
  const s = input.snapshot ?? input.res?.snapshot ?? null;
  const res = input.res ?? null;
  const invoices = input.invoices ?? res?.invoices ?? [];
  const out: CalendarEvent[] = [];

  const want = (sc: CalendarScope) => scope === 'all' || scope === sc;
  const testProspectKeys = new Set((s?.prospects ?? []).filter((p) => p.test).map((p) => `prospect:${p.id}`));
  const testJobKeys = new Set(
    (res?.jobs ?? [])
      .filter((j) => j.job.test === true || (j.job.prospectKey && testProspectKeys.has(j.job.prospectKey)))
      .map((j) => `job:${j.job.id}`),
  );
  const testCommKeys = new Set((s?.communications ?? []).filter((c) => c.test).map((c) => `comm:${c.id}`));

  // Work & Messages: prospect nextStepDue
  if (s && (want('work') || want('messages'))) {
    for (const p of s.prospects) {
      if (p.test && !showTest) continue;
      if (!isCalendarDay(p.nextStepDue)) continue;
      const isOverdue = p.nextStepDue < today && p.status !== 'Dropped' && p.status !== 'Not a fit' && p.status !== 'Won';
      const evScope: CalendarScope = scope === 'messages' ? 'messages' : 'work';
      out.push({
        id: `prospect-step:${p.id}:${p.nextStepDue}`,
        day: p.nextStepDue,
        kind: 'prospect-step',
        scope: evScope,
        title: `${p.name}: ${p.nextStep || 'Next step'}`, entity: p.name,
        sub: `${p.status}${p.contact ? ` · ${p.contact}` : ''}`,
        tone: isOverdue ? 'alert' : 'warn',
        href: `#prospect:${p.id}`,
        itemKey: `prospect:${p.id}`,
        status: isOverdue ? 'Overdue' : p.status,
        isPast: p.nextStepDue < today,
        isOverdue,
        test: p.test,
      });
    }
  }

  // Work: job dueDate, job task due, proposal validUntil
  if (res && want('work')) {
    for (const full of res.jobs ?? []) {
      const isTest = full.job.test === true || (full.job.prospectKey ? testProspectKeys.has(full.job.prospectKey) : false);
      if (isTest && !showTest) continue;
      const closed = full.job.status === 'Delivered' || full.job.status === 'Closed';
      if (isCalendarDay(full.job.dueDate)) {
        const isOverdue = full.job.dueDate < today && !closed;
        out.push({
          id: `job-due:${full.job.id}:${full.job.dueDate}`,
          day: full.job.dueDate,
          kind: 'job-due',
          scope: 'work',
          title: `${full.job.client} · ${full.job.sprint} sprint due`, entity: full.job.client,
          sub: `${full.job.status} · ${full.job.phase}`,
          tone: isOverdue ? 'alert' : closed ? 'ok' : 'info',
          href: `#job:${full.job.id}`,
          jobId: full.job.id,
          status: isOverdue ? 'Overdue' : full.job.status,
          isPast: full.job.dueDate < today,
          isOverdue,
          test: isTest,
        });
      }
      for (const t of full.tasks) {
        if (!isCalendarDay(t.due)) continue;
        const done = t.status === 'done';
        const isOverdue = t.due < today && !done;
        out.push({
          id: `job-task:${full.job.id}:${t.id}:${t.due}`,
          day: t.due,
          kind: 'job-task',
          scope: 'work',
          title: `${t.title}`, entity: full.job.client,
          sub: `${full.job.client} · ${t.owner} · ${t.status}`,
          tone: isOverdue ? 'alert' : done ? 'ok' : t.status === 'blocked' ? 'warn' : 'plain',
          href: `#job:${full.job.id}`,
          jobId: full.job.id,
          status: isOverdue ? 'Overdue' : t.status,
          isPast: t.due < today,
          isOverdue,
          test: isTest,
        });
      }
    }

    for (const d of res.proposals ?? []) {
      const isTest = d.prospectKey ? testProspectKeys.has(d.prospectKey) : false;
      if (isTest && !showTest) continue;
      if (!isCalendarDay(d.validUntil)) continue;
      const isPast = d.validUntil < today;
      out.push({
        id: `proposal-valid:${d.id}:${d.validUntil}`,
        day: d.validUntil,
        kind: 'proposal-valid',
        scope: 'work',
        title: `Proposal valid until: ${d.projectName}`, entity: d.company || d.clientName,
        sub: `${d.company || d.clientName} · ${d.status}`,
        tone: d.status === 'approved' || d.status === 'sent' ? 'info' : 'warn',
        href: `#${d.prospectKey}`,
        itemKey: d.prospectKey,
        status: d.status,
        isPast,
        isOverdue: false,
        test: isTest,
      });
    }
  }

  // Messages: logged sends (sentDate + replyDue)
  if (res && want('messages')) {
    const prospectsByKey = new Map((s?.prospects ?? []).map((p) => [`prospect:${p.id}`, p]));
    const jobsById = new Map((res.jobs ?? []).map((j) => [j.job.id, j]));
    for (const send of res.ops?.sends ?? []) {
      const isTest = testCommKeys.has(send.key) || testProspectKeys.has(send.key) || testJobKeys.has(send.key);
      if (isTest && !showTest) continue;
      const isJob = send.key.startsWith('job:');
      const jobId = isJob ? Number(send.key.slice(4)) : undefined;
      const who = send.recipient
        || (send.key.startsWith('prospect:') ? prospectsByKey.get(send.key)?.name : undefined)
        || (jobId !== undefined ? jobsById.get(jobId)?.job.client : undefined)
        || send.key;
      const itemKey = send.key.startsWith('prospect:') || send.key.startsWith('comm:') ? send.key : undefined;
      const href = jobId !== undefined ? `#job:${jobId}` : itemKey ? `#${itemKey}` : null;

      if (isCalendarDay(send.sentDate)) {
        const label = send.sendKind === 'reply' ? 'Reply logged' : send.sendKind === 'actually-sent' ? 'Sent (confirmed)' : 'Logged as sent';
        const timeLabel = typeof send.createdAt === 'number' && todayInTz(send.createdAt, tz) === send.sentDate
          ? fmtTimeInTz(send.createdAt, tz)
          : undefined;
        out.push({
          id: `message-sent:${send.id}:${send.sentDate}`,
          day: send.sentDate,
          kind: 'message-sent',
          scope: 'messages',
          title: `${label}: ${who}`, entity: who,
          sub: `${send.channel}${send.outcome ? ` · ${send.outcome}` : ''}`,
          tone: send.sendKind === 'reply' || send.sendKind === 'actually-sent' ? 'ok' : 'info',
          href,
          itemKey,
          jobId,
          status: label,
          ...(timeLabel ? { timeLabel } : {}),
          isPast: send.sentDate < today,
          isOverdue: false,
          test: isTest,
        });
      }
      const linkedProspect = send.key.startsWith('prospect:') ? prospectsByKey.get(send.key) : undefined;
      if (send.sendKind !== 'reply' && isCalendarDay(send.replyDue) && !isCalendarDay(linkedProspect?.nextStepDue)) {
        const isOverdue = send.replyDue < today;
        out.push({
          id: `message-followup:${send.id}:${send.replyDue}`,
          day: send.replyDue,
          kind: 'message-followup',
          scope: 'messages',
          title: `Follow-up due: ${who}`, entity: who,
          sub: `${send.channel} · +3 business days after outreach`,
          tone: isOverdue ? 'alert' : 'warn',
          href,
          itemKey,
          jobId,
          status: isOverdue ? 'Overdue' : 'Scheduled',
          isPast: send.replyDue < today,
          isOverdue,
          test: isTest,
        });
      }
    }
  }

  // 3.4.11 Messages calendar: activity/content log entries on their entered day.
  if (res && want('messages')) {
    for (const e of res.activity ?? []) {
      if (e.deletedAt || !isCalendarDay(e.date)) continue;
      if (e.test && !showTest) continue;
      const tone: CalendarTone = e.status === 'replied' || e.status === 'published' || e.status === 'completed' ? 'ok'
        : e.status === 'scheduled' ? 'warn' : e.status === 'cancelled' ? 'alert' : 'info';
      out.push({
        id: `activity:${e.id}:${e.date}`, day: e.date, kind: 'activity', scope: 'messages',
        title: `${ACTIVITY_TYPE_LABELS[e.type]}: ${e.title}`, entity: e.relatedLabel || 'Serrano Signal',
        sub: `${e.channel} · ${ACTIVITY_STATUS_LABELS[e.status]}${e.relatedLabel ? ` · ${e.relatedLabel}` : ''}${e.response ? ` · ${e.response}` : ''}`,
        tone, href: `#activity:${e.id}`, activityId: e.id,
        status: ACTIVITY_STATUS_LABELS[e.status],
        ...(e.time ? { timeLabel: e.time } : {}),
        isPast: e.date < today, isOverdue: false, test: e.test,
      });
    }
  }

  // Invoices: dueDate (non-void) and paidDate (paid)
  if (want('invoices')) {
    for (const inv of invoices) {
      const isTest = inv.test === true;
      if (isTest && !showTest) continue;
      if (inv.status === 'void') continue;
      const ds = invDisplayStatus(inv.status, inv.dueDate, today);
      if (isCalendarDay(inv.dueDate) && inv.status !== 'paid') {
        const isOverdue = ds === 'overdue';
        out.push({
          id: `invoice-due:${inv.id}:${inv.dueDate}`,
          day: inv.dueDate,
          kind: 'invoice-due',
          scope: 'invoices',
          title: `${inv.number} due · ${inv.client}`, entity: inv.client,
          sub: `${ds === 'overdue' ? 'Overdue' : inv.status === 'draft' ? 'Draft' : 'Sent'}`,
          tone: isOverdue ? 'alert' : inv.status === 'draft' ? 'plain' : 'warn',
          href: `/invoicing#inv-${inv.id}`,
          invoiceId: inv.id,
          status: ds,
          isPast: inv.dueDate < today,
          isOverdue,
          test: isTest,
        });
      }
      if (inv.status === 'paid' && isCalendarDay(inv.paidDate)) {
        out.push({
          id: `invoice-paid:${inv.id}:${inv.paidDate}`,
          day: inv.paidDate,
          kind: 'invoice-paid',
          scope: 'invoices',
          title: `${inv.number} paid · ${inv.client}`, entity: inv.client,
          sub: 'Paid',
          tone: 'ok',
          href: `/invoicing#inv-${inv.id}`,
          invoiceId: inv.id,
          status: 'paid',
          isPast: inv.paidDate < today,
          isOverdue: false,
          test: isTest,
        });
      }
    }
  }

  return out.sort((a, b) =>
    a.day.localeCompare(b.day)
    || Number(b.isOverdue) - Number(a.isOverdue)
    || a.title.localeCompare(b.title),
  );
}

export function filterCalendarEvents(
  events: readonly CalendarEvent[],
  opts: { kind?: CalendarEventKind | ''; query?: string },
): CalendarEvent[] {
  const q = (opts.query ?? '').trim().toLowerCase();
  return events.filter((e) => {
    if (opts.kind && e.kind !== opts.kind) return false;
    if (!q) return true;
    return `${e.title}\n${e.sub}\n${e.status}\n${e.day}`.toLowerCase().includes(q);
  });
}

function tonesOf(events: readonly CalendarEvent[]): CalendarTone[] {
  const order: CalendarTone[] = ['alert', 'warn', 'info', 'ok', 'plain'];
  const present = new Set(events.map((e) => e.tone));
  return order.filter((t) => present.has(t)).slice(0, 3);
}

function normalizeRange(range?: CalendarRange | null): CalendarRange | null {
  if (!range || !isCalendarDay(range.start) || !isCalendarDay(range.end)) return null;
  return range.start <= range.end ? range : { start: range.end, end: range.start };
}

function makeDayCell(
  d: Date,
  inMonth: boolean,
  events: CalendarEvent[],
  today: string,
  selectedDay: string,
  range: CalendarRange | null,
  colIndex: number,
  rowIndex: number,
): CalendarDayCell {
  const day = d.toISOString().slice(0, 10);
  const inRange = range !== null && day >= range.start && day <= range.end;
  const sampleCount = events.filter((e) => e.test).length;
  const hasSample = sampleCount > 0;
  const sampleOnly = events.length > 0 && sampleCount === events.length;
  return {
    day,
    dayNum: d.getUTCDate(),
    inMonth,
    isToday: day === today,
    isSelected: day === selectedDay,
    inRange,
    isRangeStart: inRange && day === range!.start,
    isRangeEnd: inRange && day === range!.end,
    colIndex,
    rowIndex,
    isRowStart: colIndex === 0,
    isRowEnd: colIndex === 6,
    events,
    tones: tonesOf(sampleOnly ? events : events.filter((e) => !e.test)),
    sampleCount,
    hasSample,
    sampleOnly,
  };
}

function groupByDay(events: readonly CalendarEvent[]): Map<string, CalendarEvent[]> {
  const byDay = new Map<string, CalendarEvent[]>();
  for (const ev of events) {
    const arr = byDay.get(ev.day);
    if (arr) arr.push(ev); else byDay.set(ev.day, [ev]);
  }
  return byDay;
}

export function monthGrid(
  year: number,
  month0: number,
  events: readonly CalendarEvent[],
  today: string,
  selectedDay: string,
  range?: CalendarRange | null,
): CalendarDayCell[] {
  const byDay = groupByDay(events);
  const startOffset = new Date(Date.UTC(year, month0, 1)).getUTCDay();
  const rows = monthRowCount(year, month0);
  const gridStart = Date.UTC(year, month0, 1 - startOffset);
  const norm = normalizeRange(range);
  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < rows * 7; i++) {
    const d = new Date(gridStart + i * 86_400_000);
    cells.push(makeDayCell(d, d.getUTCMonth() === month0, byDay.get(d.toISOString().slice(0, 10)) ?? [], today, selectedDay, norm, i % 7, Math.floor(i / 7)));
  }
  return cells;
}

export function weekGrid(
  anchorDay: string,
  events: readonly CalendarEvent[],
  today: string,
  selectedDay: string,
  range?: CalendarRange | null,
): CalendarDayCell[] {
  const byDay = groupByDay(events);
  const [y, m, d] = anchorDay.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const startMs = dt.getTime() - dt.getUTCDay() * 86_400_000;
  const norm = normalizeRange(range);
  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(startMs + i * 86_400_000);
    cells.push(makeDayCell(cur, cur.getUTCMonth() === m - 1, byDay.get(cur.toISOString().slice(0, 10)) ?? [], today, selectedDay, norm, i, 0));
  }
  return cells;
}

export const dayAgenda = (day: string, events: readonly CalendarEvent[]): CalendarEvent[] =>
  events.filter((e) => e.day === day);

export const rangeAgenda = (range: CalendarRange, events: readonly CalendarEvent[]): CalendarEvent[] => {
  const norm = normalizeRange(range);
  return norm ? events.filter((e) => e.day >= norm.start && e.day <= norm.end) : [];
};

export function upcomingSchedule(events: readonly CalendarEvent[], today: string, limit = 8): CalendarSchedule {
  const overdue = events.filter((e) => e.isOverdue).slice(0, limit);
  const upcoming = events.filter((e) => !e.isOverdue && e.day >= today).slice(0, limit);
  const recentHistory = events
    .filter((e) => !e.isOverdue && e.day < today)
    .sort((a, b) => b.day.localeCompare(a.day) || a.title.localeCompare(b.title))
    .slice(0, limit);
  return { overdue, upcoming, recentHistory };
}
