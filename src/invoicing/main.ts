// Invoicing page (/invoicing). Lightweight like the dashboard: no three.js, one fetch of
// /api/invoicing, native <dialog> for create/edit, mark paid and void. All rules (money,
// transitions, overdue, summary) come from src/invoicing-model.ts, the same code the
// Worker validates with, so the page never promises something the API will refuse.
import './invoicing.css';
import '../styles/debox.css';
import '../styles/surfaces.css';
import '../styles/modal-system.css';
import { initTheme } from '../theme';
import { initMotion } from '../motion';
import { initRemote, marcoTz } from '../remote';
import { initSelectChevrons } from '../select-chevrons';
import { currencyOr, dualTime, formatCurrencyMinor, parseCurrencyToMinor } from '../intl';
import {
  DISPLAY_STATUSES, PAY_METHOD_LABEL, STATUS_LABEL, addDays, canEditInvoice, centsToInput, deleteNeedsTypedNumber, displayStatus,
  etToday, filterInvoices, formatMoney, parseInvoiceEditInput, parseInvoiceInput,
  invoiceLines, lineTotalCents, paginateInvoices, parseStatusInput, type DisplayStatus, type Invoice,
  type InvoicingResponse, type LineItem, type ReadyProject,
} from '../invoicing-model';
import type { DashboardResponse } from '../dashboard-model';
import type { CsvEntity } from '../csv-export';
import { autofillInvoice } from '../autofill-invoice';
import { buildCalendarEvents, todayInTz, type CalendarEventKind, type CalendarMode, type CalendarPresetId } from '../calendar-model';
import { applyCalendarDay, applyCalendarNav, applyCalendarPreset, defaultCalendarState, renderCalendarHtml, type CalendarState } from '../calendar-ui';
import {
  INVOICING_STALE_KEY, QUOTA_MESSAGE, QUOTA_WRITE_MESSAGE, clearQuotaCircuit, freshLabel,
  isQuotaBody, nextDelay, openQuotaCircuit, quotaRetryFromBody, readQuotaCircuit,
  readStaleCache, writeStaleCache,
} from '../autosync';
import { PollLeader } from '../poll-leader';
import { foundingState, foundingSeats, foundingVisible } from '../founding';
import { attachModalStepper } from '../ui/modal-stepper';
import { runSubmitMorph } from '../ui/submit-morph';
import { createSkeletonGate } from '../ui/skeleton';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
initTheme();
initMotion(); initRemote(); initSelectChevrons();

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function fmtDay(d: string | null): string {
  if (!d) return '—';
  const [y, m, day] = d.split('-').map(Number);
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(Date.UTC(y, m - 1, day));
}
const fmtTime = (ms: number): string =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(ms) + ' ET';
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Sort = 'newest' | 'oldest' | 'due' | 'amount';
let data: InvoicingResponse | null = null;
let foundingDash: DashboardResponse | null = null;
let loadError = '';
let locked = false;
let query = '';
let statusFilter: DisplayStatus | '' = '';
let sort: Sort = 'newest';
let invView: 'list' | 'calendar' = 'list';
let invPage = 1;
let invCal: CalendarState | null = null;
/** The invoice a dialog is acting on; null in the edit dialog means "new". */
let editing: Invoice | null = null;
let acting: Invoice | null = null;
/** One id per create attempt, kept across retries so a resubmit cannot double-bill. */
let createClientId = '';
let lastChecked: number | null = null;
let pendingUpdate = false;
// 3.4.16 quota circuit + backoff + last-good stale cache (session only).
const circuitStore = () => { try { return localStorage; } catch { return null; } };
const staleStore = () => { try { return sessionStorage; } catch { return null; } };
let quotaUntil: number | null = readQuotaCircuit(circuitStore(), Date.now());
let pollFailures = 0;
let pollTimer = 0;
let nextPollAt = 0;
const pollLeader = new PollLeader('invoicing');
pollLeader.startHeartbeat();
function quotaOpen() {
  quotaUntil = readQuotaCircuit(circuitStore(), Date.now()) ?? quotaUntil;
  return quotaUntil !== null && quotaUntil > Date.now();
}
function noteQuota(body: unknown) {
  quotaUntil = quotaRetryFromBody(body, Date.now());
  openQuotaCircuit(circuitStore(), quotaUntil);
  loadError = QUOTA_MESSAGE;
}

const today = () => etToday(data?.now ?? Date.now());
const byId = (id: number) => data?.invoices.find((i) => i.id === id) ?? null;

function announce(msg: string) {
  const a = $('announce');
  a.textContent = '';
  requestAnimationFrame(() => { a.textContent = msg; });
}

let toastTimer = 0;
function toast(msg: string) {
  const t = $('toast');
  $('toast-msg').textContent = msg;
  t.hidden = false;
  announce(msg);
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { t.hidden = true; }, 5000);
}

// ---------- API ----------

interface ApiError { error?: string; detail?: string }

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  if (init?.method && init.method !== 'GET' && quotaOpen()) throw new Error(QUOTA_WRITE_MESSAGE);
  const ctl = new AbortController();
  const timer = window.setTimeout(() => ctl.abort(), 10_000);
  try {
    const res = await fetch(path, {
      ...init,
      signal: ctl.signal,
      headers: init?.body ? { 'content-type': 'application/json' } : undefined,
    });
    const body = (await res.json().catch(() => ({}))) as T & ApiError;
    if (!res.ok) {
      if (res.status === 401) locked = true;
      if (isQuotaBody(body)) { noteQuota(body); throw new Error(QUOTA_MESSAGE); }
      throw new Error(body.error === 'step_up' ? 'Unlock the dashboard first, then come back.' : body.error ?? `Request failed (${res.status}).`);
    }
    quotaUntil = null;
    clearQuotaCircuit(circuitStore());
    return body;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('Request timed out. Check your connection and try again.');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

let showInvSkeleton = false;
let invSkeletonSlow = false;
const invSkeletonGate = createSkeletonGate({
  onShow: () => { showInvSkeleton = true; if (!data && !loadError) render(); },
  onSlow: () => { invSkeletonSlow = true; if (!data && !loadError) render(); },
  onHide: () => { showInvSkeleton = false; invSkeletonSlow = false; },
});

async function load(quiet = false, manual = false) {
  if (!manual && quotaOpen()) {
    loadError = QUOTA_MESSAGE;
    render();
    schedulePoll();
    return;
  }
  if (!data && !loadError) invSkeletonGate.start();
  try {
    data = await api<InvoicingResponse>('/api/invoicing');
    loadError = '';
    pollFailures = 0;
    lastChecked = Date.now();
    writeStaleCache(staleStore(), INVOICING_STALE_KEY, data, lastChecked);
    pendingUpdate = false;
    try { new BroadcastChannel('virtual-office').postMessage({ invoicing: true, invoicingData: data }); } catch { /* older browser */ }
    locked = false;
    try { foundingDash = await api<DashboardResponse>('/api/dashboard'); } catch { /* invoice fallback */ }
  } catch (e) {
    if (!quotaOpen()) pollFailures += 1;
    loadError = quotaOpen() ? QUOTA_MESSAGE : e instanceof Error ? e.message : 'Could not load invoicing.';
    if (!quiet && data) toast(loadError);
  }
  (window as unknown as { __voBooted?: boolean }).__voBooted = true;
  invSkeletonGate.finish(() => {
    render();
    schedulePoll();
  });
}
/** After a write the list reloads from the office, so what shows is what is stored. */
async function write(path: string, method: string, body: unknown, done: string): Promise<boolean> {
  try {
    await api(path, { method, body: JSON.stringify(body) });
    await load(true);
    toast(done);
    return true;
  } catch (e) {
    toast(e instanceof Error ? e.message : 'That did not save. Try again.');
    return false;
  }
}

// ---------- rendering ----------

const TONE: Record<DisplayStatus, string> = {
  draft: '', sent: 'tone-info', overdue: 'tone-alert', paid: 'tone-ok', void: '',
};
const badge = (inv: Invoice) => {
  const s = displayStatus(inv, today());
  return `<span class="badge ${TONE[s]}"><span class="dot" aria-hidden="true"></span>${STATUS_LABEL[s]}</span>`;
};

function foundingHtml(): string {
  const f = foundingState({ agreements: foundingDash?.agreements ?? [], proposals: foundingDash?.proposals ?? [], jobs: foundingDash?.jobs ?? [], invoices: data!.invoices });
  if (!foundingVisible(f)) return '';
  return `<section class="card card-pad founding-card" aria-label="Founding spots"><div class="founding-row"><div><p class="founding-label">Founding spots</p><p class="founding-value">${esc(f.label)}</p><p class="note">Claims on signed agreement or first payment.</p></div><p class="founding-seats" aria-label="${f.claimed} of ${f.total} claimed">${foundingSeats(f)}</p></div></section>`;
}
function summaryHtml(): string {
  const s = data!.summary;
  const stat = (label: string, cents: number, cls = '') =>
    `<li class="card stat ${cls}"><span class="stat-label">${label}</span><span class="stat-value">${formatMoney(cents)}</span></li>`;
  return `<section aria-label="Summary"><ul class="stats">
    ${stat('Outstanding', s.outstandingCents)}
    ${stat('Overdue', s.overdueCents, s.overdueCount ? 'is-overdue' : '')}
    ${stat('Paid this month', s.paidMonthCents)}
  </ul>
  ${(s.byCurrency?.length?`<p class="note">By currency: ${s.byCurrency.map(g=>`${g.currency} outstanding ${formatCurrencyMinor(g.outstandingMinor,g.currency)} · collected ${formatCurrencyMinor(g.collectedMinor,g.currency)}`).join(' | ')}</p>`:'')}
  ${s.draftCount ? `<p class="note drafts-note">Drafts: ${formatMoney(s.draftCents)} · ${plural(s.draftCount, 'draft', 'drafts')}, not in outstanding.</p>` : ''}
  </section>`;
}

function workflowGuideHtml(): string {
  return `<details class="workflow-guide-fold"><summary>How invoicing works</summary><section class="workflow-guide" aria-label="Invoice steps">
    <ol class="wf-steps">
      <li><span class="wf-n">1. Draft</span><span class="wf-t">Prepare line items, dates and preview the letter.</span></li>
      <li><span class="wf-n">2. Sent</span><span class="wf-t">Send it yourself, then click Log as sent here.</span></li>
      <li><span class="wf-n">3. Paid</span><span class="wf-t">Mark paid when it lands to update collected totals and Scorecards.</span></li>
    </ol>
  </section></details>`;
}

function readyHtml(): string {
  const ready = data!.ready;
  const voided = data!.voidedReady ?? [];
  const body = ready.length
    ? `<ul class="list">${ready.map((r) => `<li class="item ready-item">
        <p class="item-title">${esc(r.projectTitle)} <span class="badge">${r.source === 'job' ? 'Job' : 'Project'}</span></p>
        <p class="item-sub">${esc(r.client ?? 'No client')}${r.amountCents !== null ? ` · <span class="num">${formatMoney(r.amountCents)}</span>${r.source === 'job' ? ' (50% half)' : ' recorded'}` : ' · no value'}</p>
        <p class="item-meta">${r.source === 'job' ? `${r.invoiceKind === 'deposit' ? 'Deposit half, ready now' : 'Final half, job delivered'}` : `Delivered${r.updated ? ` · updated ${fmtDay(r.updated)}` : ''}`}</p>
        ${r.source === 'job'
          ? `<button type="button" class="btn btn-sm btn-primary" data-ready-job="${r.jobId}:${r.invoiceKind}">Create ${r.invoiceKind} invoice<span class="sr-only"> for ${esc(r.client ?? r.projectTitle)}</span></button>`
          : `<button type="button" class="btn btn-sm" data-ready="${esc(r.projectKey)}">Create invoice<span class="sr-only"> for ${esc(r.projectTitle)}</span></button>`}
      </li>`).join('')}</ul>`
    : `<p class="empty-line">Nothing waiting to bill.</p>`;
  const voidedBox = voided.length
    ? `<details class="void-reissue"><summary>Void/deleted job invoices suppressed from Ready (${voided.length}) — open to re-issue</summary>
        <ul class="list">${voided.map((r) => `<li class="item ready-item">
          <p class="item-title">${esc(r.projectTitle)} <span class="badge">Voided</span></p>
          <p class="item-sub">${esc(r.client ?? 'No client')}${r.amountCents !== null ? ` · <span class="num">${formatMoney(r.amountCents)}</span> (50% half)` : ''}</p>
          <p class="item-meta">Void/deleted invoice exists.</p>
          <button type="button" class="btn btn-sm" data-reissue-job="${r.jobId}:${r.invoiceKind}">Re-issue ${r.invoiceKind} invoice<span class="sr-only"> for ${esc(r.client ?? r.projectTitle)}</span></button>
        </li>`).join('')}</ul></details>`
    : '';
  return `<section class="section" aria-labelledby="ready-h">
    <div class="section-head"><h2 id="ready-h">Ready to invoice</h2></div>
    <div class="card">${body}</div>
    ${voidedBox}
  </section>`;
}

function actionsHtml(inv: Invoice): string {
  const name = `${inv.number} for ${inv.client}`;
  const btn = (act: string, label: string, cls = '') =>
    `<button type="button" class="btn btn-sm ${cls}" data-act="${act}" data-id="${inv.id}">${label}<span class="sr-only"> ${esc(name)}</span></button>`;
  const primary = inv.status === 'draft' ? btn('send', 'Log as sent (doesn\'t send)', 'btn-primary')
    : inv.status === 'sent' ? btn('paid', 'Mark paid', 'btn-primary') : '';
  const canReissue = inv.status === 'void' && inv.jobId && inv.jobKind
    && (data?.voidedReady ?? []).some((r) => r.jobId === inv.jobId && r.invoiceKind === inv.jobKind);
  const menuItems = [
    canEditInvoice(inv) ? `<button type="button" class="menu-act" data-act="edit" data-id="${inv.id}">Edit</button>` : '',
    canReissue ? `<button type="button" class="menu-act" data-reissue-job="${inv.jobId}:${inv.jobKind}">Re-issue ${inv.jobKind} invoice</button>` : '',
    inv.jobId ? `<a class="menu-act" href="/dashboard#job:${inv.jobId}">Open linked job</a>` : `<button type="button" class="menu-act" data-act="job" data-id="${inv.id}">Create or link job…</button>`,
    `<button type="button" class="menu-act" data-act="print" data-id="${inv.id}">Print letter</button>`,
    inv.status === 'draft' || inv.status === 'sent' ? `<button type="button" class="menu-act" data-act="void" data-id="${inv.id}">Void</button>` : '',
    `<button type="button" class="menu-act menu-danger" data-act="delete" data-id="${inv.id}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"/></svg>Delete</button>`,
  ].join('');
  return `<div class="inv-acts">${primary}${btn('letter', 'Preview letter')}<details class="act-menu"><summary class="btn icon kmenu" aria-label="Actions for ${esc(name)}" title="Actions"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></summary><div class="act-menu-pop">${menuItems}</div></details></div>`;
}

function invoiceHtml(inv: Invoice): string {
  const s = displayStatus(inv, today());
  const dates = [
    `<span>Issued ${fmtDay(inv.issuedDate)}</span>`,
    inv.status === 'paid'
      ? `<span>Paid ${fmtDay(inv.paidDate)}${inv.payMethod ? ` · ${PAY_METHOD_LABEL[inv.payMethod]}` : ''}${inv.payRef ? ` · ${esc(inv.payRef)}` : ''}</span>`
      : `<span>Due ${fmtDay(inv.dueDate)}</span>`,
  ].join('');
  const next = inv.status === 'draft' ? 'Step 1 of 3 (Draft): preview the letter, send it yourself, then log it as sent'
    : inv.status === 'sent' ? (s === 'overdue' ? 'Step 2 of 3 (Overdue): follow up on payment, then mark paid when received' : 'Step 2 of 3 (Sent): waiting on payment to mark paid')
    : inv.status === 'paid' ? 'Step 3 of 3 (Paid): counted in collected revenue and Scorecards' : 'Void: kept on record and excluded from totals';
  return `<li class="item inv-item${inv.status === 'void' ? ' is-void' : ''}" id="inv-${inv.id}" tabindex="-1">
    <div class="inv-main">
      <p class="inv-top"><button type="button" class="inv-preview-link" data-act="letter" data-id="${inv.id}" title="Preview printable invoice letter">${esc(inv.number)}</button><span class="inv-client">${esc(inv.client)}</span>${badge(inv)}${inv.test ? '<span class="badge test">Sample</span>' : ''}</p>
      <p class="inv-desc">${inv.projectTitle ? `${esc(inv.projectTitle)} — ` : ''}${esc(inv.description)}</p>
      <p class="inv-dates">${dates}${s === 'overdue' ? '<span>Past due</span>' : ''}</p>
      ${inv.paymentLink ? `<p class="inv-desc">Payment link: <a class="inv-pay-link" href="${esc(inv.paymentLink)}" target="_blank" rel="noopener noreferrer">Pay online</a></p>` : ''}
            ${inv.notes ? `<p class="inv-desc">Notes: ${esc(inv.notes)}</p>` : ''}
      ${inv.test ? '<p class="inv-next">Sample · $0 in totals.</p>' : inv.status === 'void' ? '<p class="inv-next">Void · $0 in totals.</p>' : ''}
    </div>
    <div class="inv-side"><p class="inv-amount">${formatMoney(inv.amountCents,currencyOr(inv.currency))} ${currencyOr(inv.currency)}</p></div>
    ${actionsHtml(inv)}
  </li>`;
}

function paginationHtml(page: ReturnType<typeof paginateInvoices<Invoice>>): string {
  if (page.total <= 10) return '';
  const nums = Array.from({ length: page.pages }, (_, i) => i + 1)
    .filter((n) => n === 1 || n === page.pages || Math.abs(n - page.page) <= 1)
    .reduce<(number | '…')[]>((acc, n) => { if (acc.length && typeof acc[acc.length - 1] === 'number' && n - (acc[acc.length - 1] as number) > 1) acc.push('…'); acc.push(n); return acc; }, []);
  return `<nav class="pagination" aria-label="Invoice pages">
    <span class="page-count" aria-live="polite">Showing ${page.from}–${page.to} of ${page.total}</span>
    <span class="page-btns">
      <button type="button" class="btn btn-sm" data-inv-page="prev" ${page.page <= 1 ? 'disabled' : ''}>Previous</button>
      ${nums.map((n) => n === '…' ? '<span class="page-gap" aria-hidden="true">…</span>' : `<button type="button" class="btn btn-sm page-num" data-inv-page="${n}" ${n === page.page ? 'aria-current="page"' : ''} aria-label="Page ${n}">${n}</button>`).join('')}
      <button type="button" class="btn btn-sm" data-inv-page="next" ${page.page >= page.pages ? 'disabled' : ''}>Next</button>
    </span></nav>`;
}

function deletedHtml(): string {
  const deleted = data!.deletedInvoices ?? [];
  if (!deleted.length) return '';
  return `<details class="deleted-invoices"><summary>Deleted invoices (${deleted.length})</summary>
    <p class="note">Audit record kept. Numbers never reused.</p>
    <ul class="list">${deleted.map((inv) => `<li class="item deleted-item">
      <span><strong>${esc(inv.number)}</strong> · ${esc(inv.client)}${inv.test ? ' <span class="badge test">Sample</span>' : ''}<br><span class="item-meta">${STATUS_LABEL[inv.status]} · Deleted ${fmtDay(new Date(inv.deletedAt).toISOString().slice(0, 10))}${inv.jobId ? ` · Job #${inv.jobId}` : ''}</span></span>
      <span class="inv-amount">${formatMoney(inv.amountCents, currencyOr(inv.currency))} ${currencyOr(inv.currency)}</span>
    </li>`).join('')}</ul></details>`;
}

function listHtml(): string {
  const all = data!.invoices;
  const counts = new Map<DisplayStatus, number>();
  for (const inv of all) {
    const s = displayStatus(inv, today());
    counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  const chip = (value: DisplayStatus | '', label: string, n: number) =>
    `<button type="button" class="fchip" data-filter="${value}" aria-pressed="${statusFilter === value}">${label}<span class="n">${n}</span></button>`;
  const filtered = filterInvoices(all, { query, status: statusFilter, today: today() }).sort((a, b) =>
    sort === 'due' ? a.dueDate.localeCompare(b.dueDate) || b.id - a.id
      : sort === 'amount' ? b.amountCents - a.amountCents || b.id - a.id
        : sort === 'oldest' ? a.createdAt - b.createdAt || a.id - b.id
          : b.createdAt - a.createdAt || b.id - a.id);
  const page = paginateInvoices(filtered, invPage);
  invPage = page.page;
  const shown = page.shown;
  const body = !all.length
    ? `<p class="empty-line">No invoices yet.</p>`
    : !shown.length
      ? `<div class="empty"><p class="empty-title">Nothing matches</p><div class="empty-cta"><button type="button" class="btn btn-sm" data-clear-inv-filters>Clear filters</button></div></div>`
      : `<ul class="list">${shown.map(invoiceHtml).join('')}</ul>${paginationHtml(page)}`;
  const viewSwitch = `<div class="chips" role="group" aria-label="Invoices view">
    <button type="button" class="fchip" data-inv-view="list" aria-pressed="${invView === 'list'}">List</button>
    <button type="button" class="fchip" data-inv-view="calendar" aria-pressed="${invView === 'calendar'}">Calendar</button>
  </div>`;
  if (invView === 'calendar') {
    const tz = marcoTz();
    const calToday = todayInTz(data?.now ?? Date.now(), tz);
    invCal ??= defaultCalendarState(calToday);
    const events = buildCalendarEvents({ invoices: all }, { scope: 'invoices', showTest: true, today: calToday, tz });
    return `<section class="section" aria-labelledby="list-h">
      <div class="section-head inv-head"><h2 id="list-h">Invoices</h2>${viewSwitch}<span class="count" aria-live="polite">${all.length} ${all.length === 1 ? 'invoice' : 'invoices'}</span></div>
      ${renderCalendarHtml(events, invCal, { scope: 'invoices', today: calToday, tz, linkMode: 'invoicing' })}
      ${deletedHtml()}
    </section>`;
  }
  const sampleCount = all.filter((inv) => inv.test).length;
  const realCount = all.length - sampleCount;
  const sampleNote = sampleCount > 0
    ? `<p class="note">${realCount} real · ${sampleCount} sample ($0).</p>`
    : '';
  return `<section class="section" aria-labelledby="list-h">
    <div class="section-head inv-head"><h2 id="list-h">Invoices</h2>${viewSwitch}<span class="count" aria-live="polite">${filtered.length} of ${plural(all.length, 'invoice', 'invoices')}</span></div>
    ${sampleNote}
    ${all.length >= 5 ? `<div class="toolbar">
      <div class="toolbar-row">
        <label class="field"><span class="sr-only">Search invoices</span><input id="inv-search" type="search" placeholder="Search number, client, project…" value="${esc(query)}" autocomplete="off" /></label>
        <label class="field"><span class="sr-only">Sort invoices</span><select id="inv-sort">
          <option value="newest"${sort === 'newest' ? ' selected' : ''}>Newest first</option>
          <option value="oldest"${sort === 'oldest' ? ' selected' : ''}>Oldest first</option>
          <option value="due"${sort === 'due' ? ' selected' : ''}>Due soonest</option>
          <option value="amount"${sort === 'amount' ? ' selected' : ''}>Amount, high to low</option>
        </select></label>
      </div>
      <div class="chips" role="group" aria-label="Filter by status">
        ${chip('', 'All', all.length)}
        ${DISPLAY_STATUSES.map((s) => chip(s, STATUS_LABEL[s], counts.get(s) ?? 0)).join('')}
      </div>
    </div>` : ''}
    <div class="card">${body}</div>
    ${deletedHtml()}
  </section>`;
}

function loadingSkeletonHtml(): string {
  const stat = '<li class="card stat"><div class="skeleton" aria-hidden="true"><span class="short"></span><span></span><span class="short"></span></div></li>';
  const row = '<li class="item sk-inv-row"><div class="skeleton" aria-hidden="true"><span></span><span class="short"></span></div><div class="skeleton sk-amt" aria-hidden="true"><span></span></div></li>';
  return `<div class="stack" role="status" aria-busy="true" aria-label="Loading invoices"><span class="sr-only">Loading invoices…</span>
    <ul class="stats">${stat}${stat}${stat}</ul>
    <section class="section"><div class="skeleton sk-h" aria-hidden="true"><span class="short"></span></div><div class="card"><ul class="list">${row}${row}</ul></div></section>
    <section class="section"><div class="skeleton sk-h" aria-hidden="true"><span class="short"></span></div><div class="card"><ul class="list">${row}${row}${row}</ul></div></section>
    <p class="note sk-slow"${invSkeletonSlow ? '' : ' hidden'}>Taking longer than usual…</p>
  </div>`;
}

function render() {
  const fresh = $('fresh');
  const stateTxt = freshLabel({lastCheckedAt:lastChecked,now:Date.now(),online:navigator.onLine,pendingUpdate,failed:!!loadError,pausedUntil:quotaUntil});
  fresh.textContent = loadError ? `${stateTxt} · ${loadError}` : data ? `${stateTxt} · Updated ${fmtTime(data.now)}` : 'Loading…';
  fresh.classList.toggle('err', !!loadError);
  const newBtn = document.getElementById('new-invoice') as HTMLButtonElement | null;
  if (newBtn) newBtn.disabled = !data;
  const panel = $('panel');
  if (!data) {
    panel.innerHTML = loadError
      ? `<div class="card empty"><p class="empty-title">${locked ? 'Invoicing is locked' : 'Could not load invoicing'}</p>
         <p>${esc(loadError)}</p>
         ${locked ? '<a class="btn btn-primary" href="/dashboard/unlock">Unlock the dashboard</a>' : '<button type="button" class="btn" id="retry">Try again</button>'}
        </div>`
      : showInvSkeleton ? loadingSkeletonHtml() : '';
    $('retry')?.addEventListener('click', () => void load(false, true));
    return;
  }
  // Keep the search box (and its focus) across re-renders: only its value is state.
  const search = document.getElementById('inv-search') as HTMLInputElement | null;
  const hadFocus = search !== null && document.activeElement === search;
  const caret = hadFocus ? search.selectionStart : null;
  panel.innerHTML = foundingHtml() + summaryHtml() + readyHtml() + listHtml();
  if (location.hash === '#new') {
    history.replaceState(null, '', '/invoicing');
    openEdit(null);
  }
  const anchor = /^#inv-(\d+)$/.exec(location.hash);
  if (anchor) {
    const el = document.getElementById(`inv-${anchor[1]}`);
    if (el) { el.classList.add('is-target'); el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); }
  }
  if (hadFocus) {
    const next = $('inv-search') as HTMLInputElement;
    next.focus();
    if (caret !== null) next.setSelectionRange(caret, caret);
  }
}

// ---------- dialogs ----------

function openDialog(id: string) {
  const d = $(id) as HTMLDialogElement;
  if (!d.open) d.showModal();
  return d;
}
for (const d of document.querySelectorAll<HTMLDialogElement>('dialog')) {
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); // backdrop
  for (const b of d.querySelectorAll('[data-close]')) b.addEventListener('click', () => d.close());
}

const formOf = (id: string) => $(id) as HTMLFormElement;
const field = (form: HTMLFormElement, name: string) =>
  form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

// ---------- 3.3: line items editor + live letter preview ----------
let editLines: LineItem[] = [];
function renderLines() {
  const box = $('inv-lines');
  box.innerHTML = editLines.map((l, i) => `<div class="line-row" data-line="${i}">
    <label class="field grow"><span>Line ${i + 1} description</span><input data-line-desc type="text" maxlength="200" value="${esc(l.description)}" /></label>
    <label class="field line-qty"><span>Qty</span><input data-line-qty type="text" inputmode="decimal" value="${l.qty}" /></label>
    <label class="field line-rate"><span>Rate $</span><input data-line-rate type="text" inputmode="decimal" value="${centsToInput(l.rateCents,currencyOr((document.getElementById('inv-form') as HTMLFormElement|null)?.elements.namedItem('currency') ? ((document.getElementById('inv-form') as HTMLFormElement).elements.namedItem('currency') as HTMLSelectElement).value : 'USD'))}" /></label>
    <span class="line-total num">${formatMoney(Math.round(l.qty * l.rateCents),currencyOr((field(formOf('inv-form'),'currency') as HTMLSelectElement).value))}</span>
    <button type="button" class="btn btn-sm" data-line-del="${i}" ${editLines.length < 2 ? 'disabled' : ''} aria-label="Remove line ${i + 1}">Remove</button>
  </div>`).join('');
  const total = lineTotalCents(editLines);
  $('inv-lines-total').textContent = `Total ${formatMoney(total,currencyOr((field(formOf('inv-form'),'currency') as HTMLSelectElement).value))} across ${editLines.length} ${editLines.length === 1 ? 'line' : 'lines'}.`;
  const form = formOf('inv-form');
  field(form, 'amount').value = centsToInput(total,currencyOr((field(form,'currency') as HTMLSelectElement).value));
  renderLiveLetter();
}
function readLinesFromDom() {
  const rows = [...document.querySelectorAll<HTMLElement>('#inv-lines .line-row')];
  editLines = rows.map((r) => {
    const qty = Number((r.querySelector('[data-line-qty]') as HTMLInputElement).value);
    const cur=currencyOr((field(formOf('inv-form'),'currency') as HTMLSelectElement).value); const parsed=parseCurrencyToMinor((r.querySelector('[data-line-rate]') as HTMLInputElement).value,cur); const rate=parsed===null?{ok:false as const,value:0}:{ok:true as const,value:parsed};
    return {
      description: (r.querySelector('[data-line-desc]') as HTMLInputElement).value,
      qty: Number.isFinite(qty) && qty > 0 ? qty : 0,
      rateCents: rate.ok ? rate.value : 0,
    };
  });
}
function renderLiveLetter() {
  const form = formOf('inv-form');
  const total = lineTotalCents(editLines);
  const draft: Invoice = {
    id: editing?.id ?? 0, number: editing?.number ?? 'INV-DRAFT',
    client: field(form, 'client').value || 'Client name',
    projectKey: form.dataset.projectKey || null,
    projectTitle: field(form, 'projectTitle').value || null,
    description: field(form, 'description').value || 'Description',
    amountCents: total,
    issuedDate: field(form, 'issuedDate').value || today(),
    dueDate: field(form, 'dueDate').value || today(),
    status: editing?.status ?? ((field(form, 'status').value as Invoice['status']) || 'draft'),
    paidDate: editing?.paidDate ?? null, payMethod: editing?.payMethod ?? null, payRef: editing?.payRef ?? null,
    paymentLink: field(form, 'paymentLink').value.trim() || null,
    lineItems: editLines.length ? editLines : null, jobId: editing?.jobId ?? null,
    notes: field(form, 'notes').value || null, currency:currencyOr((field(form,'currency') as HTMLSelectElement).value), country:field(form,'country').value||null, timezone:field(form,'timezone').value||'America/New_York', language:field(form,'language').value||'en', phoneCode:field(form,'phoneCode').value||null, addressCountry:field(form,'addressCountry').value||null, asyncNote:field(form,'asyncNote').value.trim()||null, taxNote:field(form,'taxNote').value||null, paymentNote:field(form,'paymentNote').value||null,
    createdAt: editing?.createdAt ?? Date.now(), updatedAt: Date.now(),
  };
  $('inv-live').innerHTML = letterHtml(draft, today());
}
function fillClientPicker() {
  const pick = $('inv-client-pick') as HTMLSelectElement;
  const clients = data?.clients ?? [];
  pick.innerHTML = '<option value="">Type a client instead</option>' + clients.map((c, i) =>
    `<option value="${i}">${esc(c.name)} (${c.source}${c.projectTitle ? `: ${esc(c.projectTitle)}` : ''})</option>`).join('');
}

const invFormEl = formOf('inv-form');
const invWrap = (sel: string) => invFormEl.querySelector<HTMLElement>(sel)?.closest<HTMLElement>('.field');
const invStepper = attachModalStepper({
  dialog: $('inv-edit') as HTMLDialogElement,
  form: invFormEl,
  errEl: $('inv-err'),
  steps: [
    { label: 'Client & scope', elements: [document.getElementById('inv-edit-note'), document.getElementById('inv-jump-preview')?.closest<HTMLElement>('.row-btns'), document.getElementById('inv-client-pick')?.closest<HTMLElement>('.field'), invWrap('[name="client"]'), invWrap('[name="projectTitle"]'), invWrap('[name="description"]')] },
    { label: 'Line items', elements: [invFormEl.querySelector<HTMLElement>('.line-items')] },
    { label: 'Payment & notes', elements: [invWrap('[name="paymentLink"]'), invWrap('[name="notes"]'), invWrap('[name="taxNote"]'), invWrap('[name="paymentNote"]'), invFormEl.querySelector<HTMLElement>('.intl-fold')] },
    { label: 'Dates & preview', elements: [invFormEl.querySelector<HTMLElement>('.form-grid'), invFormEl.querySelector<HTMLElement>('.live-letter')] },
  ],
  validateStep(step) {
    if (step === 0) {
      const clientEl = field(invFormEl, 'client');
      if (!clientEl.value.trim()) return { ok: false, msg: 'Client is required.', focusEl: clientEl };
      clientEl.removeAttribute('aria-invalid');
      const descEl = field(invFormEl, 'description');
      if (!descEl.value.trim()) return { ok: false, msg: 'Description is required.', focusEl: descEl };
      descEl.removeAttribute('aria-invalid');
    }
    if (step === 1) {
      readLinesFromDom();
      if (lineTotalCents(editLines) <= 0) return { ok: false, msg: 'Add a line item above $0.', focusEl: invFormEl.querySelector<HTMLElement>('[data-line-rate]') };
    }
    if (step === 3) {
      if (!field(invFormEl, 'issuedDate').value) return { ok: false, msg: 'Issued date is required.', focusEl: field(invFormEl, 'issuedDate') };
      if (!field(invFormEl, 'dueDate').value) return { ok: false, msg: 'Due date is required.', focusEl: field(invFormEl, 'dueDate') };
    }
    return { ok: true };
  },
});

function openEdit(inv: Invoice | null, ready?: ReadyProject, prefillDue?: string) {
  editing = inv;
  const form = formOf('inv-form');
  form.reset();
  invStepper.reset();
  $('inv-err').textContent = '';
  $('inv-edit-title').textContent = inv ? `Edit ${inv.number}` : 'New invoice';
  $('inv-edit-note').textContent = inv
    ? `Number and status stay fixed.${inv.test ? ' Sample invoice, excluded from totals.' : ''}${inv.status === 'void' ? ' Void stays void.' : ''}`
    : 'Numbers are assigned in order when you save, like INV-2026-0001.';
  $('inv-save').textContent = inv ? 'Save changes' : 'Save invoice';
  $('inv-status-field').hidden = inv !== null;
  const t = today();
  const af = inv ? null : autofillInvoice({ ready: ready ?? null, today: t });
  field(form, 'client').value = inv?.client ?? af?.values.client ?? '';
  field(form, 'projectTitle').value = inv?.projectTitle ?? af?.values.projectTitle ?? '';
  field(form, 'description').value = inv?.description ?? af?.values.description ?? '';
  field(form, 'amount').value = inv ? centsToInput(inv.amountCents,currencyOr(inv.currency)) : af?.values.amountCents != null ? centsToInput(af.values.amountCents, af.values.currency) : '';
  field(form, 'status').value = 'draft';
  field(form, 'issuedDate').value = inv?.issuedDate ?? af?.values.issuedDate ?? t;
  field(form, 'dueDate').value = inv?.dueDate ?? prefillDue ?? af?.values.dueDate ?? addDays(t, 14);
  field(form, 'notes').value = inv?.notes ?? '';
  field(form, 'paymentLink').value = inv?.paymentLink ?? ''; for(const k of ['country','timezone','currency','language','phoneCode','addressCountry','asyncNote','taxNote','paymentNote']) { const el=form.elements.namedItem(k) as HTMLInputElement|null; if(el) el.value=String((inv as any)?.[k]??(af?.values as any)?.[k]??(k==='currency'?'USD':k==='timezone'?'America/New_York':k==='language'?'en':'')); }
  setInvAutofill(inv ? `Auto-filled from ${inv.number}. Review, then Save changes.` : af?.summary ?? null);
  if (!inv) createClientId = crypto.randomUUID().replace(/-/g, '');
  form.dataset.projectKey = inv?.projectKey ?? af?.values.projectKey ?? '';
  fillClientPicker();
  editLines = inv ? invoiceLines(inv).map((l) => ({ ...l }))
    : af ? af.values.lineItems.map((l) => ({ ...l }))
    : [{ description: ready?.projectTitle ?? '', qty: 1, rateCents: ready?.amountCents ?? 0 }];
  renderLines();
  openDialog('inv-edit');
  field(form, inv || ready?.client ? 'description' : 'client').focus();
}

async function submitEdit(e: Event) {
  e.preventDefault();
  const form = formOf('inv-form');
  const err = $('inv-err');
  const amountMinor=parseCurrencyToMinor(field(form,'amount').value,currencyOr((field(form,'currency') as HTMLSelectElement).value)); if(amountMinor===null){err.textContent='Amount must match the selected currency decimals.';field(form,'amount').focus();return;}
  readLinesFromDom();
  const body = {
    client: field(form, 'client').value,
    projectKey: form.dataset.projectKey || null,
    projectTitle: field(form, 'projectTitle').value || null,
    description: field(form, 'description').value,
    amountCents: lineTotalCents(editLines),
    lineItems: editLines,
    issuedDate: field(form, 'issuedDate').value,
    dueDate: field(form, 'dueDate').value,
    notes: field(form, 'notes').value || null,
    paymentLink: field(form, 'paymentLink').value.trim() || null, currency:(field(form,'currency') as HTMLSelectElement).value, country:field(form,'country').value||null, timezone:field(form,'timezone').value||undefined, language:field(form,'language').value||undefined, phoneCode:field(form,'phoneCode').value||null, addressCountry:field(form,'addressCountry').value||null, asyncNote:field(form,'asyncNote').value.trim()||null, taxNote:field(form,'taxNote').value||null, paymentNote:field(form,'paymentNote').value||null,
  };
  // Validate with the shared model first, so the message matches the API's exactly.
  const parsed = editing
    ? parseInvoiceEditInput(body, Date.now())
    : parseInvoiceInput({ ...body, status: field(form, 'status').value, clientId: createClientId }, Date.now());
  if (!parsed.ok) {
    err.textContent = parsed.error;
    const targetName = /client/i.test(parsed.error) ? 'client' : /description/i.test(parsed.error) ? 'description' : /due/i.test(parsed.error) ? 'dueDate' : /issued/i.test(parsed.error) ? 'issuedDate' : /payment link/i.test(parsed.error) ? 'paymentLink' : 'amount';
    const targetEl = form.elements.namedItem(targetName) as HTMLElement | null;
    targetEl?.setAttribute('aria-invalid', 'true');
    invStepper.jumpToField(targetEl);
    return;
  }
  const save = $('inv-save') as HTMLButtonElement;
  err.textContent = '';
  const ok = await runSubmitMorph(save, async () => {
    const saved = editing
      ? await write(`/api/invoicing/${editing.id}`, 'PUT', parsed.value, `${editing.number} saved.`)
      : await write('/api/invoicing', 'POST', parsed.value, 'Invoice saved.');
    if (!saved) err.textContent = 'That did not save. Check the fields and try again.';
    return saved;
  }, announce, editing ? 'Changes saved.' : 'Invoice saved.');
  if (ok) ($('inv-edit') as HTMLDialogElement).close();
}

function openPaid(inv: Invoice) {
  acting = inv;
  const form = formOf('paid-form');
  form.reset();
  $('paid-err').textContent = '';
  $('inv-paid-title').textContent = `Mark ${inv.number} paid`;
  $('paid-note').textContent = `${formatMoney(inv.amountCents,currencyOr(inv.currency))} from ${inv.client}—marking paid is final. Real paid invoices cannot be edited or voided.`;
  field(form, 'paidDate').value = today();
  openDialog('inv-paid');
  field(form, 'paidDate').focus();
}

async function submitPaid(e: Event) {
  e.preventDefault();
  if (!acting) return;
  const form = formOf('paid-form');
  const parsed = parseStatusInput({
    status: 'paid',
    paidDate: field(form, 'paidDate').value,
    payMethod: field(form, 'payMethod').value,
    payRef: field(form, 'payRef').value || null,
  }, Date.now());
  if (!parsed.ok) { $('paid-err').textContent = parsed.error; return; }
  const save = $('paid-save') as HTMLButtonElement;
  const ok = await runSubmitMorph(save, () => write(`/api/invoicing/${acting!.id}/status`, 'POST', parsed.value, `${acting!.number} marked paid.`), announce, 'Marked paid.');
  if (ok) ($('inv-paid') as HTMLDialogElement).close();
}

function openVoid(inv: Invoice) {
  acting = inv;
  $('void-err').textContent = '';
  $('inv-void-title').textContent = `Void ${inv.number}?`;
  const cur = currencyOr(inv.currency);
  $('inv-void-body').textContent =
    inv.jobId && inv.jobKind
      ? `Voids ${formatMoney(inv.amountCents, cur)} for ${inv.client} permanently while keeping the number on record and hiding this job half from Ready unless re-issued.`
      : `Voids ${formatMoney(inv.amountCents, cur)} for ${inv.client} permanently while keeping the number on record.`;
  openDialog('inv-void');
  $('void-cancel').focus();
}

function openDelete(inv: Invoice) {
  acting = inv;
  $('delete-err').textContent = '';
  $('inv-delete-title').textContent = `Delete ${inv.number}?`;
  const cur = currencyOr(inv.currency);
  const typed = deleteNeedsTypedNumber(inv);
  $('inv-delete-body').innerHTML =
    `<strong>${esc(inv.number)}</strong> · ${esc(inv.client)} · ${formatMoney(inv.amountCents, cur)} ${cur} · ${STATUS_LABEL[displayStatus(inv, today())]}${inv.test ? ' · <span class="badge test">Sample</span>' : ''}${inv.jobId ? ` · Job #${inv.jobId}${inv.jobKind ? ` ${inv.jobKind}` : ''}` : ''}<br>` +
    `It leaves lists, calendar, CSV and totals. The audit record and number stay retained and are never reused.` +
    (inv.jobId ? ' This job half stays suppressed from Ready unless you re-issue it.' : '');
  const fieldWrap = $('delete-confirm-field');
  fieldWrap.hidden = !typed;
  const input = $('delete-confirm') as HTMLInputElement;
  input.value = '';
  input.placeholder = inv.number;
  const go = $('delete-go') as HTMLButtonElement;
  go.disabled = typed;
  go.textContent = `Delete ${inv.number}`;
  openDialog('inv-delete');
  $('delete-cancel').focus();
}

// ---------- print one invoice ----------

export function letterHtml(inv: Invoice, todayStr: string): string {
  const s = displayStatus(inv, todayStr);
  const stamp = STATUS_LABEL[s].toUpperCase();
  const due = inv.status === 'paid' ? '0.00' : null;
  return `
  <div class="letter">${inv.test ? '<p class="letter-sample">SAMPLE — SIMULATION ONLY — DO NOT PAY</p>' : ''}
    <div class="letter-head">
      <div class="letter-brand"><svg class="letter-mark" viewBox="0 0 48 24" aria-hidden="true"><path d="M2 18 L12 6 L18 14 L26 4 L34 16 L46 8" fill="none" stroke="#d85a38" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <p class="letter-name">Serrano Signal</p><p class="letter-from">Marco Serrano<br>Orlando, FL<br>hello@serranosignal.com</p></div>
      <div class="letter-meta"><p class="letter-word">INVOICE</p><p class="letter-num">${esc(inv.number)}</p><span class="letter-stamp stamp-${s}">${stamp}</span></div>
    </div>
    <div class="letter-grid">
      <div><h3>Billed to</h3><p class="letter-client">${esc(inv.client)}</p>${inv.projectTitle ? `<p>${esc(inv.projectTitle)}</p>` : ''}${inv.addressCountry||inv.country?`<p>${esc(inv.addressCountry??inv.country??'')}</p>`:''}${inv.phoneCode?`<p>Phone code ${esc(inv.phoneCode)}</p>`:''}</div>
      <div><h3>Dates</h3><p>Issued ${fmtDay(inv.issuedDate)}</p><p>Due ${fmtDay(inv.dueDate)}</p>${inv.status === 'paid' ? `<p>Paid ${fmtDay(inv.paidDate)}${inv.payMethod ? ` · ${PAY_METHOD_LABEL[inv.payMethod]}` : ''}${inv.payRef ? `<br>Ref ${esc(inv.payRef)}` : ''}</p>` : ''}</div>
    </div>
    <table class="letter-items"><thead><tr><th>Description</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
    <tbody>${invoiceLines(inv).map((l) => `<tr><td>${esc(l.description)}</td><td class="num">${l.qty}</td><td class="num">${formatMoney(l.rateCents,currencyOr(inv.currency))}</td><td class="num">${formatMoney(Math.round(l.qty * l.rateCents),currencyOr(inv.currency))}</td></tr>`).join('')}</tbody></table>
    <div class="letter-totals"><p><span>Subtotal (${currencyOr(inv.currency)})</span><span>${formatMoney(inv.amountCents,currencyOr(inv.currency))}</span></p>
    <p class="letter-due"><span>Amount due</span><span>${due ? formatMoney(0,currencyOr(inv.currency)) : formatMoney(inv.amountCents,currencyOr(inv.currency))}</span></p></div>
    ${inv.paymentLink && inv.status !== 'paid' ? `<div class="letter-pay"><h3>Pay online</h3><p><a href="${esc(inv.paymentLink)}">${esc(inv.paymentLink)}</a></p></div>` : ''}
    <div class="letter-terms"><h3>Payment terms</h3><p>50% upfront and 50% on delivery, unless otherwise agreed in writing. Please reference ${esc(inv.number)} with payment. Questions: hello@serranosignal.com.</p>${inv.asyncNote?`<p><strong>Async / delivery note:</strong> ${esc(inv.asyncNote)}</p>`:''}${inv.taxNote?`<p><strong>Tax note:</strong> ${esc(inv.taxNote)}</p>`:''}${inv.paymentNote?`<p><strong>Payment:</strong> ${esc(inv.paymentNote)}</p>`:''}</div>
    <p class="letter-thanks">Thank you for working with Serrano Signal.</p>
    <p class="letter-foot">Serrano Signal · Marco Serrano · Orlando, FL · hello@serranosignal.com</p>
  </div>`;
}
let letterInvoice: Invoice | null = null;
function openLetter(inv: Invoice) {
  letterInvoice = inv;
  $('letter-sheet').innerHTML = letterHtml(inv, today());
  openDialog('inv-letter');
}
function printInvoice(inv: Invoice) {
  $('print-sheet').innerHTML = letterHtml(inv, today());
  document.body.classList.add('printing-invoice');
  const done = () => { document.body.classList.remove('printing-invoice'); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  print();
}

// ---------- wiring ----------

function setInvAutofill(summary: string | null) {
  let el = document.getElementById('inv-autofill');
  if (!el) {
    const note = document.getElementById('inv-edit-note');
    if (!note) return;
    el = document.createElement('p');
    el.id = 'inv-autofill';
    el.className = 'autofill-banner';
    note.after(el);
  }
  if (!summary) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `<span class="autofill-mark">Auto-filled</span><span>${esc(summary)}</span>`;
}

$('panel').addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-open-new-invoice]')) { openEdit(null); return; }
  if (t.closest('[data-clear-inv-filters]')) { query = ''; statusFilter = ''; invPage = 1; render(); return; }
  const pageBtn = t.closest<HTMLButtonElement>('[data-inv-page]');
  if (pageBtn && !pageBtn.disabled) { const v = pageBtn.dataset.invPage!; invPage = v === 'prev' ? invPage - 1 : v === 'next' ? invPage + 1 : Number(v); render(); document.querySelector<HTMLButtonElement>(`[data-inv-page="${v}"]`)?.focus({ preventScroll: true }); return; }
  const invViewBtn = t.closest<HTMLElement>('[data-inv-view]');
  if (invViewBtn) { invView = invViewBtn.dataset.invView as 'list' | 'calendar'; render(); return; }
  const calMode = t.closest<HTMLElement>('[data-cal-mode]');
  if (calMode) {
    const md = calMode.dataset.calMode!.split(':')[1] as CalendarMode;
    invCal ??= defaultCalendarState(todayInTz(data?.now ?? Date.now(), marcoTz()));
    invCal.mode = md; render(); return;
  }
  const calNav = t.closest<HTMLElement>('[data-cal-nav]');
  if (calNav) {
    const dir = calNav.dataset.calNav!.split(':')[1] as 'prev' | 'today' | 'next';
    const calToday = todayInTz(data?.now ?? Date.now(), marcoTz());
    invCal = applyCalendarNav(invCal ?? defaultCalendarState(calToday), dir, calToday);
    render(); return;
  }
  const calDay = t.closest<HTMLElement>('[data-cal-day]');
  if (calDay) {
    const day = calDay.dataset.calDay!.split(':')[1];
    const calToday = todayInTz(data?.now ?? Date.now(), marcoTz());
    invCal = applyCalendarDay(invCal ?? defaultCalendarState(calToday), day, calToday);
    render(); return;
  }
  const calPreset = t.closest<HTMLElement>('[data-cal-preset]');
  if (calPreset) {
    const presetId = calPreset.dataset.calPreset!.split(':')[1] as CalendarPresetId;
    const calToday = todayInTz(data?.now ?? Date.now(), marcoTz());
    const rail = document.querySelector<HTMLElement>('.cal-presets');
    const sx = rail?.scrollLeft ?? 0, sy = rail?.scrollTop ?? 0;
    invCal = applyCalendarPreset(invCal ?? defaultCalendarState(calToday), presetId, calToday);
    render();
    const nextRail = document.querySelector<HTMLElement>('.cal-presets');
    if (nextRail) { nextRail.scrollLeft = sx; nextRail.scrollTop = sy; }
    document.querySelector<HTMLButtonElement>(`[data-cal-preset="invoices:${presetId}"]`)?.focus({ preventScroll: true });
    return;
  }
  const calAdd = t.closest<HTMLElement>('[data-cal-add]');
  if (calAdd) {
    const day = calAdd.dataset.calAdd!.split(':')[1];
    openEdit(null, undefined, day);
    return;
  }
  const calKind = t.closest<HTMLElement>('[data-cal-kind]');
  if (calKind) {
    const kd = calKind.dataset.calKind!.split(':')[1] as CalendarEventKind | '';
    invCal ??= defaultCalendarState(todayInTz(data?.now ?? Date.now(), marcoTz()));
    invCal.kindFilter = kd; render(); return;
  }
  const calInv = t.closest<HTMLElement>('[data-cal-inv]');
  if (calInv) {
    const id = Number(calInv.dataset.calInv);
    invView = 'list'; query = ''; statusFilter = ''; sort = 'newest'; invPage = Math.floor([...(data?.invoices ?? [])].sort((a,b)=>b.createdAt-a.createdAt||b.id-a.id).findIndex((x)=>x.id===id) / 10) + 1; render();
    const el = document.getElementById(`inv-${id}`);
    if (el) { el.classList.add('is-target'); el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true }); }
    return;
  }
  const chip = t.closest<HTMLElement>('[data-filter]');
  if (chip) { statusFilter = chip.dataset.filter as DisplayStatus | ''; invPage = 1; render(); return; }
  const readyJob = t.closest<HTMLElement>('[data-ready-job]');
  if (readyJob) {
    const [jobId, kind] = readyJob.dataset.readyJob!.split(':');
    void write(`/api/dashboard/job/${jobId}/invoice`, 'POST', { kind }, `${kind === 'deposit' ? 'Deposit' : 'Final'} invoice created as a draft. Add a payment link, then log it as sent.`);
    return;
  }
  const reissueJob = t.closest<HTMLElement>('[data-reissue-job]');
  if (reissueJob) {
    const [jobId, kind] = reissueJob.dataset.reissueJob!.split(':');
    void write(`/api/dashboard/job/${jobId}/invoice`, 'POST', { kind, reissue: true }, `Re-issued ${kind} invoice created as a draft. Add a payment link, then log it as sent.`);
    return;
  }
  const readyBtn = t.closest<HTMLElement>('[data-ready]');
  if (readyBtn) {
    const ready = data?.ready.find((r) => r.projectKey === readyBtn.dataset.ready);
    if (ready) openEdit(null, ready);
    return;
  }
  const actBtn = t.closest<HTMLElement>('[data-act]');
  if (!actBtn) return;
  const inv = byId(Number(actBtn.dataset.id));
  if (!inv) return;
  const act = actBtn.dataset.act;
  actBtn.closest<HTMLDetailsElement>('.act-menu')?.removeAttribute('open');
  if (act === 'edit') openEdit(inv);
  else if (act === 'paid') openPaid(inv);
  else if (act === 'void') openVoid(inv);
  else if (act === 'delete') openDelete(inv);
  else if (act === 'print') printInvoice(inv);
  else if (act === 'letter') openLetter(inv);
  else if (act === 'job') openJobForInvoice(inv);
  else if (act === 'send') {
    const parsed = parseStatusInput({ status: 'sent' }, Date.now());
    if (parsed.ok) void write(`/api/invoicing/${inv.id}/status`, 'POST', parsed.value, `${inv.number} logged as sent.`);
  }
});
$('panel').addEventListener('input', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'inv-search') { query = (t as HTMLInputElement).value; invPage = 1; render(); }
});
$('panel').addEventListener('change', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'inv-sort') { sort = (t as HTMLSelectElement).value as Sort; invPage = 1; render(); }
});

$('new-invoice').addEventListener('click', () => openEdit(null));
$('inv-jump-preview')?.addEventListener('click', () => {
  if (window.innerWidth < 720) {
    invStepper.goTo(3);
    return;
  }
  const el = document.getElementById('inv-live-h');
  el?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
document.addEventListener('keydown', (e) => {
  if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey) && !e.altKey) {
    e.preventDefault();
    location.href = '/dashboard#search';
    return;
  }
  const tag = (e.target as HTMLElement).tagName;
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && !document.querySelector('dialog[open]')) {
    const s = document.getElementById('inv-search') as HTMLInputElement | null;
    if (s) { e.preventDefault(); s.focus(); }
  }
});
$('print-list').addEventListener('click', () => { ($('menu') as HTMLDetailsElement).open = false; print(); });
$('letter-print').addEventListener('click', () => { if (letterInvoice) printInvoice(letterInvoice); });
$('refresh').addEventListener('click', () => { ($('menu') as HTMLDetailsElement).open = false; void load(false, true); });
const invExportMenu = document.getElementById('inv-export-menu') as HTMLDetailsElement | null;
if (invExportMenu) {
  invExportMenu.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-inv-export]');
    if (!btn) return;
    ($('menu') as HTMLDetailsElement).open = false;
    invExportMenu.open = false;
    void runInvoicingExport(btn.dataset.invExport as CsvEntity | 'all');
  });
}
async function runInvoicingExport(kind: CsvEntity | 'all') {
  const opts = { now: Date.now(), includeTest: false };
  if (kind === 'invoices') {
    if (!data) { toast('No invoices loaded yet to export.'); return; }
    const mod = await import('../csv-export');
    const file = mod.buildInvoicesCsv(data.invoices, opts);
    mod.downloadCsv(file);
    toast(`Exported ${file.filename} (${file.rowCount} rows).`);
    return;
  }
  try {
    const [mod, dash] = await Promise.all([import('../csv-export'), api<DashboardResponse>('/api/dashboard')]);
    const snap = dash.snapshot;
    if (!snap) { toast('No dashboard snapshot available yet to export.'); return; }
    const input = {
      prospects: snap.prospects,
      jobs: dash.jobs ?? [],
      communications: snap.communications,
      sends: dash.ops?.sends ?? [],
      invoices: data?.invoices ?? dash.invoices ?? [],
      proposals: dash.proposals ?? [],
      agreements: dash.agreements ?? [],
      taps: dash.taps ?? [],
      legacyScorecards: snap.scorecards,
    };
    if (kind === 'all') {
      const files = mod.buildAllCsvs(input, opts).map((f) =>
        f.entity === 'messages'
          ? mod.buildMessagesCsv(input.communications, input.sends, { ...opts, prospects: input.prospects, jobs: input.jobs, includeSampleSends: true })
          : f,
      );
      mod.downloadAllCsvs(files);
      const total = files.reduce((n, f) => n + f.rowCount, 0);
      toast(`Exported ${files.length} CSV files (${total} rows).`);
      return;
    }
    const file = kind === 'prospects' ? mod.buildProspectsCsv(input.prospects, opts)
      : kind === 'jobs' ? mod.buildJobsCsv(input.jobs, { ...opts, prospects: input.prospects })
      : kind === 'messages' ? mod.buildMessagesCsv(input.communications, input.sends, { ...opts, prospects: input.prospects, jobs: input.jobs, includeSampleSends: true })
      : mod.buildScorecardsCsv(input, opts);
    mod.downloadCsv(file);
    toast(`Exported ${file.filename} (${file.rowCount} rows).`);
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Could not export dashboard CSV.');
  }
}
formOf('inv-form').addEventListener('submit', (e) => void submitEdit(e));
formOf('inv-form').addEventListener('change', (e)=>{ if((e.target as HTMLElement).getAttribute('name')==='currency'){readLinesFromDom();renderLines();} });
formOf('inv-form').addEventListener('input', () => {
  readLinesFromDom();
  // Update totals in place; re-rendering rows here would drop focus mid-type.
  document.querySelectorAll<HTMLElement>('#inv-lines .line-row').forEach((r, i) => {
    const el = r.querySelector('.line-total');
    if (el && editLines[i]) el.textContent = formatMoney(Math.round(editLines[i].qty * editLines[i].rateCents),currencyOr((field(formOf('inv-form'),'currency') as HTMLSelectElement).value));
  });
  const total = lineTotalCents(editLines);
  $('inv-lines-total').textContent = `Total ${formatMoney(total,currencyOr((field(formOf('inv-form'),'currency') as HTMLSelectElement).value))} across ${editLines.length} ${editLines.length === 1 ? 'line' : 'lines'}.`;
  field(formOf('inv-form'), 'amount').value = centsToInput(total,currencyOr((field(formOf('inv-form'),'currency') as HTMLSelectElement).value));
  renderLiveLetter();
});
$('inv-line-add').addEventListener('click', () => { readLinesFromDom(); editLines.push({ description: '', qty: 1, rateCents: 0 }); renderLines(); });
$('inv-lines').addEventListener('click', (e) => {
  const del = (e.target as HTMLElement).closest<HTMLElement>('[data-line-del]');
  if (!del) return;
  readLinesFromDom();
  editLines.splice(Number(del.dataset.lineDel), 1);
  renderLines();
});
($('inv-client-pick') as HTMLSelectElement).addEventListener('change', (e) => {
  const v = (e.target as HTMLSelectElement).value;
  if (v === '') { setInvAutofill(null); return; }
  const c = (data?.clients ?? [])[Number(v)];
  if (!c) return;
  const form = formOf('inv-form');
  const af = autofillInvoice({ clientOption: c, today: field(form, 'issuedDate').value || today() });
  field(form, 'client').value = af.values.client;
  if (af.values.projectTitle) field(form, 'projectTitle').value = af.values.projectTitle;
  if (af.values.description && !editing) field(form, 'description').value = af.values.description;
  for (const k of ['country', 'timezone', 'currency', 'language', 'phoneCode', 'addressCountry', 'asyncNote'] as const) {
    const el = form.elements.namedItem(k) as HTMLInputElement | null;
    if (el && af.values[k]) el.value = String(af.values[k]);
  }
  if (!editing && af.values.amountCents != null) {
    editLines = af.values.lineItems.map((l) => ({ ...l }));
    renderLines();
  }
  form.dataset.projectKey = af.values.projectKey;
  setInvAutofill(af.summary);
  renderLiveLetter();
});

// ---------- 3.3: create or link a job from an invoice ----------
let jobInvoice: Invoice | null = null;
function openJobForInvoice(inv: Invoice) {
  jobInvoice = inv;
  const form = formOf('inv-job-form');
  form.reset();
  $('inv-job-err').textContent = '';
  $('inv-job-note').textContent = `Link ${inv.number} (${formatMoney(inv.amountCents, currencyOr(inv.currency))} for ${inv.client}) to an existing job or create one below—nothing is sent.`;
  const pick = $('inv-job-pick') as HTMLSelectElement;
  pick.innerHTML = '<option value="">No, create a new job below</option>' + (data?.jobs ?? []).map((j) =>
    `<option value="${j.id}">#${j.id} ${esc(j.client)} · ${esc(j.sprint)} · ${esc(j.status)}</option>`).join('');
  field(form, 'price').value = centsToInput(inv.amountCents * 2, currencyOr(inv.currency));
  field(form, 'startDate').value = today();
  $('inv-job-go').textContent = 'Create and link job';
  openDialog('inv-job');
  pick.focus();
}
($('inv-job-pick') as HTMLSelectElement).addEventListener('change', (e) => {
  $('inv-job-go').textContent = (e.target as HTMLSelectElement).value ? 'Link job' : 'Create and link job';
});
formOf('inv-job-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!jobInvoice) return;
  const form = formOf('inv-job-form');
  const err = $('inv-job-err');
  const pick = ($('inv-job-pick') as HTMLSelectElement).value;
  const go = $('inv-job-go') as HTMLButtonElement;
  go.disabled = true;
  let ok = false;
  if (pick) {
    ok = await write(`/api/invoicing/${jobInvoice.id}/link-job`, 'POST', { jobId: Number(pick) }, `${jobInvoice.number} linked to job #${pick}.`);
  } else {
    const cur = currencyOr(jobInvoice.currency);
    const priceMinor = parseCurrencyToMinor(field(form, 'price').value, cur);
    if (priceMinor === null || priceMinor < 1) { err.textContent = 'Enter a valid job total in ' + cur + '.'; go.disabled = false; return; }
    ok = await write(`/api/invoicing/${jobInvoice.id}/job`, 'POST', {
      client: jobInvoice.client, sprint: field(form, 'sprint').value,
      priceCents: priceMinor, startDate: field(form, 'startDate').value || today(),
      currency: cur, country: jobInvoice.country ?? null, timezone: jobInvoice.timezone ?? 'America/New_York',
      language: jobInvoice.language ?? 'en', phoneCode: jobInvoice.phoneCode ?? null, addressCountry: jobInvoice.addressCountry ?? null,
    }, `Job created for ${jobInvoice.client} and linked to ${jobInvoice.number}.`);
  }
  go.disabled = false;
  if (ok) ($('inv-job') as HTMLDialogElement).close();
});
formOf('paid-form').addEventListener('submit', (e) => void submitPaid(e));
$('void-go').addEventListener('click', () => {
  if (!acting) return;
  const go = $('void-go') as HTMLButtonElement;
  go.disabled = true;
  void write(`/api/invoicing/${acting.id}/status`, 'POST', { status: 'void' }, `${acting.number} voided.`)
    .then((ok) => { go.disabled = false; if (ok) ($('inv-void') as HTMLDialogElement).close(); });
});

// Auto-sync: leader tab 5-minute quiet poll, edit/dialog-safe deferral, cross-tab broadcast.
// Failures back off 5m/10m/15m with jitter; quota opens the circuit until
// the midnight-UTC reset (manual Refresh still tries once).
const invEditing = () => { const a = document.activeElement; return (!!a && ['INPUT','TEXTAREA','SELECT'].includes(a.tagName)) || !!document.querySelector('dialog[open]'); };
let invPollInFlight = false;
function schedulePoll(override?: number) {
  clearTimeout(pollTimer);
  const delay = override ?? (quotaOpen() && quotaUntil
    ? Math.max(1_000, quotaUntil - Date.now() + Math.round(Math.random() * 5_000))
    : nextDelay(pollFailures, Math.random()));
  nextPollAt = Date.now() + delay;
  pollTimer = window.setTimeout(() => void pollInvoices(true), delay);
}
async function pollInvoices(force = false) {
  if (!force && Date.now() < nextPollAt) return; // focus/online must not bypass backoff
  if (invPollInFlight || document.hidden || !navigator.onLine || !data) { schedulePoll(); return; }
  if (quotaOpen()) { loadError = QUOTA_MESSAGE; render(); schedulePoll(); return; }
  if (!pollLeader.isLeader()) { schedulePoll(15_000); return; } // follower tab: no network
  invPollInFlight = true;
  try { if (invEditing()) { pendingUpdate = true; render(); schedulePoll(); return; } await load(true); }
  finally { invPollInFlight = false; }
}
setInterval(() => { if (pendingUpdate && !invEditing() && !quotaOpen()) void load(true); else if (data && !loadError) $('fresh').textContent = `Updated ${fmtTime(data.now)} · ${freshLabel({lastCheckedAt:lastChecked,now:Date.now(),online:navigator.onLine,pendingUpdate,pausedUntil:quotaUntil})}`; }, 5_000);
addEventListener('focus', () => { if (data && !quotaOpen()) void pollInvoices(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && data && !quotaOpen()) void pollInvoices(); });
addEventListener('online', () => { if (!quotaOpen()) void pollInvoices(); });
try {
  new BroadcastChannel('virtual-office').onmessage = (e: MessageEvent) => {
    const next = (e.data as { invoicingData?: InvoicingResponse } | null)?.invoicingData;
    if (next && data && next.now === data.now) return; // own broadcast echo
    if (next && !invEditing()) {
      data = next; loadError = ''; pollFailures = 0; lastChecked = Date.now(); pendingUpdate = false;
      writeStaleCache(staleStore(), INVOICING_STALE_KEY, next, lastChecked);
      render();
      return;
    }
    if (!quotaOpen()) void pollInvoices();
  };
} catch { /* older browser */ }
$('delete-confirm').addEventListener('input', () => {
  const input = $('delete-confirm') as HTMLInputElement;
  ($('delete-go') as HTMLButtonElement).disabled = !acting || input.value.trim() !== acting.number;
});
$('delete-go').addEventListener('click', () => {
  if (!acting) return;
  const go = $('delete-go') as HTMLButtonElement;
  go.disabled = true;
  void write(`/api/invoicing/${acting.id}/delete`, 'POST', { confirmNumber: acting.number }, `${acting.number} deleted. Audit record retained.`)
    .then((ok) => { go.disabled = false; if (ok) ($('inv-delete') as HTMLDialogElement).close(); });
});
{
  const cached = readStaleCache<InvoicingResponse>(staleStore(), INVOICING_STALE_KEY, Date.now());
  if (cached) {
    data = cached.data;
    lastChecked = cached.savedAt;
    loadError = quotaOpen() ? QUOTA_MESSAGE : 'Showing last saved data while the live feed checks in.';
  }
}
render();
void (pollLeader.isLeader() || !data ? load() : Promise.resolve());
