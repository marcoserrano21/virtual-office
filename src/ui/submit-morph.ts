// 3.10.0: flat pill-to-circle spinner-to-check morph for confirm buttons.
// Zero box-shadow, zero glow, zero filter in any state. Double-submit guarded.
// Invalid/failed submits never morph to success. Reduced motion stays static.

const CHECK_SVG = '<svg class="morph-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';
const SPINNER_HTML = '<span class="morph-spin" aria-hidden="true"></span>';

function isReducedMotion(): boolean {
  try {
    return document.documentElement.dataset.reduceMotion === '1'
      || matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export async function runSubmitMorph(
  btn: HTMLButtonElement | null | undefined,
  fn: () => Promise<boolean>,
  announce?: (msg: string) => void,
  okMsg = 'Saved.',
): Promise<boolean> {
  if (!btn) return fn();
  if (btn.disabled || btn.dataset.busy === '1') return false;
  const origHtml = btn.innerHTML;
  const origAria = btn.getAttribute('aria-label');
  btn.dataset.busy = '1';
  btn.disabled = true;
  btn.setAttribute('aria-busy', 'true');
  btn.classList.remove('is-morph-ok');
  btn.classList.add('is-morph-busy');
  btn.innerHTML = SPINNER_HTML;
  let ok = false;
  try {
    ok = await fn();
  } catch {
    ok = false;
  }
  if (!ok) {
    btn.classList.remove('is-morph-busy', 'is-morph-ok');
    btn.innerHTML = origHtml;
    if (origAria === null) btn.removeAttribute('aria-label');
    else btn.setAttribute('aria-label', origAria);
    btn.removeAttribute('aria-busy');
    btn.disabled = false;
    delete btn.dataset.busy;
    return false;
  }
  btn.classList.remove('is-morph-busy');
  btn.classList.add('is-morph-ok');
  btn.innerHTML = CHECK_SVG;
  btn.setAttribute('aria-label', okMsg);
  announce?.(okMsg);
  const hold = isReducedMotion() ? 0 : 360;
  if (hold > 0) await new Promise((r) => setTimeout(r, hold));
  btn.classList.remove('is-morph-ok');
  btn.innerHTML = origHtml;
  if (origAria === null) btn.removeAttribute('aria-label');
  else btn.setAttribute('aria-label', origAria);
  btn.removeAttribute('aria-busy');
  btn.disabled = false;
  delete btn.dataset.busy;
  return true;
}
