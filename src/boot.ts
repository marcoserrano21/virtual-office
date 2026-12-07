// 1.8.0: the office's first script, a few kB. It loads the stylesheet, starts the first
// /api/state request at once (in parallel with the 3D code download instead of after it),
// writes the status summary line as soon as that answer is in, then loads the scene
// (main.ts, three.js) as separate chunks. A phone sees who needs Marco before the 3D
// office has finished downloading.
import './style.css';
import { initTheme } from './theme';
import { fetchState, type Snapshot } from './api';
import { ACTIVE_TEAM } from './team';
import { classify } from './freshness';
import { etMidnight } from './time';
import { summaryLine } from './status-view';

declare global { interface Window { __voFirstState?: Promise<Snapshot> } }

initTheme();
const DEMO = import.meta.env.MODE === 'demo';
performance.mark('vo:bootstrap');
if (!DEMO) {
  const first = fetchState();
  window.__voFirstState = first;
  first.then((s) => {
    const el = document.getElementById('summary');
    // main.ts owns the line once it runs; only fill the "Loading" placeholder
    if (!el || el.dataset.owner === 'main') return;
    const byId = new Map(s.bots.map((b) => [b.botId, b]));
    const kinds = ACTIVE_TEAM.map((m) => classify(byId.get(m.botId) ?? { state: 'idle', updatedAt: null }, s.now, etMidnight(s.now)).kind);
    el.textContent = summaryLine(ACTIVE_TEAM.length, kinds, 'ok', false);
    el.dataset.owner = 'boot';
    performance.mark('vo:earlySummary');
  }, () => { /* main.ts retries and shows the error */ });
}
void import('./main');
