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

// Dec 30 2026 mobile borders (Marco): border/fill edge to text/icon inset
// floor. Horizontal >=12px everywhere; vertical >=12px on containers, rows,
// buttons and fields. Inline count/badge/kbd labels: >=12px inline, compact
// block padding so rows do not balloon. No accent borders, no state shift.
const style = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const header = readFileSync(new URL('../src/styles/header.css', import.meta.url), 'utf8');
const cal = readFileSync(new URL('../src/styles/calendar.css', import.meta.url), 'utf8');
const demo = readFileSync(new URL('../src/demo-ops/demo-ops.css', import.meta.url), 'utf8');
const mb = (css) => css.split('mobile borders')[1] ?? '';
for (const [name, css] of [['dashboard', dash], ['invoicing', inv]]) {
  const layer2 = mb(css);
  ok(layer2.includes('.tab-n{padding-inline:12px}'), `${name} count badge inline inset >=12`);
  ok(layer2.includes('.badge.test{padding:4px 12px}'), `${name} test badge inset`);
  ok(layer2.includes('.field input,.field select'), `${name} field block inset rule`);
  ok(layer2.includes('padding-block:12px'), `${name} field vertical inset >=12`);
  ok(layer2.includes('.bbar{padding-top:12px'), `${name} bottom bar icon inset from top border >=12`);
  ok(layer2.includes('.seg button{padding-inline:12px}'), `${name} segment text inset >=12`);
  ok(!/border[^;]*(--accent|--terra|#d85a38|#ec8466)/i.test(layer2), `${name} no highlighted border in mobile-border layer`);
}
ok(mb(dash).includes('.queue-fold>summary,.score-fold>summary{padding-block:12px}'), 'fold summary text inset from fold border');
ok(mb(dash).includes('.app-answer-row{padding-top:12px}'), 'application answer row inset from divider');
ok(mb(dash).includes('.funnel th,.funnel td{padding-inline:12px}'), 'funnel cell inset from table border');
ok(mb(dash).includes('.ins-table th,.ins-table td{padding:12px}'), 'insight table cell inset');
ok(mb(inv).includes('.letter-stamp{padding:6px 12px}'), 'invoice stamp text inset from its border');
ok(mb(demo).includes('.item{padding:14px 16px}'), 'demo item text inset 16 from card border');
ok(mb(demo).includes('.card .item{border:0;border-top:1px'), 'demo nested item is hairline row, parent inset applies');
ok(mb(demo).includes('input:not([type="checkbox"])'), 'demo bare input gets field padding');
ok(mb(style).includes('.tag{padding:6px 12px}'), 'office name tag text inset >=12 inline');
ok(mb(style).includes('.demo-banner{padding:10px 12px}'), 'office demo banner inset');
ok(mb(style).includes('#panel-filters .fchip{padding-inline:12px}'), 'office filter chip inset');
ok(mb(header).includes('.hd-bell .tab-n{padding-inline:12px}'), 'header count badge inset');
ok(mb(cal).includes('.cal-sample-tag{padding:4px 12px}'), 'calendar sample tag inset');
ok(mb(cal).includes('.cal-ev-row{padding-block:12px}'), 'calendar event row inset');
console.log(`mobile-borders ${pass}/${pass}`);
