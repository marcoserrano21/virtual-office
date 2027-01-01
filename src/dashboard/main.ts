// Dashboard page (/dashboard). Lightweight: no three.js, one fetch of /api/dashboard, a
// refresh every 5 minutes while the tab is visible. Rendering is in view.ts.
// 2.0: the detail drawer (#<kind>:<id> deep links), the Ctrl/Cmd K palette, the editable
// revenue goal. Every dialog is a native <dialog> opened with
// showModal(), so focus stays inside, the page behind is inert and Esc closes it; focus goes
// back to whatever opened it.
import './dashboard.css';
import '../styles/debox.css';
import '../styles/board.css';
import '../styles/compact.css';
import '../styles/notes.css';
import '../styles/surfaces.css';
import '../styles/modal-system.css';
import { initTheme } from '../theme';
import { initMotion } from '../motion';
import { initRemote, marcoTz } from '../remote';
import { initSelectChevrons } from '../select-chevrons';
import { convertWallTime, currencyOr, dualTime, formatCurrencyMinor, overlapLabel } from '../intl';
import { ITEM_KEY, parseGoalInput, statusText, type DashboardResponse, type GoalChange, type ItemResponse } from '../dashboard-model';
import { LEGACY_TABS, TABS, composeDialogHtml, composeRecipientsHtml, dashboardSkeletonHtml, digestText, esc, exampleBanner, filesHtml, fmtDay, fmtTime, freshness, lastSyncAt, noData, notifications, rankPaletteCommands, tabBody, tabCounts, testBreakdownNote, testCount, type TabId, type ViewState, type WorkView } from './view';
import { renderTemplate, replyDueFor } from '../ops';
import { ACTIVITY_STATUS_LABELS, ACTIVITY_TYPE_LABELS, parseActivityInput, type ActivityEntry } from '../activity-log';
import { COPY } from './copy';
import { dedupeSyncedText, infoHtml, itemInfo, messageThreadHtml, noBodyHtml, prospectHistoryHtml, prospectNoteHtml, renderBody, renderNoteText, type HistoryRow } from './detail';
import { buildMessageRecords } from '../messages-model';
import { NOTE_TEXT_MAX } from '../item-note';
import { PROSPECT_NOTE_SECTIONS, extractSendScript, prospectNoteFormatWarnings, serializeProspectNote } from '../prospect-note';
import { applyTaps, FOLLOWUP_DEFAULT, parseFollowupInput, UNDO_TOAST_MS, type Applied, type Tap, type TapKind } from '../dashboard-taps';
import { drawerLog, hoursHint, logSheet, tapList, tapsOffered, TAP_LABEL } from './taps-view';
import { applyCards, rowOf, type BoardKind } from '../board';
import { cardDrawer, checkFact, staleNote } from './board-view';
import { failText, initBoard, newClientId, type Saved } from './board-ui';
import { approvalFooter, jobWorkspaceHtml, jobsOf, nextLine, prospectJobSectionHtml } from './jobs-view';
import { openTasksForCompletion } from '../job';
import { normalizeName } from '../manual-prospect';
import { placeholderBlock, placeholderBlockFields } from '../placeholder-lint';
import {
  MARKETING_OPTION_LABEL,
  agreementForProposal, agreementSectionHtml, agreementsOf, marketingDeliverables,
} from './agreement-view';
import { etToday } from '../proposal';
import type { CsvEntity } from '../csv-export';
import { autofillJob, autofillMessage, autofillNotes, autofillProposal } from '../autofill';
import { todayInTz, type CalendarEventKind, type CalendarMode, type CalendarPresetId, type CalendarScope } from '../calendar-model';
import { applyCalendarDay, applyCalendarNav, applyCalendarPreset, defaultCalendarState } from '../calendar-ui';
import {
  applySpiralDay, applySpiralFilter, applySpiralNav, applySpiralSort, attachSpiralGestures,
  type SpiralFilter, type SpiralSort,
} from '../spiral-calendar';
import {
  DASHBOARD_STALE_KEY, QUOTA_MESSAGE, QUOTA_WRITE_MESSAGE, clearQuotaCircuit, conflictAction,
  freshLabel, isQuotaBody, nextDelay, openQuotaCircuit, quotaRetryFromBody, readQuotaCircuit,
  readStaleCache, writeStaleCache,
} from '../autosync';
import { syncHealth } from '../runner-health';
import { PollLeader } from '../poll-leader';
import { emptySignalState, signalUnreadCount, SIGNAL_BODY_MAX, type SignalMessageApi } from './signal-view';
import { applicationDetailHtml, emptyApplicationsState } from './applications-view';
import type { ApplicationRecord, ApplicationStatus } from '../applications';
import { attachModalStepper } from '../ui/modal-stepper';
import { runSubmitMorph } from '../ui/submit-morph';
import { createSkeletonGate } from '../ui/skeleton';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
// 2.3: the theme rule is shared with the office (src/theme.ts)
initTheme();
initMotion(); initRemote(); initSelectChevrons();

// ---------- state ----------
const isTab = (v: string): v is TabId => TABS.some((t) => t.id === v);
const st: ViewState = {
  tab: 'today', query: '', prospectStatus: '', commStatus: '', showTest: false, insightsIncludeTest: false, week: null, boardKind: 'prospect', stage: '', workView: 'board', colPage: {}, gridPage: 0, bulkSelected: [],
  msgProspect: '', msgChannel: '', msgDate: '', msgQuery: '', msgSort: 'az', msgPage: 1, msgView: 'list', signal: emptySignalState(), applications: emptyApplicationsState(), msgFiltersOpen: false, actFiltersOpen: false, workFiltersOpen: false, threadTools: {}, openThreads: [], actQuery: '', actType: '', actStatus: '', actChannel: '', actSort: 'newest', actPage: 1, tz: marcoTz(),
};
let data: DashboardResponse | null = null;
let loadError = '';
/** 3.0.2: when the page last checked the office (auto-sync every 5 minutes, on focus, on show). */
let lastChecked: number | null = null;
let pendingUpdate = false;
let pollFailed = false;
let pollFailures = 0;
let pollTimer = 0;
let pollInFlight = false;
let nextPollAt = 0;
const pollLeader = new PollLeader('dashboard');
pollLeader.startHeartbeat();
// 3.4.17: last-good copy persists in localStorage so a fresh tab during quota
// still shows existing data (stale-labeled) instead of an empty error screen.
const circuitStore = () => { try { return localStorage; } catch { return null; } };
const staleStore = () => { try { return localStorage; } catch { return null; } };
let quotaUntil: number | null = readQuotaCircuit(circuitStore(), Date.now());
let staleSavedAt: number | null = null;
function noteQuota(body: unknown) {
  quotaUntil = quotaRetryFromBody(body, Date.now());
  openQuotaCircuit(circuitStore(), quotaUntil);
  pollFailed = true;
  loadError = QUOTA_MESSAGE;
}
function notePollFailure(body?: unknown) {
  if (isQuotaBody(body)) { noteQuota(body); return; }
  pollFailures += 1;
  pollFailed = true;
}
function notePollSuccess() {
  pollFailures = 0;
  pollFailed = false;
  quotaUntil = null;
  clearQuotaCircuit(circuitStore());
}
function quotaOpen() {
  quotaUntil = readQuotaCircuit(circuitStore(), Date.now()) ?? quotaUntil;
  return quotaUntil !== null && quotaUntil > Date.now();
}
/** the item open in the drawer, if any */
let openKey: string | null = null;
/** Dec 24 stuck-modal fix: a deep link opens once, on first load only. */
let deepLinkPending = false;
let drawerRevision: number | string | undefined;
/** 2.1: the snapshot with Marco's taps merged in (recomputed on every render). */
let applied: Applied | null = null;
const eff = () => applied?.snapshot ?? data?.snapshot ?? null;

function parseHash(): { tab: TabId | null; item: string | null; legacy?: boolean; kind?: BoardKind; view?: WorkView; files?: boolean; alerts?: boolean; search?: boolean; job?: number; activity?: number; signal?: boolean; applications?: boolean } {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h === 'alerts') return { tab: 'today', item: null, alerts: true };
  if (h === 'search') return { tab: null, item: null, search: true };
  if (h === 'signal') return { tab: 'messages', item: null, signal: true };
  if (h === 'applications') return { tab: 'messages', item: null, applications: true };
  const am = /^activity:(\d+)$/.exec(h);
  if (am) return { tab: 'messages', item: null, activity: Number(am[1]) };
  const jm = /^job:(\d+)$/.exec(h);
  if (jm) return { tab: 'work', item: null, job: Number(jm[1]) };
  if (h === 'shelf') return { tab: null, item: null, files: true };
  const old = LEGACY_TABS[h];
  if (old) return { tab: old.tab, item: null, legacy: true, kind: old.kind, view: old.view };
  if (isTab(h)) return { tab: h, item: null };
  if (ITEM_KEY.test(h)) return { tab: null, item: h };
  return { tab: null, item: null };
}

function announce(msg: string) {
  const a = $('announce');
  a.textContent = '';
  requestAnimationFrame(() => { a.textContent = msg; });
}

// 3.4.22: accordion open/closed state survives the auto-sync re-render
// (and tab switches). render() replaces panel.innerHTML, which used to reset
// every <details> to its markup default: queue/score folds snapped shut and
// nested rows lost their place. Capture the live DOM state before replacing
// it, keyed by tab + fold class + stable context + summary title (counts and
// hints excluded, they change between syncs), then restore it after.
// Action menus are excluded: a menu should never reopen itself on a sync.
const FOLD_SELECTOR = [
  'details.queue-fold', 'details.score-fold', 'details.thread-fold',
  'details.drawer-fold', 'details.job-fold', 'details.legacy-sc',
  'details.guide-fold', 'details.zero-fold', 'details.agreement-terms',
  'details.ins-table-fold', 'details.cal-fold', 'details.inbox-snoozed',
  'details.runner-check', 'details.goal-log',
].join(',');
const foldState = new Map<string, boolean>();
let renderedTab: TabId | null = null;
function foldKeys(panel: HTMLElement, tab: TabId): [HTMLDetailsElement, string][] {
  const seen = new Map<string, number>();
  return [...panel.querySelectorAll<HTMLDetailsElement>(FOLD_SELECTOR)].map((el) => {
    const summary = el.querySelector(':scope > summary');
    const title = (summary?.querySelector('.fold-title, .msg-card-title')?.textContent
      ?? summary?.textContent ?? '')
      .replace(/\(\d+[^)]*\)/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    const context = el.dataset.threadFold
      ?? el.closest<HTMLElement>('[data-thread-fold]')?.dataset.threadFold
      ?? el.closest<HTMLElement>('[id^="activity-"]')?.id
      ?? '';
    const base = `${tab}|${el.className}|${context}|${title}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return [el, n ? `${base}#${n}` : base];
  });
}
function captureFoldState(panel: HTMLElement) {
  if (!renderedTab) return;
  for (const [el, key] of foldKeys(panel, renderedTab)) foldState.set(key, el.open);
}
const desktopFilterMq = matchMedia('(min-width: 720px)');
function syncDesktopFilterSheets(root: ParentNode = $('panel')) {
  const desk = desktopFilterMq.matches;
  for (const det of root.querySelectorAll<HTMLDetailsElement>('details.filter-sheet')) {
    if (desk) { det.open = true; continue; }
    const k = det.dataset.filterSheet;
    det.open = k === 'msg' ? !!st.msgFiltersOpen : k === 'act' ? !!st.actFiltersOpen : k === 'work' ? !!st.workFiltersOpen : false;
  }
}
desktopFilterMq.addEventListener('change', () => syncDesktopFilterSheets());

function restoreFoldState(panel: HTMLElement) {
  for (const [el, key] of foldKeys(panel, st.tab)) {
    const open = foldState.get(key);
    if (open !== undefined) el.open = open;
  }
  syncDesktopFilterSheets(panel);
  renderedTab = st.tab;
}

function renderTabs() {
  // 2.2: the tabs, the phone bar and the More sheet are static HTML (icons too); this sets selection and counts
  const counts = tabCounts(eff(), st.showTest, st);
  for (const a of document.querySelectorAll<HTMLElement>('[data-tab]')) {
    const id = a.dataset.tab as TabId, on = st.tab === id, n = counts[id]?.n;
    if (a.role) { a.ariaSelected = String(on); a.tabIndex = on ? 0 : -1; } else a.ariaCurrent = on ? 'page' : null;
    a.querySelector('.tab-n')!.innerHTML = n ? `<span class="sr-only">(</span>${n}<span class="sr-only">${id === 'today' ? ' need you' : ''})</span>` : '';
  }
  $('tabs').querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
}

let lastRenderedTab = '';
// Phase 1 audit: freshness stays visible. Trust beats a clean header.
function updateFresh(now = Date.now()) {
  const el = $('fresh');
  const syncAt = lastSyncAt(data);
  const health = syncHealth(now, syncAt, data?.ops?.runner?.lastRunAt);
  const records = health.label;
  const runner = health.runnerLabel;
  const stateTxt = freshLabel({lastCheckedAt:lastChecked,now,online:navigator.onLine,pendingUpdate,failed:!!loadError,pausedUntil:quotaUntil});
  // Microcopy: one line on screen (state + sync age); detail stays in title.
  const shortState = stateTxt.split(' · ')[0];
  const detail = loadError ? `${loadError} · ${stateTxt} · ${records} · ${runner}` : data ? `${stateTxt} · ${freshness(data)} · ${records} · ${runner}` : COPY.loading;
  el.textContent = loadError ? `${loadError} · ${shortState}` : data ? (health.state === 'fresh' ? `${shortState} · ${freshness(data).replace(/^Synced /, 'synced ').split(' · ')[0]}` : `${shortState} · ${health.label}`) : COPY.loading;
  el.title = detail;
  el.classList.toggle('err', !!loadError || health.state !== 'fresh');
  el.classList.remove('fresh-fading','fresh-gone');
  const syncBtn = document.querySelector<HTMLButtonElement>('[data-sync-today]');
  if (syncBtn) syncBtn.disabled = (!data && !loadError) || $('refresh').getAttribute('aria-busy') === 'true';
}
function renderWithFocus(selector: string) {
  render();
  if (!selector) return;
  const next = $('panel').querySelector<HTMLElement>(selector);
  next?.focus({ preventScroll: true });
}
function render(focusPanel = false) {
  const now = Date.now();
  // 2.2: Marco's board moves and edits first, then his taps (a Contacted tap still wins its row)
  const board = data?.snapshot ? applyCards(data.snapshot, data.cards ?? []) : null;
  applied = board ? applyTaps(board.snapshot, data!.taps ?? [], now, data!.followup ?? FOLLOWUP_DEFAULT, data!.tapsOlder ?? null) : null;
  st.board = board && applied ? { ...board, snapshot: applied.snapshot } : null;
  st.res = data;
  renderTabs();
  const s = eff();
  st.goal = data?.goal;
  st.due = applied?.due ?? [];
  st.followup = data?.followup ?? FOLLOWUP_DEFAULT;
  st.orphans = applied?.orphans ?? [];
  st.taps = data?.taps ?? [];
  st.now = now;
  st.tz = marcoTz();
  updateFresh(now);
  const panel = $('panel');
  captureFoldState(panel);
  panel.setAttribute('aria-labelledby', `tab-${st.tab}`);
  const tc = s ? testCount(s, data?.jobs) : 0;
  $('test-toggle').hidden = !tc;
  $<HTMLInputElement>('show-test').checked = st.showTest;
  $('test-n').textContent = String(tc);
  const testNote = document.getElementById('test-note');
  if (testNote) {
    testNote.hidden = !tc;
    testNote.textContent = s && tc ? testBreakdownNote(s, data?.jobs) : '';
  }
  const expNote = document.getElementById('export-note');
  if (expNote) {
    expNote.textContent = st.showTest
      ? 'Includes test/MOCK rows; omits payment links and secrets.'
      : 'Excludes test/MOCK rows, payment links and secrets.';
  }
  const delCount = data?.deleted?.length ?? 0;
  const delMenu = document.getElementById('deleted-menu');
  const delN = document.getElementById('deleted-n');
  if (delMenu) delMenu.hidden = !delCount;
  if (delN) delN.textContent = String(delCount);
  const filesBody = document.getElementById('files-body');
  if (filesBody) filesBody.innerHTML = filesHtml(s, st.showTest);
  if (!data && !loadError) {
    if (showDashSkeleton) {
      panel.innerHTML = dashboardSkeletonHtml(st.tab);
      const slowEl = panel.querySelector<HTMLElement>('.sk-slow');
      if (slowEl) slowEl.hidden = !dashSkeletonSlow;
    } else {
      panel.innerHTML = '';
    }
  }
  else if (!s) panel.innerHTML = loadError ? `<div class="card empty"><p class="empty-title">${esc(COPY.loadFailedTitle)}</p><p>${esc(COPY.loadFailedBody)}</p><button type="button" class="btn" id="retry">${esc(COPY.tryAgain)}</button></div>` : noData();
  else {
    // Preserve focus/caret on #msg-search / #activity-search / #signal-search across live typing re-renders.
    const msgSearch = (document.activeElement?.id === 'signal-search'
      ? document.getElementById('signal-search')
      : document.activeElement?.id === 'activity-search'
        ? document.getElementById('activity-search')
        : document.getElementById('msg-search') ?? document.getElementById('activity-search')) as HTMLInputElement | null;
    const msgHadFocus = msgSearch !== null && document.activeElement === msgSearch;
    const msgCaret = msgHadFocus ? msgSearch.selectionStart : null;
    // Avoid duplicate #compose ids when Messages tab mounts its own compose dialog.
    if (st.tab === 'messages') composeHost.innerHTML = '';
    panel.innerHTML = exampleBanner(s) + tabBody(s, st);
    for (const el of panel.querySelectorAll<HTMLElement>('[data-w]')) el.style.width = `${el.dataset.w}%`;
    if (msgHadFocus) {
      const nextSearch = document.getElementById(msgSearch.id) as HTMLInputElement | null;
      if (nextSearch) { nextSearch.focus(); if (msgCaret !== null) nextSearch.setSelectionRange(msgCaret, msgCaret); }
    }
  }
  if (st.tab !== lastRenderedTab) {
    lastRenderedTab = st.tab;
    panel.classList.remove('screen-fade'); void panel.offsetWidth; panel.classList.add('screen-fade');
  }
  restoreFoldState(panel);
  // 3.2: bell badge counts unread in-app notifications
  const unread = s ? notifications(s, st).filter((n) => !n.read).length : 0;
  const bellN = document.getElementById('notif-n');
  if (bellN) bellN.textContent = unread ? String(unread) : '';
  const bell = document.getElementById('open-notifs');
  if (bell) bell.setAttribute('aria-label', unread ? `Alerts, ${unread} unread` : 'Alerts, none unread');
  const composeDate = document.getElementById('compose-date') as HTMLInputElement | null;
  if (composeDate && !composeDate.value) composeDate.value = etToday(Date.now());
  updateComposeDue();
  if (focusPanel) panel.focus({ preventScroll: true });
}

function setAutofillBanner(containerId: string, anchor: HTMLElement | null, summary: string | null) {
  let el = document.getElementById(containerId);
  if (!el && anchor) {
    el = document.createElement('p');
    el.id = containerId;
    el.className = 'autofill-banner';
    anchor.after(el);
  }
  if (!el) return;
  if (!summary) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `<span class="autofill-mark">Auto-filled</span><span>${esc(summary)}</span>`;
}

function syncComposeBody() {
  const to = document.getElementById('compose-to') as HTMLSelectElement | null;
  const key = to?.value ?? '';
  const s = eff();
  const prospect = key.startsWith('prospect:') ? s?.prospects.find((p) => `prospect:${p.id}` === key) ?? null : null;
  const job = key.startsWith('job:') ? jobsOf(data).find((j) => `job:${j.job.id}` === key)?.job ?? null : null;
  const comm = key.startsWith('comm:') ? s?.communications.find((c) => `comm:${c.id}` === key) ?? null : null;
  const noteKey = prospect ? `prospect:${prospect.id}` : job?.prospectKey ?? null;
  const noteText = noteKey ? data?.notes?.[noteKey]?.text ?? null : null;
  const tpl = (document.getElementById('compose-template') as HTMLSelectElement | null)?.value ?? 'follow-up';
  const af = autofillMessage({ key, prospect, job, comm, noteText, templateId: tpl });
  const body = document.getElementById('compose-body') as HTMLTextAreaElement | null;
  if (body) body.value = af.values.body;
  const ch = document.getElementById('compose-channel') as HTMLSelectElement | null;
  if (ch && af.values.channel) ch.value = af.values.channel;
  setAutofillBanner('compose-autofill', document.querySelector('#compose-form .note'), af.summary);
}

// ---------- routing: #tab or #<kind>:<id> ----------
function applyLegacy(parsed: ReturnType<typeof parseHash>) {
  if (parsed.kind) st.boardKind = parsed.kind;
  if (parsed.view) st.workView = parsed.view;
}
let originTab: TabId | null = null;
function route(fromHashChange: boolean) {
  const parsed = parseHash();
  const { tab, item, legacy } = parsed;
  if (parsed.alerts) {
    if (openKey) closeDrawer(false);
    st.tab = 'today'; render();
    history.replaceState(null, '', '#today');
    renderNotifs(); if (!notifDlg.open) notifDlg.showModal(); $('notifs-title').focus();
    return;
  }
  if (parsed.search) {
    history.replaceState(null, '', `#${st.tab}`);
    openPalette();
    return;
  }
  if (parsed.job) {
    st.tab = 'work'; render();
    history.replaceState(null, '', '#work');
    openJob(parsed.job);
    return;
  }
  if (parsed.files) {
    applyLegacy(parsed);
    history.replaceState(null, '', `#${st.tab}`);
    render(fromHashChange);
    openFiles();
    return;
  }
  if (parsed.signal) {
    if (openKey) closeDrawer(false);
    st.tab = 'messages'; st.msgView = 'signal';
    render(fromHashChange);
    void loadSignalRoom({ markReadAfterView: true });
    return;
  }
  if (parsed.applications) {
    cancelSignalReadTimer();
    if (openKey) closeDrawer(false);
    st.tab = 'messages'; st.msgView = 'applications';
    render(fromHashChange);
    void loadApplications();
    return;
  }
  if (parsed.activity) {
    cancelSignalReadTimer();
    if (openKey) closeDrawer(false);
    st.tab = 'messages'; st.msgView = 'activity'; st.actHighlight = parsed.activity;
    st.actQuery = ''; st.actType = ''; st.actStatus = ''; st.actChannel = ''; st.actPage = 1;
    render();
    document.getElementById(`activity-${parsed.activity}`)?.scrollIntoView({ block: 'center' });
    return;
  }
  if (tab) {
    if (legacy) { applyLegacy(parsed); history.replaceState(null, '', `#${tab}`); }
    if (openKey) closeDrawer(false);
    const leftSignal = tab !== 'messages' || st.msgView === 'signal';
    if (leftSignal) cancelSignalReadTimer();
    if (tab === 'messages' && st.msgView === 'signal') st.msgView = 'list';
    const changed = st.tab !== tab;
    st.tab = tab;
    render(fromHashChange && changed);
    return;
  }
  if (item) {
    const info = itemInfo(eff(), item);
    if (!openKey) {
      // Remember where Marco was; closing returns there, not to the item's tab.
      // A cold deep link has no origin, so it lands on the item's own tab.
      originTab = opener.el ? st.tab : (info?.tab ?? st.tab);
      if (!opener.el && info?.tab) { st.tab = info.tab; if (info.board) st.boardKind = info.board; render(); }
    }
    void openItem(item);
  }
}
addEventListener('hashchange', () => route(true));
addEventListener('popstate', () => route(true));
$('tabs').addEventListener('keydown', (e) => {
  const i = TABS.findIndex((t) => t.id === st.tab);
  // focus the new tab after the hashchange render (which moves focus to the panel), so arrow keys keep working
  const go = (j: number) => { e.preventDefault(); const t = TABS[(j + TABS.length) % TABS.length].id, f = () => $(`tab-${t}`)?.focus(); if (t === st.tab) f(); else { addEventListener('hashchange', f, { once: true }); location.hash = t; } };
  if (e.key === 'ArrowRight') go(i + 1);
  else if (e.key === 'ArrowLeft') go(i - 1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(TABS.length - 1);
});

// ---------- 3.4: single-drawer rule + breadcrumb/back + shared confirm dialog ----------
type DrawerEntry = { kind: 'item'; key: string; title: string } | { kind: 'job'; id: number; title: string };
const drawerStack: DrawerEntry[] = [];
let drawerSwitching = false;
const drawerBackLabel = () => (drawerStack.length ? drawerStack[drawerStack.length - 1].title : null);
const pushDrawer = (entry: DrawerEntry) => {
  const top = drawerStack[drawerStack.length - 1];
  if (top && top.kind === entry.kind && (entry.kind === 'item' ? top.kind === 'item' && top.key === entry.key : top.kind === 'job' && top.id === entry.id)) return;
  drawerStack.push(entry);
  if (drawerStack.length > 10) drawerStack.shift();
};
function closeOverlays(keep?: 'drawer' | 'job') {
  for (const id of ['files', 'notifs', 'palette', 'cmenu', 'job-new']) {
    const d = document.getElementById(id) as HTMLDialogElement | null;
    if (d?.open) d.close();
  }
  if (keep !== 'job' && jobWs.open) { drawerSwitching = true; openJobId = null; jobWs.close(); drawerSwitching = false; }
  if (keep !== 'drawer' && drawer.open) { drawerSwitching = true; openKey = null; drawer.close(); drawerSwitching = false; }
}
const composeHost = document.createElement('div');
document.body.append(composeHost);

const confirmDlg = document.createElement('dialog');
confirmDlg.id = 'confirm-action';
confirmDlg.className = 'log-sheet';
confirmDlg.setAttribute('role', 'alertdialog');
confirmDlg.setAttribute('aria-labelledby', 'confirm-action-title');
confirmDlg.setAttribute('aria-describedby', 'confirm-action-body');
confirmDlg.innerHTML = `<div class="log-box"><h2 id="confirm-action-title"></h2><p id="confirm-action-body"></p><ul id="confirm-action-list" class="confirm-list" hidden></ul><div class="goal-actions"><button type="button" class="btn" data-close id="confirm-action-cancel">Cancel</button><button type="button" class="btn btn-dark" id="confirm-action-go">Confirm</button></div></div>`;
document.body.append(confirmDlg);
let confirmResolve: ((yes: boolean) => void) | null = null;
function confirmAction(opts: { title: string; body: string; items?: string[]; confirmLabel: string }): Promise<boolean> {
  $('confirm-action-title').textContent = opts.title;
  $('confirm-action-body').textContent = opts.body;
  const ul = $('confirm-action-list');
  if (opts.items?.length) { ul.innerHTML = opts.items.map((x) => `<li>${esc(x)}</li>`).join(''); ul.hidden = false; }
  else { ul.innerHTML = ''; ul.hidden = true; }
  $('confirm-action-go').textContent = opts.confirmLabel;
  return new Promise((resolve) => {
    confirmResolve = resolve;
    if (!confirmDlg.open) confirmDlg.showModal();
    $('confirm-action-cancel').focus();
  });
}
$('confirm-action-go').addEventListener('click', () => { const r = confirmResolve; confirmResolve = null; confirmDlg.close(); r?.(true); });
confirmDlg.addEventListener('close', () => { const r = confirmResolve; confirmResolve = null; r?.(false); });

// ---------- the detail drawer ----------
const drawer = $<HTMLDialogElement>('drawer');
const bodyCache = new Map<string, ItemResponse | 'none'>();
let opener: { key: string | null; el: HTMLElement | null } = { key: null, el: null };
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
  if (a) opener = { key: a.dataset.item ?? null, el: a };
}, true);

function renderDrawerCrumb() {
  let btn = document.getElementById('drawer-back') as HTMLButtonElement | null;
  const label = drawerBackLabel();
  if (!label) { btn?.remove(); return; }
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'drawer-back';
    btn.className = 'drawer-back';
    btn.dataset.drawerBack = '';
    $('drawer-kind').before(btn);
  }
  btn.textContent = `← Back to ${label}`;
}

function updateComposeDue() {
  const el = document.getElementById('compose-due');
  const date = (document.getElementById('compose-date') as HTMLInputElement | null)?.value;
  if (el && date) el.textContent = `Auto follow-up date: ${fmtDay(replyDueFor(date))} (+3 business days after outreach sent ${fmtDay(date)}).`;
}
const pushCurrentDrawer = (next: DrawerEntry) => {
  if (openJobId !== null && jobWs.open && !(next.kind === 'job' && next.id === openJobId)) {
    const j = jobsOf(data).find((x) => x.job.id === openJobId);
    pushDrawer({ kind: 'job', id: openJobId, title: j ? `${j.job.client} job` : 'Job workspace' });
  } else if (openKey && drawer.open && !(next.kind === 'item' && next.key === openKey)) {
    pushDrawer({ kind: 'item', key: openKey, title: itemInfo(eff(), openKey)?.title ?? openKey });
  } else if (!drawer.open && !jobWs.open) {
    drawerStack.length = 0;
  }
};
async function openItem(key: string, fromBack = false) {
  if (!fromBack) pushCurrentDrawer({ kind: 'item', key, title: '' });
  closeOverlays('drawer');
  if (openKey !== key) editingProspectNoteKey = null;
  openKey = key;
  const info = itemInfo(eff(), key);
  renderDrawerCrumb();
  $('drawer-kind').textContent = info?.kind ?? 'Item';
  ($('drawer-menu') as HTMLElement).hidden = !/^(prospect|project|comm):/.test(key);
  $('drawer-title').textContent = info?.title ?? (data ? COPY.notInSync.split('.')[0] : COPY.loading);
  $('drawer-info').innerHTML = (info ? infoHtml(info) + drawerCard(key) : data ? `<p class="note">${esc(COPY.notInSync)}</p>` : '') + (info ? drawerLogHtml(key, info.title) : '');
  renderDrawerFoot(key);
  if (!drawer.open) {
    if (!opener.el) opener = { key, el: document.activeElement as HTMLElement | null };
    drawer.showModal();
    drawer.scrollTop = 0;
    $('drawer-title').focus();
  }
  const body = $('drawer-body');
  if (!info) { body.innerHTML = ''; return; }
  if (!info.hasBody) { body.innerHTML = noteHtml(key) + noBodyHtml(info); return; }
  const cached = bodyCache.get(key);
  if (cached) { showBody(key, cached, info); return; }
  body.innerHTML = `<div class="skeleton" role="status" aria-busy="true" aria-label="${esc(COPY.loadingText)}"><span class="short"></span><span></span><span></span><span class="short"></span><span class="short"></span></div>`;
  body.setAttribute('aria-busy', 'true');
  try {
    const r = await fetch(`/api/dashboard/item/${encodeURIComponent(key)}`, { credentials: 'same-origin', cache: 'no-store' });
    if (r.status === 401) return reauth(r);
    if (r.status === 404) { bodyCache.set(key, 'none'); if (openKey === key) showBody(key, 'none', info); return; }
    if (!r.ok) throw new Error(String(r.status));
    const item = (await r.json()) as ItemResponse;
    bodyCache.set(key, item);
    if (openKey === key) showBody(key, item, info);
  } catch {
    if (openKey === key) body.innerHTML = `<div class="empty"><p class="empty-title">${esc(COPY.textFailedTitle)}</p><p>${esc(COPY.textFailedBody)}</p></div>`;
  }
}

function noteHtml(key: string): string {
  if (!/^(prospect|project|comm):/.test(key)) return '';
  const note = data?.notes?.[key];
  const job = data?.research?.[key];
  const badge = job && job.status !== 'done' ? `<p class="note"><span class="badge ${job.status === 'failed' ? 'bad' : 'warn'}">${job.status === 'pending' ? 'Research queued' : job.status === 'researching' ? 'Researching…' : 'Research failed'}</span>${job.error ? ` ${esc(job.error)}` : ' Our team is researching this one.'}</p>` : '';
  if (key.startsWith('prospect:')) {
    const editing = editingProspectNoteKey === key;
    return `${badge}${prospectNoteHtml(key, note, editing, editing ? prospectNotePrefill(key) : null)}`;
  }
  return `${badge}<section class="marco-note"><div class="row-btns act-row"><strong>Marco's note</strong><span class="spacer"></span><button type="button" class="btn btn-sm" data-note-edit="${esc(key)}">${note ? 'Edit note' : 'Add note'}</button></div>${note ? `<p class="drawer-src">Updated ${esc(fmtTime(note.updatedAt))}</p><div class="md">${renderNoteText(note.text)}</div>` : '<p class="note">No note yet.</p>'}</section>`;
}
function showBody(key: string, item: ItemResponse | 'none', info: ReturnType<typeof itemInfo>) {
  if (openKey !== key) return;
  $('drawer-body').removeAttribute('aria-busy');
  if (item === 'none') {
    $('drawer-body').innerHTML = noteHtml(key) + noBodyHtml(info);
  } else {
    const pNote = key.startsWith('prospect:') ? eff()?.prospects.find((p) => `prospect:${p.id}` === key)?.note : null;
    const savedNote = data?.notes?.[key]?.text ?? null;
    const cleaned = key.startsWith('prospect:') ? dedupeSyncedText(item.text, [pNote, savedNote]) : item.text;
    const lineCount = cleaned ? cleaned.split('\n').filter((l) => l.trim()).length : 0;
    const longOrHasNote = key.startsWith('prospect:') && (cleaned.length > 600 || lineCount > 8) && (!!pNote || !!savedNote);
    const content = cleaned
      ? `<div class="md">${renderBody(cleaned, item.links)}</div>`
      : '<p class="note">No extra detail.</p>';
    const syncedBlock = `<details class="drawer-fold"${longOrHasNote ? '' : ' open'}><summary>Synced brief${lineCount ? ` (${lineCount} ${lineCount === 1 ? 'line' : 'lines'})` : ''}</summary><div class="drawer-fold-body"><p class="drawer-src">${COPY.from(esc(item.source ?? 'a synced file'), esc(fmtTime(item.receivedAt)))}</p>${content}</div></details>`;
    $('drawer-body').innerHTML = noteHtml(key) + syncedBlock;
  }
  renderDrawerFoot(key);
}
/** 3.3 / 3.4 polish: sticky footer with one clear primary action for every actionable drawer. */
function renderDrawerFoot(key: string) {
  const foot = $('drawer-foot');
  if (key.startsWith('prospect:')) {
    foot.hidden = false;
    foot.innerHTML = `<div class="approval-foot"><button type="button" class="btn btn-sm btn-primary" data-proposal-new="${esc(key)}">Generate Proposal…</button><button type="button" class="btn btn-sm" data-compose-open="${esc(key)}" aria-haspopup="dialog">Log message</button></div>`;
    return;
  }
  if (key.startsWith('project:')) {
    foot.hidden = false;
    foot.innerHTML = `<div class="approval-foot"><button type="button" class="btn btn-sm btn-primary" data-log="${esc(key)}" aria-haspopup="dialog">Log</button></div>`;
    return;
  }
  const c = key.startsWith('comm:') ? eff()?.communications.find((x) => `comm:${x.id}` === key) : null;
  if (!c || (c.status !== "Awaiting Marco's approval" && c.status !== 'Draft prepared')) { foot.hidden = true; foot.innerHTML = ''; return; }
  const cached = bodyCache.get(key);
  const text = cached && cached !== 'none' ? cached.text : '';
  const block = text ? placeholderBlock(text, 'This draft') : null;
  foot.hidden = false;
  foot.innerHTML = `${block ? `<p class="form-err" role="alert">${esc(block)}</p>` : ''}${approvalFooter(`data-msg-approve="${esc(key)}"`, `data-msg-changes="${esc(key)}"`, `data-copy-draft="message:${esc(key)}"`, !!block)}`;
}
function closeDrawer(updateHash = true) {
  if (!openKey) return;
  const key = openKey;
  openKey = null;
  editingProspectNoteKey = null;
  if (!drawerSwitching) drawerStack.length = 0;
  if (drawer.open) drawer.close();
  const backTab = originTab ?? st.tab;
  originTab = null;
  if (backTab !== st.tab) { st.tab = backTab; render(); }
  // Marco Dec 24 stuck-modal fix: an item hash left behind reopens the drawer on the
  // next auto-sync load, so closing always clears it, whatever path closed it.
  if (parseHash().item) history.replaceState(null, '', `#${st.tab}`);
  void updateHash;
  // focus back to what opened it (the panel re-renders, so find it again by key)
  const back = (opener.key && document.querySelector<HTMLElement>(`#panel [data-item="${CSS.escape(opener.key)}"]`)) || (opener.el?.isConnected ? opener.el : null) || $('panel');
  opener = { key: null, el: null };
  back.focus({ preventScroll: false });
  void key;
}
drawer.addEventListener('close', () => { if (openKey && !drawerSwitching) closeDrawer(); });
$('drawer-menu').addEventListener('click', () => { if (openKey) document.dispatchEvent(new CustomEvent('open-action-menu', { detail: openKey })); });
document.addEventListener('item-log', (e) => openLog((e as CustomEvent<string>).detail, null));
document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-note-more]');
  if (!btn) return;
  const wrap = btn.closest('[data-note-clamp]');
  const short = wrap?.querySelector<HTMLElement>('[data-note-short]');
  const full = wrap?.querySelector<HTMLElement>('[data-note-full]');
  if (!short || !full) return;
  const open = full.hidden;
  full.hidden = !open;
  short.hidden = open;
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? 'Read less' : 'Read more';
});



function proposalHtml(key: string): string {
  const drafts = (data?.proposals ?? []).filter((d) => d.prospectKey === key);
  const jobs = jobsOf(data);
  const rows = drafts.map((d) => {
    const existing = jobs.find((j) => (d.id !== null && j.job.proposalId === d.id) || j.job.prospectKey === key);
    const standalone = !existing
      ? jobs.find((j) => !j.job.prospectKey && normalizeName(j.job.client) === normalizeName(d.company ?? d.clientName))
      : undefined;
    const jobBtn = existing
      ? `<span class="badge">${esc(existing.job.status)}</span><button type="button" class="btn btn-sm btn-primary" data-job-open="${existing.job.id}" aria-haspopup="dialog">Open job</button>`
      : standalone
        ? `<button type="button" class="btn btn-sm btn-primary" data-job-link="${standalone.job.id}:${esc(key)}">Link existing job</button>`
        : d.status === 'approved' || d.status === 'sent'
          ? `<button type="button" class="btn btn-sm btn-primary" data-proposal-job="${d.id}" data-client="${esc(d.clientName)}" data-sprint="${esc(d.sprint)}" data-prospect-key="${esc(d.prospectKey)}" data-price-cents="${d.priceCents}">Create job</button>`
          : '';
    return `<li class="item proposal-draft"><p class="item-title">${esc(d.projectName)} <span class="badge">${d.status === 'draft' ? 'Draft for Marco approval' : d.status === 'changes-requested' ? 'Changes requested' : d.status}</span></p><p class="item-sub">${esc(d.sprint)} · ${formatCurrencyMinor(d.priceCents,currencyOr((d as any).currency))} ${currencyOr((d as any).currency)} · ${esc(d.date)} · valid to ${esc(d.validUntil)}</p><div class="row-btns act-row draft-acts">${jobBtn}<a class="btn btn-sm" href="/api/dashboard/proposal/${d.id}/download" download>Download</a><details class="act-menu"><summary class="btn icon kmenu" aria-label="Proposal actions" title="Proposal actions"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></summary><div class="act-menu-pop">${d.status === 'approved' ? `<button type="button" class="menu-act" data-proposal-status="${d.id}:sent">Log as sent (doesn't send)</button>` : ''}${d.status !== 'sent' ? `<button type="button" class="menu-act del-btn" data-proposal-del="${d.id}">Delete</button>` : ''}</div></details></div>${d.status === 'draft' || d.status === 'changes-requested' ? approvalFooter(`data-proposal-status="${d.id}:approved"`, `data-proposal-status="${d.id}:changes-requested"`, `data-copy-draft="proposal:${d.id}"`) : ''}${agreementSectionHtml(d, agreementForProposal(data, d.id))}</li>`;
  }).join('');
  return `<section class="marco-note drawer-sect proposals" aria-label="Proposals"><strong class="sect-label">Proposals</strong>${rows ? `<ul class="list">${rows}</ul>` : '<p class="note">No proposal draft yet.</p>'}</section>`;
}
let proposalKey = '';
let proposalClientId = '';
let proposalClientSig = '';
function fillProposalFormFor(key: string) {
  const p = eff()?.prospects.find((x) => `prospect:${x.id}` === key) ?? null;
  const noteText = key ? data?.notes?.[key]?.text ?? null : null;
  const af = autofillProposal(p, noteText);
  const form = $('proposal-form') as HTMLFormElement;
  const set = (n: string, v: string) => { const el = form.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null; if (el) el.value = v; };
  set('clientName', af.values.clientName);
  set('company', af.values.company);
  set('projectName', af.values.projectName);
  set('sprint', af.values.sprint);
  set('coreProblem', af.values.coreProblem);
  set('problemDetail', af.values.problemDetail);
  set('operationalOutcome', af.values.operationalOutcome);
  for (const k of ['country', 'timezone', 'currency', 'language', 'phoneCode', 'addressCountry', 'asyncNote'] as const) {
    set(k, af.values[k] || (k === 'currency' ? 'USD' : ''));
  }
  setAutofillBanner('proposal-autofill', form.querySelector('h2'), af.summary);
}
function openProposal(key: string) {
  const prospects = eff()?.prospects ?? [];
  if (!key) {
    if (!prospects.length) {
      showToast('Add a prospect first so the proposal links to them.');
      boardApi.openAddProspect();
      return;
    }
    proposalKey = `prospect:${prospects[0].id}`;
  } else {
    proposalKey = key;
  }
  const form = $('proposal-form') as HTMLFormElement;
  form.reset();
  proposalClientId = '';
  proposalClientSig = '';
  proposalStepper.reset();
  const pickerRow = document.getElementById('proposal-prospect-row');
  const picker = document.getElementById('proposal-prospect') as HTMLSelectElement | null;
  if (pickerRow && picker) {
    picker.innerHTML = prospects.map((p) => `<option value="prospect:${esc(p.id)}">${esc(p.name)} · ${esc(p.status)}</option>`).join('');
    picker.value = proposalKey;
    pickerRow.hidden = !!key;
  }
  fillProposalFormFor(proposalKey);
  $('proposal-err').textContent = '';
  updateProposalPrice();
  ($('proposal') as HTMLDialogElement).showModal();
}
function updateProposalPrice() {
  const form = $('proposal-form') as HTMLFormElement;
  const sprint = (form.elements.namedItem('sprint') as HTMLSelectElement).value;
  const founding = (form.elements.namedItem('founding') as HTMLInputElement).checked;
  ($('proposal-founding-confirm-row') as HTMLElement).hidden = !founding;
  const price = sprint === 'discovery' ? (founding ? 400 : 600) : sprint === 'design' ? 1500 : 900;
  const days = sprint === 'discovery' ? '7 to 10 days' : sprint === 'design' ? '14 to 21 days' : '14 days';
  const cur=currencyOr((form.elements.namedItem('currency') as HTMLSelectElement|null)?.value); const tz=(form.elements.namedItem('timezone') as HTMLInputElement|null)?.value||'America/New_York'; $('proposal-price').textContent = `Total ${formatCurrencyMinor(price*100,cur)} ${cur} (${days}, 50/50) · 8:00 PM yours = ${convertWallTime(etToday(Date.now()),20,0,marcoTz(),tz)} client (${overlapLabel(Date.now(),marcoTz(),tz)}).`;
}
document.addEventListener('generate-proposal', (e) => openProposal((e as CustomEvent<string>).detail));
document.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const nw = t.closest<HTMLElement>('[data-proposal-new]');
  if (nw) { openProposal(nw.dataset.proposalNew!); return; }
  const stBtn = t.closest<HTMLElement>('[data-proposal-status]');
  const delBtn = t.closest<HTMLElement>('[data-proposal-del]');
  if (stBtn) {
    const [id, status] = stBtn.dataset.proposalStatus!.split(':');
    const d = (data?.proposals ?? []).find((x) => x.id === Number(id));
    if (status === 'approved' && d) {
      const block = placeholderBlockFields([d.clientName, d.company, d.projectName, d.coreProblem, d.problemDetail, d.successOutcome], 'This proposal');
      if (block) { showToast(block); announce(block); return; }
    }
    const r = await postJson(`/api/dashboard/proposal/${id}/status`, { status });
    if (!r) return;
    if (r.ok) { await load(); if (openKey) void openItem(openKey, true); const msg = status === 'approved' ? 'Proposal approved. Create the job from the prospect drawer.' : status === 'changes-requested' ? 'Changes requested. The draft stays here for a rewrite.' : 'Proposal logged as sent.'; showToast(msg); announce(msg); }
    else { const msg = failText(r, 'Proposal not updated'); showToast(msg); announce(msg); }
    return;
  }
  if (delBtn) {
    const id = Number(delBtn.dataset.proposalDel);
    const d = (data?.proposals ?? []).find((x) => x.id === id);
    const agrs = agreementsOf(data).filter((a) => a.proposalId === id);
    const linkedJobs = jobsOf(data).filter((j) => j.job.proposalId === id);
    const items = [
      `Proposal: ${d?.projectName ?? `#${id}`}`,
      ...(agrs.length ? [`${agrs.length} linked ${agrs.length === 1 ? 'agreement' : 'agreements'}`] : []),
    ];
    const ok = await confirmAction({
      title: `Delete ${d?.projectName ?? 'this proposal'}?`,
      body: 'This permanently removes the proposal' + (linkedJobs.length ? ` (${linkedJobs.length} linked ${linkedJobs.length === 1 ? 'job stays' : 'jobs stay'} without a proposal link).` : '.') + " You can't undo this.",
      items,
      confirmLabel: 'Delete proposal',
    });
    if (!ok) return;
    const r = await delJson(`/api/dashboard/proposal/${id}`);
    if (!r) return;
    if (!r.ok) { const msg = failText(r, 'Proposal not deleted'); showToast(msg); announce(msg); return; }
    await load();
    if (openKey) void openItem(openKey, true);
    showToast('Proposal deleted.');
    announce('Proposal deleted.');
  }
});
$('proposal-sprint').addEventListener('change', updateProposalPrice);
$('proposal-founding').addEventListener('change', updateProposalPrice);
const proposalFormEl = $('proposal-form') as HTMLFormElement;
const propFieldWrap = (name: string) => proposalFormEl.querySelector<HTMLElement>(`[name="${name}"]`)?.closest<HTMLElement>('.field, .switch');
const proposalStepper = attachModalStepper({
  dialog: $('proposal') as HTMLDialogElement,
  form: proposalFormEl,
  errEl: $('proposal-err'),
  steps: [
    { label: 'Client & project', elements: [proposalFormEl.querySelector<HTMLElement>(':scope > p.note'), document.getElementById('proposal-prospect-row'), propFieldWrap('clientName'), propFieldWrap('company'), propFieldWrap('projectName')] },
    { label: 'Problem & metrics', elements: [propFieldWrap('coreProblem'), propFieldWrap('problemDetail'), proposalFormEl.querySelector<HTMLElement>('[name="metric"]')?.closest<HTMLElement>('.padd-grid')] },
    { label: 'Outcomes', elements: [propFieldWrap('successOutcome'), propFieldWrap('primaryOutcome'), propFieldWrap('operationalOutcome'), propFieldWrap('measurementOutcome')] },
    { label: 'Sprint & pricing', elements: [propFieldWrap('sprint'), propFieldWrap('founding'), propFieldWrap('foundingConfirmed'), document.getElementById('proposal-price'), proposalFormEl.querySelector<HTMLElement>('.intl-fold')] },
  ],
  validateStep(step) {
    const req = (name: string, label: string) => {
      const el = proposalFormEl.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
      if (el && !el.value.trim()) return { ok: false, msg: `${label} is required.`, focusEl: el };
      el?.removeAttribute('aria-invalid');
      return null;
    };
    if (step === 0) return req('clientName', 'Client name') ?? req('projectName', 'Suggested project') ?? { ok: true };
    if (step === 1) return req('coreProblem', 'Core problem') ?? req('problemDetail', 'Problem detail') ?? { ok: true };
    if (step === 2) return req('successOutcome', 'Success outcome') ?? req('primaryOutcome', 'Primary outcome') ?? req('operationalOutcome', 'Operational outcome') ?? req('measurementOutcome', 'Measurement outcome') ?? { ok: true };
    if (step === 3) {
      const founding = (proposalFormEl.elements.namedItem('founding') as HTMLInputElement | null)?.checked;
      const confirmed = proposalFormEl.elements.namedItem('foundingConfirmed') as HTMLInputElement | null;
      if (founding && confirmed && !confirmed.checked) return { ok: false, msg: 'Confirm a founding slot is open first.', focusEl: confirmed };
      return { ok: true };
    }
    return { ok: true };
  },
});
proposalFormEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const errEl = $('proposal-err');
  const reqFields: [string, string][] = [
    ['clientName', 'Client name'],
    ['projectName', 'Suggested project'],
    ['coreProblem', 'Core problem'],
    ['problemDetail', 'Problem detail'],
    ['successOutcome', 'Success outcome'],
    ['primaryOutcome', 'Primary outcome'],
    ['operationalOutcome', 'Operational outcome'],
    ['measurementOutcome', 'Measurement outcome'],
  ];
  form.querySelectorAll('[aria-invalid="true"]').forEach((n) => n.removeAttribute('aria-invalid'));
  for (const [name, label] of reqFields) {
    const el = form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
    if (el && !el.value.trim()) {
      errEl.textContent = `${label} is required.`;
      el.setAttribute('aria-invalid', 'true');
      proposalStepper.jumpToField(el);
      return;
    }
  }
  const fd = new FormData(form);
  if (fd.get('founding') === 'on' && fd.get('foundingConfirmed') !== 'on') {
    const cf = form.elements.namedItem('foundingConfirmed') as HTMLInputElement | null;
    errEl.textContent = 'Confirm a founding slot is open first.';
    cf?.setAttribute('aria-invalid', 'true');
    proposalStepper.jumpToField(cf);
    return;
  }
  errEl.textContent = '';
  const metric = String(fd.get('metric') ?? '').trim();
  const bodyNoId: Record<string, unknown> = {
    prospectKey: proposalKey, clientName: fd.get('clientName'), company: fd.get('company') || null,
    projectName: fd.get('projectName'), coreProblem: fd.get('coreProblem'), problemDetail: fd.get('problemDetail'),
    sprint: fd.get('sprint'), founding: fd.get('founding') === 'on', foundingConfirmed: fd.get('foundingConfirmed') === 'on',
    successOutcome: fd.get('successOutcome'), primaryOutcome: fd.get('primaryOutcome'),
    operationalOutcome: fd.get('operationalOutcome'), measurementOutcome: fd.get('measurementOutcome'),
    metrics: metric ? [{ metric, baseline: fd.get('baseline'), target: fd.get('target'), measuredBy: fd.get('measuredBy') }] : [], country:fd.get('country')||null,timezone:fd.get('timezone')||undefined,currency:fd.get('currency')||'USD',language:fd.get('language')||undefined,phoneCode:fd.get('phoneCode')||null,addressCountry:fd.get('addressCountry')||null,asyncNote:fd.get('asyncNote')||null,
  };
  const sig = JSON.stringify(bodyNoId);
  if (!proposalClientId || (proposalClientSig && proposalClientSig !== sig)) {
    proposalClientId = newClientId();
  }
  proposalClientSig = sig;
  const body: Record<string, unknown> = { ...bodyNoId, clientId: proposalClientId };
  const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const ok = await runSubmitMorph(submitBtn, async () => {
    const r = await fetch('/api/dashboard/proposal', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (!r.ok || !j.ok) { errEl.textContent = j.error ?? 'Not generated. Check the fields.'; return false; }
    return true;
  }, announce, 'Proposal draft generated.');
  if (!ok) return;
  proposalClientId = '';
  proposalClientSig = '';
  ($('proposal') as HTMLDialogElement).close();
  await load();
  if (openKey) void openItem(openKey);
  announce('Proposal draft generated for your approval.');
});

// ---------- 3.1: Agreements (drawer section, workspace card, Today inbox) ----------
// The two dialogs are built here so dashboard.html stays untouched. Both are native
// <dialog> like the rest: focus stays inside, Esc cancels, focus goes back after.
const agreementDlg = document.createElement('dialog');
agreementDlg.id = 'agreement-accept';
agreementDlg.className = 'goal-dialog';
agreementDlg.setAttribute('aria-labelledby', 'agreement-accept-title');
agreementDlg.innerHTML = `<form id="agreement-accept-form" class="goal-box" novalidate>
<h2 id="agreement-accept-title">Record accepted</h2>
<p class="note" id="agreement-accept-who"></p>
<label class="field"><span>Date accepted</span><input name="acceptedDate" id="agreement-accept-date" type="date" required /></label>
<label class="field"><span>How they accepted</span><input name="method" id="agreement-accept-method" type="text" maxlength="80" list="agreement-accept-methods" placeholder="Email, signed copy, in person…" autocomplete="off" required /></label>
<datalist id="agreement-accept-methods"><option value="Email"></option><option value="Signed copy"></option><option value="In person"></option><option value="Message"></option></datalist>
<p id="agreement-accept-err" class="form-err" role="alert"></p>
<div class="goal-actions"><button type="submit" class="btn btn-primary" id="agreement-accept-go">Record accepted</button><button type="button" class="btn" data-close>Cancel</button></div>
</form>`;
document.body.append(agreementDlg);
let acceptAgreementId: number | null = null;
let acceptOpener: HTMLElement | null = null;
function openRecordAccepted(id: number, opener: HTMLElement) {
  const a = agreementsOf(data).find((x) => x.id === id);
  acceptAgreementId = id;
  acceptOpener = opener;
  $('agreement-accept-who').textContent = `${a ? `${a.client}: records` : 'Records'} client acceptance made outside the app without creating a signature.`;
  $<HTMLInputElement>('agreement-accept-date').value = etToday(Date.now());
  $<HTMLInputElement>('agreement-accept-method').value = '';
  $('agreement-accept-err').textContent = '';
  if (!agreementDlg.open) agreementDlg.showModal();
  $<HTMLInputElement>('agreement-accept-date').focus();
}
agreementDlg.addEventListener('close', () => {
  const o = acceptOpener;
  acceptAgreementId = null;
  acceptOpener = null;
  // the drawer, workspace or panel may have re-rendered under the dialog
  const back = o?.isConnected ? o
    : document.querySelector<HTMLElement>('[data-agreement-accept], [data-agreement-status], [data-agreement-create]')
    ?? (drawer.open ? $('drawer-title') : $('panel'));
  back.focus();
});
$<HTMLFormElement>('agreement-accept-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (acceptAgreementId === null) return;
  const err = $('agreement-accept-err');
  const date = $<HTMLInputElement>('agreement-accept-date').value;
  const method = $<HTMLInputElement>('agreement-accept-method').value.trim();
  if (!date) { err.textContent = 'Pick the date they accepted.'; $<HTMLInputElement>('agreement-accept-date').focus(); return; }
  if (!method) { err.textContent = 'Say how they accepted: email, signed copy, in person…'; $<HTMLInputElement>('agreement-accept-method').focus(); return; }
  const go = $<HTMLButtonElement>('agreement-accept-go');
  go.disabled = true;
  try {
    const r = await postJson(`/api/dashboard/agreement/${acceptAgreementId}/status`, { status: 'accepted', acceptedDate: date, method });
    if (!r) return;
    if (!r.ok) { err.textContent = failText(r, 'Not recorded'); return; }
    agreementDlg.close();
    await load();
    showToast('Agreement accepted. You can create the job now.');
    announce('Agreement accepted.');
    focusAgreementNext();
  } finally { go.disabled = false; }
});

/** After a reload re-renders, land on the next agreement action (or Create job). */
function focusAgreementNext() {
  const scope = jobWs.open ? jobWs : drawer.open ? drawer : document;
  scope.querySelector<HTMLElement>('[data-agreement-accept], [data-agreement-status], [data-agreement-create], [data-proposal-job]')?.focus();
}
/** Reload after an agreement change, then say what happened (load re-renders open views). */
async function agreementDone(msg: string) {
  await load();
  showToast(msg);
  announce(msg);
  focusAgreementNext();
}
document.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const create = t.closest<HTMLButtonElement>('[data-agreement-create]');
  const statusBtn = t.closest<HTMLButtonElement>('[data-agreement-status]');
  const accept = t.closest<HTMLElement>('[data-agreement-accept]');
  if (accept) { openRecordAccepted(Number(accept.dataset.agreementAccept), accept); return; }
  if (create) {
    if (create.disabled) return;
    create.disabled = true;
    try {
      const r = await postJson('/api/dashboard/agreement', { proposalId: Number(create.dataset.agreementCreate) });
      if (!r) return;
      if (!r.ok) { showToast(failText(r, 'Agreement not created')); return; }
      await agreementDone('Agreement draft created. Send it to the client, then log it as sent.');
    } finally { if (create.isConnected) create.disabled = false; }
    return;
  }
  if (statusBtn) {
    const [id, status] = statusBtn.dataset.agreementStatus!.split(':');
    if (status === 'void') {
      const a = agreementsOf(data).find((x) => x.id === Number(id));
      const yes = await confirmAction({
        title: `Void ${a ? `${a.client} agreement` : 'this agreement'}?`,
        body: 'It stays on record as void, and you can create a new one from the proposal.',
        confirmLabel: 'Void agreement',
      });
      if (!yes) return;
    }
    if (statusBtn.disabled) return;
    statusBtn.disabled = true;
    try {
      const r = await postJson(`/api/dashboard/agreement/${id}/status`, { status });
      if (!r) return;
      if (!r.ok) { showToast(failText(r, 'Not saved')); return; }
      await agreementDone(status === 'sent' ? 'Agreement logged as sent. Record the acceptance when the client agrees.' : 'Agreement voided.');
    } finally { if (statusBtn.isConnected) statusBtn.disabled = false; }
  }
});

// Job create with no accepted agreement: the office answers 409 agreementRequired and
// only Marco's explicit override here retries it. The override is logged by the office.
const overrideDlg = document.createElement('dialog');
overrideDlg.id = 'agreement-override';
overrideDlg.className = 'goal-dialog';
overrideDlg.setAttribute('role', 'alertdialog');
overrideDlg.setAttribute('aria-labelledby', 'agreement-override-title');
overrideDlg.setAttribute('aria-describedby', 'agreement-override-body');
overrideDlg.innerHTML = `<div class="goal-box">
<h2 id="agreement-override-title">Agreement not accepted. Create job anyway?</h2>
<p class="note" id="agreement-override-body">Creating this job without an accepted agreement logs an override under your name.</p>
<div class="goal-actions"><button type="button" class="btn btn-primary" id="agreement-override-go">Create job anyway</button><button type="button" class="btn" data-close id="agreement-override-cancel">Cancel</button></div>
</div>`;
document.body.append(overrideDlg);
let overrideResolve: ((yes: boolean) => void) | null = null;
let overrideOpener: HTMLElement | null = null;
function confirmAgreementOverride(): Promise<boolean> {
  overrideOpener = document.activeElement as HTMLElement | null;
  return new Promise((resolve) => {
    overrideResolve = resolve;
    if (!overrideDlg.open) overrideDlg.showModal();
    $('agreement-override-cancel').focus();
  });
}
$('agreement-override-go').addEventListener('click', () => { const r = overrideResolve; overrideResolve = null; overrideDlg.close(); r?.(true); });
overrideDlg.addEventListener('close', () => {
  const r = overrideResolve;
  overrideResolve = null;
  if (overrideOpener?.isConnected) overrideOpener.focus();
  overrideOpener = null;
  r?.(false);
});

// ---------- 3.1: Jobs (Work section, workspace, Today approval inbox) ----------
const jobWs = $<HTMLDialogElement>('job-workspace');
let openJobId: number | null = null;
let jobOpener: HTMLElement | null = null;

function renderWorkspaceBody() {
  const full = jobsOf(data).find((j) => j.job.id === openJobId);
  const body = $('job-workspace-body');
  const scroll = body.querySelector<HTMLElement>('.job-ws-scroll')?.scrollTop ?? 0;
  body.innerHTML = full ? jobWorkspaceHtml(full, drawerBackLabel())
    : '<div class="drawer-head"><div class="drawer-titles"><p class="drawer-kind">Job workspace</p><h2 id="job-ws-title" tabindex="-1">Job not found</h2></div><span class="drawer-head-acts"><button type="button" class="btn icon" data-close aria-label="Close workspace"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></span></div><div class="drawer-scroll"><p class="note">This job is not in the latest data. Close this and refresh.</p></div>';
  for (const el of body.querySelectorAll<HTMLElement>('[data-w]')) el.style.width = `${el.dataset.w}%`;
  const sc = body.querySelector<HTMLElement>('.job-ws-scroll');
  if (sc) sc.scrollTop = scroll;
}
function openJob(id: number, focusHandoff = false, fromBack = false) {
  if (!jobsOf(data).some((j) => j.job.id === id)) { showToast('That job is not loaded yet. Refresh and try again.'); return; }
  if (!fromBack) pushCurrentDrawer({ kind: 'job', id, title: '' });
  closeOverlays('job');
  openJobId = id;
  jobOpener = document.activeElement as HTMLElement | null;
  renderWorkspaceBody();
  if (!jobWs.open) jobWs.showModal();
  const sc = jobWs.querySelector<HTMLElement>('.job-ws-scroll');
  if (sc) sc.scrollTop = 0;
  if (focusHandoff) {
    jobWs.querySelector<HTMLElement>('#job-handoff')?.scrollIntoView({ block: 'start' });
    jobWs.querySelector<HTMLTextAreaElement>('[data-job-form="handoff"] textarea[name="summary"]')?.focus();
  } else $('job-ws-title')?.focus();
}
jobWs.addEventListener('close', () => {
  if (drawerSwitching) return;
  openJobId = null;
  drawerStack.length = 0;
  const back = jobOpener?.isConnected ? jobOpener : document.querySelector<HTMLElement>('#panel [data-job-new]') ?? $('panel');
  jobOpener = null;
  back.focus();
});

/** Reload, then say what happened. load() re-renders the open workspace in place. */
async function jobDone(msg: string) {
  await load();
  showToast(msg);
  announce(msg);
}
async function jobMutate(url: string, body: unknown, msg: string, fail = 'Not saved'): Promise<boolean> {
  const r = await postJson(url, body);
  if (!r) return false;
  if (!r.ok) { showToast(failText(r, fail)); return false; }
  await jobDone(msg);
  return true;
}

async function createJob(payload: Record<string, unknown>, errEl: HTMLElement | null): Promise<boolean> {
  const r = await postJson('/api/dashboard/job', payload);
  if (!r) return false;
  if (!r.ok) {
    // No accepted agreement: ask Marco outright, and only his yes retries with the
    // override the office logs. Anything else leaves the job uncreated.
    if (r.status === 409 && (r.body as { agreementRequired?: boolean }).agreementRequired === true && payload.agreementOverride !== true) {
      if (await confirmAgreementOverride()) return createJob({ ...payload, agreementOverride: true }, errEl);
      const msg = 'Job not created. The agreement is not accepted yet.';
      if (errEl) errEl.textContent = msg; else showToast(msg);
      announce(msg);
      return false;
    }
    const msg = failText(r, 'Job not created');
    if (errEl) errEl.textContent = msg; else showToast(msg);
    return false;
  }
  const b = r.body as { job?: { job?: { id?: number }; id?: number } };
  await load();
  const jobs = jobsOf(data);
  const made = jobs.find((j) => j.job.id === (b.job?.job?.id ?? b.job?.id))
    ?? (payload.proposalId ? jobs.find((j) => j.job.proposalId === payload.proposalId) : undefined)
    ?? [...jobs].filter((j) => j.job.client === payload.client).sort((a, z) => z.job.createdAt - a.job.createdAt)[0];
  const msg = payload.agreementOverride === true
    ? `Job created for ${String(payload.client)} with the agreement override logged.`
    : `Job created for ${String(payload.client)}.`;
  showToast(msg);
  announce(msg);
  if (made) openJob(made.job.id);
  return true;
}

// one 3-dot menu at a time; a click anywhere else closes it
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  for (const d of document.querySelectorAll<HTMLDetailsElement>('details.act-menu[open]')) {
    if (!d.contains(t) || t.closest('.menu-act')) d.open = false;
  }
});

document.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('[data-drawer-back]')) {
    const prev = drawerStack.pop();
    if (!prev) return;
    if (prev.kind === 'job') openJob(prev.id, false, true);
    else void openItem(prev.key, true);
    return;
  }
  const jobDel = t.closest<HTMLElement>('[data-job-del]');
  if (jobDel) {
    const id = Number(jobDel.dataset.jobDel);
    const full = jobsOf(data).find((j) => j.job.id === id);
    const items = full ? [
      `Job: ${full.job.client} (${full.job.sprint})`,
      `${full.tasks.length} ${full.tasks.length === 1 ? 'task' : 'tasks'}`,
      `${full.deliverables.length} ${full.deliverables.length === 1 ? 'deliverable' : 'deliverables'}`,
      `${full.handoffs.length} ${full.handoffs.length === 1 ? 'handoff' : 'handoffs'}`,
      `${full.events.length} timeline ${full.events.length === 1 ? 'event' : 'events'}`,
    ] : [`Job #${id} and all its tasks, deliverables and handoffs`];
    const invCount = full?.invoices.filter((i) => !i.deletedAt).length ?? 0;
    const yes = await confirmAction({
      title: `Delete ${full ? `${full.job.client} job` : `job #${id}`}?`,
      body: 'This permanently removes the job and its children.'
        + (invCount ? ` ${invCount} linked ${invCount === 1 ? 'invoice stays' : 'invoices stay'} in Invoicing (audit record retained).` : ' Any invoice records stay in Invoicing (audit record retained).')
        + " You can't undo this.",
      items,
      confirmLabel: 'Delete job',
    });
    if (!yes) return;
    const r = await delJson(`/api/dashboard/job/${id}`);
    if (!r) return;
    if (!r.ok) { const msg = failText(r, 'Job not deleted'); showToast(msg); announce(msg); return; }
    if (jobWs.open && openJobId === id) { drawerSwitching = true; openJobId = null; jobWs.close(); drawerSwitching = false; drawerStack.length = 0; }
    await load();
    const msg = `Deleted job for ${full?.job.client ?? `#${id}`}.`;
    showToast(msg);
    announce(msg);
    return;
  }
  const open = t.closest<HTMLElement>('[data-job-open]');
  if (open) { openJob(Number(open.dataset.jobOpen), open.dataset.jobFocus === 'handoff'); return; }
  if (t.closest('[data-job-new]')) { openNewJob(); return; }
  const jobLink = t.closest<HTMLElement>('[data-job-link]');
  if (jobLink) {
    const sep = jobLink.dataset.jobLink!.indexOf(':');
    const jid = Number(jobLink.dataset.jobLink!.slice(0, sep));
    const pkey = jobLink.dataset.jobLink!.slice(sep + 1);
    const r = await postJson(`/api/dashboard/job/${jid}/link-prospect`, { prospectKey: pkey });
    if (!r) return;
    if (!r.ok) { const msg = failText(r, 'Job not linked'); showToast(msg); announce(msg); return; }
    await load();
    if (openKey) void openItem(openKey, true);
    showToast('Job linked to prospect.');
    announce('Job linked to prospect.');
    return;
  }
  const fromClosed = t.closest<HTMLElement>('[data-job-from]');
  if (fromClosed) { openNewJob({ client: fromClosed.dataset.client, prospectKey: fromClosed.dataset.jobFrom || undefined }); return; }
  const fromProposal = t.closest<HTMLElement>('[data-proposal-job]');
  if (fromProposal) {
    if (fromProposal.getAttribute('aria-disabled') === 'true') return;
    fromProposal.setAttribute('aria-disabled', 'true');
    const pid = Number(fromProposal.dataset.proposalJob);
    const prop = (data?.proposals ?? []).find((x) => x.id === pid);
    try {
      await createJob({
        client: fromProposal.dataset.client, prospectKey: fromProposal.dataset.prospectKey,
        proposalId: pid, sprint: fromProposal.dataset.sprint,
        priceCents: Number(fromProposal.dataset.priceCents), startDate: etToday(Date.now()),
        ...(prop ? { country: prop.country ?? null, timezone: prop.timezone, currency: prop.currency, language: prop.language, phoneCode: prop.phoneCode ?? null, addressCountry: prop.addressCountry ?? null, asyncNote: prop.asyncNote ?? null } : {}),
      }, null);
    } finally { fromProposal.removeAttribute('aria-disabled'); }
    return;
  }
  const act = t.closest<HTMLElement>('[data-job-act]');
  if (act) {
    const [kind, value] = act.dataset.jobAct!.split(':');
    const id = act.dataset.jobId;
    if (kind === 'handoff') { openJob(Number(id), true); return; }
    if (kind === 'status') {
      const full = jobsOf(data).find((j) => j.job.id === Number(id));
      let autoCompleteTasks = false;
      if (value === 'Closed' || value === 'Delivered') {
        const open = full ? openTasksForCompletion(full.tasks, value) : [];
        if (open.length > 0) {
          const items = open.slice(0, 8).map((x) => `${x.title} (${x.status})`);
          if (open.length > 8) items.push(`…and ${open.length - 8} more open tasks`);
          const yes = await confirmAction({
            title: `${open.length} open ${open.length === 1 ? 'task remains' : 'tasks remain'}. Mark ${value}?`,
            body: `Completing this job requires finishing all tasks or auto-completing the remaining ones (recorded on the timeline).`,
            items,
            confirmLabel: `Auto-complete ${open.length} & mark ${value}`,
          });
          if (!yes) return;
          autoCompleteTasks = true;
        } else if (value === 'Closed') {
          const yes = await confirmAction({
            title: `Close ${full ? `${full.job.client} job` : 'this job'}?`,
            body: 'It moves to Closed and leaves active counts. Its tasks, deliverables, invoices and handoffs stay on record.',
            confirmLabel: 'Close job',
          });
          if (!yes) return;
        } else {
          const yes = await confirmAction({
            title: 'Mark this job delivered?',
            body: 'A review / follow-up task will be auto-scheduled for +7 days after delivery.',
            confirmLabel: 'Mark delivered',
          });
          if (!yes) return;
        }
      }
      await jobMutate(`/api/dashboard/job/${id}/status`, { status: value, ...(autoCompleteTasks ? { autoCompleteTasks: true } : {}) },
        value === 'Closed' ? 'Job closed.' : `Job marked ${value}.`,
        value === 'Closed' ? 'Job not closed' : 'Job status not saved');
      return;
    }
    if (kind === 'invoice' || kind === 'reissue') {
      const reissue = kind === 'reissue';
      const full = jobsOf(data).find((j) => j.job.id === Number(id));
      const asyncEl = jobWs.open ? document.getElementById('job-invoice-async-note') as HTMLTextAreaElement | null : null;
      const asyncPayload = asyncEl ? { asyncNote: asyncEl.value.trim() || null } : {};
      const label = value === 'deposit' ? 'Deposit' : 'Final';
      const doneMsg = full?.job.test
        ? `${reissue ? 'Re-issued ' : ''}${label} sample invoice created as a draft ($0 revenue impact). Open Invoicing to view.`
        : `${reissue ? 'Re-issued ' : ''}${label} invoice created as a draft. Approve it from Today or Invoicing.`;
      await jobMutate(`/api/dashboard/job/${id}/invoice`, { kind: value, ...(reissue ? { reissue: true } : {}), ...asyncPayload },
        doneMsg, 'Invoice not created');
      return;
    }
  }
  const deliv = t.closest<HTMLElement>('[data-deliv-act]');
  if (deliv) {
    const status = deliv.dataset.delivAct!;
    await jobMutate(`/api/dashboard/job/${deliv.dataset.jobId}/deliverable/${deliv.dataset.delivId}/status`, { status },
      status === 'Approved' ? 'Deliverable approved.' : status === 'Delivered' ? 'Deliverable marked delivered.' : 'Changes requested. It is back to Draft.');
    return;
  }
  const handoff = t.closest<HTMLElement>('[data-handoff-act]');
  if (handoff) {
    const status = handoff.dataset.handoffAct!;
    await jobMutate(`/api/dashboard/handoff/${handoff.dataset.handoffId}/status`, { status },
      status === 'Approved' ? 'Handoff approved.' : 'Handoff logged as sent.');
    return;
  }
  const changes = t.closest<HTMLElement>('[data-request-changes]');
  if (changes) {
    // A Draft deliverable has no back-to-Draft transition, so the request lands as a
    // revision task for the agent; the Draft stays unapproved until a new version arrives.
    const [jobId, delivId] = changes.dataset.requestChanges!.split(':');
    const full = jobsOf(data).find((j) => j.job.id === Number(jobId));
    const d = full?.deliverables.find((x) => x.id === Number(delivId));
    const title = `Revise deliverable: ${d ? `${d.type} - ${d.title} v${d.version}` : 'Draft deliverable'}`.slice(0, 160);
    await jobMutate(`/api/dashboard/job/${jobId}/task`,
      { title, owner: 'Agent', note: 'Marco requested changes. Add a new version of this deliverable; the current Draft stays unapproved.' },
      'Changes requested. A revision task is on the checklist for the agent.', 'Request not saved');
    return;
  }
  const approve = t.closest<HTMLElement>('[data-approve]');
  if (approve) {
    const [kind, a, b] = approve.dataset.approve!.split(':');
    if (kind === 'proposal') await jobMutate(`/api/dashboard/proposal/${a}/status`, { status: 'approved' }, 'Proposal approved. Create the job from the prospect drawer.');
    else if (kind === 'deliverable') await jobMutate(`/api/dashboard/job/${a}/deliverable/${b}/status`, { status: 'Approved' }, 'Deliverable approved.');
    else if (kind === 'invoice') await jobMutate(`/api/invoicing/${a}/status`, { status: 'sent' }, 'Invoice logged as sent.');
    else if (kind === 'handoff') await jobMutate(`/api/dashboard/handoff/${a}/status`, { status: 'Approved' }, 'Handoff approved.');
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target as HTMLElement;
  const done = t.closest<HTMLInputElement>('[data-job-task-done]');
  if (done) {
    const [jobId, taskId] = done.dataset.jobTaskDone!.split(':');
    await jobMutate(`/api/dashboard/job/${jobId}/task/${taskId}`, { status: done.checked ? 'done' : 'todo' }, done.checked ? 'Task done.' : 'Task back to To do.');
    jobWs.querySelector<HTMLElement>(`[data-job-task-done="${jobId}:${taskId}"]`)?.focus();
    return;
  }
  const taskSel = t.closest<HTMLSelectElement>('[data-job-task-status]');
  if (taskSel) {
    const [jobId, taskId] = taskSel.dataset.jobTaskStatus!.split(':');
    await jobMutate(`/api/dashboard/job/${jobId}/task/${taskId}`, { status: taskSel.value }, 'Task updated.');
    jobWs.querySelector<HTMLElement>(`[data-job-task-status="${jobId}:${taskId}"]`)?.focus();
  }
});

jobWs.addEventListener('submit', async (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('[data-job-form]');
  if (!form || form.dataset.busy) return;
  e.preventDefault();
  const kind = form.dataset.jobForm!;
  const jobId = form.dataset.jobId!;
  const fd = new FormData(form);
  const err = form.querySelector<HTMLElement>('.job-form-err')!;
  const go = form.querySelector<HTMLButtonElement>('button[type=submit]');
  const val = (n: string) => String(fd.get(n) ?? '').trim();
  err.textContent = '';
  form.dataset.busy = '1';
  if (go) go.disabled = true;
  try {
    if (kind === 'task') {
      if (!val('title')) { err.textContent = 'Give the task a title.'; return; }
      const ok = await jobMutate(`/api/dashboard/job/${jobId}/task`,
        { title: val('title'), owner: val('owner'), ...(val('due') ? { due: val('due') } : {}) }, 'Task added.', 'Task not added');
      if (ok) jobWs.querySelector<HTMLInputElement>('[data-job-form="task"] input[name="title"]')?.focus();
    } else if (kind === 'ga4') {
      const ok = await jobMutate(`/api/dashboard/job/${jobId}/ga4`, {
        measurementId: val('measurementId') || null, connected: fd.get('connected') === 'on',
        events: [0, 1, 2].map((i) => ({ name: val(`event${i}`), done: fd.get(`eventDone${i}`) === 'on' })),
      }, 'GA4 settings saved.', 'GA4 settings not saved');
      if (ok) jobWs.querySelector<HTMLElement>('#job-ga4-h')?.scrollIntoView({ block: 'start' });
    } else if (kind === 'deliverable') {
      if (!val('title')) { err.textContent = 'Give the deliverable a title.'; return; }
      if (!val('url') && !val('content')) { err.textContent = 'Add a link or paste the text. One of the two is needed.'; return; }
      const ok = await jobMutate(`/api/dashboard/job/${jobId}/deliverable`, {
        type: val('type'), title: val('title'),
        ...(val('url') ? { url: val('url') } : {}),
        ...(val('content') ? { content: val('content') } : {}),
        ...(val('version') ? { version: Number(val('version')) } : {}),
      }, 'Deliverable added as a Draft for approval.', 'Deliverable not added');
      if (ok) jobWs.querySelector<HTMLInputElement>('[data-job-form="deliverable"] input[name="title"]')?.focus();
    } else if (kind === 'handoff') {
      const r = await postJson(`/api/dashboard/job/${jobId}/handoff`,
        { override: fd.get('override') === 'on', summary: val('summary'), nextSteps: val('nextSteps') });
      if (!r) return;
      if (r.status === 409) {
        const body = r.body as { missing?: string[]; openTasks?: string[] };
        const missing = body.missing ?? [];
        const openTasks = body.openTasks ?? [];
        const parts = [
          missing.length ? `missing deliverables (${missing.join(', ')})` : '',
          openTasks.length ? `${openTasks.length} open ${openTasks.length === 1 ? 'task' : 'tasks'}` : '',
        ].filter(Boolean).join(' and ');
        err.textContent = parts
          ? `Not generated: ${parts}—resolve them above or tick the override.`
          : 'Not generated. Deliverables or tasks are still open. Resolve them above, or tick the override.';
        const sect = form.closest('.job-sect');
        let warn = sect?.querySelector<HTMLElement>('[data-handoff-missing]');
        if (!warn && sect && parts) {
          warn = document.createElement('p');
          warn.className = 'job-blocked';
          warn.dataset.handoffMissing = '';
          form.before(warn);
        }
        if (warn && parts) warn.textContent = `Handoff blocked: ${parts}.`;
        form.querySelector<HTMLInputElement>('input[name="override"]')?.focus();
        return;
      }
      if (!r.ok) { err.textContent = failText(r, 'Handoff not generated'); return; }
      await jobDone('Handoff generated as a Draft. Approve it here or from Today.');
      jobWs.querySelector<HTMLElement>('#job-handoff')?.scrollIntoView({ block: 'start' });
    }
  } finally {
    delete form.dataset.busy;
    if (go?.isConnected) go.disabled = false;
  }
});

// manual New job dialog
// Marketing Strategy is an internal/unconfirmed workflow template (no default price,
// kept completely off proposals). Marco must enter an agreed price in New job.
function setupMarketingUi() {
  const option = document.querySelector<HTMLOptionElement>('#job-new-sprint option[value="marketing"]');
  if (option) option.textContent = MARKETING_OPTION_LABEL;
  if (!$('job-new-marketing')) {
    const block = document.createElement('div');
    block.id = 'job-new-marketing';
    block.className = 'marketing-addon';
    block.hidden = true;
    block.innerHTML = `<p class="note"><strong>Internal/unconfirmed workflow:</strong> enter Marco's agreed price above; deliverables:</p><ul>${marketingDeliverables().map((d) => `<li>${esc(d)}</li>`).join('')}</ul>`;
    $('job-new-price-row').after(block);
  }
}
setupMarketingUi();
/**
 * 3.4 polish: inject the Proposal prospect picker and plain-English jargon hints
 * into existing dialogs via TS so dashboard.html stays comfortably under its 6,500 B cap.
 */
function setupJargonAndProposalUi() {
  const jForm = $('job-new-form') as HTMLFormElement;
  if (!document.getElementById('job-new-prospect-row')) {
    const row = document.createElement('label');
    row.id = 'job-new-prospect-row';
    row.className = 'field';
    row.innerHTML = '<span>Prospect <span class="hint">optional, links this job and prefills client</span></span><select id="job-new-prospect" name="prospectKey"></select>';
    const clientField = jForm.querySelector('.field');
    if (clientField) clientField.before(row);
    row.querySelector('select')?.addEventListener('change', (e) => {
      applyNewJobProspect((e.target as HTMLSelectElement).value || null);
    });
  }
  if (!document.getElementById('job-new-test-row')) {
    const testRow = document.createElement('label');
    testRow.id = 'job-new-test-row';
    testRow.className = 'switch job-check';
    testRow.innerHTML = '<input type="checkbox" name="test" id="job-new-test" /> <span>Sample / test job (excluded from revenue, insights, scorecards and invoicing)</span>';
    $('job-new-founding-row').after(testRow);
  }
  const pForm = $('proposal-form') as HTMLFormElement;
  if (!document.getElementById('proposal-prospect-row')) {
    const row = document.createElement('label');
    row.id = 'proposal-prospect-row';
    row.className = 'field';
    row.hidden = true;
    row.innerHTML = '<span>Prospect <span class="hint">links this draft to a prospect</span></span><select id="proposal-prospect"></select>';
    const firstField = pForm.querySelector('.field');
    if (firstField) firstField.before(row);
    row.querySelector('select')?.addEventListener('change', (e) => {
      proposalKey = (e.target as HTMLSelectElement).value;
      fillProposalFormFor(proposalKey);
    });
  }
  const attachAfter = (selector: string, text: string) => {
    const el = document.querySelector<HTMLElement>(selector);
    const field = el?.closest('.field, .switch');
    if (!field || field.nextElementSibling?.classList.contains('jargon-hint')) return;
    const h = document.createElement('p');
    h.className = 'hint jargon-hint';
    h.textContent = text;
    field.after(h);
  };
  const palQEl = document.getElementById('palette-q') as HTMLInputElement | null;
  if (palQEl) palQEl.placeholder = 'Search items or type > for commands';
  const palFoot = document.querySelector('.palette-foot');
  if (palFoot && !palFoot.textContent?.includes('commands')) {
    palFoot.innerHTML = '<kbd>↑</kbd><kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>&gt;</kbd> commands · <kbd>Esc</kbd> to close';
  }
}
setupJargonAndProposalUi();
function jobNewPrice() {
  const form = $<HTMLFormElement>('job-new-form');
  const sprint = (form.elements.namedItem('sprint') as HTMLSelectElement).value;
  const founding = (form.elements.namedItem('founding') as HTMLInputElement).checked;
  ($('job-new-founding-row') as HTMLElement).hidden = sprint !== 'discovery';
  ($('job-new-price-row') as HTMLElement).hidden = sprint !== 'marketing';
  const addon = document.getElementById('job-new-marketing');
  if (addon) addon.hidden = sprint !== 'marketing';
  const priceInput = form.elements.namedItem('price') as HTMLInputElement;
  const custom = Math.round(Number(priceInput.value) * 100);
  // Marketing Strategy is internal/unconfirmed and has no default price.
  const cents = sprint === 'marketing'
    ? (priceInput.value.trim() && Number.isFinite(custom) && custom > 0 ? custom : 0)
    : sprint === 'discovery' ? (founding ? 40000 : 60000) : sprint === 'design' ? 150000 : 90000;
  $('job-new-price').textContent = sprint === 'marketing'
    ? (cents > 0
      ? `Total $${(cents / 100).toLocaleString()} (internal/unconfirmed), 14-21 days, 50% upfront and 50% on delivery via Stripe Invoicing.`
      : "Internal/unconfirmed workflow—enter Marco's agreed price in USD (no default price).")
    : `Total $${(cents / 100).toLocaleString()}, 50% upfront and 50% on delivery via Stripe Invoicing.`;
  return cents;
}
let newJobProspectKey: string | null = null;
function applyNewJobProspect(pkey: string | null) {
  newJobProspectKey = pkey;
  const form = $<HTMLFormElement>('job-new-form');
  if (!pkey) { setAutofillBanner('job-new-autofill', form.querySelector('h2'), null); return; }
  const p = eff()?.prospects.find((x) => `prospect:${x.id}` === pkey) ?? null;
  if (!p) return;
  const noteText = data?.notes?.[pkey]?.text ?? null;
  const af = autofillJob({ prospect: p, noteText, today: etToday(Date.now()) });
  (form.elements.namedItem('client') as HTMLInputElement).value = af.values.client;
  const sprintEl = form.elements.namedItem('sprint') as HTMLSelectElement | null;
  if (sprintEl && af.sources.sprint) sprintEl.value = af.values.sprint;
  for (const k of ['country', 'timezone', 'currency', 'language', 'phoneCode', 'addressCountry', 'asyncNote'] as const) {
    const el = form.elements.namedItem(k) as HTMLInputElement | null;
    if (el && af.values[k]) el.value = String(af.values[k]);
  }
  const testEl = document.getElementById('job-new-test') as HTMLInputElement | null;
  if (testEl) testEl.checked = af.values.test;
  setAutofillBanner('job-new-autofill', form.querySelector('h2'), af.summary);
  jobNewPrice();
}
function openNewJob(prefill?: { client?: string; prospectKey?: string }) {
  const form = $<HTMLFormElement>('job-new-form');
  form.reset();
  jobNewStepper.reset();
  newJobProspectKey = prefill?.prospectKey ?? null;
  const sel = document.getElementById('job-new-prospect') as HTMLSelectElement | null;
  if (sel) {
    const all = eff()?.prospects ?? [];
    const list = all.filter((p) => st.showTest || !p.test || `prospect:${p.id}` === newJobProspectKey);
    sel.innerHTML = '<option value="">None (standalone job)</option>' + list.map((p) =>
      `<option value="prospect:${esc(p.id)}">${esc(p.name)}${p.test ? ' (Sample)' : ''} · ${esc(p.status)}</option>`).join('');
    sel.value = newJobProspectKey ?? '';
  }
  if (newJobProspectKey) applyNewJobProspect(newJobProspectKey);
  if (prefill?.client) (form.elements.namedItem('client') as HTMLInputElement).value = prefill.client;
  (form.elements.namedItem('startDate') as HTMLInputElement).value = etToday(Date.now());
  $('job-new-err').textContent = '';
  jobNewPrice();
  $<HTMLDialogElement>('job-new').showModal();
  (form.elements.namedItem('client') as HTMLInputElement).focus();
}
$('job-new-sprint').addEventListener('change', () => {
  jobNewPrice();
});
$('job-new-founding').addEventListener('change', jobNewPrice);
$('job-new-price-input').addEventListener('input', jobNewPrice);
const jobNewFormEl = $('job-new-form') as HTMLFormElement;
const jobFieldWrap = (name: string) => jobNewFormEl.querySelector<HTMLElement>(`[name="${name}"]`)?.closest<HTMLElement>('.field, .switch');
const jobNewStepper = attachModalStepper({
  dialog: $('job-new') as HTMLDialogElement,
  form: jobNewFormEl,
  errEl: $('job-new-err'),
  steps: [
    { label: 'Client & sprint', elements: [document.getElementById('job-new-prospect-row'), jobFieldWrap('client'), jobFieldWrap('sprint')] },
    { label: 'Pricing & start', elements: [document.getElementById('job-new-price-row'), document.getElementById('job-new-founding-row'), document.getElementById('job-new-marketing'), jobFieldWrap('startDate'), document.getElementById('job-new-price')] },
    { label: 'Options & remote', elements: [jobNewFormEl.querySelector<HTMLElement>('.intl-fold'), document.getElementById('job-new-test-row')] },
  ],
  validateStep(step) {
    if (step === 0) {
      const clientEl = jobNewFormEl.elements.namedItem('client') as HTMLInputElement;
      if (!clientEl.value.trim()) return { ok: false, msg: 'Name the client.', focusEl: clientEl };
      clientEl.removeAttribute('aria-invalid');
    }
    if (step === 1) {
      if (jobNewPrice() <= 0) return { ok: false, msg: 'Enter a price above $0 (Marketing Strategy has no default price).', focusEl: jobNewFormEl.elements.namedItem('price') as HTMLElement };
      const startEl = jobNewFormEl.elements.namedItem('startDate') as HTMLInputElement;
      if (!startEl.value) return { ok: false, msg: 'Pick a start date.', focusEl: startEl };
      startEl.removeAttribute('aria-invalid');
    }
    return { ok: true };
  },
});
jobNewFormEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const fd = new FormData(form);
  const client = String(fd.get('client') ?? '').trim();
  const err = $('job-new-err');
  const clientEl = form.elements.namedItem('client') as HTMLInputElement;
  const startEl = form.elements.namedItem('startDate') as HTMLInputElement;
  if (!client) { err.textContent = 'Name the client.'; clientEl.setAttribute('aria-invalid', 'true'); jobNewStepper.jumpToField(clientEl); return; }
  if (jobNewPrice() <= 0) { err.textContent = 'Enter a price above $0 (Marketing Strategy has no default price).'; jobNewStepper.jumpToField(form.elements.namedItem('price') as HTMLElement); return; }
  if (!fd.get('startDate')) { err.textContent = 'Pick a start date.'; startEl.setAttribute('aria-invalid', 'true'); jobNewStepper.jumpToField(startEl); return; }
  err.textContent = '';
  const go = $<HTMLButtonElement>('job-new-go');
  const testChecked = (document.getElementById('job-new-test') as HTMLInputElement | null)?.checked === true;
  await runSubmitMorph(go, async () => {
    await createJob({ client, sprint: fd.get('sprint'), priceCents: jobNewPrice(), startDate: fd.get('startDate'), test: testChecked, country:fd.get('country')||null,timezone:fd.get('timezone')||undefined,currency:fd.get('currency')||'USD',language:fd.get('language')||undefined,phoneCode:fd.get('phoneCode')||null,addressCountry:fd.get('addressCountry')||null,asyncNote:fd.get('asyncNote')||null, ...(newJobProspectKey ? { prospectKey: newJobProspectKey } : {}) }, err);
    return !err.textContent;
  }, announce, 'Job created.');
});

// ---------- Marco's note ----------
let noteKey = '';
let editingProspectNoteKey: string | null = null;
function prospectNotePrefill(key: string) {
  if (!key.startsWith('prospect:')) return null;
  const p = eff()?.prospects.find((x) => `prospect:${x.id}` === key) ?? null;
  return p ? autofillNotes(p, data?.notes?.[key]?.text).values : null;
}
function rerenderProspectNotes(key: string) {
  const el = document.querySelector<HTMLElement>(`#drawer-body [data-pnote-root="${CSS.escape(key)}"]`);
  const editing = editingProspectNoteKey === key;
  if (el) el.outerHTML = prospectNoteHtml(key, data?.notes?.[key], editing, editing ? prospectNotePrefill(key) : null);
}
function readProspectNoteForm(form: HTMLFormElement): string | null {
  const fd = new FormData(form);
  const fields: Record<string, string> = {};
  const legacy = fd.get('legacy');
  if (typeof legacy === 'string') fields.legacy = legacy;
  for (const s of PROSPECT_NOTE_SECTIONS) fields[s.key] = String(fd.get(s.key) ?? '');
  return serializeProspectNote(fields);
}
function openNote(key: string) {
  noteKey = key;
  ($('note-text') as HTMLTextAreaElement).value = data?.notes?.[noteKey]?.text ?? '';
  $('note-err').textContent = '';
  ($('note-del') as HTMLButtonElement).hidden = !data?.notes?.[noteKey];
  ($('note') as HTMLDialogElement).showModal();
  ($('note-text') as HTMLTextAreaElement).focus();
}
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const b = t.closest<HTMLElement>('[data-note-edit]');
  if (b) { openNote(b.dataset.noteEdit!); return; }
  const pe = t.closest<HTMLElement>('[data-pnote-edit]');
  if (pe) {
    editingProspectNoteKey = pe.dataset.pnoteEdit!;
    rerenderProspectNotes(editingProspectNoteKey);
    document.querySelector<HTMLTextAreaElement>(`#drawer-body [data-pnote-form="${CSS.escape(editingProspectNoteKey)}"] textarea`)?.focus();
    return;
  }
  if (t.closest('[data-pnote-cancel]')) {
    const k = editingProspectNoteKey;
    editingProspectNoteKey = null;
    if (k) rerenderProspectNotes(k);
    return;
  }
  const pc = t.closest<HTMLButtonElement>('[data-pnote-clear]');
  if (pc) {
    const form = pc.closest<HTMLFormElement>('[data-pnote-form]');
    const k = form?.dataset.pnoteForm;
    if (!k) return;
    pc.disabled = true;
    void fetch('/api/dashboard/note', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: k, text: null }) })
      .then(async (r) => {
        if (r.status === 401) { reauth(r); return; }
        const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string };
        if (!r.ok || !j.ok) { const err = form?.querySelector<HTMLElement>('[data-pnote-err]'); if (err) err.textContent = j.error ?? 'Not cleared. Try again.'; pc.disabled = false; return; }
        if (data?.notes) delete data.notes[k];
        editingProspectNoteKey = null;
        rerenderProspectNotes(k);
        showToast('Notes cleared.'); announce('Notes cleared.');
      })
      .catch(() => { const err = form?.querySelector<HTMLElement>('[data-pnote-err]'); if (err) err.textContent = 'Not cleared. Try again.'; pc.disabled = false; });
    return;
  }
  const cs = t.closest<HTMLElement>('[data-copy-script]');
  if (cs) {
    const script = extractSendScript(data?.notes?.[cs.dataset.copyScript!]?.text);
    if (!script) { showToast('Add an exact send script first.'); return; }
    void navigator.clipboard.writeText(script)
      .then(() => { showToast('Send script copied.'); announce('Send script copied.'); })
      .catch(() => { showToast('Copy was blocked by the browser. Select the script and copy manually.'); });
    return;
  }
  const csf = t.closest<HTMLElement>('[data-copy-script-form]');
  if (csf) {
    const form = csf.closest<HTMLFormElement>('[data-pnote-form]');
    const ta = form?.elements.namedItem('script') as HTMLTextAreaElement | null;
    const script = (ta?.value ?? '').trim();
    if (!script) { showToast('Add an exact send script first.'); return; }
    void navigator.clipboard.writeText(script)
      .then(() => { showToast('Send script copied.'); announce('Send script copied.'); })
      .catch(() => { ta?.select(); showToast('Copy was blocked by the browser. Select the script and copy manually.'); });
  }
});
document.addEventListener('input', (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('[data-pnote-form]');
  if (!form) return;
  const serialized = readProspectNoteForm(form);
  const len = (serialized ?? '').length;
  const countEl = form.querySelector<HTMLElement>('[data-pnote-count]');
  if (countEl) countEl.textContent = `${len} / ${NOTE_TEXT_MAX} characters`;
  const warnEl = form.querySelector<HTMLElement>('[data-pnote-warnings]');
  if (warnEl) {
    const fd = new FormData(form);
    const fields: Record<string, string> = { legacy: String(fd.get('legacy') ?? '') };
    for (const sec of PROSPECT_NOTE_SECTIONS) fields[sec.key] = String(fd.get(sec.key) ?? '');
    const warnings = prospectNoteFormatWarnings(fields);
    warnEl.innerHTML = warnings.length ? `<p class="pnote-warn-h">Format check</p><ul>${warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : '';
  }
  const copyBtn = form.querySelector<HTMLButtonElement>('[data-copy-script-form]');
  const scriptVal = ((form.elements.namedItem('script') as HTMLTextAreaElement | null)?.value ?? '').trim();
  if (copyBtn) { copyBtn.disabled = !scriptVal; copyBtn.setAttribute('aria-disabled', String(!scriptVal)); }
});
document.addEventListener('submit', async (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('[data-pnote-form]');
  if (!form) return;
  e.preventDefault();
  const k = form.dataset.pnoteForm!;
  const err = form.querySelector<HTMLElement>('[data-pnote-err]')!;
  const text = readProspectNoteForm(form);
  if (text && text.length > NOTE_TEXT_MAX) { err.textContent = `note is too long (max ${NOTE_TEXT_MAX} characters)`; return; }
  err.textContent = '';
  const go = form.querySelector<HTMLButtonElement>('button[type=submit]');
  if (go) go.disabled = true;
  try {
    const r = await fetch('/api/dashboard/note', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: k, text }) });
    if (r.status === 401) { reauth(r); return; }
    const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; note?: { key: string; text: string; updatedAt: number } | null };
    if (!r.ok || !j.ok) { err.textContent = j.error ?? 'Not saved. Try again.'; return; }
    if (data) { data.notes ??= {}; if (j.note) data.notes[k] = j.note; else delete data.notes[k]; }
    editingProspectNoteKey = null;
    rerenderProspectNotes(k);
    const msg = text ? 'Notes saved.' : 'Notes cleared.';
    showToast(msg); announce(msg);
  } catch {
    err.textContent = 'Not saved. Try again.';
  } finally {
    if (go?.isConnected) go.disabled = false;
  }
});
async function saveNote(text: string | null) {
  const r = await fetch('/api/dashboard/note', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: noteKey, text }) });
  if (r.status === 401) { reauth(r); return; }
  const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; note?: { key: string; text: string; updatedAt: number } | null };
  if (!r.ok || !j.ok) { $('note-err').textContent = j.error ?? 'Not saved. Try again.'; return; }
  if (data) { data.notes ??= {}; if (j.note) data.notes[noteKey] = j.note; else delete data.notes[noteKey]; }
  ($('note') as HTMLDialogElement).close();
  if (openKey === noteKey) void openItem(noteKey);
  announce(text ? 'Note saved.' : 'Note deleted.');
}
$('note-form').addEventListener('submit', (e) => { e.preventDefault(); void saveNote(($('note-text') as HTMLTextAreaElement).value); });
$('note-del').addEventListener('click', () => void saveNote(null));

// ---------- search and commands (Ctrl K / Cmd K) ----------
const pal = $<HTMLDialogElement>('palette');
const palQ = $<HTMLInputElement>('palette-q');
const palList = $<HTMLUListElement>('palette-list');
interface Cmd { id: string; label: string; hint: string; hay: string; live: number; quick?: boolean; run: () => void }
let palItems: Cmd[] = [];
let palIdx = 0;
let palOpener: HTMLElement | null = null;
function commands(): Cmd[] {
  const out: Cmd[] = [];
  const s = eff();
  const vis = <T extends { test: boolean }>(xs: T[]) => (st.showTest ? xs : xs.filter((x) => !x.test));
  const item = (key: string, label: string, hint: string, extra: string, live = 0) =>
    ({ id: key, label, hint, hay: `${label} ${hint} ${extra}`, live, run: () => { location.hash = key; } });
  if (s) {
    for (const c of vis(s.communications)) out.push(item(`comm:${c.id}`, `${c.who ?? 'Unknown'}: ${c.title}`, `Message · ${statusText(c.status)}`, c.channel ?? '', c.status === "Awaiting Marco's approval" ? 3 : c.status === 'Follow-up required' ? 2 : 0));
    for (const p of vis(s.prospects)) out.push(item(`prospect:${p.id}`, p.name, `Prospect · ${p.status}`, `${p.area ?? ''} ${p.note ?? ''} ${p.contact ?? ''}`, p.status === 'Recommended' ? 1 : 0));
    for (const p of vis(s.projects)) out.push(item(`project:${p.id}`, p.title, `Project · ${p.stage}`, p.client ?? '', p.stage === 'Active' ? 1 : 0));
    for (const c of s.scorecards) out.push(item(`scorecard:${c.week}`, `Scorecard, week of ${fmtDay(c.week)}`, 'Scorecard', c.week));
    for (const f of vis(s.shelf ?? [])) out.push(item(`file:${f.id}`, f.title, `File · ${f.group}`, f.source ?? ''));
  }
  for (const full of jobsOf(data)) {
    if (!st.showTest && full.job.test) continue;
    const blocked = full.tasks.some((t) => t.status === 'blocked') || full.job.status === 'Blocked';
    out.push({ id: `job:${full.job.id}`, label: `${full.job.client} job${full.job.test ? ' (Sample)' : ''}`, hint: `Job · ${full.job.status} · ${nextLine(full)}`,
      hay: `${full.job.client} job ${full.job.sprint} ${full.job.status}${full.job.test ? ' sample test' : ''}`, live: blocked ? 3 : full.job.status !== 'Closed' ? 1 : 0,
      run: () => openJob(full.job.id) });
  }
  for (const inv of data?.invoices ?? []) {
    if (!st.showTest && inv.test) continue;
    const overdue = inv.status === 'sent' && inv.dueDate < etToday(Date.now());
    out.push({ id: `invoice:${inv.id}`, label: `${inv.number} · ${inv.client}${inv.test ? ' (Sample)' : ''}`, hint: `Invoice · ${inv.status} · $${(inv.amountCents / 100).toLocaleString()} · due ${fmtDay(inv.dueDate)}`,
      hay: `${inv.number} ${inv.client} invoice ${inv.status}${inv.test ? ' sample test' : ''}`, live: overdue ? 3 : inv.status === 'draft' ? 2 : 0,
      run: () => { location.href = `/invoicing#inv-${inv.id}`; } });
  }
  for (const b of data?.bots ?? []) {
    out.push({ id: `bot:${b.key}`, label: b.name, hint: `Bot · ${b.title} · ${b.status}${b.lastSeen ? ` · last seen ${b.lastSeen}` : ''}`,
      hay: `${b.name} ${b.title} bot ${b.status}`, live: b.status === 'waiting' || b.status === 'error' || b.status === 'blocked' ? 2 : b.status === 'working' ? 1 : 0,
      run: () => { location.href = '/'; } });
  }
  const cmd = (id: string, label: string, hint: string, run: () => void, quick = false) =>
    out.push({ id: `cmd:${id}`, label, hint: `Command · ${hint}`, hay: `${label} ${hint} command`, live: 0, quick, run });
  for (const e of data?.activity ?? []) {
    if (e.deletedAt || (!st.showTest && e.test)) continue;
    out.push({ id: `activity:${e.id}`, label: e.title,
      hint: `Activity · ${ACTIVITY_TYPE_LABELS[e.type]} · ${e.channel} · ${ACTIVITY_STATUS_LABELS[e.status]} · ${fmtDay(e.date)}`,
      hay: `${e.title} activity ${ACTIVITY_TYPE_LABELS[e.type]} ${e.channel} ${ACTIVITY_STATUS_LABELS[e.status]} ${e.relatedLabel ?? ''} ${e.response ?? ''} ${e.details ?? ''}${e.test ? ' sample test' : ''}`,
      live: e.status === 'scheduled' || e.status === 'draft' ? 1 : 0,
      run: () => { location.hash = `activity:${e.id}`; } });
  }
  cmd('add-prospect', 'Add prospect…', 'create a new prospect', () => { boardApi.openAddProspect(); }, true);
  cmd('generate-proposal', 'Generate proposal…', 'draft a sprint proposal for a prospect', () => { openProposal(openKey?.startsWith('prospect:') ? openKey : ''); }, true);
  cmd('new-invoice', 'New invoice…', 'open invoicing and start a draft', () => { location.href = '/invoicing#new'; }, true);
  cmd('log-message', 'Log message…', 'write or record a sent message', () => { openCompose(openKey ?? undefined); }, true);
  cmd('log-activity', 'Log activity…', 'post, outreach, reply, matching intro, business event', () => openActivity(), true);
  cmd('today', 'Go to Today', 'approval inbox', () => { location.hash = 'today'; });
  cmd('work', 'Go to Work', 'prospects, projects, jobs', () => { location.hash = 'work'; });
  cmd('messages', 'Go to Messages', 'client messages', () => { st.msgView = 'list'; location.hash = 'messages'; });
  cmd('applications', 'Go to Applications', 'incoming /apply queue and reviews', () => { st.tab = 'messages'; st.msgView = 'applications'; if (location.hash === '#applications') render(); else location.hash = 'applications'; void loadApplications(); });
  cmd('activity', 'Go to Activity log', 'posts, outreach, replies, matching, business events', () => { st.tab = 'messages'; st.msgView = 'activity'; if (location.hash === '#messages') render(); else location.hash = 'messages'; });
  cmd('scorecards', 'Go to Scorecards', 'revenue and weeks', () => { location.hash = 'scorecards'; });
  cmd('insights', 'Go to Insights & strategy', 'funnel, audits and recommendations', () => { location.hash = 'scorecards'; });
  cmd('export-all-csv', 'Export all CSVs', 'prospects, jobs, messages, activity, invoices, scorecards', () => { void runExport('all'); });
  cmd('new-job', 'New job…', 'start a job', () => openNewJob());
  cmd('founding', 'Founding spots', 'founding $400 discovery first 3 signed paid', () => { location.hash='scorecards'; });
  cmd('invoicing', 'Open invoicing', 'invoices and letters', () => { location.href = '/invoicing'; });
  cmd('alerts', 'Open alerts', 'notifications', () => { renderNotifs(); if (!notifDlg.open) notifDlg.showModal(); $('notifs-title').focus(); });
  cmd('bench', 'Go to bench', 'parked prospects', () => { st.boardKind='prospect'; st.workView='list'; st.prospectStatus='Recommended'; location.hash='work'; render(); });
  cmd('due', 'Due today', 'Iggy queue', () => { location.hash='today'; });
  cmd('shortcuts', 'Keyboard shortcuts', 'j k move, Enter open, ? help', () => { showToast('j/k move · Enter open · e edit next step · s snooze · ? shortcuts · Cmd+K commands'); });
  cmd('sync', 'Sync today', 'refresh Virtual Office records', () => { document.querySelector<HTMLElement>('[data-sync-today]')?.click(); });
  cmd('files', 'Reference files', 'shelf', () => openFiles());
  cmd('goal', 'Edit revenue goal…', 'stretch target', () => openGoal());
  return out;
}
function palRender() {
  palItems = rankPaletteCommands(commands(), palQ.value);
  palIdx = Math.min(palIdx, Math.max(0, palItems.length - 1));
  palList.innerHTML = palItems.length
    ? palItems.map((c, i) => `<li role="option" id="pal-${i}" aria-selected="${i === palIdx}" data-i="${i}"><span class="pal-label">${esc(c.label)}</span><span class="pal-hint">${esc(c.hint)}</span></li>`).join('')
    : `<li class="pal-empty" role="presentation">Nothing matches "${esc(palQ.value)}".</li>`;
  palQ.setAttribute('aria-activedescendant', palItems.length ? `pal-${palIdx}` : '');
  palList.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function openPalette() {
  if (pal.open) return;
  closeOverlays();
  drawerStack.length = 0;
  palOpener = document.activeElement as HTMLElement | null;
  palQ.value = '';
  palIdx = 0;
  palRender();
  pal.showModal();
  palQ.focus();
}
function runPal(i: number) {
  const c = palItems[i];
  if (!c) return;
  pal.close();
  c.run();
}
palQ.addEventListener('input', () => { palIdx = 0; palRender(); });
palQ.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); palIdx = Math.min(palItems.length - 1, palIdx + 1); palRender(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); palIdx = Math.max(0, palIdx - 1); palRender(); }
  else if (e.key === 'Home') { e.preventDefault(); palIdx = 0; palRender(); }
  else if (e.key === 'End') { e.preventDefault(); palIdx = Math.max(0, palItems.length - 1); palRender(); }
  else if (e.key === 'Enter') { e.preventDefault(); runPal(palIdx); }
});
palList.addEventListener('click', (e) => {
  const li = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
  if (li) runPal(Number(li.dataset.i));
});
pal.addEventListener('close', () => {
  // if the command did not move focus somewhere new (a drawer, a dialog), go back
  requestAnimationFrame(() => { if (!drawer.open && !goalDlg.open && !logDlg.open && !fruleDlg.open && palOpener?.isConnected && (document.activeElement === document.body || !document.activeElement)) palOpener.focus(); });
});
$('open-palette').addEventListener('click', openPalette);
document.addEventListener('keydown', (e) => {
  if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey) && !e.altKey) { e.preventDefault(); openPalette(); return; }
  const tag = (e.target as HTMLElement).tagName;
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && !document.querySelector('dialog[open]')) { e.preventDefault(); openPalette(); }
});


// 3.4.23 interaction depth: keyboard flow, inline stage, bulk, thread jump
async function moveProspect(key: string, status: string, prev: string) {
  const r = await postJson('/api/dashboard/card', { key, op: 'move', status, clientId: newClientId() });
  if (!r) return false;
  if (!r.ok) { showToast(failText(r, 'Not moved')); return false; }
  await load();
  showToast(`Moved to ${status}.`, { label: 'Undo', run: () => void moveProspect(key, prev, status) });
  return true;
}
document.addEventListener('change', (e) => {
  const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-inline-stage]');
  if (sel) { const prev = sel.dataset.prev ?? sel.value; void moveProspect(sel.dataset.inlineStage!, sel.value, prev); return; }
  const bulk = (e.target as HTMLElement).closest<HTMLInputElement>('[data-bulk-select]');
  if (bulk) {
    // Selection lives in state, not just the DOM, so it survives grid pages and re-renders.
    const key = bulk.dataset.bulkSelect!;
    const cur = new Set(st.bulkSelected ?? []);
    if (bulk.checked) cur.add(key); else cur.delete(key);
    st.bulkSelected = [...cur];
    const bar = document.querySelector<HTMLElement>('[data-bulk-bar]');
    if (bar) { bar.hidden = !cur.size; const c = bar.querySelector('[data-bulk-count]'); if (c) c.textContent = `${cur.size} selected`; }
  }
});
document.addEventListener('focusin', (e) => {
  const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-inline-stage]');
  if (sel) sel.dataset.prev = sel.value;
});
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const jump = t.closest<HTMLElement>('[data-thread-jump]');
  if (jump) { e.preventDefault(); const fold = document.querySelector<HTMLDetailsElement>(`[data-thread-fold="${CSS.escape(jump.dataset.threadJump!)}"]`); if (fold) { fold.open = true; fold.scrollIntoView({ block: 'start' }); fold.querySelector<HTMLElement>('summary')?.focus(); } return; }
  const latest = t.closest<HTMLElement>('[data-thread-latest]');
  if (latest) { const fold = document.querySelector<HTMLDetailsElement>(`[data-thread-fold="${CSS.escape(latest.dataset.threadLatest!)}"]`); const msgs = fold?.querySelectorAll('.thread-msg'); msgs?.[msgs.length - 1]?.scrollIntoView({ block: 'center' }); return; }
  const prop = t.closest<HTMLElement>('[data-proposal-for]');
  if (prop) { openProposal(prop.dataset.proposalFor ?? ''); return; }
  const bulkStage = t.closest<HTMLElement>('[data-bulk-stage]');
  if (bulkStage) {
    const keys = [...(st.bulkSelected ?? [])];
    void (async () => { for (const k of keys) await postJson('/api/dashboard/card', { key: k, op: 'move', status: bulkStage.dataset.bulkStage, clientId: newClientId() }); st.bulkSelected = []; await load(); showToast(`${keys.length} moved to ${bulkStage.dataset.bulkStage}.`); })();
    return;
  }
  if (t.closest('[data-bulk-clear]')) { st.bulkSelected = []; document.querySelectorAll<HTMLInputElement>('[data-bulk-select]').forEach((x) => { x.checked = false; }); const bar = document.querySelector<HTMLElement>('[data-bulk-bar]'); if (bar) bar.hidden = true; }
});
document.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (['INPUT','TEXTAREA','SELECT'].includes(tag) || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
  const cards = [...document.querySelectorAll<HTMLElement>('#panel .kcard-link, #panel .inbox-open, #panel .thread-summary')];
  const idx = cards.indexOf(document.activeElement as HTMLElement);
  if (e.key === 'j' || e.key === 'k') { e.preventDefault(); const n = e.key === 'j' ? Math.min(cards.length - 1, idx + 1) : Math.max(0, idx - 1); cards[n]?.focus(); }
  else if (e.key === '?') { e.preventDefault(); showToast('j/k move · Enter open · e edit next step · s snooze · Cmd+K commands'); }
  else if (e.key === 'e') { const sel = document.querySelector<HTMLSelectElement>('[data-inline-stage]'); if (sel) { e.preventDefault(); sel.focus(); } }
  else if (e.key === 's') { const snooze = document.querySelector<HTMLButtonElement>('[data-tap="snooze"]'); if (snooze) { e.preventDefault(); snooze.click(); } }
});

// ---------- the revenue goal ----------
const goalDlg = $<HTMLDialogElement>('goal');
const goalForm = $<HTMLFormElement>('goal-form');
let goalOpener: HTMLElement | null = null;
function openGoal() {
  if (drawer.open) closeDrawer();
  goalOpener = document.activeElement as HTMLElement | null;
  const g = data?.goal;
  $<HTMLInputElement>('goal-amount').value = g ? String(g.amount) : '5000';
  $<HTMLInputElement>('goal-date').value = g?.date ?? '2027-06-30';
  $('goal-err').textContent = '';
  goalDlg.showModal();
  $<HTMLInputElement>('goal-amount').focus();
}
// every dialog: Close buttons and the backdrop close it (each dialog's close event puts focus back)
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement, d = t.closest('dialog');
  if (!d) return;
  if (t.closest('[data-close]')) { d.close(); return; }
  // Clicking out closes: backdrop clicks target the dialog, but clicks on the
  // dialog's own padding (outside the visible box) target inner wrappers, so
  // compare against the box rect instead of the event target alone.
  const box = d.firstElementChild?.getBoundingClientRect();
  const r = d.getBoundingClientRect();
  const outside = (b: DOMRect) => e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom;
  if (t === d || (box && outside(box) && !outside(r))) d.close();
});
document.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-goal-edit]')) openGoal(); });
goalDlg.addEventListener('close', () => {
  // a save re-renders the panel before this event runs, so an Edit goal opener is found again
  const o = goalOpener;
  goalOpener = null;
  const back = o?.isConnected ? o : o?.matches('[data-goal-edit]') ? document.querySelector<HTMLElement>('#panel [data-goal-edit]') : null;
  (back ?? $('panel')).focus();
});
goalForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('goal-err');
  const input = { amount: $<HTMLInputElement>('goal-amount').value.trim(), date: $<HTMLInputElement>('goal-date').value };
  const v = parseGoalInput(input);
  const amountEl = $<HTMLInputElement>('goal-amount'), dateEl = $<HTMLInputElement>('goal-date');
  amountEl.removeAttribute('aria-invalid'); dateEl.removeAttribute('aria-invalid');
  if (!v.ok) {
    err.textContent = v.error.startsWith('amount') ? 'Use a whole dollar amount from 1 to 1,000,000.' : 'Pick a real date.';
    (v.error.startsWith('amount') ? amountEl : dateEl).setAttribute('aria-invalid', 'true');
    (v.error.startsWith('amount') ? amountEl : dateEl).focus();
    return;
  }
  err.textContent = '';
  const saveBtn = goalForm.querySelector<HTMLButtonElement>('button[type="submit"]');
  const ok = await runSubmitMorph(saveBtn, async () => {
    const r = await postJson('/api/dashboard/goal', v.value, 'PUT');
    if (!r) return false;
    const body = r.body as { error?: string; goal: NonNullable<DashboardResponse['goal']> };
    if (!r.ok) { err.textContent = failText(r, 'Not saved'); return false; }
    if (data) data.goal = body.goal;
    return true;
  }, announce, 'Goal saved.');
  if (!ok) return;
  err.textContent = '';
  goalDlg.close();
  render();
  announce(`Goal saved: $${v.value.amount.toLocaleString('en-US')} by ${fmtDay(v.value.date)}.`);
});

// ---------- 2.1: one-tap logging ----------
const logDlg = $<HTMLDialogElement>('log');
const fruleDlg = $<HTMLDialogElement>('frule');
let logKey: string | null = null;
let logOpener: { key: string | null; el: HTMLElement | null } = { key: null, el: null };

/** The file's own status for a row (before taps), for the drawer's "files say" line. */
function fileStatus(key: string): string | null {
  const s = data?.snapshot;
  if (!s) return null;
  const i = key.indexOf(':'), kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'comm') return s.communications.find((x) => x.id === id)?.status ?? null;
  if (kind === 'prospect') return s.prospects.find((x) => x.id === id)?.status ?? null;
  if (kind === 'project') return s.projects.find((x) => x.id === id)?.stage ?? null;
  return null;
}
/** 2.2: the drawer's brief check, conflict compare and Move to / Edit / Delete. */
function drawerCard(key: string): string {
  if (key.startsWith('comm:')) return `<div class="card-acts"><div class="row-btns act-row drawer-primary"><button type="button" class="btn btn-sm btn-primary" data-log="${esc(key)}" aria-haspopup="dialog">Log</button></div></div>`;
  const f = eff() ? rowOf(eff()!, key) : null;
  if (!f) return '';
  const chk = f.kind === 'prospect' && (f.row as { check?: unknown }).check ? checkFact(f.row as never) : null;
  const row = f.row as { status?: string; stage?: string; name?: string; title?: string; client?: string | null };
  const jobHtml = prospectJobSectionHtml(key, f.kind, row, jobsOf(data), data?.proposals ?? []);
  const snap = eff();
  const threadRecords = snap ? buildMessageRecords(snap, data, true).records.filter((r) =>
    r.prospectKey === key || r.key === key || (row.client && r.recipient.toLowerCase() === row.client.toLowerCase()) ||
    ((row.name || row.title) && r.recipient.toLowerCase() === String(row.name ?? row.title).toLowerCase())) : [];
  const sendsHtml = messageThreadHtml(threadRecords);
  return `${chk ? `<p class="note"><strong>${esc(chk[0])}:</strong> ${esc(chk[1])}</p>` : ''}${cardDrawer(f.kind, f.row, st.board?.cards.get(key))}${sendsHtml}${jobHtml}${f.kind === 'prospect' ? proposalHtml(key) : ''}`;
}
const historyPages = new Map<string, number>();
function auditRowsFor(key: string): HistoryRow[] {
  return (data?.cards ?? []).filter((o) => o.key === key && !o.undoneAt).flatMap((o) => [
    ...('name' in o.value ? [`${String(o.base.name ?? o.title ?? 'Previous name')} \u2192 ${String(o.value.name)}`] : []),
    ...('nextStep' in o.value || 'nextStepDue' in o.value ? [`Next step: ${String(o.base.nextStep ?? 'None')} \u2192 ${String(o.value.nextStep ?? o.base.nextStep ?? 'None')}${o.value.nextStepDue ? ` (due ${String(o.value.nextStepDue)})` : ''}`] : []),
  ].map((label) => ({ label, at: o.at })));
}
function drawerLogHtml(key: string, name: string): string {
  const onBoard = key.startsWith('prospect:') || key.startsWith('project:');
  const audit = prospectHistoryHtml(key, auditRowsFor(key), historyPages.get(key) ?? 0);
  return audit + drawerLog(key, fileStatus(key), applied?.logs.get(key), data?.taps ?? [], name, !onBoard);
}
document.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-history-page]');
  if (!btn || btn.disabled) return;
  const key = btn.dataset.historyKey!;
  historyPages.set(key, Number(btn.dataset.historyPage));
  const root = btn.closest<HTMLElement>('[data-history-root]');
  if (root) {
    root.outerHTML = prospectHistoryHtml(key, auditRowsFor(key), historyPages.get(key) ?? 0);
    document.querySelector<HTMLElement>(`[data-history-root="${CSS.escape(key)}"] .pager-count`)?.focus?.();
    const next = document.querySelector<HTMLButtonElement>(`[data-history-root="${CSS.escape(key)}"] [data-history-page]:not([disabled])`);
    next?.focus();
  }
});
function refreshOpenViews() {
  render();
  if (openKey && drawer.open) {
    const info = itemInfo(eff(), openKey);
    $('drawer-info').innerHTML = (info ? infoHtml(info) + drawerCard(openKey) : '') + (info ? drawerLogHtml(openKey, info.title) : '');
    renderDrawerFoot(openKey);
  }
  if (logKey && logDlg.open) { const l = logDlg.querySelector<HTMLElement>('[data-log-list]'); if (l) l.innerHTML = tapList(data?.taps ?? [], logKey); }
}
/** Hours already logged for a week, across every project (the sheet's running total). */
const weekHours = (week: string) => (data?.taps ?? []).filter((t) => t.kind === 'hours' && !t.undoneAt && (t.value as { week: string }).week === week).reduce((a, t) => a + (t.value as { hours: number }).hours, 0)
  + (data?.tapsOlder?.hours ?? []).filter((h) => h.week === week).reduce((a, h) => a + h.hours, 0);

function openLog(key: string, el: HTMLElement | null) {
  const info = itemInfo(eff(), key);
  if (!info) return;
  logKey = key;
  logOpener = { key, el };
  $('log-title').textContent = info.title;
  $('log-body').innerHTML = logSheet(key, info.title, tapsOffered(key, eff()), Date.now(), weekHours);
  const l = logDlg.querySelector<HTMLElement>('[data-log-list]');
  if (l) l.innerHTML = tapList(data?.taps ?? [], key);
  logDlg.showModal();
  (logDlg.querySelector<HTMLElement>('.tap-btn, .log-form input') ?? $('log-title')).focus();
}
logDlg.addEventListener('close', () => {
  const o = logOpener;
  logKey = null;
  logOpener = { key: null, el: null };
  // the panel or the drawer may have re-rendered, so find the Log button again by its key
  const scope = drawer.open ? drawer : document;
  const back = (o.key && scope.querySelector<HTMLElement>(`[data-log="${CSS.escape(o.key)}"]`)) || (o.el?.isConnected ? o.el : null) || (drawer.open ? $('drawer-title') : $('panel'));
  back.focus();
});
logDlg.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement | HTMLSelectElement;
  const form = t.closest<HTMLFormElement>('[data-form="hours"]');
  if (!form) return;
  const hint = form.querySelector<HTMLElement>('[data-hours-hint]')!;
  const byWeek = JSON.parse(hint.dataset.weekHours ?? '{}') as Record<string, number>;
  const week = (form.elements.namedItem('week') as HTMLSelectElement).value;
  hint.textContent = hoursHint(byWeek[week] ?? 0, Number((form.elements.namedItem('hours') as HTMLInputElement).value));
});
logDlg.addEventListener('change', (e) => { if ((e.target as HTMLElement).matches('select')) e.target!.dispatchEvent(new Event('input', { bubbles: true })); });
logDlg.addEventListener('submit', (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('[data-form]');
  if (!form || !logKey) return;
  e.preventDefault();
  // Levi P2: one request at a time; Save stays disabled until the office answers
  if (form.dataset.busy) return;
  const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value.trim();
  const save = form.querySelector<HTMLButtonElement>('button[type=submit]');
  form.dataset.busy = '1';
  if (save) save.disabled = true;
  const done = () => { delete form.dataset.busy; if (save) save.disabled = false; };
  if (form.dataset.form === 'hours') void postTap(logKey, 'hours', { hours: val('hours'), week: val('week') }, form).finally(done);
  else void postTap(logKey, 'paid', { amount: val('amount'), date: val('date') }, form).finally(done);
});

// the toast: what just happened, with one action (Undo, Retry) for 10 seconds (longer while it has focus)
const toast = $('toast');
let toastAct: { label: string; run: () => void } | null = null;
let toastTimer = 0;
function showToast(msg: string, act: { label: string; run: () => void } | null = null, focus = false) {
  toastAct = act;
  $('toast-msg').textContent = msg;
  $('toast-undo').hidden = !act;
  $('toast-undo').textContent = act?.label ?? '';
  toast.hidden = false;
  if (act && focus) $('toast-undo').focus();
  clearTimeout(toastTimer);
  const hide = () => { if (toast.contains(document.activeElement)) { toastTimer = window.setTimeout(hide, 2000); return; } toast.hidden = true; toastAct = null; };
  toastTimer = window.setTimeout(hide, UNDO_TOAST_MS);
}
$('toast-undo').addEventListener('click', () => { const a = toastAct; toast.hidden = true; toastAct = null; a?.run(); });

/** 2.2: the one save helper. Same-origin JSON; a 401 goes to sign-in or unlock; null means it did. */
async function postJson(url: string, body?: unknown, method = 'POST'): Promise<Saved | null> {
  // Writes never retry into an open quota circuit; they fail plainly, unsaved.
  if (method !== 'GET' && quotaOpen()) return { ok: false, status: 503, body: { error: QUOTA_WRITE_MESSAGE } };
  try {
    const r = await fetch(url, { method, credentials: 'same-origin', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
    if (r.status === 401) { reauth(r); return null; }
    const parsed = await r.json().catch(() => ({}));
    if (isQuotaBody(parsed)) noteQuota(parsed);
    return { ok: r.ok, status: r.status, body: parsed };
  } catch { return { ok: false, status: 0, body: { error: 'the office did not answer' } }; }
}
const delJson = (url: string) => postJson(url, undefined, 'DELETE');

const describe = (key: string, kind: TapKind) => `${TAP_LABEL[kind]} logged for ${itemInfo(eff(), key)?.title ?? 'that item'}.`;
/**
 * Levi P2: every tap carries an id made here. A retry of the same tap (a double click, a lost
 * answer) sends the same id, and the office returns the first result instead of logging twice.
 * The id is dropped once the office answers; it is kept only when the request never got through.
 */
const pendingIds = new Map<string, string>();
async function postTap(key: string, kind: TapKind, extra: Record<string, string> = {}, form: HTMLFormElement | null = null) {
  const err = form ? $('log-err') : null;
  const fromSheet = logDlg.open;
  // 2.2: the office checks the value (one copy of the rules, parseTapInput); its error shows here as before
  const sig = `${key}|${kind}|${JSON.stringify(extra)}`;
  const clientId = pendingIds.get(sig) ?? newClientId();
  pendingIds.set(sig, clientId);
  if (err) err.textContent = 'Saving…';
  {
    const r = await postJson('/api/dashboard/tap', { key, kind, ...extra, clientId });
    if (!r) return;
    if (r.status) pendingIds.delete(sig);
    const body = r.body;
    if (!r.ok) {
      const msg = failText(r, 'Not logged');
      if (err) { err.textContent = msg; form?.querySelector<HTMLInputElement>('input')?.setAttribute('aria-invalid', 'true'); form?.querySelector<HTMLInputElement>('input')?.focus(); }
      else showToast(msg, null);
      return;
    }
    // a repeat returns the first tap: replace it if the page already has it
    if (data) { const nt = body.tap as Tap; const cur = data.taps ?? []; data.taps = cur.some((x) => x.id === nt.id) ? cur.map((x) => (x.id === nt.id ? nt : x)) : [...cur, nt]; }
    if (logDlg.open) logDlg.close();
    refreshOpenViews();
    // a one-tap button outside the sheet (Follow-up due) is gone after the re-render: land nearby
    if (!fromSheet && !drawer.open) (document.querySelector<HTMLElement>(`#panel [data-log="${CSS.escape(key)}"]`) ?? document.querySelector<HTMLElement>('#fu-h') ?? $('panel')).focus();
    const msg = describe(key, kind);
    const t = body.tap as Tap;
    showToast(msg, { label: 'Undo', run: () => void undoTap(t.id, true) });
    announce(msg);
  }
}
async function undoTap(id: number, fromToast = false) {
  {
    const r = await postJson(`/api/dashboard/tap/${id}/undo`, {});
    if (!r) return;
    const body = r.body;
    if (!r.ok) { showToast(failText(r, 'Not undone')); return; }
    const tap = body.tap as Tap;
    if (data) data.taps = (data.taps ?? []).map((t) => (t.id === tap.id ? tap : t));
    refreshOpenViews();
    const msg = `Undone: ${TAP_LABEL[tap.kind]}.`;
    showToast(msg, null);
    announce(msg);
    if (fromToast) (document.querySelector<HTMLElement>(`#panel [data-log="${CSS.escape(tap.key)}"]`) ?? $('panel')).focus();
  }
}
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const log = t.closest<HTMLElement>('[data-log]');
  if (log) { e.preventDefault(); openLog(log.dataset.log!, log); return; }
  const tap = t.closest<HTMLButtonElement>('[data-tap]');
  if (tap) { e.preventDefault(); tap.disabled = true; void postTap(tap.dataset.key!, tap.dataset.tap as TapKind).finally(() => { if (tap.isConnected) tap.disabled = false; }); return; }
  const undo = t.closest<HTMLButtonElement>('[data-undo]');
  if (undo) { e.preventDefault(); void undoTap(Number(undo.dataset.undo)); return; }
  const tapDel = t.closest<HTMLButtonElement>('[data-tap-del]');
  if (tapDel) { e.preventDefault(); openTapDelete(Number(tapDel.dataset.tapDel), tapDel.dataset.tapLabel ?? 'this entry'); return; }
  if (t.closest('[data-frule-edit]')) openFrule();
});

// 3.0.2: permanent delete of one log entry, behind its own confirm. Undo stays.
const tdelDlg = $<HTMLDialogElement>('tdel');
let tdelId = 0, tdelLabel = '';
function openTapDelete(id: number, label: string) {
  tdelId = id; tdelLabel = label;
  $('tdel-title').textContent = `Delete log entry: ${label}?`;
  $('tdel-err').textContent = '';
  tdelDlg.showModal();
  $('tdel-cancel').focus();
}
$('tdel-go').addEventListener('click', async () => {
  const go = $<HTMLButtonElement>('tdel-go');
  if (go.disabled || !tdelId) return;
  go.disabled = true;
  $('tdel-err').textContent = 'Deleting…';
  const r = await postJson(`/api/dashboard/tap/${tdelId}/delete`, {});
  go.disabled = false;
  if (!r) return;
  if (!r.ok) { const msg = failText(r, 'Not deleted'); $('tdel-err').textContent = msg; showToast(msg); return; }
  if (data) data.taps = (data.taps ?? []).filter((t) => t.id !== tdelId);
  const label = tdelLabel;
  tdelId = 0;
  tdelDlg.close();
  refreshOpenViews();
  showToast(`Log entry deleted: ${label}.`);
  announce(`Log entry deleted: ${label}.`);
});

// the follow-up rule (like the goal)
let fruleOpener: HTMLElement | null = null;
function openFrule() {
  if (drawer.open) closeDrawer();
  fruleOpener = document.activeElement as HTMLElement | null;
  $<HTMLInputElement>('frule-days').value = String(data?.followup?.days ?? FOLLOWUP_DEFAULT.days);
  $('frule-err').textContent = '';
  fruleDlg.showModal();
  $<HTMLInputElement>('frule-days').focus();
}
fruleDlg.addEventListener('close', () => {
  const o = fruleOpener;
  fruleOpener = null;
  const back = o?.isConnected ? o : o?.matches('[data-frule-edit]') ? document.querySelector<HTMLElement>('#panel [data-frule-edit]') : null;
  (back ?? $('panel')).focus();
});
$<HTMLFormElement>('frule-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('frule-err'), el = $<HTMLInputElement>('frule-days');
  el.removeAttribute('aria-invalid');
  const v = parseFollowupInput({ days: el.value.trim() });
  if (!v.ok) { err.textContent = 'Use a whole number of business days from 1 to 30.'; el.setAttribute('aria-invalid', 'true'); el.focus(); return; }
  err.textContent = 'Saving…';
  {
    const r = await postJson('/api/dashboard/followup-rule', v.value, 'PUT');
    if (!r) return;
    const body = r.body as { error?: string; rule: NonNullable<DashboardResponse['followup']> };
    if (!r.ok) { err.textContent = failText(r, 'Not saved'); return; }
    if (data) data.followup = body.rule;
    err.textContent = '';
    fruleDlg.close();
    render();
    announce(`Follow-up rule saved: ${v.value.days} business ${v.value.days === 1 ? 'day' : 'days'}.`);
  }
});

// ---------- filters, search, week picker (delegated, since the panel re-renders) ----------
const panel = $('panel');
attachSpiralGestures(panel, { nav: (dir) => {
  const today = todayInTz(Date.now(), marcoTz());
  st.workCal = applySpiralNav(st.workCal ?? defaultCalendarState(today), dir, today);
  render();
} });
panel.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const p = t.closest<HTMLButtonElement>('[data-pstatus]');
  const c = t.closest<HTMLButtonElement>('[data-cstatus]');
  const k = t.closest<HTMLAnchorElement>('[data-tab-link]');
  if (p) { st.prospectStatus = p.dataset.pstatus ?? ''; st.gridPage = 0; render(); panel.querySelector<HTMLButtonElement>(`[data-pstatus="${CSS.escape(st.prospectStatus)}"]`)?.focus(); }
  else if (c) {
    const v = c.dataset.cstatus ?? '';
    const cur = (st.commStatus ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    st.commStatus = v === '' ? '' : (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]).join(',');
    st.msgPage = 1; render();
    panel.querySelector<HTMLButtonElement>(`[data-cstatus="${CSS.escape(v)}"]`)?.focus();
  }
  else if (k && k.dataset.tabLink === 'communications') { st.commStatus = ''; }
  else if (t.id === 'retry') void load(false, true);
  if (t.closest('[data-activity-open]')) { openActivity(); return; }
  const actEdit = t.closest<HTMLButtonElement>('[data-activity-edit]');
  if (actEdit) { const entry = (data?.activity ?? []).find((e) => e.id === Number(actEdit.dataset.activityEdit)); if (entry) openActivity(entry); return; }
  const actDelete = t.closest<HTMLButtonElement>('[data-activity-delete]');
  if (actDelete) { void deleteActivityEntry(Number(actDelete.dataset.activityDelete)); return; }
  const actPage = t.closest<HTMLButtonElement>('[data-activity-page]');
  if (actPage && !actPage.disabled) { const pn = Number(actPage.dataset.activityPage); st.actPage = pn; renderWithFocus(`[data-activity-page="${pn}"]`); return; }
  if (t.closest('[data-activity-clear]')) { st.actQuery = ''; st.actType = ''; st.actStatus = ''; st.actChannel = ''; st.actPage = 1; renderWithFocus('#activity-search'); return; }
  if (t.closest('[data-export-activity]')) { void runExport('activity'); return; }
  const msgViewBtn = t.closest<HTMLButtonElement>('[data-msg-view]');
  if (msgViewBtn) {
    const mv = msgViewBtn.dataset.msgView as 'list' | 'applications' | 'signal' | 'activity' | 'calendar';
    st.msgView = mv;
    if (mv === 'signal') {
      if (location.hash !== '#signal') history.pushState(null, '', '#signal');
      renderWithFocus('[data-msg-view="signal"]');
      void loadSignalRoom({ markReadAfterView: true });
    } else if (mv === 'applications') {
      cancelSignalReadTimer();
      if (location.hash !== '#applications') history.pushState(null, '', '#applications');
      renderWithFocus('[data-msg-view="applications"]');
      void loadApplications();
    } else {
      cancelSignalReadTimer();
      if (location.hash === '#signal' || location.hash === '#applications') history.pushState(null, '', '#messages');
      renderWithFocus(`[data-msg-view="${mv}"]`);
    }
    return;
  }
  const appStatusBtn = t.closest<HTMLButtonElement>('[data-app-status]');
  if (appStatusBtn && st.applications) {
    const next = (appStatusBtn.dataset.appStatus ?? '') as ApplicationStatus | '';
    st.applications.statusFilter = st.applications.statusFilter === next && next !== '' ? '' : next;
    renderWithFocus(`[data-app-status="${CSS.escape(next)}"]`);
    return;
  }
  if (t.closest('[data-app-clear]') && st.applications) {
    st.applications.statusFilter = '';
    st.applications.query = '';
    renderWithFocus('#app-search');
    return;
  }
  if (t.closest('[data-app-refresh]')) {
    void loadApplications(true);
    return;
  }
  const appOpenBtn = t.closest<HTMLButtonElement>('[data-app-open]');
  if (appOpenBtn) {
    const id = appOpenBtn.dataset.appOpen!;
    openApplicationModal(id);
    return;
  }
  const msgPageBtn = t.closest<HTMLButtonElement>('[data-msg-page]');
  if (msgPageBtn && !msgPageBtn.disabled) { const pn = Number(msgPageBtn.dataset.msgPage); st.msgPage = pn; renderWithFocus(`[data-msg-page="${pn}"]`); panel.querySelector<HTMLElement>('.msg-pager')?.scrollIntoView({ block: 'nearest' }); return; }
  if (t.closest('[data-msg-clear-filters]')) { st.commStatus = ''; st.msgProspect = ''; st.msgChannel = ''; st.msgDate = ''; st.msgQuery = ''; st.msgPage = 1; renderWithFocus('#msg-search'); return; }
  const threadPageBtn = t.closest<HTMLButtonElement>('[data-thread-page]');
  if (threadPageBtn && !threadPageBtn.disabled) { const v = threadPageBtn.dataset.threadPage!; const i = v.lastIndexOf(':'); const id = v.slice(0, i); st.threadTools ??= {}; st.threadTools[id] = { ...st.threadTools[id], page: Number(v.slice(i + 1)) }; st.openThreads = [...new Set([...(st.openThreads ?? []), id])]; renderWithFocus(`[data-thread-page="${CSS.escape(v)}"]`); return; }
  const threadClear = t.closest<HTMLButtonElement>('[data-thread-clear]');
  if (threadClear) { const id = threadClear.dataset.threadClear!; st.threadTools ??= {}; st.threadTools[id] = {}; st.openThreads = [...new Set([...(st.openThreads ?? []), id])]; renderWithFocus(`[data-thread-query="${CSS.escape(id)}"]`); return; }
  const sigPin = t.closest<HTMLButtonElement>('[data-signal-pin]');
  if (sigPin) {
    const id = sigPin.dataset.signalPin!;
    if (sigPin.disabled || signalPinBusy.has(id)) return;
    const cur = st.signal?.messages.find((m) => m.id === id);
    const nextPinned = cur ? !cur.pinned : sigPin.getAttribute('aria-pressed') !== 'true';
    signalPinBusy.add(id);
    sigPin.disabled = true;
    sigPin.setAttribute('aria-busy', 'true');
    void (async () => {
      try {
        const r = await postJson(`/api/signal/messages/${encodeURIComponent(id)}/pin`, { pinned: nextPinned });
        if (!r || !r.ok) { showToast(r ? failText(r, 'Could not update pin') : 'Network error.'); return; }
        const updated = (r.body as { message?: SignalMessageApi }).message;
        if (updated && st.signal) {
          st.signal.messages = st.signal.messages.map((m) => m.id === id ? updated : m);
        }
        renderWithFocus(`[data-signal-pin="${CSS.escape(id)}"]`);
      } finally {
        signalPinBusy.delete(id);
        if (sigPin.isConnected) { sigPin.disabled = false; sigPin.removeAttribute('aria-busy'); }
      }
    })();
    return;
  }
  if (t.closest('[data-signal-read]')) {
    cancelSignalReadTimer();
    void markSignalAllRead(true);
    return;
  }
  if (t.closest('[data-signal-clear-search]')) {
    if (st.signal) st.signal.query = '';
    renderWithFocus('#signal-search');
    return;
  }
  if (t.closest('[data-signal-retry]')) {
    void loadSignalRoom({ force: true, markReadAfterView: st.tab === 'messages' && st.msgView === 'signal' });
    return;
  }
  const threadSummary = t.closest<HTMLElement>('[data-thread-fold] > summary');
  if (threadSummary) { const id = threadSummary.parentElement!.dataset.threadFold!; const open = new Set(st.openThreads ?? []); if ((threadSummary.parentElement as HTMLDetailsElement).open) open.delete(id); else open.add(id); st.openThreads = [...open]; }
  if (t.closest('[data-export-messages]')) { void runExport('messages'); return; }
  const calMode = t.closest<HTMLButtonElement>('[data-cal-mode]');
  if (calMode) {
    const [sc, md] = calMode.dataset.calMode!.split(':') as [CalendarScope, CalendarMode];
    const today = todayInTz(Date.now(), marcoTz());
    const cur = sc === 'messages' ? (st.msgCal ??= defaultCalendarState(today)) : (st.workCal ??= defaultCalendarState(today));
    cur.mode = md; render(); return;
  }
  const calNav = t.closest<HTMLButtonElement>('[data-cal-nav]');
  if (calNav) {
    const [sc, dir] = calNav.dataset.calNav!.split(':') as [CalendarScope, 'prev' | 'today' | 'next'];
    const today = todayInTz(Date.now(), marcoTz());
    const cur = sc === 'messages' ? (st.msgCal ?? defaultCalendarState(today)) : (st.workCal ?? defaultCalendarState(today));
    const next = applyCalendarNav(cur, dir, today);
    if (sc === 'messages') st.msgCal = next; else st.workCal = next;
    render(); return;
  }
  const calDay = t.closest<HTMLButtonElement>('[data-cal-day]');
  if (calDay) {
    const [sc, day] = calDay.dataset.calDay!.split(':') as [CalendarScope, string];
    const today = todayInTz(Date.now(), marcoTz());
    const cur = sc === 'messages' ? (st.msgCal ?? defaultCalendarState(today)) : (st.workCal ?? defaultCalendarState(today));
    const next = applyCalendarDay(cur, day, today);
    if (sc === 'messages') st.msgCal = next; else st.workCal = next;
    render(); return;
  }
  const calPreset = t.closest<HTMLButtonElement>('[data-cal-preset]');
  if (calPreset) {
    const [sc, presetId] = calPreset.dataset.calPreset!.split(':') as [CalendarScope, CalendarPresetId];
    const today = todayInTz(Date.now(), marcoTz());
    const rail = panel.querySelector<HTMLElement>('.cal-presets');
    const sx = rail?.scrollLeft ?? 0, sy = rail?.scrollTop ?? 0;
    const cur = sc === 'messages' ? (st.msgCal ?? defaultCalendarState(today)) : (st.workCal ?? defaultCalendarState(today));
    const next = applyCalendarPreset(cur, presetId, today);
    if (sc === 'messages') st.msgCal = next; else st.workCal = next;
    render();
    const nextRail = panel.querySelector<HTMLElement>('.cal-presets');
    if (nextRail) { nextRail.scrollLeft = sx; nextRail.scrollTop = sy; }
    panel.querySelector<HTMLButtonElement>(`[data-cal-preset="${sc}:${presetId}"]`)?.focus({ preventScroll: true });
    return;
  }
  const calAdd = t.closest<HTMLButtonElement>('[data-cal-add]');
  if (calAdd) {
    const [sc, day] = calAdd.dataset.calAdd!.split(':') as [CalendarScope, string];
    if (sc === 'messages') openActivity(undefined, day);
    else boardApi.openAddProspect(day);
    return;
  }
  const spNav = t.closest<HTMLButtonElement>('[data-spiral-nav]');
  if (spNav) {
    const today = todayInTz(Date.now(), marcoTz());
    st.workCal = applySpiralNav(st.workCal ?? defaultCalendarState(today), spNav.dataset.spiralNav as 'prev' | 'today' | 'next', today);
    render(); panel.querySelector<HTMLButtonElement>(`[data-spiral-nav="${spNav.dataset.spiralNav}"]`)?.focus({ preventScroll: true }); return;
  }
  const spDay = t.closest<HTMLButtonElement>('[data-spiral-day]');
  if (spDay) {
    const today = todayInTz(Date.now(), marcoTz());
    st.workCal = applySpiralDay(st.workCal ?? defaultCalendarState(today), spDay.dataset.spiralDay!);
    render(); panel.querySelector<HTMLButtonElement>(`[data-spiral-day="${spDay.dataset.spiralDay}"]`)?.focus({ preventScroll: true }); return;
  }
  const spFilter = t.closest<HTMLButtonElement>('[data-spiral-filter]');
  if (spFilter) {
    const today = todayInTz(Date.now(), marcoTz());
    st.workCal = applySpiralFilter(st.workCal ?? defaultCalendarState(today), spFilter.dataset.spiralFilter as SpiralFilter);
    render(); panel.querySelector<HTMLButtonElement>(`[data-spiral-filter="${spFilter.dataset.spiralFilter}"]`)?.focus({ preventScroll: true }); return;
  }
  if (t.closest('[data-spiral-sheet-close]')) {
    if (st.workCal) st.workCal = { ...st.workCal, spiralSheetDay: null, spiralDir: null };
    render(); return;
  }
  const calKind = t.closest<HTMLButtonElement>('[data-cal-kind]');
  if (calKind) {
    const [sc, kd] = calKind.dataset.calKind!.split(':') as [CalendarScope, CalendarEventKind | ''];
    const today = todayInTz(Date.now(), marcoTz());
    const cur = sc === 'messages' ? (st.msgCal ??= defaultCalendarState(today)) : (st.workCal ??= defaultCalendarState(today));
    cur.kindFilter = kd; render(); return;
  }
  const bk = t.closest<HTMLElement>('[data-board]'), sg = t.closest<HTMLElement>('[data-stage]'), sy = t.closest<HTMLButtonElement>('[data-sync]');
  const vw = t.closest<HTMLElement>('[data-view]'), pg = t.closest<HTMLButtonElement>('[data-col-page]'), gp = t.closest<HTMLButtonElement>('[data-grid-page]');
  if (gp && !gp.disabled) {
    st.gridPage = Number(gp.dataset.gridPage);
    render();
    panel.querySelector<HTMLButtonElement>(`[data-grid-page="${st.gridPage}"]`)?.focus();
    return;
  }
  if (t.closest('[data-work-board]')) { st.boardKind = 'prospect'; st.workView = 'board'; }
  if (bk) { st.boardKind = bk.dataset.board as BoardKind; st.stage = ''; render(); panel.querySelector<HTMLElement>(`[data-board="${st.boardKind}"]`)?.focus(); }
  else if (vw) { st.workView = vw.dataset.view as WorkView; render(); panel.querySelector<HTMLElement>(`[data-view="${st.workView}"]`)?.focus(); }
  else if (pg && !pg.disabled) {
    const key = `${st.boardKind ?? 'prospect'}:${pg.dataset.colPage}`;
    const page = Number(pg.dataset.page);
    st.colPage = { ...(st.colPage ?? {}), [key]: page };
    render();
    const col = (pg.getAttribute('aria-label') ?? '').replace(/^Previous page in |^Next page in /, '');
    const n = Number(pg.closest('.kcol')?.querySelector('.tab-n')?.textContent ?? '0');
    announce(COPY.pageSaid(col, page + 1, Math.max(1, Math.ceil(n / 5))));
    panel.querySelector<HTMLButtonElement>(`[data-col-page="${CSS.escape(pg.dataset.colPage!)}"][data-page="${page}"]`)?.focus();
  }
  else if (sg) { st.stage = sg.dataset.stage!; render(); panel.querySelector<HTMLElement>(`[data-stage="${CSS.escape(st.stage)}"]`)?.focus(); }
  else if (sy) void decideSync(sy);
});
/** 2.2: Marco's answer to a sync item ("OK to sync", "Confirm the drop", or not). */
async function decideSync(b: HTMLButtonElement) {
  b.disabled = true;
  const r = await postJson(`/api/dashboard/sync/${b.dataset.sync}`, { decision: b.dataset.decision });
  if (!r) return;
  if (!r.ok) { b.disabled = false; showToast(failText(r, 'Not saved')); return; }
  await load();
  showToast('Saved.');
  announce('Saved.');
  $('panel').focus();
}
panel.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id !== 'q') return;
  st.query = t.value;
  st.gridPage = 0;
  const pos = t.selectionStart;
  render();
  const q = $<HTMLInputElement>('q');
  q.focus();
  if (pos !== null) q.setSelectionRange(pos, pos);
});
panel.addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.matches('[data-spiral-sort]')) {
    const today = todayInTz(Date.now(), marcoTz());
    st.workCal = applySpiralSort(st.workCal ?? defaultCalendarState(today), t.value as SpiralSort);
    render(); panel.querySelector<HTMLSelectElement>('[data-spiral-sort]')?.focus({ preventScroll: true }); return;
  }
  if (t.id === 'week-select') { st.week = t.value; render(); $<HTMLSelectElement>('week-select').focus(); }
  else if (t.id === 'insights-show-test') {
    st.insightsIncludeTest = (t as unknown as HTMLInputElement).checked;
    render();
    document.getElementById('insights-show-test')?.focus();
  }
});
function setShowTest(v: boolean) { st.showTest = v; render(); }
$<HTMLInputElement>('show-test').addEventListener('change', (e) => setShowTest((e.target as HTMLInputElement).checked));
// ---------- Dec 24: collapsible sidebar; Alerts/Search/Settings live at its foot ----------
{
  const sideMq = matchMedia('(min-width: 1024px)');
  const actions = document.querySelector<HTMLElement>('.hd-actions');
  const head = document.querySelector<HTMLElement>('.site-head');
  const foot = document.getElementById('side-foot');
  const syncBtn = document.querySelector<HTMLElement>('[data-sync-today]');
  const syncHome = syncBtn?.parentElement ?? null;
  const freshRow = document.getElementById('fresh-row');
  const placeActions = () => {
    if (!actions || !head || !foot) return;
    if (sideMq.matches) { foot.append(actions); if (syncBtn && syncHome) syncHome.insertBefore(syncBtn, foot); }
    else { head.append(actions); if (syncBtn && freshRow) freshRow.append(syncBtn); }
  };
  placeActions();
  sideMq.addEventListener('change', placeActions);
  const toggle = document.getElementById('side-toggle');
  const applySide = (collapsed: boolean) => {
    document.body.classList.toggle('side-collapsed', collapsed);
    toggle?.setAttribute('aria-expanded', String(!collapsed));
    toggle?.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    toggle?.setAttribute('title', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  };
  try { applySide(localStorage.getItem('vo.side.v1') === 'collapsed'); } catch { applySide(false); }
  toggle?.addEventListener('click', () => {
    const collapsed = !document.body.classList.contains('side-collapsed');
    applySide(collapsed);
    try { localStorage.setItem('vo.side.v1', collapsed ? 'collapsed' : 'expanded'); } catch { /* private mode */ }
  });
}
const menu = $<HTMLDetailsElement>('menu');
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open && !document.querySelector('dialog[open]')) { menu.open = false; menu.querySelector('summary')?.focus(); } });
document.addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target as Node)) menu.open = false; });
$('refresh').addEventListener('click', () => void load(false, true));
function openFiles() {
  closeOverlays();
  drawerStack.length = 0;
  $('files-body').innerHTML = filesHtml(eff(), st.showTest);
  const dlg = $<HTMLDialogElement>('files');
  if (!dlg.open) { dlg.showModal(); $('files-title').focus(); }
}
$('open-files').addEventListener('click', () => { menu.open = false; openFiles(); });

// ---------- 3.4: Export CSV submenu in #menu (injected to keep dashboard.html under 6,500 B gzip) ----------
async function runExport(kind: CsvEntity | 'all') {
  const s = eff();
  if (!s) { showToast('No data loaded yet to export.'); return; }
  const mod = await import('../csv-export');
  const opts = { now: Date.now(), includeTest: st.showTest };
  const input = {
    prospects: s.prospects,
    jobs: data?.jobs ?? [],
    communications: s.communications,
    sends: data?.ops?.sends ?? [],
    invoices: data?.invoices ?? [],
    proposals: data?.proposals ?? [],
    agreements: data?.agreements ?? [],
    taps: data?.taps ?? [],
    legacyScorecards: s.scorecards,
    activity: data?.activity ?? [],
  };
  if (kind === 'all') {
    const files = mod.buildAllCsvs(input, opts).map((f) =>
      f.entity === 'messages'
        ? mod.buildMessagesCsv(input.communications, input.sends, { ...opts, prospects: input.prospects, jobs: input.jobs, includeSampleSends: true })
        : f,
    );
    mod.downloadAllCsvs(files);
    const total = files.reduce((n, f) => n + f.rowCount, 0);
    const msg = `Exported ${files.length} CSV files (${total} rows).`;
    showToast(msg); announce(msg);
    return;
  }
  const file = kind === 'prospects' ? mod.buildProspectsCsv(input.prospects, opts)
    : kind === 'jobs' ? mod.buildJobsCsv(input.jobs, { ...opts, prospects: input.prospects })
    : kind === 'messages' ? mod.buildMessagesCsv(input.communications, input.sends, { ...opts, prospects: input.prospects, jobs: input.jobs, includeSampleSends: true })
    : kind === 'activity' ? mod.buildActivityCsv(input.activity, opts)
    : kind === 'invoices' ? mod.buildInvoicesCsv(input.invoices, opts)
    : mod.buildScorecardsCsv(input, opts);
  mod.downloadCsv(file);
  const msg = `Exported ${file.filename} (${file.rowCount} rows).`;
  showToast(msg); announce(msg);
}
{
  const openFilesBtn = document.getElementById('open-files');
  if (openFilesBtn && !document.getElementById('export-menu')) {
    const exp = document.createElement('details');
    exp.className = 'menu-export';
    exp.id = 'export-menu';
    exp.innerHTML = `<summary class="menu-act"><svg class="menu-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 11l5 5 5-5M4 21h16"/></svg><span>Export CSV</span></summary><div class="menu-export-list">
      <button type="button" class="menu-act" data-export-csv="prospects">Prospects CSV</button>
      <button type="button" class="menu-act" data-export-csv="jobs">Jobs CSV</button>
      <button type="button" class="menu-act" data-export-csv="messages">Messages CSV</button>
      <button type="button" class="menu-act" data-export-csv="activity">Activity CSV</button>
      <button type="button" class="menu-act" data-export-csv="invoices">Invoices CSV</button>
      <button type="button" class="menu-act" data-export-csv="scorecards">Scorecards CSV</button>
      <button type="button" class="menu-act" data-export-csv="all">Export all CSVs</button>
      <p class="menu-note" id="export-note">Excludes test/MOCK rows, payment links and secrets.</p>
    </div>`;
    openFilesBtn.after(exp);
    if (!document.getElementById('deleted-menu')) {
      const del = document.createElement('details');
      del.className = 'menu-export';
      del.id = 'deleted-menu';
      del.hidden = true;
      del.innerHTML = `<summary class="menu-act"><svg class="menu-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"/></svg><span>Deleted items (<span id="deleted-n">0</span>)</span></summary><div class="menu-export-list"><p class="menu-note">${esc(COPY.deletedMenuNote)}</p></div>`;
      exp.after(del);
    }
    exp.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-export-csv]');
      if (!btn) return;
      menu.open = false;
      exp.open = false;
      void runExport(btn.dataset.exportCsv as CsvEntity | 'all');
    });
  }
}

// ---------- 3.3: approval footer actions, copy draft, sync now, compose ----------
async function draftText(spec: string): Promise<string> {
  const [kind, a, b] = spec.split(':');
  if (kind === 'message') {
    const key = `${a}:${b}`;
    const cached = bodyCache.get(key);
    if (cached && cached !== 'none') return cached.text;
    const r = await fetch(`/api/dashboard/item/${encodeURIComponent(key)}`, { credentials: 'same-origin', cache: 'no-store' });
    if (r.ok) { const item = await r.json() as ItemResponse; bodyCache.set(key, item); return item.text; }
    const c = eff()?.communications.find((x) => `comm:${x.id}` === key);
    return c ? `${c.who ?? ''}: ${c.title}` : '';
  }
  if (kind === 'proposal') {
    const d = (data?.proposals ?? []).find((x) => x.id === Number(a));
    return d ? [d.projectName, `Client: ${d.clientName}${d.company ? ` (${d.company})` : ''}`, `Problem: ${d.coreProblem}`, d.problemDetail, `Success: ${d.successOutcome}`, `Primary: ${d.primaryOutcome}`, `Operational: ${d.operationalOutcome}`, `Measurement: ${d.measurementOutcome}`, `Price: $${(d.priceCents / 100).toLocaleString()} · valid to ${d.validUntil}`].join('\n') : '';
  }
  if (kind === 'deliverable') {
    const d = jobsOf(data).find((j) => j.job.id === Number(a))?.deliverables.find((x) => x.id === Number(b));
    return d ? [d.title, d.content ?? '', d.url ?? ''].filter(Boolean).join('\n') : '';
  }
  if (kind === 'handoff') {
    for (const j of jobsOf(data)) { const h = j.handoffs.find((x) => x.id === Number(a)); if (h) return [h.summary, h.nextSteps ? `Next steps: ${h.nextSteps}` : ''].filter(Boolean).join('\n'); }
    return '';
  }
  if (kind === 'invoice') {
    const inv = (data?.approvalInvoices ?? []).find((x) => x.id === Number(a)) ?? (data?.invoices ?? []).find((x) => x.id === Number(a));
    return inv ? `${inv.number} · ${inv.client} · $${(inv.amountCents / 100).toLocaleString()} · due ${inv.dueDate}` : '';
  }
  return '';
}
document.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const copy = t.closest<HTMLElement>('[data-copy-draft]');
  if (copy) {
    const text = await draftText(copy.dataset.copyDraft!);
    if (!text) { showToast('No draft text loaded yet. Open it first, then copy.'); return; }
    try { await navigator.clipboard.writeText(text); showToast('Draft copied.'); announce('Draft copied.'); }
    catch { showToast('Copy was blocked by the browser. Open the draft and copy it manually.'); }
    return;
  }
  const approve = t.closest<HTMLElement>('[data-msg-approve]');
  if (approve) {
    const key = approve.dataset.msgApprove!;
    const text = await draftText(`message:${key}`);
    const block = placeholderBlock(text, 'This draft');
    if (block) { showToast(block); announce(block); if (openKey === key) renderDrawerFoot(key); return; }
    await postTap(key, 'approved');
    return;
  }
  const changes = t.closest<HTMLElement>('[data-msg-changes]');
  if (changes) { await postTap(changes.dataset.msgChanges!, 'changes'); return; }
  const handoffChanges = t.closest<HTMLElement>('[data-request-handoff]');
  if (handoffChanges) {
    const [jobId, handoffId] = handoffChanges.dataset.requestHandoff!.split(':');
    await jobMutate(`/api/dashboard/job/${jobId}/task`,
      { title: 'Revise handoff draft', owner: 'Agent', note: `Marco requested changes on handoff #${handoffId}. Add a new handoff draft; the current one stays unapproved.` },
      'Changes requested. A revision task is on the checklist for the agent.', 'Request not saved');
    return;
  }
  if (t.closest('[data-sync-now], [data-sync-today]')) {
    const btn = t.closest<HTMLButtonElement>('[data-sync-now], [data-sync-today]')!;
    if (quotaOpen()) {
      const msg = QUOTA_WRITE_MESSAGE;
      showToast(msg); announce(msg); render();
      return;
    }
    btn.disabled = true; const syncLbl = btn.querySelector('.side-sync-lbl'); if (syncLbl) syncLbl.textContent = 'Syncing…'; else btn.textContent = 'Syncing…';
    const r = await postJson('/api/dashboard/sync-today', {});
    if (r?.ok) await load();
    const msg = r?.ok ? 'Synced today. Dashboard is up to date.'
      : isQuotaBody(r?.body) || quotaOpen() ? QUOTA_WRITE_MESSAGE : 'Sync did not finish. Try again.';
    if (!r?.ok) render();
    showToast(msg); announce(msg);
    document.querySelectorAll<HTMLButtonElement>('[data-sync-today]').forEach((b)=>{b.disabled=false;const l=b.querySelector('.side-sync-lbl');if(l)l.textContent='Sync today';else b.textContent='Sync today';}); document.querySelector<HTMLButtonElement>('[data-sync-today]')?.focus();
    return;
  }
  const composeOpen = t.closest<HTMLElement>('[data-compose-open]');
  if (composeOpen) {
    openCompose(composeOpen.dataset.composeOpen || undefined);
  }
});

function openCompose(prefillKey?: string, prefillDate?: string) {
  let dlg = document.getElementById('compose') as HTMLDialogElement | null;
  if (!dlg) {
    composeHost.innerHTML = composeDialogHtml(eff(), st);
    dlg = document.getElementById('compose') as HTMLDialogElement | null;
  }
  if (!dlg) return;
  const stageSel = document.getElementById('compose-stage') as HTMLSelectElement | null;
  if (stageSel) stageSel.value = '';
  const to = document.getElementById('compose-to') as HTMLSelectElement | null;
  if (to) {
    to.innerHTML = composeRecipientsHtml(eff(), data, st.showTest, '');
    if (prefillKey) to.value = prefillKey;
  }
  const dateEl = document.getElementById('compose-date') as HTMLInputElement | null;
  if (dateEl && (prefillDate || !dateEl.value)) dateEl.value = prefillDate || etToday(Date.now());
  const errEl = document.getElementById('compose-err');
  if (errEl) errEl.textContent = '';
  syncComposeBody();
  updateComposeDue();
  if (!dlg.open) { dlg.showModal(); (prefillKey ? document.getElementById('compose-channel') : to)?.focus(); }
}


// ---------- 3.4.11 activity/content log ----------
function activityField<T extends HTMLElement>(id: string): T | null { return document.getElementById(id) as T | null; }
function openActivity(entry?: ActivityEntry, prefillDate?: string) {
  if (st.tab !== 'messages' || st.msgView === 'list') { st.tab = 'messages'; st.msgView = 'activity'; }
  if (!document.getElementById('activity')) render();
  const dlg = activityField<HTMLDialogElement>('activity');
  if (!dlg) return;
  const set = (id: string, value: string) => { const el = activityField<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(id); if (el) el.value = value; };
  set('activity-id', entry ? String(entry.id) : '');
  set('activity-date', entry?.date ?? prefillDate ?? etToday(Date.now()));
  set('activity-time', entry?.time ?? '');
  set('activity-type', entry?.type ?? 'post');
  set('activity-status', entry?.status ?? 'published');
  set('activity-channel', entry?.channel ?? 'Instagram');
  const related = activityField<HTMLSelectElement>('activity-related');
  if (related) {
    related.innerHTML = `<option value="">General business activity</option>${composeRecipientsHtml(eff(), data, st.showTest)}`;
    related.value = entry?.relatedKey ?? '';
    if (entry?.relatedKey && related.value !== entry.relatedKey) {
      const opt = document.createElement('option');
      opt.value = entry.relatedKey;
      opt.textContent = entry.relatedLabel ?? entry.relatedKey;
      related.append(opt);
      related.value = entry.relatedKey;
    }
  }
  set('activity-title', entry?.title ?? '');
  set('activity-related-label', entry?.relatedLabel ?? '');
  set('activity-link', entry?.link ?? '');
  set('activity-preview-url', entry?.previewUrl ?? '');
  set('activity-preview-note', entry?.previewNote ?? '');
  set('activity-response', entry?.response ?? '');
  set('activity-details', entry?.details ?? '');
  const sample = activityField<HTMLInputElement>('activity-test');
  if (sample) sample.checked = entry?.test ?? false;
  const head = activityField('activity-h'); if (head) head.textContent = entry ? 'Edit activity' : 'Log activity';
  const save = activityField('activity-save'); if (save) save.textContent = entry ? 'Save changes' : 'Save activity';
  const err = activityField('activity-err'); if (err) err.textContent = '';
  if (!dlg.open) dlg.showModal();
  activityField<HTMLInputElement>('activity-title')?.focus();
}
async function deleteActivityEntry(id: number) {
  const entry = (data?.activity ?? []).find((e) => e.id === id);
  if (!entry) return;
  const yes = await confirmAction({
    title: `Delete “${entry.title}”?`,
    body: `${fmtDay(entry.date)}${entry.time ? ` ${entry.time}` : ''} · ${ACTIVITY_TYPE_LABELS[entry.type]} · ${entry.channel} · ${ACTIVITY_STATUS_LABELS[entry.status]}. It leaves the log, calendar, search, and CSV. Audit history stays on the server.`,
    confirmLabel: 'Delete activity',
  });
  if (!yes) return;
  const r = await postJson(`/api/dashboard/activity/${id}/delete`, {});
  if (!r) return;
  if (!r.ok) { showToast(failText(r, 'Activity not deleted')); return; }
  await load();
  showToast('Activity deleted.');
  announce('Activity deleted.');
}
document.addEventListener('change', (e) => {
  const t = e.target as HTMLElement;
  if (t.id !== 'activity-related') return;
  const sel = t as HTMLSelectElement;
  const label = activityField<HTMLInputElement>('activity-related-label');
  const recipient = sel.selectedOptions[0]?.dataset.recipient?.trim();
  if (label && recipient && !label.value.trim()) label.value = recipient;
});
document.addEventListener('submit', async (e) => {
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('#activity-form');
  if (!form) return;
  e.preventDefault();
  const val = (id: string) => activityField<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(id)?.value.trim() ?? '';
  const related = activityField<HTMLSelectElement>('activity-related');
  const relatedLabel = val('activity-related-label') || related?.selectedOptions[0]?.dataset.recipient?.trim() || null;
  const parsed = parseActivityInput({
    date: val('activity-date'), time: val('activity-time') || null,
    type: val('activity-type'), status: val('activity-status'), channel: val('activity-channel'),
    relatedKey: related?.value || null, relatedLabel,
    title: val('activity-title'), link: val('activity-link') || null,
    previewUrl: val('activity-preview-url') || null, previewNote: val('activity-preview-note') || null,
    response: val('activity-response') || null, details: val('activity-details') || null,
    test: activityField<HTMLInputElement>('activity-test')?.checked ?? false,
  });
  const err = activityField('activity-err');
  if (!parsed.ok) { if (err) err.textContent = parsed.error; return; }
  const id = val('activity-id');
  const save = activityField<HTMLButtonElement>('activity-save');
  let savedEntry: ActivityEntry | null = null;
  const ok = await runSubmitMorph(save, async () => {
    const r = await postJson(id ? `/api/dashboard/activity/${id}` : '/api/dashboard/activity', parsed.value);
    if (!r) return false;
    if (!r.ok) { if (err) err.textContent = failText(r, 'Activity not saved'); return false; }
    savedEntry = (r.body as { entry: ActivityEntry }).entry;
    return true;
  }, announce, id ? 'Activity updated.' : 'Activity logged.');
  if (!ok || !savedEntry) return;
  const entry = savedEntry as ActivityEntry;
  activityField<HTMLDialogElement>('activity')?.close();
  st.tab = 'messages'; st.msgView = 'activity'; st.actHighlight = entry.id; st.actPage = 1;
  await load();
  const msg = id ? 'Activity updated.' : 'Activity logged.';
  showToast(msg); announce(msg);
  document.getElementById(`activity-${entry.id}`)?.scrollIntoView({ block: 'center' });
});

// ---------- 3.2: ops (snooze, reviewed, notifications, message sends) ----------
async function opsPost(body: unknown, msg: string) {
  const r = await postJson('/api/dashboard/ops', body);
  if (!r) return false;
  if (!r.ok) { showToast(failText(r, 'Not saved')); return false; }
  if (data) data.ops = (r.body as { ops: typeof data.ops }).ops;
  render();
  if (openJobId !== null && jobWs.open) renderWorkspaceBody();
  showToast(msg);
  announce(msg);
  return true;
}
document.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const snooze = t.closest<HTMLElement>('[data-snooze]');
  if (snooze) {
    const [kind, a, b] = snooze.dataset.snooze!.split(':');
    // key itself contains colons; days is the last segment
    const raw = snooze.dataset.snooze!;
    const days = Number(raw.slice(raw.lastIndexOf(':') + 1));
    const key = raw.slice(0, raw.lastIndexOf(':'));
    void kind; void a; void b;
    await opsPost({ action: 'snooze', key, days }, `Snoozed for ${days === 1 ? '1 day' : '1 week'}. It leaves the count until then.`);
    return;
  }
  const unsnooze = t.closest<HTMLElement>('[data-unsnooze]');
  if (unsnooze) { await opsPost({ action: 'unsnooze', key: unsnooze.dataset.unsnooze }, 'Back in the inbox.'); return; }
  const review = t.closest<HTMLElement>('[data-review]');
  if (review && !data?.ops?.reviewed?.[review.dataset.review!]) {
    // Opening is the review. Record it, then the Approve button unlocks.
    const r = await postJson('/api/dashboard/ops', { action: 'reviewed', key: review.dataset.review });
    if (r?.ok && data) { data.ops = (r.body as { ops: typeof data.ops }).ops; render(); }
  }
  const scrollTo = t.closest<HTMLElement>('[data-scroll-to]');
  if (scrollTo) {
    e.preventDefault();
    const target = document.getElementById(scrollTo.dataset.scrollTo!);
    target?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    target?.setAttribute('tabindex', '-1');
    target?.focus({ preventScroll: true });
  }
  const phase = t.closest<HTMLElement>('[data-job-phase]');
  if (phase && phase.getAttribute('aria-pressed') !== 'true') {
    await jobMutate(`/api/dashboard/job/${phase.dataset.jobId}/phase`, { phase: phase.dataset.jobPhase }, `Phase set to ${phase.dataset.jobPhase}.`);
    jobWs.querySelector<HTMLElement>(`[data-job-phase="${CSS.escape(phase.dataset.jobPhase!)}"]`)?.focus();
  }
});

// notifications dialog
const notifDlg = $<HTMLDialogElement>('notifs');
function renderNotifs() {
  const s = eff();
  const list = s ? notifications(s, st) : [];
  $('notif-body').innerHTML = list.length
    ? `<ul class="list notif-list">${list.map((n) => `<li class="item notif-item${n.read ? ' is-read' : ''}"><p class="item-title">${esc(n.title)} ${n.read ? '<span class="badge">Read</span>' : '<span class="badge tone-warn"><span class="dot" aria-hidden="true"></span>Unread</span>'}</p><p class="item-sub">${esc(n.kind)} · ${esc(n.sub)} · ${esc(fmtTime(n.at))}</p><div class="item-meta">${n.jobId ? `<button type="button" class="btn btn-sm btn-primary" data-notif-job="${n.jobId}">Open</button>` : n.href ? `<a class="btn btn-sm btn-primary" href="${esc(n.href)}" data-notif-open>Open</a>` : ''}${n.read ? '' : `<button type="button" class="btn btn-sm" data-notif-read="${esc(n.key)}">Mark read</button>`}</div></li>`).join('')}</ul>`
    : '<div class="empty"><p class="empty-title">All clear</p><p>No approvals, blocked work, follow-ups or overdue invoices right now.</p></div>';
  return list;
}
$('open-notifs').addEventListener('click', () => { closeOverlays(); drawerStack.length = 0; renderNotifs(); if (!notifDlg.open) notifDlg.showModal(); $('notifs-title').focus(); });
notifDlg.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  const job = t.closest<HTMLElement>('[data-notif-job]');
  if (job) { notifDlg.close(); openJob(Number(job.dataset.notifJob)); return; }
  if (t.closest('[data-notif-open]')) { notifDlg.close(); return; }
  const b = t.closest<HTMLElement>('[data-notif-read]');
  if (!b) return;
  if (await opsPost({ action: 'notif-read', key: b.dataset.notifRead }, 'Marked read.')) renderNotifs();
});
$('notif-read-all').addEventListener('click', async () => {
  const s = eff();
  const keys = s ? notifications(s, st).filter((n) => !n.read).map((n) => n.key) : [];
  if (!keys.length) { showToast('Nothing unread.'); return; }
  if (await opsPost({ action: 'notif-read-all', keys }, 'All notifications marked read.')) renderNotifs();
});
$('notif-digest').addEventListener('click', async () => {
  const s = eff();
  const text = digestText(s ? notifications(s, st) : [], Date.now());
  try { await navigator.clipboard.writeText(text); showToast('Digest copied. Paste it anywhere.'); }
  catch { showToast('Copy was blocked by the browser. Select the list and copy it instead.'); }
  announce('Digest ready.');
});

// compose: template insert, copy, log as sent (records channel/date, reply due +3 business days)
document.addEventListener('change', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'compose-stage') {
    const to = document.getElementById('compose-to') as HTMLSelectElement | null;
    if (to) to.innerHTML = composeRecipientsHtml(eff(), data, st.showTest, (t as HTMLSelectElement).value);
    syncComposeBody();
    return;
  }
  if (t.id === 'compose-template' || t.id === 'compose-to') syncComposeBody();
    if (t.id === 'compose-body' || t.id === 'compose-to') { try { localStorage.setItem('vo-compose-draft', JSON.stringify({to:(document.getElementById('compose-to') as HTMLSelectElement|null)?.value??'',body:(document.getElementById('compose-body') as HTMLTextAreaElement|null)?.value??''})); } catch {} }
  if (t.id === 'compose-date') updateComposeDue();
});
document.addEventListener('click', async (e) => {
  if ((e.target as HTMLElement).id !== 'compose-copy') return;
  const body = document.getElementById('compose-body') as HTMLTextAreaElement | null;
  if (!body) return;
  try { await navigator.clipboard.writeText(body.value); showToast('Message copied. Send it your way, then log it as sent here.'); }
  catch { body.select(); showToast('Copy was blocked. The message is selected, copy it manually.'); }
});
panel.addEventListener('input', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'msg-search') { st.msgQuery = (t as HTMLInputElement).value; st.msgPage = 1; render(); }
  if (t.id === 'activity-search') { st.actQuery = (t as HTMLInputElement).value; st.actPage = 1; render(); }
  if (t.id === 'signal-search' && st.signal) { st.signal.query = (t as HTMLInputElement).value; render(); }
  if (t.id === 'signal-input' && st.signal) {
    st.signal.draft = (t as HTMLTextAreaElement).value;
    if (st.signal.formError && st.signal.draft.trim()) {
      st.signal.formError = '';
      const errEl = document.getElementById('signal-err');
      if (errEl) errEl.textContent = '';
      t.removeAttribute('aria-invalid');
    }
    const cap = document.getElementById('signal-cap');
    if (cap) {
      const len = st.signal.draft.length;
      cap.textContent = len >= SIGNAL_BODY_MAX ? `${SIGNAL_BODY_MAX}-character limit reached` : len >= 1800 ? `${len} / ${SIGNAL_BODY_MAX}` : '';
      cap.classList.toggle('is-warn', len >= 1800);
    }
  }
  const tq = t.closest<HTMLInputElement>('[data-thread-query]');
  if (tq) { const id = tq.dataset.threadQuery!; st.threadTools ??= {}; st.threadTools[id] = { ...st.threadTools[id], query: tq.value, page: 1 }; st.openThreads = [...new Set([...(st.openThreads ?? []), id])]; const pos = tq.selectionStart; render(); const next = panel.querySelector<HTMLInputElement>(`[data-thread-query="${CSS.escape(id)}"]`); next?.focus(); if (next && pos !== null) next.setSelectionRange(pos, pos); }
});
panel.addEventListener('toggle', (e) => {
  const det = e.target as HTMLElement;
  if (!(det instanceof HTMLDetailsElement)) return;
  if (desktopFilterMq.matches) return;
  const k = det.dataset.filterSheet;
  if (k === 'msg') st.msgFiltersOpen = det.open;
  else if (k === 'act') st.actFiltersOpen = det.open;
  else if (k === 'work') st.workFiltersOpen = det.open;
}, true);
// 3.9.3: filter dropdown chevrons rotate like fold dropdowns. Native select
// open state is not exposed, so mirror it: pointer/keyboard open toggles
// .is-open on the label, change/blur/Escape/outside click closes it.
const filterSelect = (e: Event): HTMLSelectElement | null =>
  (e.target as HTMLElement).closest?.('.msg-filters select, .thread-tools select') as HTMLSelectElement | null;
panel.addEventListener('pointerdown', (e) => {
  const sel = filterSelect(e); if (!sel) return;
  sel.closest('.field')?.classList.toggle('is-open');
});
panel.addEventListener('keydown', (e) => {
  const sel = filterSelect(e); if (!sel) return;
  if (['ArrowDown', 'ArrowUp', ' ', 'Enter'].includes(e.key)) sel.closest('.field')?.classList.add('is-open');
  if (e.key === 'Escape') sel.closest('.field')?.classList.remove('is-open');
});
panel.addEventListener('focusout', (e) => { filterSelect(e)?.closest('.field')?.classList.remove('is-open'); });
document.addEventListener('pointerdown', (e) => {
  if (!filterSelect(e)) document.querySelectorAll('.msg-filters .field.is-open, .thread-tools .field.is-open').forEach((el) => el.classList.remove('is-open'));
});
panel.addEventListener('change', (e) => {
  const t = e.target as HTMLElement;
  filterSelect(e)?.closest('.field')?.classList.remove('is-open');
  if (t.id === 'msg-prospect') { st.msgProspect = (t as HTMLSelectElement).value; st.msgPage = 1; renderWithFocus('#msg-prospect'); }
  else if (t.id === 'msg-channel') { st.msgChannel = (t as HTMLSelectElement).value; st.msgPage = 1; renderWithFocus('#msg-channel'); }
  else if (t.id === 'msg-date') { st.msgDate = (t as HTMLSelectElement).value; st.msgPage = 1; renderWithFocus('#msg-date'); }
  else if (t.id === 'msg-sort') { st.msgSort = (t as HTMLSelectElement).value as 'az' | 'newest' | 'oldest'; st.msgPage = 1; renderWithFocus('#msg-sort'); }
  else if (t.closest('[data-thread-status]')) { const el = t.closest<HTMLSelectElement>('[data-thread-status]')!; const id = el.dataset.threadStatus!; st.threadTools ??= {}; st.threadTools[id] = { ...st.threadTools[id], status: el.value, page: 1 }; st.openThreads = [...new Set([...(st.openThreads ?? []), id])]; renderWithFocus(`[data-thread-status="${CSS.escape(id)}"]`); }
  else if (t.closest('[data-thread-channel]')) { const el = t.closest<HTMLSelectElement>('[data-thread-channel]')!; const id = el.dataset.threadChannel!; st.threadTools ??= {}; st.threadTools[id] = { ...st.threadTools[id], channel: el.value, page: 1 }; st.openThreads = [...new Set([...(st.openThreads ?? []), id])]; renderWithFocus(`[data-thread-channel="${CSS.escape(id)}"]`); }
  else if (t.closest('[data-thread-sort]')) { const el = t.closest<HTMLSelectElement>('[data-thread-sort]')!; const id = el.dataset.threadSort!; st.threadTools ??= {}; st.threadTools[id] = { ...st.threadTools[id], sort: el.value as 'newest' | 'oldest', page: 1 }; st.openThreads = [...new Set([...(st.openThreads ?? []), id])]; renderWithFocus(`[data-thread-sort="${CSS.escape(id)}"]`); }
  else if (t.id === 'activity-type-filter') { st.actType = (t as HTMLSelectElement).value; st.actPage = 1; renderWithFocus('#activity-type-filter'); }
  else if (t.id === 'activity-status-filter') { st.actStatus = (t as HTMLSelectElement).value; st.actPage = 1; renderWithFocus('#activity-status-filter'); }
  else if (t.id === 'activity-channel-filter') { st.actChannel = (t as HTMLSelectElement).value; st.actPage = 1; renderWithFocus('#activity-channel-filter'); }
  else if (t.id === 'activity-sort') { st.actSort = (t as HTMLSelectElement).value as 'newest' | 'oldest'; st.actPage = 1; renderWithFocus('#activity-sort'); }
});
document.addEventListener('submit', async (e) => {
  const sigForm = (e.target as HTMLElement).closest<HTMLFormElement>('#signal-form');
  if (sigForm && st.signal) {
    e.preventDefault();
    const ta = sigForm.querySelector<HTMLTextAreaElement>('#signal-input');
    const body = (ta?.value ?? '').trim();
    const errEl = sigForm.querySelector<HTMLElement>('#signal-err');
    if (!body) {
      st.signal.formError = 'Type a message before sending.';
      if (errEl) errEl.textContent = st.signal.formError;
      ta?.setAttribute('aria-invalid', 'true');
      ta?.focus({ preventScroll: true });
      return;
    }
    st.signal.formError = '';
    if (errEl) errEl.textContent = '';
    ta?.removeAttribute('aria-invalid');
    const sendBtn = sigForm.querySelector<HTMLButtonElement>('#signal-send');
    if (!signalDraftClientId || signalDraftBody !== body) {
      signalDraftClientId = newClientId();
      signalDraftBody = body;
    }
    let sentMsg: SignalMessageApi | null = null;
    const ok = await runSubmitMorph(sendBtn, async () => {
      const r = await postJson('/api/signal/messages', { clientId: signalDraftClientId, body });
      if (!r) { st.signal!.formError = 'Could not reach Signal Room.'; return false; }
      if (!r.ok) { st.signal!.formError = failText(r, 'Message not sent'); if (errEl) errEl.textContent = st.signal!.formError; return false; }
      sentMsg = (r.body as { message?: SignalMessageApi }).message ?? null;
      return true;
    }, announce, 'Message sent.');
    if (!ok) return;
    signalDraftClientId = '';
    signalDraftBody = '';
    if (sentMsg) st.signal.messages = [...st.signal.messages, sentMsg];
    const clearedSearch = !!st.signal.query;
    st.signal.draft = '';
    st.signal.query = '';
    st.signal.statusNote = clearedSearch ? 'Message sent. Search cleared to show your message.' : '';
    st.signal.unread = signalUnreadCount(st.signal.messages, 'marco');
    renderWithFocus('#signal-input');
    return;
  }
  const form = (e.target as HTMLElement).closest<HTMLFormElement>('#compose-form');
  if (!form) return;
  e.preventDefault();
  const fd = new FormData(form);
  const err = document.getElementById('compose-err')!;
  const key = String(fd.get('key') ?? '');
  if (!key) { err.textContent = 'Pick who this is for first.'; return; }
  const to = document.getElementById('compose-to') as HTMLSelectElement | null;
  const selOpt = to?.selectedOptions[0];
  const recipient = selOpt?.dataset.recipient?.trim() || (selOpt?.textContent ?? '').split('·')[0]?.replace(/\s*\(Sample\)\s*$/i, '').trim() || null;
  const submitBtn = document.getElementById('compose-sent') as HTMLButtonElement | null;
  let sendInfo: { channel: string; sentDate: string; replyDue: string; sendKind?: string } | null = null;
  const ok = await runSubmitMorph(submitBtn, async () => {
    const r = await postJson('/api/dashboard/message-send', {
      key,
      channel: String(fd.get('channel') ?? 'Email'),
      sentDate: String(fd.get('sentDate') ?? ''),
      template: String(fd.get('template') ?? ''),
      body: String(fd.get('body') ?? '').trim() || null,
      recipient,
      sendKind: String(fd.get('sendKind') ?? 'log-as-sent'),
      outcome: String(fd.get('outcome') ?? '').trim() || null,
    });
    if (!r) return false;
    if (!r.ok) { err.textContent = failText(r, 'Not recorded'); return false; }
    sendInfo = (r.body as { send: { channel: string; sentDate: string; replyDue: string; sendKind?: string } }).send;
    return true;
  }, announce, 'Logged.');
  if (!ok || !sendInfo) return;
  const send = sendInfo as { channel: string; sentDate: string; replyDue: string; sendKind?: string };
  err.textContent = '';
  (document.getElementById('compose') as HTMLDialogElement | null)?.close();
  await load();
  const label = send.sendKind === 'reply' ? 'Reply logged' : send.sendKind === 'actually-sent' ? 'Marked actually sent' : 'Logged as sent';
  const msg = `${label} via ${send.channel} on ${fmtDay(send.sentDate)}. Auto follow-up ${fmtDay(send.replyDue)} (+3 business days after outreach).`;
  showToast(msg);
  announce(msg);
});

// 3-dot menus: arrow keys move, Esc closes and returns focus to the summary
document.addEventListener('keydown', (e) => {
  const menu = (e.target as HTMLElement).closest?.('details.act-menu, details.menu') as HTMLDetailsElement | null;
  if (!menu?.open) return;
  const items = [...menu.querySelectorAll<HTMLElement>('.menu-act:not([disabled])')];
  if (e.key === 'Escape') { menu.open = false; menu.querySelector('summary')?.focus(); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
  if (!items.length) return;
  e.preventDefault();
  const i = items.indexOf(document.activeElement as HTMLElement);
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
    : e.key === 'ArrowDown' ? Math.min(items.length - 1, i + 1) : Math.max(0, i - 1);
  items[next].focus();
});

// ---------- data ----------
function reauth(r: Response) {
  // 2.0: a 401 is either no session (sign in) or no dashboard step-up (unlock, 8 hours).
  void r.json().catch(() => null).then((why: { error?: string } | null) => {
    location.href = why?.error === 'step_up' ? `/dashboard/unlock${location.hash}` : `/login?next=${encodeURIComponent('/dashboard')}`;
  });
}
/** Typing in a field? Then a background refresh waits, so nothing re-renders under the cursor. */
const editing = () => { const a = document.activeElement; return !!a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName); };
/** Fetch with a hard timeout: a hung request must never leave Loading forever. */
async function fetchTimeout(url: string, ms: number): Promise<Response> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal: ctl.signal }); }
  finally { clearTimeout(t); }
}
let showDashSkeleton = false;
let dashSkeletonSlow = false;
const dashSkeletonGate = createSkeletonGate({
  onShow: () => { showDashSkeleton = true; if (!data && !loadError) render(); },
  onSlow: () => { dashSkeletonSlow = true; if (!data && !loadError) render(); },
  onHide: () => { showDashSkeleton = false; dashSkeletonSlow = false; },
});

let signalReadTimer = 0;
let signalPrefetched = false;
let signalDraftClientId = '';
let signalDraftBody = '';
const signalPinBusy = new Set<string>();
function cancelSignalReadTimer() {
  clearTimeout(signalReadTimer);
  signalReadTimer = 0;
}

async function loadSignalRoom(opts: { force?: boolean; markReadAfterView?: boolean } = {}) {
  const { force = false, markReadAfterView = false } = opts;
  const sig = st.signal ?? (st.signal = emptySignalState());
  if (sig.loading && !force) return;
  sig.loading = true;
  sig.error = '';
  const gate = createSkeletonGate({
    onShow: () => { sig.slow = false; if (st.tab === 'messages' && st.msgView === 'signal') render(); },
    onSlow: () => { sig.slow = true; if (st.tab === 'messages' && st.msgView === 'signal') render(); },
  });
  if (!sig.loaded && markReadAfterView) gate.start();
  try {
    const r = await fetchTimeout('/api/signal/messages', 10_000);
    if (r.status === 401) return reauth(r);
    if (!r.ok) {
      const j = await r.json().catch(() => ({})) as { error?: string };
      sig.error = j.error ?? `Request failed (${r.status}).`;
      return;
    }
    const j = await r.json() as { messages?: SignalMessageApi[] };
    sig.messages = Array.isArray(j.messages) ? j.messages : [];
    sig.unread = signalUnreadCount(sig.messages, 'marco');
    sig.loaded = true;
    sig.error = '';
  } catch {
    sig.error = 'Could not reach Signal Room. Check your connection and try again.';
  } finally {
    sig.loading = false;
    gate.finish(() => {
      if (st.tab === 'messages') render();
      if (markReadAfterView && sig.loaded && sig.unread > 0 && st.tab === 'messages' && st.msgView === 'signal') {
        cancelSignalReadTimer();
        signalReadTimer = window.setTimeout(() => {
          signalReadTimer = 0;
          if (st.tab === 'messages' && st.msgView === 'signal' && document.visibilityState === 'visible' && st.signal && st.signal.unread > 0) {
            void markSignalAllRead(false);
          }
        }, 1200);
      }
    });
  }
}

async function markSignalAllRead(refocus: boolean) {
  const sig = st.signal;
  if (!sig) return;
  const r = await postJson('/api/signal/read', {});
  if (!r || !r.ok) { if (refocus) showToast(r ? failText(r, 'Could not mark read') : 'Network error.'); return; }
  sig.messages = sig.messages.map((m) => m.from === 'marco' ? m : { ...m, receipts: { ...m.receipts, marco: 'read' } });
  sig.unread = 0;
  if (refocus) renderWithFocus('#signal-search');
  else if (st.tab === 'messages' && st.msgView === 'signal') render();
}

async function load(background = false, manual = false) {
  if (background && (editing() || document.querySelector('dialog[open]'))) return;
  if (!manual && quotaOpen()) {
    pollFailed = true;
    loadError = QUOTA_MESSAGE;
    render();
    return;
  }
  if (!data && !loadError) dashSkeletonGate.start();
  $('refresh').setAttribute('aria-busy', 'true');
  try {
    const r = await fetchTimeout('/api/dashboard', 10_000);
    if (r.status === 401) return reauth(r);
    if (!r.ok) {
      const body = await r.json().catch(() => ({}));
      notePollFailure(body);
      loadError = quotaOpen() ? QUOTA_MESSAGE : data ? COPY.refreshFailed : COPY.unreachable;
      throw new Error(`status ${r.status}`);
    }
    const next = (await r.json()) as DashboardResponse;
    if (data?.receivedAt !== next.receivedAt) bodyCache.clear();
    const changed = data?.revision !== next.revision;
    data = next;
    staleSavedAt = next.snapshotMeta?.stale ? next.snapshotMeta.savedAt : null;
    if (next.snapshotMeta?.stale) loadError = 'Storage quota reached. Showing last saved data until it resets at midnight UTC.';
    loadError = '';
    notePollSuccess();
    pendingUpdate = false;
    lastChecked = Date.now();
    writeStaleCache(staleStore(), DASHBOARD_STALE_KEY, next, lastChecked);
    if (changed && next.revision) { try { new BroadcastChannel('virtual-office').postMessage({ revision: next.revision, dashboard: next }); } catch { /* older browser */ } }
  } catch (e) {
    if (!(e instanceof Error && /^status \d+$/.test(e.message))) {
      notePollFailure();
      loadError = quotaOpen() ? QUOTA_MESSAGE : data ? COPY.refreshFailed : COPY.unreachable;
    }
  } finally {
    $('refresh').removeAttribute('aria-busy');
    (window as unknown as { __voBooted?: boolean }).__voBooted = true; // boot watchdog: first load settled
  }
  dashSkeletonGate.finish(() => {
    render();
    if (openJobId !== null && jobWs.open) renderWorkspaceBody();
    // A deep link (#comm:...) waits for the first data so it opens over the right tab.
    // After that, auto-sync must never reopen a drawer Marco closed (Dec 24 stuck modal),
    // and an open drawer only re-renders when the data actually changed.
    const { item } = parseHash();
    if (item && deepLinkPending && !openKey && !(openJobId !== null && jobWs.open)) { deepLinkPending = false; route(false); }
    else if (openKey && data?.revision !== drawerRevision) void openItem(openKey);
    drawerRevision = data?.revision;
    if (data && !signalPrefetched && !st.signal?.loaded && !(st.tab === 'messages' && st.msgView === 'signal')) {
      signalPrefetched = true;
      void loadSignalRoom({ markReadAfterView: false });
    }
  });
}
const boardApi = initBoard({ data: () => data, shown: eff, post: postJson, refresh: refreshOpenViews, reload: () => load(), toast: showToast, announce, closeDrawer: () => closeDrawer() });

// Last-good copy from this tab session: shown (labeled stale/paused) instead of an
// error screen when the live feed cannot answer. A successful load replaces it.
{
  const cached = readStaleCache<DashboardResponse>(staleStore(), DASHBOARD_STALE_KEY, Date.now());
  if (cached) {
    data = cached.data;
    staleSavedAt = cached.savedAt;
    lastChecked = cached.savedAt;
    pollFailed = true;
    loadError = quotaOpen() ? QUOTA_MESSAGE : 'Showing last saved data while the live feed checks in.';
  }
}

const first = parseHash();
deepLinkPending = !!first.item;
applyLegacy(first);
let openFilesOnLoad = !!first.files;
if ((first.legacy || first.files) && (first.tab || first.files)) history.replaceState(null, '', `#${first.tab ?? 'today'}`);
st.tab = first.tab ?? 'today';
async function loadApplications(force = false) {
  const apps = st.applications ?? (st.applications = emptyApplicationsState());
  if (apps.loading && !force) return;
  apps.loading = true;
  apps.error = '';
  const gate = createSkeletonGate({
    onShow: () => { apps.slow = false; if (st.tab === 'messages' && st.msgView === 'applications') render(); },
    onSlow: () => { apps.slow = true; if (st.tab === 'messages' && st.msgView === 'applications') render(); },
  });
  if (!apps.loaded) gate.start();
  try {
    const r = await fetchTimeout('/api/applications', 10_000);
    if (r.status === 401) return reauth(r);
    if (!r.ok) {
      const j = await r.json().catch(() => ({})) as { error?: string };
      apps.error = j.error ?? `Request failed (${r.status}).`;
      return;
    }
    const j = await r.json() as { applications?: ApplicationRecord[]; intakeConfigured?: boolean };
    apps.items = Array.isArray(j.applications) ? j.applications : [];
    apps.intakeConfigured = !!j.intakeConfigured;
    apps.loaded = true;
    apps.error = '';
  } catch {
    apps.error = 'Could not reach applications queue. Check your connection and try again.';
  } finally {
    apps.loading = false;
    gate.finish(() => {
      if (st.tab === 'messages') render();
    });
  }
}

const appDetailDlg = document.getElementById('app-detail') as HTMLDialogElement | null;
const appDetailBody = document.getElementById('app-detail-body');
const appDetailTitle = document.getElementById('app-detail-title');

function openApplicationModal(id: string) {
  const apps = st.applications;
  if (!apps || !appDetailDlg || !appDetailBody || !appDetailTitle) return;
  const item = apps.items.find((x) => x.id === id);
  if (!item) return;
  apps.selectedId = id;
  apps.saveError = '';
  apps.saveNote = '';
  appDetailTitle.textContent = item.business ? `${item.name} · ${item.business}` : item.name;
  appDetailBody.innerHTML = applicationDetailHtml(item, apps, fmtTime);
  if (!appDetailDlg.open) appDetailDlg.showModal();
  appDetailTitle.focus();
}

appDetailDlg?.addEventListener('click', (ev) => {
  if (ev.target === appDetailDlg || (ev.target as HTMLElement).closest('[data-close]')) {
    appDetailDlg.close();
  }
});

appDetailDlg?.addEventListener('submit', (ev) => {
  const form = (ev.target as HTMLElement).closest<HTMLFormElement>('#app-review-form');
  if (!form || !st.applications) return;
  ev.preventDefault();
  const id = form.dataset.appId!;
  const statusEl = form.querySelector<HTMLSelectElement>('#app-review-status');
  const notesEl = form.querySelector<HTMLTextAreaElement>('#app-review-notes');
  const nextStatus = (statusEl?.value ?? 'new') as ApplicationStatus;
  const nextNotes = notesEl?.value ?? '';
  const apps = st.applications;
  apps.saving = true;
  apps.saveError = '';
  apps.saveNote = '';
  const current = apps.items.find((x) => x.id === id);
  if (current && appDetailBody) appDetailBody.innerHTML = applicationDetailHtml(current, apps, fmtTime);
  void (async () => {
    try {
      const r = await fetch(`/api/applications/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, notes: nextNotes }),
      });
      if (r.status === 401) { reauth(r); return; }
      const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; application?: ApplicationRecord };
      if (!r.ok || !j.application) {
        apps.saveError = j.error ?? `Save failed (${r.status}).`;
      } else {
        apps.items = apps.items.map((x) => x.id === id ? j.application! : x);
        apps.saveNote = 'Review saved.';
        showToast('Application review saved.');
      }
    } catch {
      apps.saveError = 'Network error while saving review.';
    } finally {
      apps.saving = false;
      const updated = apps.items.find((x) => x.id === id);
      if (updated && appDetailBody && appDetailDlg?.open) {
        appDetailBody.innerHTML = applicationDetailHtml(updated, apps, fmtTime);
      }
      if (st.tab === 'messages' && st.msgView === 'applications') render();
    }
  })();
});

panel.addEventListener('input', (ev) => {
  const target = ev.target as HTMLInputElement | null;
  if (target?.id === 'app-search' && st.applications) {
    st.applications.query = target.value;
    const pos = target.selectionStart ?? target.value.length;
    render();
    const nextEl = document.getElementById('app-search') as HTMLInputElement | null;
    if (nextEl) { nextEl.focus(); nextEl.setSelectionRange(pos, pos); }
  }
});

if (first.signal) st.msgView = 'signal';
if (first.applications) st.msgView = 'applications';
if (first.activity) { st.msgView = 'activity'; st.actHighlight = first.activity; }
render();
if (st.tab === 'messages' && st.msgView === 'signal') { signalPrefetched = true; void loadSignalRoom({ markReadAfterView: true }); }
if (st.tab === 'messages' && st.msgView === 'applications') { void loadApplications(); }
if (data) (window as unknown as { __voBooted?: boolean }).__voBooted = true; // cached render counts as booted
void (pollLeader.isLeader() || !data ? load() : Promise.resolve()).then(() => { if (openFilesOnLoad) { openFilesOnLoad = false; openFiles(); } });
// Auto-sync: leader tab polls O(1) revision every 5 minutes, full fetch only on change.
// Failures back off 5m/10m/15m with jitter; a quota error opens the circuit until the
// midnight-UTC reset (manual Refresh still tries once). Editing/dialog defers.
async function pollRevision(force = false) {
  if (pollInFlight) return;
  if (!force && Date.now() < nextPollAt) return; // focus/online must not bypass backoff // focus/visibility/online/broadcast must not stack polls on the DO
  if (quotaOpen()) { pollFailed = true; loadError = QUOTA_MESSAGE; render(); schedulePoll(); return; }
  if (!pollLeader.isLeader()) { schedulePoll(15_000); return; } // follower tab: no network, watch lease
  if (document.visibilityState !== 'visible' || !navigator.onLine) { schedulePoll(); return; }
  pollInFlight = true;
  try {
    const r = await fetchTimeout('/api/dashboard/revision', 10_000);
    if (r.status === 401) return reauth(r);
    if (!r.ok) {
      const body = await r.json().catch(() => ({}));
      notePollFailure(body);
      if (quotaOpen()) loadError = QUOTA_MESSAGE;
      render();
      return;
    }
    const { revision } = (await r.json()) as { revision: string };
    notePollSuccess();
    const action = conflictAction(data?.revision ?? null, revision, editing() || !!document.querySelector('dialog[open]'));
    if (action === 'apply') await load(true);
    else { lastChecked = Date.now(); if (action === 'defer-editing') { pendingUpdate = true; render(); } else if (pendingUpdate && !editing()) await load(true); else render(); }
  } catch { notePollFailure(); render(); } finally { pollInFlight = false; schedulePoll(); }
}
function schedulePoll(override?: number) {
  clearTimeout(pollTimer);
  const delay = override ?? (quotaOpen() && quotaUntil
    ? Math.max(1_000, quotaUntil - Date.now() + Math.round(Math.random() * 5_000))
    : nextDelay(pollFailures, Math.random()));
  nextPollAt = Date.now() + delay;
  pollTimer = window.setTimeout(() => void pollRevision(true), delay);
}
schedulePoll();
setInterval(() => { // freshness age ticker + apply deferred update once editing ends
  if (pendingUpdate && !editing() && !document.querySelector('dialog[open]')) void load(true);
  else if (data) updateFresh();
}, 5_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void pollRevision(); });
addEventListener('focus', () => { if (document.visibilityState === 'visible') void pollRevision(); });
addEventListener('online', () => void pollRevision());
addEventListener('offline', () => render());
try {
  new BroadcastChannel('virtual-office').onmessage = (e: MessageEvent) => {
    const next = (e.data as { dashboard?: DashboardResponse } | null)?.dashboard;
    if (next && next.revision === data?.revision) return; // own broadcast echo
    if (next && next.revision !== data?.revision && !editing() && !document.querySelector('dialog[open]')) {
      data = next; staleSavedAt = null; loadError = ''; notePollSuccess(); pendingUpdate = false;
      lastChecked = Date.now();
      writeStaleCache(staleStore(), DASHBOARD_STALE_KEY, next, lastChecked);
      render();
      return;
    }
    void pollRevision();
  };
} catch { /* older browser */ }
