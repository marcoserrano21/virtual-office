// 3.9.7 guard: text/box breathing space cannot regress to flush edges.
import { readFileSync } from 'node:fs';
const dash = readFileSync(new URL('../src/dashboard/dashboard.css', import.meta.url), 'utf8');
const inv = readFileSync(new URL('../src/invoicing/invoicing.css', import.meta.url), 'utf8');
let pass = 0; const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exit(1); } pass++; };
const layer = dash.split('3.9.7')[1] ?? '';
ok(layer.includes('.prospect-notes{padding:var(--s-4)'), 'prospect notes parent inset, never 0 horizontal');
ok(layer.includes('.pnote-sect,.pnote-sect.is-empty{padding:var(--s-4)'), 'note section text inset 16');
ok(layer.includes('.marco-note,.drawer-sect{padding:var(--s-4)'), 'modal sections inset');
ok(layer.includes('.drawer-fold-body{padding:var(--s-3) var(--s-4) var(--s-4)}'), 'fold body text inset');
ok(layer.includes('.card>.list,.card>.table-wrap,.card>.grid-wrap{margin:var(--s-3) var(--s-4) var(--s-4)}'), 'card child boxes inset');
ok(layer.includes('.tap-row{padding:var(--s-2) var(--s-3)}'), 'row text inset');
ok(!layer.includes('.prospect-notes{padding:var(--s-3) 0}'), 'flush prospect-notes rule not reintroduced');
const ilayer = inv.split('3.9.7')[1] ?? '';
ok(ilayer.includes('.deleted-invoices{padding:var(--s-3) var(--s-4) var(--s-4)}'), 'invoicing archive inset');
ok(ilayer.includes('.letter-items th,.letter-items td{padding-inline:var(--s-3)}'), 'invoice table cell inset');
ok(ilayer.includes('.table-wrap{padding:var(--s-3)}'), 'invoicing table wrap inset');
console.log(`breathing-space ${pass}/${pass}`);

// Dec 30 2026 minimalist flatten: one surface level, hairlines, pager.
const flat = dash.split('minimalist flatten')[1] ?? '';
ok(flat.includes('.drawer-text{background:transparent'), 'drawer text box flattened');
ok(flat.includes('.pnote-sect,.pnote-sect.is-empty{background:transparent'), 'note sections flattened, no inner boxes');
ok(flat.includes('.facts{background:transparent'), 'facts box flattened');
ok(flat.includes('.pager{display:flex'), 'history pager present');
ok(flat.includes('.btn{border:1px solid transparent}'), 'button border reserved, no layout shift');
const iflat = inv.split('minimalist flatten')[1] ?? '';
ok(iflat.includes('fieldset,.intl-fields{border:0') && iflat.includes('.line-items{border:0'), 'invoicing nested fieldsets flattened');
ok(iflat.includes('.btn{border:1px solid transparent}'), 'invoicing button border reserved');
console.log(`flatten ${pass}/${pass}`);
