// 3.6.3 spiral calendar guard: Mon-Sun page, categories, icons, stack,
// today/done/overdue marks, filters, sort, day sheet, motion + reduced motion.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCalendarEvents } from '../src/calendar-model.ts';
import { defaultCalendarState } from '../src/calendar-ui.ts';
import {
  applySpiralDay, applySpiralFilter, applySpiralNav, renderSpiralCalendarHtml,
  sortSpiralUpcoming, spiralCategory, spiralIcon, spiralMonthCells,
} from '../src/spiral-calendar.ts';

let n = 0;
const t = (name, fn) => { n++; try { fn(); console.log('ok  ', name); } catch (e) { console.error('FAIL', name, e.message); process.exitCode = 1; } };

const TODAY = '2026-12-25'; // Friday
const snap = {
  version: 2, generatedAt: 0, example: false, scorecards: [],
  prospects: [
    { id: 'ub', name: 'UB Hair Salon', area: 'Orlando', status: 'Contacted', found: '2026-12-01', by: 'Iggy', note: null, confidence: 'high', nextStep: 'Bump follow-up', nextStepDue: '2026-12-28', test: false, source: 'x', hasBody: false },
    { id: 'cake', name: 'The Cake by Mildred', area: 'Orlando', status: 'New', found: '2026-12-01', by: 'Iggy', note: null, confidence: 'low', nextStep: 'Send preview', nextStepDue: '2026-12-28', test: true, source: 'x', hasBody: false },
  ],
  communications: [], projects: [], shelf: [],
};
const res = {
  now: 0, snapshot: snap, proposals: [],
  jobs: [{ job: { id: 1, client: 'UB Hair Salon', prospectKey: 'prospect:ub', sprint: 'discovery', phase: 'Audit', status: 'Active', dueDate: '2026-12-28', test: false }, tasks: [{ id: 1, title: 'Teardown', owner: 'Iggy', status: 'todo', due: '2026-12-20' }, { id: 2, title: 'Preview', owner: 'Iggy', status: 'todo', due: '2026-12-28' }], deliverables: [], handoffs: [], events: [], invoices: [] }],
  invoices: [{ id: 9, number: 'INV-1', client: 'UB Hair Salon', status: 'paid', dueDate: '2026-12-10', paidDate: '2026-12-09', test: false }],
  ops: { sends: [] }, activity: [],
};
const events = buildCalendarEvents({ snapshot: snap, res }, { scope: 'all', showTest: true, today: TODAY, tz: 'America/New_York' });

t('real records carry entity + category', () => {
  assert.ok(events.length >= 5);
  assert.ok(events.every((e) => e.entity), 'entity missing');
  assert.equal(spiralCategory(events.find((e) => e.kind === 'prospect-step')), 'clients');
  assert.equal(spiralCategory(events.find((e) => e.kind === 'job-due')), 'projects');
  assert.equal(spiralCategory(events.find((e) => e.kind === 'invoice-paid')), 'business');
});
t('icons are per-business and stable', () => {
  const ub = events.find((e) => e.entity === 'UB Hair Salon');
  assert.equal(spiralIcon(ub), '💈');
  const cake = events.find((e) => e.entity === 'The Cake by Mildred');
  assert.equal(spiralIcon(cake), '🥐');
  assert.equal(spiralIcon(ub), spiralIcon({ ...ub }));
});
t('month cells start Monday', () => {
  const cells = spiralMonthCells(2026, 11);
  assert.equal(cells[0].day, '2026-11-30'); // Dec 1 2026 is Tuesday
  assert.equal(new Date(`${cells[0].day}T00:00:00Z`).getUTCDay(), 1);
});
t('render: spiral page, Mon-Sun, total, filters, stack overflow, marks', () => {
  const html = renderSpiralCalendarHtml(events, defaultCalendarState(TODAY), { today: TODAY });
  for (const s of ['sp-binding', 'sp-ring', '>Mon<', '>Sun<', '>dates<', 'data-spiral-filter="clients"', 'data-spiral-filter="projects"', 'data-spiral-filter="business"', 'sp-overflow', 'is-today', 'is-overdue', 'is-done', 'sample', 'Next 3 days']) {
    assert.ok(html.includes(s), `missing ${s}`);
  }
  assert.ok(!/style="[^"]*(border|outline)/.test(html), 'no highlighted borders inline');
});
t('filter + day sheet + nav transitions', () => {
  const allHtml = renderSpiralCalendarHtml(events, defaultCalendarState(TODAY), { today: TODAY });
  assert.ok(allHtml.includes('5 real · 1 sample date</p>'), 'all-filter count line');
  let st = applySpiralFilter(defaultCalendarState(TODAY), 'clients');
  const html = renderSpiralCalendarHtml(events, st, { today: TODAY });
  assert.ok(html.includes('>client dates<'));
  assert.ok(html.includes('1 real · 1 sample client date</p>'), 'clients-filter count line updates');
  const projectsHtml = renderSpiralCalendarHtml(events, applySpiralFilter(defaultCalendarState(TODAY), 'projects'), { today: TODAY });
  assert.ok(projectsHtml.includes('3 real · 0 sample project dates</p>'), 'projects-filter count line updates');
  const businessHtml = renderSpiralCalendarHtml(events, applySpiralFilter(defaultCalendarState(TODAY), 'business'), { today: TODAY });
  assert.ok(businessHtml.includes('1 real · 0 sample business dates</p>'), 'business-filter count line updates');
  st = applySpiralDay(st, '2026-12-28');
  assert.ok(renderSpiralCalendarHtml(events, st, { today: TODAY }).includes('sp-sheet'));
  st = applySpiralNav(st, 'next', TODAY);
  assert.equal(st.anchorDay, '2027-01-01');
  assert.equal(st.spiralDir, 'next');
  st = applySpiralNav(st, 'today', TODAY);
  assert.equal(st.anchorDay, TODAY);
});
t('upcoming sort modes', () => {
  const pool = events.filter((e) => e.isOverdue || e.day >= TODAY);
  assert.equal(sortSpiralUpcoming(pool, 'overdue')[0].isOverdue, true);
  const az = sortSpiralUpcoming(pool, 'az');
  assert.ok((az[0].entity ?? '') <= (az[az.length - 1].entity ?? ''));
});
t('css motion + reduced motion + no gridlines', () => {
  const css = readFileSync(new URL('../src/styles/calendar.css', import.meta.url), 'utf8');
  for (const s of ['sp-flip-next', 'sp-odo', 'sp-row-in', 'prefers-reduced-motion:reduce', '.sp-cell.is-today .sp-day-num']) assert.ok(css.includes(s), s);
  const sp = css.slice(css.indexOf('3.6.3 spiral'));
  assert.ok(!/\.sp-cell\{[^}]*border:(?!0[;}])/.test(sp), 'cells have no gridline border');
});
t('next 3 days window + less text + chevron breathing', () => {
  const html = renderSpiralCalendarHtml(events, defaultCalendarState(TODAY), { today: TODAY });
  const upcoming = html.slice(html.indexOf('sp-upcoming'));
  assert.ok(!upcoming.includes('Bump follow-up'), 'Dec 28 (+3) excluded from Next 3 days');
  assert.ok(upcoming.includes('Nothing due.'), 'empty window copy');
  assert.ok(!html.includes('data-spiral-sort') && !html.includes('sp-hint') && !html.includes('Nothing overdue'), 'redundant copy deleted');
  const cal = readFileSync(new URL('../src/styles/calendar.css', import.meta.url), 'utf8');
  const dash = readFileSync(new URL('../src/dashboard/dashboard.css', import.meta.url), 'utf8');
  const inv = readFileSync(new URL('../src/invoicing/invoicing.css', import.meta.url), 'utf8');
  assert.ok(cal.includes('.sp-nav{gap:var(--s-3)}'), 'calendar nav chevrons 12px apart');
  assert.ok(dash.includes('padding:var(--s-3) var(--s-5)') && dash.includes('right:16px;width:36px'), 'dashboard chevrons >=16px clear');
  assert.ok(inv.includes('right:16px;width:36px') && inv.includes('background-position:right 18px'), 'invoicing chevrons >=16px clear');
});
console.log(`spiral calendar guard: ${n} checks`);
if (process.exitCode) process.exit(process.exitCode);
