// 2.3: one theme for the office and the dashboard. Auto follows the system setting; Light and
// Dark stick, saved under one key so both pages always match. The office scene keeps its own
// time-of-day lighting (Settings, Lighting); only the page chrome follows this.
export type Theme = 'auto' | 'light' | 'dark';
const KEY = 'dash-theme';
const root = document.documentElement;
const mq = matchMedia('(prefers-color-scheme: dark)');
let theme: Theme = 'auto';
try { const v = localStorage.getItem(KEY); if (v === 'light' || v === 'dark') theme = v; } catch { /* private mode */ }

function apply() {
  const t = theme === 'auto' ? (mq.matches ? 'dark' : 'light') : theme;
  root.dataset.theme = t;
  root.dataset.themeChoice = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#141416' : '#f7f6f3');
  for (const b of document.querySelectorAll<HTMLElement>('[data-theme-set]')) b.setAttribute('aria-pressed', String(b.dataset.themeSet === theme));
}

export function initTheme() {
  apply();
  mq.addEventListener('change', () => theme === 'auto' && apply());
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-theme-set]');
    if (!b) return;
    theme = b.dataset.themeSet as Theme;
    try { theme === 'auto' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, theme); } catch { /* private mode */ }
    apply();
  });
}
