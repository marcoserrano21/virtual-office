// 1.8.0: the office's first script, a few kB. It loads the stylesheet, starts the first
// /api/state request at once (in parallel with the 3D code download instead of after it),
// then loads the scene (main.ts, three.js) as separate chunks. 2.3 (spec 1.12): the early
// summary line is gone with #summary; the Alerts bell count and filter counts carry the counts.
import './style.css';
import { initTheme } from './theme';
import { initMotion } from './motion';
import { fetchState, QuotaError, type Snapshot } from './api';
import { claimLeadership, readQuotaCircuit } from './autosync';
import { BOOT_RETRY_KEY, bootErrorMessage, cacheBustUrl, classifyBootError, reportBootError, shouldRetryChunk } from './boot-error';

declare global {
  interface Window {
    __voFirstState?: Promise<Snapshot>;
    __voBoot?: {
      finish: (reduce: boolean, onDone: () => void) => void;
      fail: (msg: string, dashboard?: boolean) => void;
      stage: (msg: string) => void;
    };
  }
}

// 2.3 Phase 3: the page theme follows the system or your Light / Dark choice, shared with the dashboard
initTheme();
initMotion();
performance.mark('vo:bootstrap');

// 3.10.0: skeleton timers start at first paint (before main.ts / buildWorld).
{
  const t0 = Date.now(), $ = (id: string) => document.getElementById(id);
  let done = false;
  const clr = () => { clearTimeout(slow); clearTimeout(dead); };
  const slow = window.setTimeout(() => { const s = $('loading-slow'); if (!done && s) s.hidden = false; }, 3000);
  const fail = (msg: string, dashboard = false) => {
    if (done) return; done = true; clr();
    document.body.classList.remove('is-booting');
    const l = $('loading'); if (!l) return;
    l.classList.remove('done'); l.removeAttribute('aria-hidden'); l.removeAttribute('aria-busy'); l.setAttribute('role', 'alert');
    const dash = dashboard && import.meta.env.MODE !== 'demo'
      ? '<a class="btn" href="/dashboard">Open Dashboard</a>' : '';
    l.innerHTML = `<div class="loading-error"><p class="loading-txt">${msg.replace(/[<>&]/g, '')}</p><button type="button" class="btn" id="loading-retry">Try again</button>${dash}</div>`;
    const b = $('loading-retry'); b?.addEventListener('click', () => location.reload()); b?.focus({ preventScroll: true });
  };
  const dead = window.setTimeout(() => fail('The office is taking too long to load. Try again.'), 10_000);
  window.__voBoot = {
    fail,
    stage(msg) { if (!done) { const t = document.querySelector('.loading-txt'); if (t) t.textContent = msg; } },
    finish(reduce, onDone) {
      // Progressive reveal may finish the skeleton early; the later finish still
      // owes its callback (the arrival intro), so run it even when already done.
      if (done) { onDone(); return; } done = true; clr();
      const go = () => { const l = $('loading'); l?.classList.add('done'); l?.setAttribute('aria-hidden', 'true'); l?.removeAttribute('aria-busy'); document.body.classList.remove('is-booting'); onDone(); };
      const wait = reduce ? 0 : Math.max(0, 400 - (Date.now() - t0));
      wait > 0 ? window.setTimeout(go, wait) : go();
    },
  };
}

if (import.meta.env.MODE !== 'demo') {
  // Quota circuit open: do not spend a DO read on the early prefetch.
  let until: number | null = null;
  let leader = true;
  try {
    until = readQuotaCircuit(localStorage, Date.now());
    let tabId = sessionStorage.getItem('vo-office-tab-id');
    if (!tabId) { tabId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; sessionStorage.setItem('vo-office-tab-id', tabId); }
    leader = document.visibilityState === 'visible' && claimLeadership(localStorage, 'vo-poll-leader:office', tabId, Date.now());
  } catch { until = null; leader = true; }
  // Follower tabs skip the prefetch entirely; main.ts receives the leader broadcast.
  if (until) window.__voFirstState = Promise.reject(new QuotaError(until));
  else if (leader) window.__voFirstState = fetchState();
  // main.ts handles the rejection; keep the console clean until it attaches.
  window.__voFirstState?.catch(() => undefined);
}
void import('./main').then(() => {
  try { sessionStorage.removeItem(BOOT_RETRY_KEY); } catch { /* private mode */ }
}).catch((e) => {
  console.error(e);
  const kind = classifyBootError(e);
  // Stale cached HTML after a deploy points at a hashed chunk that no
  // longer exists. One cache-busting reload per tab session fixes the
  // skew before Marco ever sees an error; a second failure is honest.
  let retried = false;
  try {
    retried = sessionStorage.getItem(BOOT_RETRY_KEY) === '1';
    if (shouldRetryChunk(kind, retried)) {
      sessionStorage.setItem(BOOT_RETRY_KEY, '1');
      reportBootError(kind, e);
      location.replace(cacheBustUrl(location.href, Date.now()));
      return;
    }
  } catch { /* private mode: fall through to the honest error */ }
  reportBootError(kind, e);
  window.__voBoot?.fail(bootErrorMessage(kind), true);
});

// Sibling pages (Dashboard / Invoicing / sample ops) are separate bundles. Prefetch the
// document on hover/focus intent only, so first load never pays for pages not opened.
{
  const seen = new Set<string>();
  const prefetch = (href: string) => {
    if (seen.has(href)) return; seen.add(href);
    const l = document.createElement('link'); l.rel = 'prefetch'; l.href = href; document.head.append(l);
  };
  addEventListener('pointerover', (e) => {
    const a = (e.target as Element).closest?.('a[href^="/dashboard"],a[href^="/invoicing"],a[href^="/demo-ops"]') as HTMLAnchorElement | null;
    if (a) prefetch(a.pathname);
  }, { passive: true });
  addEventListener('focusin', (e) => {
    const a = (e.target as Element).closest?.('a[href^="/dashboard"],a[href^="/invoicing"],a[href^="/demo-ops"]') as HTMLAnchorElement | null;
    if (a) prefetch(a.pathname);
  });
}
