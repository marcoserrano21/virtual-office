// 1.8.0 dashboard page (/dashboard). Lightweight: no three.js, one fetch of /api/dashboard,
// a refresh every minute while the tab is visible. Rendering is in view.ts.
import './dashboard.css';
import type { DashboardResponse } from '../dashboard-model';
import { TABS, exampleBanner, freshness, noData, tabBody, testCount, type TabId, type ViewState } from './view';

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
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-theme-set]');
  if (!b) return;
  theme = b.dataset.themeSet as Theme;
  try { theme === 'auto' ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, theme); } catch { /* private mode */ }
  applyTheme(theme);
});

// ---------- state ----------
const isTab = (v: string): v is TabId => TABS.some((t) => t.id === v);
const st: ViewState = { tab: 'overview', query: '', prospectStatus: '', commStatus: '', showTest: false, week: null };
let data: DashboardResponse | null = null;
let loadError = '';

function tabFromHash(): TabId {
  const h = location.hash.slice(1);
  return isTab(h) ? h : 'overview';
}

function renderTabs() {
  const nav = $('tabs');
  nav.innerHTML = TABS.map((t) => `<a role="tab" id="tab-${t.id}" href="#${t.id}" aria-controls="panel" aria-selected="${st.tab === t.id}" tabindex="${st.tab === t.id ? 0 : -1}">${t.label}</a>`).join('');
}

function render(focusPanel = false) {
  renderTabs();
  const s = data?.snapshot ?? null;
  $('fresh').textContent = loadError ? loadError : data ? freshness(data) : 'Loading…';
  $('fresh').classList.toggle('err', !!loadError);
  $('banner').innerHTML = exampleBanner(s);
  const panel = $('panel');
  panel.setAttribute('aria-labelledby', `tab-${st.tab}`);
  const tc = s ? testCount(s) : 0;
  const testToggle = $('test-toggle');
  testToggle.hidden = !tc;
  $<HTMLInputElement>('show-test').checked = st.showTest;
  $('test-n').textContent = String(tc);
  if (!data && !loadError) panel.innerHTML = `<p class="empty">Loading the dashboard…</p>`;
  else if (!s) panel.innerHTML = loadError ? `<p class="empty">Could not load the dashboard. <button type="button" class="btn" id="retry">Try again</button></p>` : noData();
  else panel.innerHTML = tabBody(s, st);
  if (focusPanel) panel.focus({ preventScroll: true });
}

// tabs: hash links, plus arrow keys across the tablist
addEventListener('hashchange', () => { st.tab = tabFromHash(); render(true); });
$('tabs').addEventListener('keydown', (e) => {
  const i = TABS.findIndex((t) => t.id === st.tab);
  const go = (j: number) => { e.preventDefault(); const t = TABS[(j + TABS.length) % TABS.length].id; location.hash = t; requestAnimationFrame(() => $(`tab-${t}`)?.focus()); };
  if (e.key === 'ArrowRight') go(i + 1);
  else if (e.key === 'ArrowLeft') go(i - 1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(TABS.length - 1);
});

// filters, search, week picker (delegated, since the panel re-renders)
const panel = $('panel');
panel.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const p = t.closest<HTMLButtonElement>('[data-pstatus]');
  const c = t.closest<HTMLButtonElement>('[data-cstatus]');
  const k = t.closest<HTMLAnchorElement>('[data-tab-link]');
  if (p) { st.prospectStatus = p.dataset.pstatus ?? ''; render(); $(`panel`).querySelector<HTMLButtonElement>(`[data-pstatus="${CSS.escape(st.prospectStatus)}"]`)?.focus(); }
  else if (c) { st.commStatus = c.dataset.cstatus ?? ''; render(); $(`panel`).querySelector<HTMLButtonElement>(`[data-cstatus="${CSS.escape(st.commStatus)}"]`)?.focus(); }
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
$<HTMLInputElement>('show-test').addEventListener('change', (e) => { st.showTest = (e.target as HTMLInputElement).checked; render(); });
$('refresh').addEventListener('click', () => void load());

// ---------- data ----------
async function load() {
  $('refresh').setAttribute('aria-busy', 'true');
  try {
    const r = await fetch('/api/dashboard', { credentials: 'same-origin', cache: 'no-store' });
    if (r.status === 401) { location.href = `/login?next=${encodeURIComponent('/dashboard' + location.hash)}`; return; }
    if (!r.ok) throw new Error(`status ${r.status}`);
    data = (await r.json()) as DashboardResponse;
    loadError = '';
  } catch {
    loadError = data ? 'Could not refresh. Showing the last copy.' : 'Could not reach the office.';
  } finally {
    $('refresh').removeAttribute('aria-busy');
  }
  render();
}

st.tab = tabFromHash();
render();
void load();
setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 60_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void load(); });
