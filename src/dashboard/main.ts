// 1.8.0 dashboard page (/dashboard). Lightweight: no three.js, one fetch of /api/dashboard,
// a refresh every minute while the tab is visible. Rendering is in view.ts.
import './dashboard.css';
import type { DashboardResponse } from '../dashboard-model';
import { TABS, esc, exampleBanner, freshness, noData, tabBody, tabCounts, testCount, type TabId, type ViewState } from './view';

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
  const counts = tabCounts(data?.snapshot ?? null, st.showTest);
  nav.innerHTML = TABS.map((t) => {
    const c = counts[t.id];
    const n = c ? ` <span class="tab-n${c.tone ? ` ${c.tone}` : ''}"><span class="sr-only">(</span>${esc(c.n)}<span class="sr-only">${t.id === 'overview' ? ' need you' : ''})</span></span>` : '';
    return `<a role="tab" id="tab-${t.id}" href="#${t.id}" aria-controls="panel" aria-selected="${st.tab === t.id}" tabindex="${st.tab === t.id ? 0 : -1}">${t.label}${n}</a>`;
  }).join('');
  // keep the active tab in view on phones (the bar scrolls sideways)
  nav.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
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
  for (const sfx of ['', '-phone']) {
    $(`test-toggle${sfx}`).hidden = !tc;
    $<HTMLInputElement>(`show-test${sfx}`).checked = st.showTest;
    $(`test-n${sfx}`).textContent = String(tc);
  }
  if (!data && !loadError) panel.innerHTML = `<div class="card empty"><p class="empty-title">Loading the dashboard…</p></div>`;
  else if (!s) panel.innerHTML = loadError ? `<div class="card empty"><p class="empty-title">Could not load the dashboard</p><p>The office did not answer. Check the connection, then try again.</p><button type="button" class="btn" id="retry">Try again</button></div>` : noData();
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
for (const id of ['show-test', 'show-test-phone']) $<HTMLInputElement>(id).addEventListener('change', (e) => { st.showTest = (e.target as HTMLInputElement).checked; render(); });
// the display menu closes on Escape and when you click outside it
const menu = $<HTMLDetailsElement>('menu');
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary')?.focus(); } });
document.addEventListener('click', (e) => { if (menu.open && !menu.contains(e.target as Node)) menu.open = false; });
$('refresh').addEventListener('click', () => void load());

// ---------- data ----------
async function load() {
  $('refresh').setAttribute('aria-busy', 'true');
  try {
    const r = await fetch('/api/dashboard', { credentials: 'same-origin', cache: 'no-store' });
    // 2.0: a 401 is either no session (sign in) or no dashboard step-up (unlock, 8 hours).
    if (r.status === 401) {
      const why = await r.json().catch(() => null) as { error?: string } | null;
      location.href = why?.error === 'step_up' ? `/dashboard/unlock${location.hash}` : `/login?next=${encodeURIComponent('/dashboard')}`;
      return;
    }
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
