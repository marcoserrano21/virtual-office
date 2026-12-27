// Card-gap guard (Marco, Dec 26 2026): sibling cards/sections never touch.
// Root cause of the CRM bug: #crm-record was a plain div with no gap, so the
// Harbor Dental / River Florist .item cards rendered flush (0px apart).
// Every container that stacks cards in the sample tour must be a grid/flex
// with a measured gap >= 8px; #crm-record >= 12px (matches .card gap).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tokens = readFileSync(join(root, 'src/styles/tokens.css'), 'utf8');
const css = readFileSync(join(root, 'src/demo-ops/demo-ops.css'), 'utf8');
const html = readFileSync(join(root, 'demo-ops.html'), 'utf8');
const main = readFileSync(join(root, 'src/demo-ops/main.ts'), 'utf8');

const tokenMap = {};
for (const m of tokens.matchAll(/--(s-\d+):\s*(\d+)px/g)) tokenMap[m[1]] = Number(m[2]);

function toPx(val) {
  val = val.trim().split(/\s+/)[0];
  const vm = val.match(/^var\(--(s-\d+)\)$/);
  if (vm) return tokenMap[vm[1]];
  const pm = val.match(/^(-?\d+(?:\.\d+)?)px$/);
  return pm ? Number(pm[1]) : null;
}

function rule(selector) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let matched = null;
  for (const m of stripped.matchAll(/([^{}@]+)\{([^{}]+)\}/g)) {
    const sels = m[1].split(',').map((s) => s.trim());
    if (sels.includes(selector)) matched = matched ? `${matched};${m[2]}` : m[2];
  }
  return matched;
}

function prop(block, name) {
  if (!block) return null;
  const matches = [...block.matchAll(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'gi'))];
  return matches.length ? matches[matches.length - 1][1].trim() : null;
}

let n = 0, fails = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}

// Containers that stack sibling cards/sections in the sample tour.
const containers = [
  ['.stack', 8],          // page sections
  ['.card', 8],           // section children
  ['.list', 8],           // .item cards (inbox)
  ['.stats', 8],          // stat cards
  ['.portal-timeline', 8],// portal rows
  ['.phases', 8],         // phase pills
  ['#crm-record', 12],    // CRM company cards + timeline (the bug)
  ['.crm-cards', 12],     // Phase 5 segment-filtered company cards
  ['.crm-filterbar', 8],  // Phase 6 stage bar + More filters
];

for (const [sel, min] of containers) {
  t(`${sel} stacks with measured gap >= ${min}px`, () => {
    const blk = rule(sel);
    assert.ok(blk, `missing ${sel} rule in demo-ops.css`);
    const display = prop(blk, 'display');
    assert.ok(['grid', 'flex'].includes(display), `${sel} display=${display}, gap would not apply`);
    const gap = toPx(prop(blk, 'gap') ?? '');
    assert.ok(gap !== null && gap >= min, `${sel} gap=${prop(blk, 'gap')} resolves to ${gap}px, need >= ${min}px`);
  });
}

t('CRM .item cards render into the gapped #crm-record container', () => {
  assert.ok(main.includes("getElementById('crm-record')"), 'crm root lookup missing');
  assert.ok(main.includes('class="item"'), 'CRM item cards missing');
  assert.ok(html.includes('id="crm-record"'), '#crm-record missing from demo-ops.html');
});

t('static .item cards in demo-ops.html sit inside .list (gapped)', () => {
  const listBlocks = [...html.matchAll(/<ul class="list">([\s\S]*?)<\/ul>/g)].map((m) => m[1]);
  const inList = listBlocks.join('').match(/class="item"/g)?.length ?? 0;
  const total = html.match(/class="item"/g)?.length ?? 0;
  assert.equal(inList, total, `${total - inList} .item card(s) outside a gapped .list`);
});

console.log(`\ncard-gaps: ${n - fails}/${n} pass`);
if (fails) process.exit(1);
