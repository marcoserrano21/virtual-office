// 3.4.6 CSS breathing-space audit: verifies >=12px side padding, clear chevron/date
// arrow offsets, corner clearance for close icons, and no negative horizontal popup margins.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tokens = readFileSync(join(root, 'src/styles/tokens.css'), 'utf8');
const office = readFileSync(join(root, 'src/style.css'), 'utf8');
const dash = readFileSync(join(root, 'src/dashboard/dashboard.css'), 'utf8');
const inv = readFileSync(join(root, 'src/invoicing/invoicing.css'), 'utf8');
const cal = readFileSync(join(root, 'src/styles/calendar.css'), 'utf8');

const tokenMap = {};
for (const m of tokens.matchAll(/--(s-\d+):\s*(\d+)px/g)) tokenMap[m[1]] = Number(m[2]);

function toPx(val) {
  val = val.trim();
  const vm = val.match(/^var\(--(s-\d+)\)$/);
  if (vm) return tokenMap[vm[1]];
  const pm = val.match(/^(-?\d+(?:\.\d+)?)px$/);
  if (pm) return Number(pm[1]);
  return null;
}

function lastRule(css, selector) {
  // Strip comments and forced-colors resets so default theme rules aren't masked.
  const stripped = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@media\s*\(\s*forced-colors\s*:\s*active\s*\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
  let matched = null;
  for (const m of stripped.matchAll(/([^{}@]+)\{([^{}]+)\}/g)) {
    // Discard anything on the selector line after the closing brace of a previous rule
    const sels = m[1].split(',').map((s) => s.trim());
    if (sels.includes(selector)) {
      matched = matched ? `${matched};${m[2]}` : m[2];
    }
  }
  return matched;
}

function prop(block, name) {
  if (!block) return null;
  const re = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i');
  const matches = [...block.matchAll(new RegExp(re.source, 'gi'))];
  return matches.length ? matches[matches.length - 1][1].trim() : null;
}

function sidePadding(block) {
  const p = prop(block, 'padding');
  let left = null, right = null;
  if (p) {
    const parts = p.split(/\s+/).map(toPx);
    if (parts.length === 1) { left = right = parts[0]; }
    else if (parts.length === 2) { left = right = parts[1]; }
    else if (parts.length === 3) { left = right = parts[1]; }
    else if (parts.length === 4) { right = parts[1]; left = parts[3]; }
  }
  const pl = prop(block, 'padding-left');
  const pr = prop(block, 'padding-right');
  if (pl) left = toPx(pl);
  if (pr) right = toPx(pr);
  return { left, right };
}

let n = 0, fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}

for (const [label, css] of [['office', office], ['dashboard', dash], ['invoicing', inv]]) {
  t(`${label}: select has custom chevron, >=12px left, >=36px right clearance`, () => {
    const blk = lastRule(css, 'select');
    assert.ok(blk, 'missing select rule');
    assert.equal(prop(blk, 'appearance'), 'none');
    const sp = sidePadding(blk);
    assert.ok(sp.left >= 12, `select padding-left ${sp.left} < 12`);
    assert.ok(sp.right >= 36, `select padding-right ${sp.right} < 36`);
    assert.match(prop(blk, 'background-position') ?? '', /right\s+(14|18)px\s+center/);
  });

  t(`${label}: date input has >=12px left and >=12px right padding`, () => {
    const blk = lastRule(css, 'input[type="date"]');
    assert.ok(blk, 'missing date rule');
    const sp = sidePadding(blk);
    assert.ok(sp.left >= 12, `date padding-left ${sp.left} < 12`);
    assert.ok(sp.right >= 12, `date padding-right ${sp.right} < 12`);
  });
}

t('office: popup panels, roster close header and card close icon clear edges >=12px', () => {
  for (const sel of ['.panel.search', '.menu', '.roster-head', '.card .tabs']) {
    const sp = sidePadding(lastRule(office, sel));
    assert.ok(sp.left >= 12 && sp.right >= 12, `${sel}: left=${sp.left} right=${sp.right}`);
  }
  const cx = lastRule(office, '.card .x');
  assert.ok(toPx(prop(cx, 'top')) >= 12 && toPx(prop(cx, 'right')) >= 12);
});

for (const [label, css] of [['dashboard', dash], ['invoicing', inv]]) {
  t(`${label}: popups and menu rows have >=12px side padding and zero negative margins`, () => {
    for (const sel of ['.menu-pop', '.act-menu-pop', '.menu-pop .menu-act', '.act-menu-pop .menu-act', '.goal-box']) {
      const blk = lastRule(css, sel);
      assert.ok(blk, `missing ${sel}`);
      const sp = sidePadding(blk);
      assert.ok(sp.left >= 12 && sp.right >= 12, `${sel}: left=${sp.left} right=${sp.right}`);
      const mg = prop(blk, 'margin') ?? '';
      assert.ok(!/-\d/.test(mg), `${sel} has negative margin: ${mg}`);
    }
  });
}

t('dashboard: buttons, chips and drawer headers have >=12px side padding', () => {
  for (const sel of ['.btn-sm', '.add-prospect', '.drawer-head', '.palette-box']) {
    const sp = sidePadding(lastRule(dash, sel));
    assert.ok(sp.left >= 12 && sp.right >= 12, `${sel}: left=${sp.left} right=${sp.right}`);
  }
});

t('calendar: pagination buttons, timezone pill, shell panels, presets, rows and cards have >=12px side padding', () => {
  for (const sel of ['.cal-tz', '.cal-card', '.msg-card', '.msg-pager .btn', '.cal-fold > summary', '.cal-head', '.cal-lower', '.cal-preset', '.cal-ev-row', '.cal-presets']) {
    const sp = sidePadding(lastRule(cal, sel));
    assert.ok(sp.left >= 12 && sp.right >= 12, `${sel}: left=${sp.left} right=${sp.right}`);
  }
  for (const sel of ['.cal-grid', '.cal-main']) {
    const blk = lastRule(cal, sel);
    assert.ok(blk, `missing ${sel}`);
    assert.equal(prop(blk, 'height'), null, `${sel} must not have fixed height`);
    assert.notEqual(prop(blk, 'overflow'), 'hidden', `${sel} must not clip rows`);
  }
});

t('mobile 320/390 overflow guards: Work bar wraps, invoice rows stack, calendar rows stack at 360px', () => {
  assert.match(dash, /\.work-bar-acts\s*\{[^}]*flex:\s*1\s+1\s+100%[^}]*flex-wrap:\s*wrap/);
  assert.match(dash, /\.seg-view\s*\{[^}]*max-width:\s*100%[^}]*overflow-x:\s*auto/);
  assert.match(inv, /@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*?\.inv-item\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
  assert.match(cal, /@media\s*\(max-width:\s*360px\)\s*\{[\s\S]*?\.cal-ev-row\s*\{\s*grid-template-columns:\s*auto\s+minmax\(0,\s*1fr\)/);
});

t('invoicing line items: >=12px gaps between fields, total, Remove, Add line and total text', () => {
  for (const sel of ['.line-items', '#inv-lines', '.line-items .row-btns']) {
    const blk = lastRule(inv, sel);
    assert.ok(blk, `missing ${sel}`);
    assert.ok(toPx(prop(blk, 'gap')) >= 12, `${sel} gap=${prop(blk,'gap')}`);
  }
  const rows = [...inv.matchAll(/\.line-row\s*\{([^}]*)\}/g)].map(m => m[1]);
  assert.ok(rows.length >= 2 && rows.filter(b => prop(b,'display')).every(b => toPx(prop(b, 'gap')) >= 12), 'every .line-row rule needs gap >=12px');
  // Dec 30 2026 flatten: line-items is no longer a nested box; the modal
  // goal-box inset (>=16px) is the edge breathing space instead.
  assert.match(lastRule(inv, '.line-items'), /border:\s*0/);
  const sp = sidePadding(lastRule(inv, '.goal-box'));
  assert.ok(sp.left >= 16 && sp.right >= 16, `.goal-box padding ${sp.left}/${sp.right}`);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);

