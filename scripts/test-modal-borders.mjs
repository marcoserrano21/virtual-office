// 3.9.4 guard: Message copy fold never shifts; light neutral 1px box borders.
import { readFileSync } from 'node:fs';
const dash = readFileSync(new URL('../src/dashboard/dashboard.css', import.meta.url), 'utf8');
const inv = readFileSync(new URL('../src/invoicing/invoicing.css', import.meta.url), 'utf8');
const demo = readFileSync(new URL('../src/demo-ops/demo-ops.css', import.meta.url), 'utf8');
let pass = 0; const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } pass++; };
ok(dash.includes('--box-line:rgba(20,20,22,.16)'), 'light neutral box line');
ok(dash.includes('html[data-theme="dark"]{--box-line:rgba(247,246,243,.18)}'), 'dark neutral box line');
ok(/\.card,\.panel,\.queue-fold,\.score-fold,\.ins-card/.test(dash), 'cards/sections bordered');
ok(/dialog,\.goal-dialog,\.palette/.test(dash), 'pop-up modals bordered');
ok(/table\.rows,\.ins-table,\.funnel/.test(dash), 'tables bordered');
ok(/\.thread-copy>summary\{box-sizing:border-box;height:52px;min-height:52px;max-height:52px/.test(dash), 'message copy summary fixed height');
ok(dash.includes('.thread-copy[open]>summary{background:var(--surface-2)'), 'open summary same background');
ok(dash.includes('overflow-anchor:none'), 'scroll anchoring cannot shift summary');
ok(inv.includes('border:1px solid var(--box-line)'), 'invoicing boxes bordered');
ok(demo.includes('.crm-dialog') && demo.includes('border:1px solid var(--box-line)'), 'demo/CRM modal bordered');
ok(!/border[^;]*(--accent|--terra|#d85a38)/i.test(dash.split('3.9.4')[1] ?? ''), 'no accent/highlighted border');
console.log(`modal-borders ${pass}/${pass}`);
