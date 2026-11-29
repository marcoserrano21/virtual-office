// 2.2: the speed beacon (Marco chose the web-vitals library). Real loads on Marco's own devices:
// LCP, INP and CLS from web-vitals, plus the page's own load time (and the office's draw calls),
// sent once when the tab is hidden, same-origin JSON so the Origin header is present. The private
// builds only: the public demo never imports this file (see the DEMO checks at the call sites).
import { onCLS, onINP, onLCP } from 'web-vitals';
import type { VitalsPage } from './vitals';

export function beacon(page: VitalsPage, extra: () => { load?: number | null; draws?: number | null }) {
  const m: Record<string, number | null> = { lcp: null, inp: null, cls: null };
  // reportAllChanges keeps the latest value here, so whatever runs first on "hidden" sends it
  onLCP((x) => { m.lcp = x.value; }, { reportAllChanges: true });
  onINP((x) => { m.inp = x.value; }, { reportAllChanges: true });
  onCLS((x) => { m.cls = x.value; }, { reportAllChanges: true });
  let sent = false;
  const send = (force = false) => {
    if (sent || (!force && document.visibilityState !== 'hidden')) return;
    sent = true;
    const e = extra();
    const body = JSON.stringify({ page, ...m, load: e.load ?? null, draws: e.draws ?? null, vw: innerWidth });
    fetch('/api/vitals', { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body }).catch(() => {});
  };
  addEventListener('visibilitychange', () => send());
  addEventListener('pagehide', () => send(true));
}
