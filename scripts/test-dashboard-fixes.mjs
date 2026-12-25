// 3.4.26 guard: Marco Dec 24 dashboard fixes stay fixed.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { noteFactHtml } from '../src/dashboard/detail.ts';
import { pagerWindow } from '../src/dashboard/view.ts';

let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++; };
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const main = read('../src/dashboard/main.ts');
const view = read('../src/dashboard/view.ts');
const detail = read('../src/dashboard/detail.ts');
const boardUi = read('../src/dashboard/board-ui.ts');
const remote = read('../src/remote.ts');
const dashHtml = read('../dashboard.html');
const invHtml = read('../invoicing.html');
const dashCss = read('../src/dashboard/dashboard.css');
const calCss = read('../src/styles/calendar.css');
const invCss = read('../src/invoicing/invoicing.css');

// Stuck modal: deep link opens once, close clears item hash, backdrop by rect.
check(dashCss.includes('.item{position:relative}'), 'queue row is positioned so its link overlay stays in its row (stuck-modal root cause)');
check(main.includes('deepLinkPending'), 'deep-link drawer opens on first load only');
check(main.includes('if (parseHash().item) history.replaceState'), 'closing drawer always clears item hash');
check(main.includes('getBoundingClientRect'), 'backdrop click closes by box rect');
check(main.includes("data?.revision !== drawerRevision"), 'auto-sync does not re-render an open drawer on no change');

// Sidebar: brand one line, collapse, foot actions.
check(dashHtml.includes('side-brand') && dashHtml.includes('side-toggle') && dashHtml.includes('side-foot'), 'sidebar brand/toggle/foot markup');
check(!dashCss.includes('Serrano Signal\\A Workspace'), 'two-line CSS wordmark gone');
check(dashCss.includes('body.side-collapsed'), 'collapsed sidebar state');
check(main.includes("localStorage.getItem('vo.side.v1')"), 'sidebar collapse persists');
check(main.includes("foot.append(actions)"), 'Alerts/Search/Settings move to sidebar foot on desktop');

// Messages alphabetical + bounded pager at 100+.
check(view.includes("sort === 'az'") && view.includes('localeCompare'), 'clients alphabetical by default');
assert.deepEqual(pagerWindow(1, 12), [1, 2, 0, 12]);
assert.deepEqual(pagerWindow(6, 12), [1, 0, 5, 6, 7, 0, 12]);
assert.deepEqual(pagerWindow(2, 3), [1, 2, 3]);
check(true, 'pager window bounded with gaps');
check(dashCss.includes('.thread-index{max-height'), 'client index height bounded with scroll');
check(view.includes('thread-index-name'), 'client name and Reply badge never glued');

// Copy icon-only everywhere.
for (const [name, src] of [['view', view], ['detail', detail]]) {
  check(!/>Copy (message|script|draft)</.test(src), `${name}: no text copy buttons`);
}
check(view.includes('copyIconBtn') && detail.includes('copyIconBtn'), 'copy icon button shared');
check(!dashHtml.includes('>Copy digest<'), 'copy digest icon-only');

// Calendar redesign.
check(calCss.includes('.cal-shell{max-width:640px;overflow:clip;box-shadow:none}'), 'calendar flat clipped shell');
check(calCss.includes('.cal-ev-row.tone-warn'), 'agenda rows neutral, tone in dot');

// Detail: redundant facts gone, note read-more, More/Less.
check(!detail.includes("'Times now'") && !detail.includes("'Working overlap'") && !detail.includes("'Async handoff'"), 'redundant prospect facts removed');
check(detail.includes('tzMatters'), 'country/timezone only when it matters');
check(noteFactHtml('one two three').includes('one two three'), 'short note plain');
const long = noteFactHtml('one two three four five six seven eight nine');
check(long.includes('Read more') && long.includes('data-note-full hidden'), 'long note collapses behind Read more');
check(detail.includes('Less details'), 'More details toggles to Less details');

// Actions 2x2 without Log.
check(!boardUi.includes("act('log'"), 'Actions menu has no Log duplicate');
check(dashCss.includes('#cmenu-actions{display:grid;grid-template-columns:1fr 1fr'), 'Actions 2x2 grid');

// Compose X, no Cancel.
check(view.includes('dialog-head') && !view.includes('id="compose-sent">Log as sent (doesn\'t send)</button><button type="button" class="btn" data-close>Cancel'), 'compose has X, no Cancel');

// Timezone in Settings, not on main screen.
check(!remote.includes('id="remote-open"'), 'no top Timezone button');
check(remote.includes('data-open-remote'), 'Settings opens timezone');
check(dashHtml.includes('data-open-remote') && invHtml.includes('data-open-remote'), 'timezone in Dashboard and Invoicing Settings');
check(dashHtml.includes('Personalization') && invHtml.includes('Personalization'), 'Settings is personalization');
check(dashHtml.includes('menu-advanced') && dashHtml.includes('Test rows ('), 'test rows tucked under Advanced');
check((dashHtml.match(/menu-ic/g) ?? []).length >= 6, 'settings rows carry icons');

// Settings theme segmented fills its track in equal thirds, no dead space.
for (const [name, css] of [['dashboard', dashCss], ['invoicing', invCss]]) {
  check(css.includes('.menu-pop .seg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));width:100%'), `${name}: theme segmented equal thirds, no dead space`);
}

if (fails) process.exit(1);
console.log('dashboard fixes guard pass');
