// Marco Dec 24: one reduced-motion choice across Office, Dashboard and
// Invoicing (Settings > Personalization). Saved choice wins; otherwise the
// OS prefers-reduced-motion setting. Same key the office already used.
const KEY = 'de.reduceMotion';
const mq = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;

function stored(): boolean | null {
  try { const v = localStorage.getItem(KEY); return v === null ? null : v === '1'; } catch { return null; }
}
export function reduceMotion(): boolean {
  const v = stored();
  return v === null ? mq.matches : v;
}
function apply() {
  const on = reduceMotion();
  root.dataset.reduceMotion = on ? '1' : '0';
  for (const el of document.querySelectorAll<HTMLInputElement>('[data-motion-toggle]')) el.checked = on;
}
export function initMotion() {
  apply();
  mq.addEventListener('change', apply);
  document.addEventListener('change', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLInputElement>('[data-motion-toggle]');
    if (!el) return;
    try {
      if (el.checked === mq.matches) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, el.checked ? '1' : '0');
    } catch { /* private mode */ }
    apply();
  });
}
