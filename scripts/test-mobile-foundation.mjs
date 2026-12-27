// 3.10.0 guard: Mobile foundation Phase 1 + Phase 2 invariants.
// Covers: bottom bar math, header height token, target floor tokens, demo
// private-route absence, Signal Room production route + Worker attachment endpoint,
// modal step/pager + no internal scrollbar CSS, flat success morph (no shadow),
// type floor + spacing/border tokens, and duplicate-control markers.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8');

const tokens = rd('src/styles/tokens.css');
const header = rd('src/styles/header.css');
const dashCss = rd('src/dashboard/dashboard.css');
const invCss = rd('src/invoicing/invoicing.css');
const officeCss = rd('src/style.css');
const calCss = rd('src/styles/calendar.css');
const demoCss = rd('src/demo-ops/demo-ops.css');
const login = rd('worker/login-page.ts');
const viteCfg = rd('vite.config.ts');
const officeMain = rd('src/main.ts');
const officeHtml = rd('index.html');
const dashHtml = rd('dashboard.html');
const invHtml = rd('invoicing.html');
const demoHtml = rd('demo-ops.html');
const demoMain = rd('src/demo-ops/main.ts');
const sigView = rd('src/dashboard/signal-view.ts');
const dashView = rd('src/dashboard/view.ts');
const boardView = rd('src/dashboard/board-view.ts');
const boardUi = rd('src/dashboard/board-ui.ts');
const dashMain = rd('src/dashboard/main.ts');
const invMain = rd('src/invoicing/main.ts');
const workerIdx = rd('worker/index.ts');
const stepper = rd('src/ui/modal-stepper.ts');
const morph = rd('src/ui/submit-morph.ts');
const officeBoot = rd('src/boot.ts');

let n = 0; let fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.error('FAIL', name, '—', e.message); }
}

t('bottom bar math exact incl safe-area + hides over dialogs + 320px badge fit', () => {
  assert.ok(tokens.includes('--bbar-h: 68px'));
  for (const [name, css] of [['dashboard', dashCss], ['invoicing', invCss]]) {
    assert.ok(css.includes('height:calc(var(--bbar-h) + env(safe-area-inset-bottom))'), `${name} .bbar height`);
    assert.ok(css.includes('padding-bottom:calc(var(--bbar-h) + env(safe-area-inset-bottom))'), `${name} body padding-bottom`);
    assert.ok(css.includes('body:has(dialog[open]) .bbar{display:none}'), `${name} .bbar hides over dialogs`);
  }
  assert.ok(dashCss.includes('.bi .tab-n{left:auto;right:-4px'), 'badge anchored inside pill');
});

t('header height token + single mobile nav system', () => {
  assert.ok(tokens.includes('--hd-mobile-max: 72px'));
  assert.ok(header.includes('--hd-h: 56px'));
  assert.ok(header.includes('body:has(.bbar) .site-head .views'));
});

t('target floor tokens (>=44px, primary 48px) and 16px fields', () => {
  assert.ok(tokens.includes('--tap-min: 44px'));
  assert.ok(tokens.includes('--tap-primary: 48px'));
  assert.ok(tokens.includes('--t-input: 16px'));
  assert.ok(dashCss.includes('.linkish,.pulse-line a,.foot a{display:inline-flex;align-items:center;min-height:var(--tap-min)'));
  assert.ok(dashCss.includes('.status-line-fold>summary{min-height:var(--tap-min)}'));
  assert.ok(invCss.includes('.inv-preview-link,.inv-pay-link,.foot a,.workflow-guide-fold>summary{display:inline-flex;align-items:center;min-height:var(--tap-min)}'));
  assert.ok(calCss.includes('.cal-filters .fchip,.cal-preset{min-height:var(--tap-min,44px)}'));
  assert.ok(officeCss.includes('.feed-head{min-height:44px'));
  assert.ok(officeCss.includes('.search input{min-height:44px;font-size:var(--t-input)}'));
});

t('demo private-route absence (source + built dist/demo if present)', () => {
  assert.ok(viteCfg.includes('function demoLinks()'));
  assert.ok(viteCfg.includes('/demo-ops#inbox'));
  assert.ok(viteCfg.includes('/demo-ops#today'));
  assert.ok(viteCfg.includes('menu-mobile-nav'), 'demoLinks rewrites mobile nav menu');
  assert.ok(officeMain.includes('DEMO ? (href.startsWith(\'/invoicing\') ? \'/demo-ops#invoicing\' : \'/demo-ops\') : href'));
  assert.ok(!/href="\/(dashboard|invoicing|")/.test(demoHtml), 'demo-ops.html must not link to private routes');
  const distDemo = join(root, 'dist/demo');
  if (existsSync(join(distDemo, 'index.html')) && existsSync(join(distDemo, 'demo-ops.html'))) {
    for (const f of ['index.html', 'demo-ops.html']) {
      const built = readFileSync(join(distDemo, f), 'utf8');
      assert.ok(!/href="\/(dashboard|invoicing|"|#)/.test(built), `built dist/demo/${f} must not link to private routes`);
      assert.ok(!/href="\/"/.test(built), `built dist/demo/${f} must not link to private /`);
    }
  } else {
    console.log('     (note: dist/demo not built yet; checked source plugin only)');
  }
});

t('Signal Room production Dashboard route + Worker attachment endpoint', () => {
  for (const ep of ['/api/signal/messages', '/api/signal/read', '/api/signal/messages/', '/api/signal/attachments/']) {
    assert.ok(dashMain.includes(ep) || sigView.includes(ep), `missing ${ep}`);
  }
  assert.ok(dashView.includes('data-msg-view="signal"'));
  assert.ok(sigView.includes('hits.filter((m) => !m.pinned)'), 'pinned message deduplicated from list');
  assert.ok(!sigView.includes('<p class="signal-attach'), 'no dead <p> attachment chips');
  assert.ok(sigView.includes('fmtTimeFn(m.at)'), 'real formatted timestamps');
  assert.ok(/api\\?\/signal\\?\/attachments/.test(workerIdx));
  assert.ok(demoMain.includes('nowLabel()'), 'demo Signal uses real clock');
  assert.ok(!demoMain.includes("'2026-12-26 23:31'"), 'hard-coded post timestamp removed');
  assert.ok(!demoMain.includes('<p class="signal-attach'), 'demo Signal has no dead <p> attachment chips');
});

t('modal step/pager + no internal scrollbar CSS + proposal client validation', () => {
  assert.ok(stepper.includes('Step ${idx + 1} of ${total}'));
  assert.ok(stepper.includes('modal-step-bar'));
  assert.ok(stepper.includes('← Back'));
  assert.ok(boardUi.includes('attachModalStepper'), 'padd-form stepped');
  assert.ok(dashMain.includes('proposalStepper'), 'proposal-form stepped');
  assert.ok(dashMain.includes('jobNewStepper'), 'job-new-form stepped');
  assert.ok(invMain.includes('invStepper'), 'inv-form stepped');
  assert.ok(dashMain.includes("['clientName', 'Client name']") && dashMain.includes('proposalStepper.jumpToField(el)'), 'proposal validates before fetch');
  assert.ok(dashCss.includes('.goal-dialog.is-stepped,.goal-dialog.is-stepped .goal-box{overflow:hidden'));
  assert.ok(invCss.includes('.inv-dialog.is-stepped,.inv-dialog.is-stepped .goal-box{overflow:hidden'));
  assert.ok(dashCss.includes('.modal-step,.modal-step[hidden]{display:contents!important}'));
  assert.ok(invCss.includes('.modal-step,.modal-step[hidden]{display:contents!important}'));
});

t('flat success morph (no shadow/glow/filter) + double-submit guard', () => {
  assert.ok(morph.includes("btn.dataset.busy === '1'"));
  assert.ok(morph.includes("setAttribute('aria-busy', 'true')"));
  assert.ok(morph.includes('if (!ok) {'));
  assert.ok(dashCss.includes('.btn.is-morph-busy,.btn.is-morph-ok') && dashCss.includes('box-shadow:none;filter:none'));
  assert.ok(invCss.includes('.btn.is-morph-busy,.btn.is-morph-ok') && invCss.includes('box-shadow:none;filter:none'));
});

t('type floor, spacing tokens, login safe-area + neutral focus, tap highlight reset', () => {
  for (const tok of ['--t-xs: 12px', '--t-14: 14px', '--t-16: 16px', '--t-20: 20px', '--t-24: 24px', '--t-2xl: 32px', '--gap-sibling: 8px', '--gap-card: 12px', '--inset-text: 12px', '--inset-child: 12px']) {
    assert.ok(tokens.includes(tok), `missing token ${tok}`);
  }
  assert.ok(tokens.includes('-webkit-tap-highlight-color: transparent'));
  assert.ok(login.includes('--focus:var(--ink)'));
  assert.ok(login.includes('env(safe-area-inset-top)') && login.includes('env(safe-area-inset-bottom)'));
  assert.ok(login.includes('box-shadow:inset 0 0 0 2px var(--ink)'));
  assert.ok(demoCss.includes('env(safe-area-inset-bottom)'));
  assert.ok(officeHtml.includes('class="is-booting"'));
  assert.ok(officeCss.includes('body.is-booting'));
});

t('duplicate-control markers removed', () => {
  assert.ok(!invHtml.includes('id="inv-bbar-new"'), 'duplicate + New removed from invoicing bottom bar');
  assert.ok(!boardView.includes('Saved views'), 'duplicate All row removed from Work grid');
  assert.ok(!dashView.includes('data-export-messages'), 'duplicate Export CSV removed from Messages toolbar');
  assert.ok(officeCss.includes('.card .x{display:none}'), 'duplicate card close hidden on mobile');
  assert.ok(boardUi.includes('!drawerOpen'), 'Generate Proposal omitted from menu when drawer open');
});

t('QA fix round: pinned modal footer, <=4 steps per modal, desktop filters, office single-row header', () => {
  assert.ok(stepper.includes("foot.className = 'modal-step-foot'"), 'stepper wraps error and actions in modal-step-foot');
  const countSteps = (src, name) => {
    const start = src.indexOf(`const ${name} = attachModalStepper(`);
    assert.ok(start >= 0, `missing ${name}`);
    const stepsStart = src.indexOf('steps: [', start);
    assert.ok(stepsStart > start, `missing steps array for ${name}`);
    const end = src.indexOf('validateStep(', stepsStart);
    const slice = src.slice(stepsStart, end > stepsStart ? end : stepsStart + 1500);
    return (slice.match(/\{\s*label:\s*'/g) ?? []).length;
  };
  for (const [src, name, expected] of [
    [dashMain, 'proposalStepper', 4],
    [invMain, 'invStepper', 4],
    [boardUi, 'paddStepper', 4],
    [dashMain, 'jobNewStepper', 3],
  ]) {
    const count = countSteps(src, name);
    assert.ok(count >= 2 && count <= 4, `${name} step count ${count} must be 2..4`);
    assert.equal(count, expected, `${name} step count`);
  }
  assert.ok(dashCss.includes('.modal-step-foot{position:sticky;bottom:calc(-1 * var(--s-5))'), 'desktop sticky modal footer keeps error visible');
  assert.ok(invCss.includes('.modal-step-foot{position:sticky;bottom:calc(-1 * var(--s-5))'), 'invoicing desktop sticky modal footer');
  assert.ok(dashMain.includes('syncDesktopFilterSheets'), 'desktop filters synced open');
  assert.ok(dashCss.includes('.filter-sheet[open]>.filter-sheet-btn{display:none}'), 'summary hidden only when open');
  assert.ok(dashCss.includes('.filter-sheet::details-content'), 'details-content fallback rule present');
  assert.ok(boardView.includes('filtersOpen = false') && dashView.includes('st.workFiltersOpen'), 'workFiltersOpen restored on re-render');
  assert.ok(officeHtml.includes('class="menu-mobile-nav"'), 'Office mobile views live in menu');
  assert.ok(header.includes('.site-head .views, body:has(.bbar) .site-head .views'), 'single-row mobile header applies to Private Office');
});

t('QA fix round: Signal overflow, unread prefetch, #signal hash, explicit pin, stable clientId', () => {
  assert.ok(demoCss.includes('.signal-attach{display:flex;flex-wrap:wrap'), 'demo-ops signal attach wraps');
  assert.ok(demoCss.includes('.signal-body{display:grid;grid-template-columns:minmax(0,1fr)'), 'demo-ops signal body minmax(0,1fr)');
  assert.ok(dashCss.includes('.signal-attach{display:flex;flex-wrap:wrap'), 'dashboard signal attach wraps');
  assert.ok(dashCss.includes('.signal-body{display:grid;grid-template-columns:minmax(0,1fr)'), 'dashboard signal body minmax(0,1fr)');
  assert.ok(dashMain.includes('markReadAfterView') && dashMain.includes('parsed.signal'), 'Signal unread prefetch + #signal routing');
  assert.ok(dashMain.includes("addEventListener('popstate'"), 'popstate restores #signal/back navigation');
  assert.ok(dashMain.includes('{ pinned: nextPinned }') && dashMain.includes('signalPinBusy'), 'pin sends explicit boolean with busy guard');
  assert.ok(dashMain.includes('signalDraftClientId') && dashMain.includes('proposalClientId'), 'stable clientId across retries');
});

t('QA fix round: touch targets, ink focus rings, boot timers, sample pill, type floor, rectangular pills, forced-colors', () => {
  assert.ok(dashCss.includes('.hd-actions .hd-btn,.side-toggle{min-width:var(--tap-min)'), 'hd-btn & side-toggle >=44px');
  assert.ok(boardView.includes('class="bulk-check"') && dashCss.includes('.bulk-check{display:inline-grid;place-items:center;width:var(--tap-min)'), 'bulk checkbox 44px label wrapper');
  assert.ok(/\.feed-list li button\{min-height:(44px|var\(--tap-min,44px\))/.test(officeCss), 'feed-list rows >=44px');
  assert.ok(/\.results li\{min-height:(44px|var\(--tap-min,44px\))\}/.test(officeCss), 'search results >=44px');
  assert.ok(/\.filters-toggle\{[^}]*(width|min-width):(44px|var\(--tap-min,44px\))/.test(officeCss), 'filters-toggle >=44px');
  assert.ok(demoCss.includes('.btn.primary,.pin-btn,.signal-compose button{min-height:var(--tap-primary,48px)}'), 'demo primary 48px');
  assert.ok(login.includes('button[type=submit]:focus-visible{outline:2px solid var(--ink);outline-offset:2px;box-shadow:inset 0 0 0 2px var(--btn-ink)}'), 'login primary neutral visible focus');
  assert.ok(header.includes('.views [aria-current]:focus-visible'), 'current view neutral visible focus');
  assert.ok(officeBoot.includes('10_000') && officeBoot.includes('loading-retry') && officeBoot.includes('__voBoot'), 'boot timers start at first paint with 10s retry');
  assert.ok(officeCss.includes('body.is-booting .skip{display:none!important}'), 'skip link not focusable over skeleton');
  assert.ok(officeCss.includes('body:has(#roster.open,.panel:not([hidden])) :is(.hud-chips,.hud-sub'), 'panel/roster open hides hud-chips');
  assert.ok(officeMain.includes("'3 founding · $400 · Sample'"), 'demo founding pill includes Sample qualifier');
  for (const [name, css] of [['style', officeCss], ['dashboard', dashCss], ['invoicing', invCss], ['demo-ops', demoCss]]) {
    assert.ok(!/font-size:\s*(11|11\.5)px/.test(css), `${name}: no sub-12px font`);
    assert.ok(!/font-size:\s*\.72rem/.test(css), `${name}: no .72rem font`);
  }
  assert.ok(dashCss.includes('.seg-kind,.seg-view{border-radius:var(--r-md)'), 'seg-kind/seg-view rectangular');
  assert.ok(officeCss.includes('.toolbar,.filters,#panel-filters.filters,#panel-filters.filters::before,.marco-prompt'), 'office toolbar/filters/marco-prompt rectangular');
  assert.ok(dashCss.includes('.filter-sheet-btn,.filter-sheet-body,.signal-room') && dashCss.includes('.bbar [aria-current]'), 'dashboard forced-colors coverage');
  assert.ok(officeCss.includes('.loading-card,.menu-mobile-nav a'), 'office forced-colors coverage');
  assert.ok(workerIdx.includes("default-src 'none'; sandbox"), 'attachment binary response includes CSP sandbox');
  assert.ok(dashCss.includes('var(--gap-sibling)') && dashCss.includes('var(--gap-card)') && dashCss.includes('var(--inset-text)') && dashCss.includes('var(--inset-child)'), 'spacing tokens actively used');
});

console.log(`\nmobile-foundation: ${n - fails}/${n} pass`);
if (fails) process.exit(1);
