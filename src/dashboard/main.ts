// Dashboard page (/dashboard). Lightweight: no three.js, one fetch of /api/dashboard, a
// refresh every minute while the tab is visible. Rendering is in view.ts.
// 2.0: the detail drawer (#<kind>:<id> deep links), the Ctrl/Cmd K palette, the editable
// revenue goal, and the on-this-device notes. Every dialog is a native <dialog> opened with
// showModal(), so focus stays inside, the page behind is inert and Esc closes it; focus goes
// back to whatever opened it.
import './dashboard.css';
import { ITEM_KEY, parseGoalInput, type DashboardResponse, type GoalChange, type ItemResponse } from '../dashboard-model';
import { TABS, esc, exampleBanner, fmtDay, fmtTime, freshness, noData, tabBody, tabCounts, testCount, type TabId, type ViewState } from './view';
import { infoHtml, itemInfo, noBodyHtml, renderBody } from './detail';
import { initNotes } from './notes';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const root = document.documentElement;
const THEME_KEY = 'dash-theme';
type Theme = 'auto' | 'light' | 'dark';

// ---------- theme: Auto follows the system, Light and Dark stick ----------
const darkMq = matchMedia('(prefers-color-scheme: dark)');
function readTheme(): Theme {
  try { const v = localStorage.getItem(THEME_KEY); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; }
}
function applyTheme(t: Theme) {
  root.dataset.theme = t === 'auto' ? (darkMq.matches ? 'dark' : 'light') : t;
  root.dataset.themeChoice = t;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = root.dataset.theme === 'dark' ? '#141416' : '#f7f6f3';
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-theme-set]')) b.setAttribute('aria-pressed', String(b.dataset.themeSet === t));
}
let theme = readTheme();
applyTheme(theme);
darkMq.addEventListener('change', () => theme === 'auto' && applyTheme('auto'));
function setTheme(t: Theme) {
  theme = t;
  try { theme === 'auto' ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, theme); } catch { /* private mode */ }
  applyTheme(theme);
}
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-theme-set]');
  if (b) setTheme(b.dataset.themeSet as Theme);
});

// ---------- state ----------
const isTab = (v: string): v is TabId => TABS.some((t) => t.id === v);
const st: ViewState = { tab: 'overview', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null };
let data: DashboardResponse | null = null;
let loadError = '';
/** the item open in the drawer, if any */
let openKey: string | null = null;

function parseHash(): { tab: TabId | null; item: string | null } {
  const h = decodeURIComponent(location.hash.slice(1));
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
  const nav = $('tabs');
  const counts = tabCounts(data?.snapshot ?? null, st.showTest);
  nav.innerHTML = TABS.map((t) => {
    const c = counts[t.id];
    const n = c ? ` <span class="tab-n${c.tone ? ` ${c.tone}` : ''}"><span class="sr-only">(</span>${esc(c.n)}<span class="sr-only">${t.id === 'overview' ? ' need you' : ''})</span></span>` : '';
    return `<a role="tab" id="tab-${t.id}" href="#${t.id}" aria-controls="panel" aria-selected="${st.tab === t.id}" tabindex="${st.tab === t.id ? 0 : -1}">${t.label}${n}</a>`;
  }).join('');
  nav.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
}

function render(focusPanel = false) {
  renderTabs();
  const s = data?.snapshot ?? null;
  st.goal = data?.goal;
  $('fresh').textContent = loadError ? loadError : data ? freshness(data) : 'Loading…';
  $('fresh').classList.toggle('err', !!loadError);
  $('banner').innerHTML = exampleBanner(s);
  const panel = $('panel');
  panel.setAttribute('aria-labelledby', `tab-${st.tab}`);
  const tc = s ? testCount(s) : 0;
  for (const sfx of ['', '-phone']) {
    $(`test-toggle${sfx}`).hidden = !tc;
    $<HTMLInputElement>(`show-test${sfx}`).checked = st.showTest;
    $(`test-n${sfx}`).textContent = String(tc);
  }
  if (!data && !loadError) panel.innerHTML = `<div class="card empty"><p class="empty-title">Loading the dashboard…</p></div>`;
  else if (!s) panel.innerHTML = loadError ? `<div class="card empty"><p class="empty-title">Could not load the dashboard</p><p>The office did not answer. Check the connection, then try again.</p><button type="button" class="btn" id="retry">Try again</button></div>` : noData();
  else panel.innerHTML = tabBody(s, st);
  if (st.tab === 'shelf') initNotes(panel);
  if (focusPanel) panel.focus({ preventScroll: true });
}

// ---------- routing: #tab or #<kind>:<id> ----------
function route(fromHashChange: boolean) {
  const { tab, item } = parseHash();
  if (tab) {
    if (openKey) closeDrawer(false);
    const changed = st.tab !== tab;
    st.tab = tab;
    render(fromHashChange && changed);
    return;
  }
  if (item) {
    const info = itemInfo(data?.snapshot ?? null, item);
    if (info && !openKey) { st.tab = info.tab; render(); }
    void openItem(item);
  }
}
addEventListener('hashchange', () => route(true));
$('tabs').addEventListener('keydown', (e) => {
  const i = TABS.findIndex((t) => t.id === st.tab);
  const go = (j: number) => { e.preventDefault(); const t = TABS[(j + TABS.length) % TABS.length].id; location.hash = t; requestAnimationFrame(() => $(`tab-${t}`)?.focus()); };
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
  const info = itemInfo(data?.snapshot ?? null, key);
  $('drawer-kind').textContent = info?.kind ?? 'Item';
  $('drawer-title').textContent = info?.title ?? (data ? 'Not in the latest sync' : 'Loading…');
  $('drawer-info').innerHTML = info ? infoHtml(info) : data ? '<p class="note">This link points to something that is not in the latest sync. It may have been renamed or removed on the box.</p>' : '';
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
  body.innerHTML = '<p class="note">Loading the text…</p>';
  try {
    const r = await fetch(`/api/dashboard/item/${encodeURIComponent(key)}`, { credentials: 'same-origin', cache: 'no-store' });
    if (r.status === 401) return reauth(r);
    if (r.status === 404) { bodyCache.set(key, 'none'); if (openKey === key) showBody(key, 'none', info); return; }
    if (!r.ok) throw new Error(String(r.status));
    const item = (await r.json()) as ItemResponse;
    bodyCache.set(key, item);
    if (openKey === key) showBody(key, item, info);
  } catch {
    if (openKey === key) body.innerHTML = '<div class="empty"><p class="empty-title">Could not load the text</p><p>The office did not answer. Close this and try again.</p></div>';
  }
}
function showBody(key: string, item: ItemResponse | 'none', info: ReturnType<typeof itemInfo>) {
  if (openKey !== key) return;
  $('drawer-body').innerHTML = item === 'none' ? noBodyHtml(info) : `<p class="drawer-src">From <code>${esc(item.source ?? 'a synced file')}</code>, synced ${esc(fmtTime(item.receivedAt))}.</p><div class="md">${renderBody(item.text, item.links)}</div>`;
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
drawer.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('[data-close]') || e.target === drawer) closeDrawer();
});

// ---------- search and commands (Ctrl K / Cmd K) ----------
const pal = $<HTMLDialogElement>('palette');
const palQ = $<HTMLInputElement>('palette-q');
const palList = $<HTMLUListElement>('palette-list');
interface Cmd { id: string; label: string; hint: string; hay: string; run: () => void }
let palItems: Cmd[] = [];
let palIdx = 0;
let palOpener: HTMLElement | null = null;
function commands(): Cmd[] {
  const out: Cmd[] = TABS.map((t) => ({ id: `go-${t.id}`, label: `Go to ${t.label}`, hint: 'Tab', hay: `go ${t.label} tab`, run: () => { location.hash = t.id; } }));
  out.push(
    { id: 'goal', label: 'Edit the revenue goal', hint: 'Goal', hay: 'edit revenue goal target stretch money', run: () => openGoal() },
    { id: 'refresh', label: 'Refresh the data', hint: 'Command', hay: 'refresh reload sync', run: () => void load() },
    { id: 'test', label: st.showTest ? 'Hide test rows' : 'Show test rows', hint: 'Command', hay: 'test rows simulation show hide', run: () => setShowTest(!st.showTest) },
    ...(['auto', 'light', 'dark'] as Theme[]).map((t) => ({ id: `theme-${t}`, label: `Theme: ${t[0].toUpperCase()}${t.slice(1)}`, hint: 'Display', hay: `theme ${t} dark light mode`, run: () => setTheme(t) })),
    { id: 'lock', label: 'Lock the dashboard', hint: 'Account', hay: 'lock dashboard sign out', run: () => (document.querySelector<HTMLFormElement>('form[action="/dashboard/lock"]'))?.submit() },
  );
  const s = data?.snapshot;
  if (!s) return out;
  const vis = <T extends { test: boolean }>(xs: T[]) => (st.showTest ? xs : xs.filter((x) => !x.test));
  const item = (key: string, label: string, hint: string, extra: string) => ({ id: key, label, hint, hay: `${label} ${hint} ${extra}`, run: () => { location.hash = key; } });
  for (const p of vis(s.prospects)) out.push(item(`prospect:${p.id}`, p.name, `Prospect · ${p.status}`, `${p.area ?? ''} ${p.note ?? ''}`));
  for (const c of vis(s.communications)) out.push(item(`comm:${c.id}`, `${c.who ?? 'Unknown'}: ${c.title}`, `Message · ${c.status}`, c.channel ?? ''));
  for (const p of vis(s.projects)) out.push(item(`project:${p.id}`, p.title, `Project · ${p.stage}`, p.client ?? ''));
  for (const c of s.scorecards) out.push(item(`scorecard:${c.week}`, `Scorecard, week of ${fmtDay(c.week)}`, 'Scorecard', c.week));
  for (const f of vis(s.shelf ?? [])) out.push(item(`file:${f.id}`, f.title, `File · ${f.group}`, f.source ?? ''));
  return out;
}
function palRender() {
  const q = palQ.value.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const all = commands();
  palItems = (words.length ? all.filter((c) => words.every((w) => c.hay.toLowerCase().includes(w))) : all.filter((c) => !c.id.includes(':'))).slice(0, 40);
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
pal.addEventListener('click', (e) => { if (e.target === pal) pal.close(); });
pal.addEventListener('close', () => {
  // if the command did not move focus somewhere new (a drawer, a dialog), go back
  requestAnimationFrame(() => { if (!drawer.open && !goalDlg.open && palOpener?.isConnected && (document.activeElement === document.body || !document.activeElement)) palOpener.focus(); });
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
  void loadGoalLog();
}
async function loadGoalLog() {
  const ul = $('goal-log');
  ul.innerHTML = '<li class="note">Loading…</li>';
  try {
    const r = await fetch('/api/dashboard/goal', { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) throw new Error();
    const { changes } = (await r.json()) as { changes: GoalChange[] };
    ul.innerHTML = changes.length ? changes.map((c) => `<li>$${esc(c.amount.toLocaleString('en-US'))} by ${esc(fmtDay(c.date))} <span class="note">set ${esc(fmtTime(c.at))}</span></li>`).join('') : '<li class="note">No changes yet. It is still the default.</li>';
  } catch { ul.innerHTML = '<li class="note">Could not load the change log.</li>'; }
}
document.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-goal-edit]')) openGoal(); });
goalDlg.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-close]') || e.target === goalDlg) goalDlg.close(); });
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
  try {
    const r = await fetch('/api/dashboard/goal', { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v.value) });
    if (r.status === 401) return reauth(r);
    const body = await r.json().catch(() => ({}));
    if (!r.ok) { err.textContent = body.error ? `Not saved: ${body.error}.` : 'Not saved. Try again.'; return; }
    if (data) data.goal = body.goal;
    err.textContent = '';
    goalDlg.close();
    render();
    announce(`Goal saved: $${v.value.amount.toLocaleString('en-US')} by ${fmtDay(v.value.date)}.`);
  } catch { err.textContent = 'Not saved. The office did not answer.'; }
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
});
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

// ---------- data ----------
function reauth(r: Response) {
  // 2.0: a 401 is either no session (sign in) or no dashboard step-up (unlock, 8 hours).
  void r.json().catch(() => null).then((why: { error?: string } | null) => {
    location.href = why?.error === 'step_up' ? `/dashboard/unlock${location.hash}` : `/login?next=${encodeURIComponent('/dashboard')}`;
  });
}
/** Typing in a field? Then a background refresh waits, so nothing re-renders under the cursor. */
const editing = () => { const a = document.activeElement; return !!a && panel.contains(a) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName); };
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
  } catch {
    loadError = data ? 'Could not refresh. Showing the last copy.' : 'Could not reach the office.';
  } finally {
    $('refresh').removeAttribute('aria-busy');
  }
  render();
  // a deep link (#comm:...) waits for the data so it opens over the right tab
  const { item } = parseHash();
  if (item && !openKey) route(false);
  else if (openKey) void openItem(openKey);
}

const first = parseHash();
st.tab = first.tab ?? 'overview';
render();
void load();
setInterval(() => { if (document.visibilityState === 'visible') void load(true); }, 60_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void load(true); });
