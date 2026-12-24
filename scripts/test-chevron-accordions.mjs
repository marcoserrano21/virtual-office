// 3.4.21 regression guard: accordion headers are label+hint left, count,
// centered SVG chevron right. No glyph chevrons, no flex-wrap drift.
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let fail = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok' : 'FAIL'} - ${name}`); if (!ok) fail++; };
const view = read('src/dashboard/view.ts'), ins = read('src/dashboard/insights-view.ts');
const css = read('src/dashboard/dashboard.css'), inv = read('src/invoicing/invoicing.css');
for (const [name, src] of [['view', view], ['insights', ins]]) {
  check(`${name}: no glyph chevron`, !src.includes('⌄') && !src.includes('thread-chev'));
  check(`${name}: fold-summary markup`, src.includes('class="fold-summary"') && src.includes('class="fold-label"') && src.includes('class="fold-chev"'));
}
check('queue hints present', view.includes('Follow-ups needing action today') && view.includes('Future follow-ups, in date order'));
check('fold-summary is grid', /\.fold-summary\{display:grid;grid-template-columns:minmax\(0,1fr\) auto auto/.test(css));
check('chevron disc centered svg', css.includes('.fold-chev{display:inline-flex;align-items:center;justify-content:center') && css.includes('details[open]>summary .fold-chev svg{transform:rotate(180deg)}'));
check('no flex-wrap accordion header', !/\.queue-fold>summary,\.score-fold>summary\{[^}]*flex-wrap/.test(css.split('3.4.21')[1] ?? ''));
check('secondary folds chevron disc', css.includes('.drawer-fold>summary::after') && css.includes('.menu-export[open]>summary::after'));
check('invoicing folds chevron disc', inv.includes('.deleted-invoices>summary::after') && inv.includes('.void-reissue[open]>summary::after'));
check('no accent border in chevron block', !/border[^;]*(accent|terra)/.test(css.split('3.4.21')[1] ?? ''));
process.exit(fail ? 1 : 0);
