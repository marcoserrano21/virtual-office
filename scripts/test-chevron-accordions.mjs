// 3.4.21 regression guard: accordion headers are label+hint left, count,
// centered SVG chevron right. No glyph chevrons, no flex-wrap drift.
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let fail = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok' : 'FAIL'} - ${name}`); if (!ok) fail++; };
const view = read('src/dashboard/view.ts'), ins = read('src/dashboard/insights-view.ts');
const main = read('src/dashboard/main.ts');
const css = read('src/dashboard/dashboard.css'), inv = read('src/invoicing/invoicing.css');
for (const [name, src] of [['view', view], ['insights', ins]]) {
  check(`${name}: no glyph chevron`, !src.includes('⌄') && !src.includes('thread-chev'));
  check(`${name}: fold-summary markup`, src.includes('class="fold-summary"') && src.includes('class="fold-label"') && src.includes('class="fold-chev"'));
}
check('queue hints present', view.includes('Follow-ups needing action today') && view.includes('Future follow-ups, in date order'));
check('fold-summary fixed count+chevron columns', /\.fold-summary\{display:grid;grid-template-columns:minmax\(0,1fr\) 44px 32px/.test(css));
check('count shifted left, chevron pinned column 3', css.includes('.fold-summary .queue-count{grid-column:2;justify-self:start}') && css.includes('.fold-chev{grid-column:3;justify-self:end;'));
check('thread chevron fixed column', css.includes('.thread-summary{display:grid;grid-template-columns:minmax(0,1fr) auto 32px;'));
check('chevron disc centered svg', css.includes('.fold-chev{grid-column:3;justify-self:end;display:inline-flex;align-items:center;justify-content:center') && css.includes('details[open]>summary .fold-chev svg{transform:rotate(180deg)}'));
check('no flex-wrap accordion header', !/\.queue-fold>summary,\.score-fold>summary\{[^}]*flex-wrap/.test(css.split('3.4.21')[1] ?? ''));
check('secondary folds chevron disc', css.includes('.drawer-fold>summary::after') && css.includes('.menu-export[open]>summary::after'));
check('invoicing folds chevron disc', inv.includes('.deleted-invoices>summary::after') && inv.includes('.void-reissue[open]>summary::after'));
check('no accent border in chevron block', !/border[^;]*(accent|terra)/.test(css.split('3.4.21')[1] ?? ''));
check('nested fold rows visible fill', css.includes('.score-fold-body .ins-table-fold>summary') && css.includes('.thread-body .drawer-fold>summary') && css.includes('3.4.22: nested details rows'));
check('fold state captured before rerender', main.includes('captureFoldState(panel)') && main.includes('restoreFoldState(panel)') && main.includes('const foldState = new Map'));
check('menus excluded from fold persistence', !main.split('FOLD_SELECTOR')[1].split('].join')[0].includes('act-menu'));
check('pseudo chevron exact center, no margin/padding drift', css.includes('right:19px;top:50%;width:18px;height:18px;margin:0;padding:0') && inv.includes('right:19px;top:50%;width:18px;height:18px;margin:0;padding:0') && !css.includes('.menu-export>summary::after{margin-left:auto}'));
check('chevron disc exact center', css.includes('right:12px;top:50%;width:32px;height:32px;margin:0;padding:0'));
process.exit(fail ? 1 : 0);
