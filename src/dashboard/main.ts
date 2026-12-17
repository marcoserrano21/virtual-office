// Dashboard page (/dashboard). Lightweight: no three.js, one fetch of /api/dashboard, a
// refresh every minute while the tab is visible. Rendering is in view.ts.
// 2.0: the detail drawer (#<kind>:<id> deep links), the Ctrl/Cmd K palette, the editable
// revenue goal. Every dialog is a native <dialog> opened with
// showModal(), so focus stays inside, the page behind is inert and Esc closes it; focus goes
// back to whatever opened it.
import './dashboard.css';
import { initTheme } from '../theme';
import { ITEM_KEY, parseGoalInput, statusText, type DashboardResponse, type GoalChange, type ItemResponse } from '../dashboard-model';
import { LEGACY_TABS, TABS, esc, exampleBanner, filesHtml, fmtDay, fmtTime, freshness, noData, tabBody, tabCounts, testCount, type TabId, type ViewState, type WorkView } from './view';
import { COPY } from './copy';
import { infoHtml, itemInfo, noBodyHtml, renderBody } from './detail';
import { applyTaps, FOLLOWUP_DEFAULT, parseFollowupInput, UNDO_TOAST_MS, type Applied, type Tap, type TapKind } from '../dashboard-taps';
import { drawerLog, hoursHint, logSheet, tapList, tapsOffered, TAP_LABEL } from './taps-view';
import { applyCards, rowOf, type BoardKind } from '../board';
import { cardDrawer, checkFact, staleNote } from './board-view';
import { failText, initBoard, newClientId, type Saved } from './board-ui';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
// 2.3: the theme rule is shared with the office (src/theme.ts)
initTheme();

// ---------- state ----------
const isTab = (v: string): v is TabId => TABS.some((t) => t.id === v);
const st: ViewState = { tab: 'today', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null, boardKind: 'prospect', stage: '', workView: 'board', colPage: {} };
let data: DashboardResponse | null = null;
let loadError = '';
/** 3.0.2: when the page last checked the office (auto-sync every 60 s, on focus, on show). */
let lastChecked: number | null = null;
/** the item open in the drawer, if any */
let openKey: string | null = null;
/** 2.1: the snapshot with Marco's taps merged in (recomputed on every render). */
let applied: Applied | null = null;
const eff = () => applied?.snapshot ?? data?.snapshot ?? null;

function parseHash(): { tab: TabId | null; item: string | null; legacy?: boolean; kind?: BoardKind; view?: WorkView; files?: boolean } {
  const h = decodeURIComponent(location.hash.slice(1));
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
  const stale = data ? staleNote(data) : '';
  $('fresh').textContent = loadError ? loadError : data ? freshness(data) + stale + (lastChecked ? COPY.autoSync(fmtTime(lastChecked)) : '') : COPY.loading;
  $('fresh').classList.toggle('err', !!loadError || !!stale);
  const panel = $('panel');
  panel.setAttribute('aria-labelledby', `tab-${st.tab}`);
  const tc = s ? testCount(s) : 0;
  for (const sfx of ['', '-phone']) {
    $(`test-toggle${sfx}`).hidden = !tc;
    $<HTMLInputElement>(`show-test${sfx}`).checked = st.showTest;
    $(`test-n${sfx}`).textContent = String(tc);
  }
  const filesBody = document.getElementById('files-body');
  if (filesBody) filesBody.innerHTML = filesHtml(s, st.showTest);
  if (!data && !loadError) panel.innerHTML = `<div class="card empty"><p class="empty-title">${esc(COPY.loadingPanel)}</p></div>`;
  else if (!s) panel.innerHTML = loadError ? `<div class="card empty"><p class="empty-title">${esc(COPY.loadFailedTitle)}</p><p>${esc(COPY.loadFailedBody)}</p><button type="button" class="btn" id="retry">${esc(COPY.tryAgain)}</button></div>` : noData();
  else {
    panel.innerHTML = exampleBanner(s) + tabBody(s, st);
    for (const el of panel.querySelectorAll<HTMLElement>('[data-w]')) el.style.width = `${el.dataset.w}%`;
  }
  if (focusPanel) panel.focus({ preventScroll: true });
}

// ---------- routing: #tab or #<kind>:<id> ----------
function applyLegacy(parsed: ReturnType<typeof parseHash>) {
  if (parsed.kind) st.boardKind = parsed.kind;
  if (parsed.view) st.workView = parsed.view;
}
function route(fromHashChange: boolean) {
  const parsed = parseHash();
  const { tab, item, legacy } = parsed;
  if (parsed.files) {
    applyLegacy(parsed);
    history.replaceState(null, '', `#${st.tab}`);
    render(fromHashChange);
    openFiles();
    return;
  }
  if (tab) {
    if (legacy) { applyLegacy(parsed); history.replaceState(null, '', `#${tab}`); }
    if (openKey) closeDrawer(false);
    const changed = st.tab !== tab;
    st.tab = tab;
    render(fromHashChange && changed);
    return;
  }
  if (item) {
    const info = itemInfo(eff(), item);
    if (info?.tab && !openKey) { st.tab = info.tab; if (info.board) st.boardKind = info.board; render(); }
    void openItem(item);
  }
}
addEventListener('hashchange', () => route(true));
$('tabs').addEventListener('keydown', (e) => {
  const i = TABS.findIndex((t) => t.id === st.tab);
  // focus the new tab after the hashchange render (which moves focus to the panel), so arrow keys keep working
  const go = (j: number) => { e.preventDefault(); const t = TABS[(j + TABS.length) % TABS.length].id, f = () => $(`tab-${t}`)?.focus(); if (t === st.tab) f(); else { addEventListener('hashchange', f, { once: true }); location.hash = t; } };
  if (e.key === 'ArrowRight') go(i + 1);
  else if (e.key === 'ArrowLeft') go(i - 1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(TABS.length - 1);
});

// ---------- the detail drawer ----------
const drawer = $<HTMLDialogElement>('drawer');
const bodyCache = new Map<string, ItemResponse | 'none'>();
let opener: { key: string | null; el: HTMLElement | null } = { key: null, el: null };
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
  if (a) opener = { key: a.dataset.item ?? null, el: a };
}, true);

async function openItem(key: string) {
  openKey = key;
  const info = itemInfo(eff(), key);
  $('drawer-kind').textContent = info?.kind ?? 'Item';
  $('drawer-title').textContent = info?.title ?? (data ? COPY.notInSync.split('.')[0] : COPY.loading);
  $('drawer-info').innerHTML = (info ? infoHtml(info) + drawerCard(key) : data ? `<p class="note">${esc(COPY.notInSync)}</p>` : '') + (info ? drawerLogHtml(key, info.title) : '');
  if (!drawer.open) {
    if (!opener.el) opener = { key, el: document.activeElement as HTMLElement | null };
    drawer.showModal();
    drawer.scrollTop = 0;
    $('drawer-title').focus();
  }
  const body = $('drawer-body');
  if (!info) { body.innerHTML = ''; return; }
  if (!info.hasBody) { body.innerHTML = noBodyHtml(info); return; }
  const cached = bodyCache.get(key);
  if (cached) { showBody(key, cached, info); return; }
  body.innerHTML = `<p class="note">${esc(COPY.loadingText)}</p>`;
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
function showBody(key: string, item: ItemResponse | 'none', info: ReturnType<typeof itemInfo>) {
  if (openKey !== key) return;
  $('drawer-body').innerHTML = item === 'none' ? noBodyHtml(info) : `<p class="drawer-src">${COPY.from(esc(item.source ?? 'a synced file'), esc(fmtTime(item.receivedAt)))}</p><div class="md">${renderBody(item.text, item.links)}</div>`;
}
function closeDrawer(updateHash = true) {
  if (!openKey) return;
  const key = openKey;
  openKey = null;
  if (drawer.open) drawer.close();
  if (updateHash && parseHash().item) history.replaceState(null, '', `#${st.tab}`);
  // focus back to what opened it (the panel re-renders, so find it again by key)
  const back = (opener.key && document.querySelector<HTMLElement>(`#panel [data-item="${CSS.escape(opener.key)}"]`)) || (opener.el?.isConnected ? opener.el : null) || $('panel');
  opener = { key: null, el: null };
  back.focus({ preventScroll: false });
  void key;
}
drawer.addEventListener('close', () => { if (openKey) closeDrawer(); });

// ---------- search and commands (Ctrl K / Cmd K) ----------
const pal = $<HTMLDialogElement>('palette');
const palQ = $<HTMLInputElement>('palette-q');
const palList = $<HTMLUListElement>('palette-list');
interface Cmd { id: string; label: string; hint: string; hay: string; run: () => void }
let palItems: Cmd[] = [];
let palIdx = 0;
let palOpener: HTMLElement | null = null;
function commands(): Cmd[] {
  const out: Cmd[] = [];
  const s = eff();
  if (!s) return out;
  const vis = <T extends { test: boolean }>(xs: T[]) => (st.showTest ? xs : xs.filter((x) => !x.test));
  const item = (key: string, label: string, hint: string, extra: string) => ({ id: key, label, hint, hay: `${label} ${hint} ${extra}`, run: () => { location.hash = key; } });
  for (const p of vis(s.prospects)) out.push(item(`prospect:${p.id}`, p.name, `Prospect · ${p.status}`, `${p.area ?? ''} ${p.note ?? ''}`));
  for (const c of vis(s.communications)) out.push(item(`comm:${c.id}`, `${c.who ?? 'Unknown'}: ${c.title}`, `Message · ${statusText(c.status)}`, c.channel ?? ''));
  for (const p of vis(s.projects)) out.push(item(`project:${p.id}`, p.title, `Project · ${p.stage}`, p.client ?? ''));
  for (const c of s.scorecards) out.push(item(`scorecard:${c.week}`, `Scorecard, week of ${fmtDay(c.week)}`, 'Scorecard', c.week));
  for (const f of vis(s.shelf ?? [])) out.push(item(`file:${f.id}`, f.title, `File · ${f.group}`, f.source ?? ''));
  return out;
}
function palRender() {
  const q = palQ.value.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const all = commands();
  palItems = all.filter((c) => words.every((w) => c.hay.toLowerCase().includes(w))).slice(0, 40);
  palIdx = Math.min(palIdx, Math.max(0, palItems.length - 1));
  palList.innerHTML = palItems.length
    ? palItems.map((c, i) => `<li role="option" id="pal-${i}" aria-selected="${i === palIdx}" data-i="${i}"><span class="pal-label">${esc(c.label)}</span><span class="pal-hint">${esc(c.hint)}</span></li>`).join('')
    : `<li class="pal-empty" role="presentation">Nothing matches "${esc(palQ.value)}".</li>`;
  palQ.setAttribute('aria-activedescendant', palItems.length ? `pal-${palIdx}` : '');
  palList.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function openPalette() {
  if (pal.open) return;
  if (drawer.open) closeDrawer();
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
  if (d && (t === d || t.closest('[data-close]'))) d.close();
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
  err.textContent = 'Saving…';
  {
    const r = await postJson('/api/dashboard/goal', v.value, 'PUT');
    if (!r) return;
    const body = r.body as { error?: string; goal: NonNullable<DashboardResponse['goal']> };
    if (!r.ok) { err.textContent = failText(r, 'Not saved'); return; }
    if (data) data.goal = body.goal;
    err.textContent = '';
    goalDlg.close();
    render();
    announce(`Goal saved: $${v.value.amount.toLocaleString('en-US')} by ${fmtDay(v.value.date)}.`);
  }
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
  // 3.0.2: a message drawer gets a visible Delete, same confirm as cards.
  if (key.startsWith('comm:')) return `<div class="card-acts"><div class="row-btns act-row"><button type="button" class="btn btn-sm" data-log="${esc(key)}" aria-haspopup="dialog">Log</button><button type="button" class="btn btn-sm btn-quiet del-btn" data-card-del="${esc(key)}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-del"/></svg>Delete</button></div></div>`;
  const f = eff() ? rowOf(eff()!, key) : null;
  if (!f) return '';
  const chk = f.kind === 'prospect' ? checkFact(f.row as never) : null;
  return `${chk ? `<p class="note"><strong>${esc(chk[0])}:</strong> ${esc(chk[1])}</p>` : ''}${cardDrawer(f.kind, f.row, st.board?.cards.get(key))}`;
}
function drawerLogHtml(key: string, name: string): string {
  const onBoard = key.startsWith('prospect:') || key.startsWith('project:');
  return drawerLog(key, fileStatus(key), applied?.logs.get(key), data?.taps ?? [], name, !onBoard);
}
function refreshOpenViews() {
  render();
  if (openKey && drawer.open) {
    const info = itemInfo(eff(), openKey);
    $('drawer-info').innerHTML = (info ? infoHtml(info) + drawerCard(openKey) : '') + (info ? drawerLogHtml(openKey, info.title) : '');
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
async function postJson(url: string, body: unknown, method = 'POST'): Promise<Saved | null> {
  try {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 401) { reauth(r); return null; }
    return { ok: r.ok, status: r.status, body: await r.json().catch(() => ({})) };
  } catch { return { ok: false, status: 0, body: { error: 'the office did not answer' } }; }
}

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
  if (!r.ok) { $('tdel-err').textContent = failText(r, 'Not deleted'); return; }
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
panel.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const p = t.closest<HTMLButtonElement>('[data-pstatus]');
  const c = t.closest<HTMLButtonElement>('[data-cstatus]');
  const k = t.closest<HTMLAnchorElement>('[data-tab-link]');
  if (p) { st.prospectStatus = p.dataset.pstatus ?? ''; render(); panel.querySelector<HTMLButtonElement>(`[data-pstatus="${CSS.escape(st.prospectStatus)}"]`)?.focus(); }
  else if (c) { st.commStatus = c.dataset.cstatus ?? ''; render(); panel.querySelector<HTMLButtonElement>(`[data-cstatus="${CSS.escape(st.commStatus)}"]`)?.focus(); }
  else if (k && k.dataset.tabLink === 'communications') { st.commStatus = ''; }
  else if (t.id === 'retry') void load();
  const bk = t.closest<HTMLElement>('[data-board]'), sg = t.closest<HTMLElement>('[data-stage]'), sy = t.closest<HTMLButtonElement>('[data-sync]');
  const vw = t.closest<HTMLElement>('[data-view]'), pg = t.closest<HTMLButtonElement>('[data-col-page]');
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
  const pos = t.selectionStart;
  render();
  const q = $<HTMLInputElement>('q');
  q.focus();
  if (pos !== null) q.setSelectionRange(pos, pos);
});
panel.addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.id === 'week-select') { st.week = t.value; render(); $<HTMLSelectElement>('week-select').focus(); }
});
function setShowTest(v: boolean) { st.showTest = v; render(); }
for (const id of ['show-test', 'show-test-phone']) $<HTMLInputElement>(id).addEventListener('change', (e) => setShowTest((e.target as HTMLInputElement).checked));
const menu = $<HTMLDetailsElement>('menu');
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open && !document.querySelector('dialog[open]')) { menu.open = false; menu.querySelector('summary')?.focus(); } });
document.addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target as Node)) menu.open = false; });
$('refresh').addEventListener('click', () => void load());
function openFiles() {
  $('files-body').innerHTML = filesHtml(eff(), st.showTest);
  const dlg = $<HTMLDialogElement>('files');
  if (!dlg.open) { dlg.showModal(); $('files-title').focus(); }
}
$('open-files').addEventListener('click', () => { menu.open = false; openFiles(); });

// ---------- data ----------
function reauth(r: Response) {
  // 2.0: a 401 is either no session (sign in) or no dashboard step-up (unlock, 8 hours).
  void r.json().catch(() => null).then((why: { error?: string } | null) => {
    location.href = why?.error === 'step_up' ? `/dashboard/unlock${location.hash}` : `/login?next=${encodeURIComponent('/dashboard')}`;
  });
}
/** Typing in a field? Then a background refresh waits, so nothing re-renders under the cursor. */
const editing = () => { const a = document.activeElement; return !!a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName); };
async function load(background = false) {
  if (background && (editing() || document.querySelector('dialog[open]'))) return;
  $('refresh').setAttribute('aria-busy', 'true');
  try {
    const r = await fetch('/api/dashboard', { credentials: 'same-origin', cache: 'no-store' });
    if (r.status === 401) return reauth(r);
    if (!r.ok) throw new Error(`status ${r.status}`);
    const next = (await r.json()) as DashboardResponse;
    if (data?.receivedAt !== next.receivedAt) bodyCache.clear();
    data = next;
    loadError = '';
    lastChecked = Date.now();
  } catch {
    loadError = data ? COPY.refreshFailed : COPY.unreachable;
  } finally {
    $('refresh').removeAttribute('aria-busy');
  }
  render();
  // a deep link (#comm:...) waits for the data so it opens over the right tab
  const { item } = parseHash();
  if (item && !openKey) route(false);
  else if (openKey) void openItem(openKey);
}

initBoard({ data: () => data, shown: eff, post: postJson, refresh: refreshOpenViews, reload: () => load(), toast: showToast, announce, closeDrawer: () => closeDrawer() });

const first = parseHash();
applyLegacy(first);
let openFilesOnLoad = !!first.files;
if ((first.legacy || first.files) && (first.tab || first.files)) history.replaceState(null, '', `#${first.tab ?? 'today'}`);
st.tab = first.tab ?? 'today';
render();
void load().then(() => { if (openFilesOnLoad) { openFilesOnLoad = false; openFiles(); } });
setInterval(() => { if (document.visibilityState === 'visible') void load(true); }, 60_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void load(true); });
addEventListener('focus', () => { if (document.visibilityState === 'visible') void load(true); });
