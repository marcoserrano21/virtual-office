// Marco Dec 31: every dropdown chevron animates the same way, everywhere.
// Native select open state is not exposed and a background-image chevron
// cannot rotate, so each select is wrapped once in .select-wrap with a real
// chevron element; pointer/keyboard open mirrors .is-open, and change,
// blur, Escape or an outside pointer closes it. A MutationObserver wraps
// selects added by re-renders and modals (Log popup included).
const CHEVRON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M2.5 4.5 6 8l3.5-3.5"/></svg>';

function wrap(sel: HTMLSelectElement): void {
  if (sel.parentElement?.classList.contains('select-wrap')) return;
  const wrapEl = document.createElement('span');
  wrapEl.className = 'select-wrap';
  sel.before(wrapEl);
  wrapEl.append(sel);
  const chev = document.createElement('span');
  chev.className = 'select-chev';
  chev.innerHTML = CHEVRON;
  wrapEl.append(chev);
}

const wrapAll = (root: ParentNode) => root.querySelectorAll?.('select').forEach((s) => wrap(s as HTMLSelectElement));
const closeAll = (except?: Element | null) =>
  document.querySelectorAll('.select-wrap.is-open').forEach((el) => { if (el !== except) el.classList.remove('is-open'); });

export function initSelectChevrons(): void {
  wrapAll(document);
  new MutationObserver((muts) => {
    for (const m of muts) for (const node of m.addedNodes) {
      if (node instanceof HTMLSelectElement) wrap(node);
      else if (node instanceof Element) wrapAll(node);
    }
  }).observe(document.body, { childList: true, subtree: true });

  document.addEventListener('pointerdown', (e) => {
    const sel = (e.target as HTMLElement).closest?.('select');
    if (!sel) { closeAll(); return; }
    const w = sel.closest('.select-wrap');
    closeAll(w);
    w?.classList.toggle('is-open');
  });
  document.addEventListener('keydown', (e) => {
    const sel = (e.target as HTMLElement).closest?.('select');
    if (!sel) return;
    const w = sel.closest('.select-wrap');
    if (['ArrowDown', 'ArrowUp', ' ', 'Enter'].includes(e.key)) w?.classList.add('is-open');
    if (e.key === 'Escape') w?.classList.remove('is-open');
  });
  document.addEventListener('change', (e) => {
    (e.target as HTMLElement).closest?.('select')?.closest('.select-wrap')?.classList.remove('is-open');
  });
  document.addEventListener('focusout', (e) => {
    (e.target as HTMLElement).closest?.('select')?.closest('.select-wrap')?.classList.remove('is-open');
  });
}
