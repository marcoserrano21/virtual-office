// 3.9.9 guard: empty-state text never touches box edges.
import { readFileSync } from 'node:fs';
const dash = readFileSync(new URL('../src/dashboard/dashboard.css', import.meta.url), 'utf8');
const inv = readFileSync(new URL('../src/invoicing/invoicing.css', import.meta.url), 'utf8');
const view = readFileSync(new URL('../src/dashboard/view.ts', import.meta.url), 'utf8');
const taps = readFileSync(new URL('../src/dashboard/taps-view.ts', import.meta.url), 'utf8');
let pass = 0; const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } pass++; };
ok(dash.includes('.queue-fold>.queue-empty{margin:0;padding:var(--s-3) var(--s-4) var(--s-4)}'), 'queue empty inset to fold title');
ok(!view.includes('note pad') && !taps.includes('note pad'), 'undefined .pad class never returns');
ok(view.includes('class="note queue-empty"'), 'queue empty uses guarded class');
ok(/\.empty \{ padding: var\(--s-5\) var\(--s-4\)/.test(dash), '.empty padded');
ok(dash.includes('.empty-line{margin:0;padding:12px 16px'), 'dashboard empty-line padded');
ok(inv.includes('.empty-line{padding:var(--s-3) var(--s-4)}'), 'invoicing empty-line padded');
ok(/\.kcol \{[^}]*padding: var\(--s-3\)/.test(dash), 'kempty parent column padded');
ok(dash.includes('.pal-empty { padding: var(--s-4) var(--s-3)'), 'palette empty padded');
console.log(`empty-states ${pass}/${pass}`);
