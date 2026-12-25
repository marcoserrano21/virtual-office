// 1.8.0: the office's first script, a few kB. It loads the stylesheet, starts the first
// /api/state request at once (in parallel with the 3D code download instead of after it),
// then loads the scene (main.ts, three.js) as separate chunks. 2.3 (spec 1.12): the early
// summary line is gone with #summary; the Alerts bell count and filter counts carry the counts.
import './style.css';
import { initTheme } from './theme';
import { initMotion } from './motion';
import { fetchState, QuotaError, type Snapshot } from './api';
import { claimLeadership, readQuotaCircuit } from './autosync';

declare global { interface Window { __voFirstState?: Promise<Snapshot> } }

// 2.3 Phase 3: the page theme follows the system or your Light / Dark choice, shared with the dashboard
initTheme();
initMotion();
performance.mark('vo:bootstrap');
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
void import('./main');
