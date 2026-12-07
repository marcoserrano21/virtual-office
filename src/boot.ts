// 1.8.0: the office's first script, a few kB. It loads the stylesheet, starts the first
// /api/state request at once (in parallel with the 3D code download instead of after it),
// then loads the scene (main.ts, three.js) as separate chunks. 2.3 (spec 1.12): the early
// summary line is gone with #summary; the Needs you banner and filter counts carry the counts.
import './style.css';
import { initTheme } from './theme';
import { fetchState, type Snapshot } from './api';

declare global { interface Window { __voFirstState?: Promise<Snapshot> } }

// 2.3 Phase 3: the page theme follows the system or your Light / Dark choice, shared with the dashboard
initTheme();
performance.mark('vo:bootstrap');
if (import.meta.env.MODE !== 'demo') window.__voFirstState = fetchState();
void import('./main');
