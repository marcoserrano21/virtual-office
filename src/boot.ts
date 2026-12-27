// 1.8.0: the office's first script, a few kB. It loads the stylesheet, starts the first
// /api/state request at once (in parallel with the 3D code download instead of after it),
// then loads the scene (main.ts, three.js) as separate chunks. 2.3 (spec 1.12): the early
// summary line is gone with #summary; the Alerts bell count and filter counts carry the counts.
import './style.css';
import { initTheme } from './theme';
import { initMotion } from './motion';
import { fetchState, QuotaError, type Snapshot } from './api';
import { claimLeadership, readQuotaCircuit } from './autosync';

declare global {
  interface Window {
    __voFirstState?: Promise<Snapshot>;
    __voBoot?: {
      finish: (reduce: boolean, onDone: () => void) => void;
      fail: (msg: string) => void;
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
  const fail = (msg: string) => {
    if (done) return; done = true; clr();
    document.body.classList.remove('is-booting');
    const l = $('loading'); if (!l) return;
    l.classList.remove('done'); l.removeAttribute('aria-hidden'); l.removeAttribute('aria-busy'); l.setAttribute('role', 'alert');
    l.innerHTML = `<div class="loading-error"><p class="loading-txt">${msg.replace(/[<>&]/g, '')}</p><button type="button" class="btn" id="loading-retry">Try again</button></div>`;
    const b = $('loading-retry'); b?.addEventListener('click', () => location.reload()); b?.focus({ preventScroll: true });
  };
  const dead = window.setTimeout(() => fail('The office is taking too long to load. Try again.'), 10_000);
  window.__voBoot = {
    fail,
    finish(reduce, onDone) {
      if (done) return; done = true; clr();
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
void import('./main').catch((e) => {
  console.error(e);
  window.__voBoot?.fail('The office could not load. Try again.');
});
