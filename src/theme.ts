// 2.3 Phase 3 (Marco, Dec 7): one theme rule for the office and the dashboard. Auto follows the
// system (prefers-color-scheme); Light and Dark stick, saved under one key so both pages match.
// The Orlando-time auto theme is gone: the office room keeps its time-of-day lighting
// (Settings, Room lighting), but the page chrome follows only this.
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
