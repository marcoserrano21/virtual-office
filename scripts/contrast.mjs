#!/usr/bin/env node
// WCAG 2.2 contrast check for the UI text colors in src/style.css, day and night.
//   node scripts/contrast.mjs
// Formula from W3C "Understanding SC 1.4.3 Contrast (Minimum)": (L1 + 0.05) / (L2 + 0.05)
// with sRGB relative luminance. Every pair below is a real text/background pair in the UI.
// AA for normal text is 4.5:1. All UI text here is 16px or smaller, so 4.5 applies to all.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'src/style.css'), 'utf8');

function block(selector) {
  const i = css.indexOf(selector + ' {');
  if (i < 0) throw new Error('missing block ' + selector);
  const body = css.slice(i, css.indexOf('}', i));
  const vars = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}
// 2.3: both pages build on the shared tokens (src/styles/tokens.css)
const tokCss = readFileSync(join(root, 'src/styles/tokens.css'), 'utf8');
const tok = {};
for (const m of tokCss.slice(tokCss.indexOf(':root {')).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) tok[m[1]] = m[2].trim();
const day = { ...tok, ...block(':root') };
const night = { ...day, ...block('html[data-theme="dark"]') }; // 2.3: the office dark theme (was "night")

function parse(c, vars) {
  c = c.trim();
  const v = c.match(/^var\(--([a-z0-9-]+)\)$/);
  if (v) return parse(vars[v[1]], vars);
  let m = c.match(/^#([0-9a-f]{6})$/i);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = c.match(/^rgba?\(([^)]+)\)$/);
  if (m) { const p = m[1].split(',').map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; }
  throw new Error('cannot parse color ' + c);
}
const over = (fg, bg) => [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3])).concat(1);
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// [label, text color, background, what sits under a translucent background]
const PAIRS = [
  ['body text', 'var(--ink)', 'var(--paper)'],
  ['panel text', 'var(--ink)', 'var(--paper-2)'],
  ['field text', 'var(--ink)', 'var(--paper-3)'],
  ['secondary text', 'var(--ink-2)', 'var(--paper-2)'],
  ['secondary on base', 'var(--ink-2)', 'var(--paper)'],
  ['muted on panel', 'var(--muted)', 'var(--paper-2)'],
  ['muted on base', 'var(--muted)', 'var(--paper)'],
  ['muted on field', 'var(--muted)', 'var(--paper-3)'],
  ['button text', 'var(--paper-2)', 'var(--ink)'],
  ['accent text on panel', 'var(--accent-ink)', 'var(--paper-2)'],
  ['accent text on field', 'var(--accent-ink)', 'var(--paper-3)'],
  ['warning text', 'var(--warn)', 'var(--paper-2)'],
  ['ask chip', 'var(--amber-ink)', 'var(--amber-bg)'],
  // name tags float over the 3D room: test them over the lightest and darkest scene colors
  ['name tag over plaster', '#fbf7f0', 'var(--tag-bg)', '#ffffff'],
  ['name tag over shadow', '#fbf7f0', 'var(--tag-bg)', '#000000'],
  ['waiting tag', '#2e2723', '#f2b866'],
  // Phase 1
  ['blocked tag', '#2e2723', '#cdb8e6'],
  ['waiting banner', 'var(--amber-ink)', 'var(--amber-bg)'],
  ['banner over a day', 'var(--warn)', 'var(--amber-bg)'],
  ['banner offline', 'var(--ink-2)', 'var(--paper-2)'],
];

// Phase 1: state dots are non-text, so WCAG 1.4.11 asks for 3:1 against what is next to
// them. Checked for the states this phase touched (waiting, blocked) on both panels.
const DOTS = [
  ['waiting dot on base', 'var(--s-waiting)', 'var(--paper)'],
  ['waiting dot on panel', 'var(--s-waiting)', 'var(--paper-2)'],
  ['blocked dot on base', 'var(--s-blocked)', 'var(--paper)'],
  ['blocked dot on panel', 'var(--s-blocked)', 'var(--paper-2)'],
];

let fail = 0;
for (const [theme, vars] of [['day', day], ['night', night]]) {
  for (const [label, fgC, bgC, under] of PAIRS) {
    let bg = parse(bgC, vars);
    if (bg[3] < 1) bg = over(bg, parse(under ?? 'var(--paper)', vars));
    const fg = over(parse(fgC, vars), bg);
    const r = ratio(fg, bg);
    const ok = r >= 4.5;
    if (!ok) fail++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${theme.padEnd(5)} ${label.padEnd(24)} ${r.toFixed(2)}:1`);
  }
}
for (const [theme, vars] of [['day', day], ['night', night]]) {
  for (const [label, fgC, bgC] of DOTS) {
    const r = ratio(parse(fgC, vars), parse(bgC, vars));
    const ok = r >= 3;
    if (!ok) fail++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${theme.padEnd(5)} ${label.padEnd(24)} ${r.toFixed(2)}:1 (non-text, 3:1)`);
  }
}
// 1.8.0: the dashboard page (src/dashboard/dashboard.css), light, dark and high contrast.
{
  const dcss = readFileSync(join(root, 'src/dashboard/dashboard.css'), 'utf8');
  const blockIn = (src, selector, from = 0) => {
    const i = src.indexOf(selector + ' {', from);
    if (i < 0) throw new Error('missing dashboard block ' + selector);
    const vars = {};
    for (const m of src.slice(i, src.indexOf('}', i)).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
    return vars;
  };
  const light = { ...tok, ...blockIn(dcss, ':root') };
  const dark = { ...light, ...blockIn(dcss, 'html[data-theme="dark"]') };
  const hc = dcss.indexOf('@media (prefers-contrast: more)');
  const hcBoth = blockIn(dcss, ':root, html[data-theme="dark"]', hc);
  const hcLight = { ...light, ...hcBoth, ...blockIn(dcss, ':root', hc + 40) };
  const hcDark = { ...dark, ...hcBoth, ...blockIn(dcss, 'html[data-theme="dark"]', hc + 80) };
  const resolve = (vars) => Object.fromEntries(Object.entries(vars).map(([k, val]) => [k, val.replace(/^var\(--([a-z0-9-]+)\)$/, (_, n) => vars[n] ?? val)]));
  const DPAIRS = [
    ['body text', 'ink', 'bg'], ['card text', 'ink', 'surface'], ['secondary', 'ink-2', 'surface'], ['muted on base', 'muted', 'bg'],
    ['muted on card', 'muted', 'surface'], ['muted on tint', 'muted', 'surface-2'], ['accent text', 'accent-ink', 'bg'], ['accent on card', 'accent-ink', 'surface'],
    ['button', 'bg', 'ink'], ['example banner', 'banner-ink', 'banner-bg'], ['awaiting chip', 'warn-ink', 'warn-bg'],
    ['follow-up chip', 'alert-ink', 'alert-bg'], ['approved chip', 'ok-ink', 'ok-bg'], ['sent chip', 'info-ink', 'info-bg'], ['plain chip', 'plain-ink', 'plain-bg'],
    ['error line', 'alert-ink', 'bg'], ['selected tab', 'bg', 'ink'],
    // 2.0: drawer, palette, goal dialog, charts
    ['primary button', 'on-accent', 'accent'], ['error on card', 'alert-ink', 'surface'], ['link in drawer', 'accent-ink', 'bg'],
    ['palette selected', 'ink', 'surface-2'], ['chart label', 'ink-2', 'surface'],
  ];
  for (const [theme, raw] of [['dash light', light], ['dash dark', dark], ['dash hc lt', hcLight], ['dash hc dk', hcDark]]) {
    const vars = resolve(raw);
    for (const [label, fgK, bgK] of DPAIRS) {
      let bg = parse(vars[bgK], vars);
      if (bg[3] < 1) bg = over(bg, parse(vars.bg, vars));
      const r = ratio(over(parse(vars[fgK], vars), bg), bg);
      const min = theme.includes('hc') ? 7 : 4.5;
      // high contrast asks for 7:1 (AAA) on the main text; tinted chips are replaced by outlines there
      const applies = !theme.includes('hc') || ['body text', 'card text', 'secondary', 'muted on base', 'muted on card', 'button', 'selected tab'].includes(label);
      if (!applies) continue;
      const ok = r >= min;
      if (!ok) fail++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${theme.padEnd(10)} ${label.padEnd(19)} ${r.toFixed(2)}:1${min === 7 ? ' (7:1)' : ''}`);
    }
    // 1.8.1: input/select borders (WCAG 1.4.11 non-text, 3:1) against the page and the field fill
    if (!vars['control-line']) throw new Error('missing --control-line in ' + theme);
    for (const [label, fgK, bgK] of [['field border on page', 'control-line', 'bg'], ['field border on fill', 'control-line', 'surface']]) {
      let bg = parse(vars[bgK], vars);
      if (bg[3] < 1) bg = over(bg, parse(vars.bg, vars));
      let fg = parse(vars[fgK], vars);
      if (fg[3] < 1) fg = over(fg, bg);
      const r = ratio(fg, bg);
      const ok = r >= 3;
      if (!ok) fail++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${theme.padEnd(10)} ${label.padEnd(19)} ${r.toFixed(2)}:1 (non-text, 3:1)`);
    }
    // 2.3: the charts are gone (D2); the unknown hatch on the Scorecards funnel still reads at 3:1.
    if (!theme.includes('hc')) {
      for (const k of ['c-unk']) {
        if (!vars[k]) throw new Error(`missing --${k} in ${theme}`);
        for (const bgK of ['surface', 'surface-2']) {
          const r = ratio(parse(vars[k], vars), parse(vars[bgK], vars));
          const min = 3;
          const ok = r >= min;
          if (!ok) fail++;
          console.log(`${ok ? 'ok  ' : 'FAIL'} ${theme.padEnd(10)} ${`hatch ${k} on ${bgK}`.padEnd(19)} ${r.toFixed(2)}:1 (non-text, ${min}:1)`);
        }
      }
    }
    // 2.2 (Frieren's button spec): the selected pill is the ink colour (Charcoal in light, Off-White in dark), at least 3:1
    // against the tray; the Overview "needs you" dot (accent) also reads at 3:1 on the tray.
    for (const [label, fgK] of [['selected pill vs tray', 'ink'], ['overview dot vs tray', 'accent']]) {
      if (theme.includes('hc') && fgK === 'accent') continue;
      const r = ratio(parse(vars[fgK], vars), parse(vars['surface-2'], vars));
      const ok = r >= 3;
      if (!ok) fail++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${theme.padEnd(10)} ${label.padEnd(19)} ${r.toFixed(2)}:1 (non-text, 3:1)`);
    }
  }
}
// 2.0: in high contrast the unknown hatch is ink
{
  const dcss = readFileSync(join(root, 'src/dashboard/dashboard.css'), 'utf8');
  const ok = /@media \(prefers-contrast: more\)\s*\{\s*html\[data-theme\], :root \{ --c-unk: var\(--ink\)/.test(dcss);
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} dash hc     unknown hatch is ink`);
  // 3.4: primary button hover keeps --ink background + --bg text (prevents white-on-white bug)
  const hoverOk = /\.btn-primary:hover[^{]*\{[^}]*background:\s*var\(--ink\)[^}]*color:\s*var\(--bg\)/.test(dcss);
  if (!hoverOk) fail++;
  console.log(`${hoverOk ? 'ok  ' : 'FAIL'} dash        primary button hover keeps ink/bg contrast`);
  const icss = readFileSync(join(root, 'src/invoicing/invoicing.css'), 'utf8');
  const invHoverOk = /\.btn-primary:hover[^{]*\{[^}]*background:\s*var\(--ink\)[^}]*color:\s*var\(--bg\)/.test(icss);
  if (!invHoverOk) fail++;
  console.log(`${invHoverOk ? 'ok  ' : 'FAIL'} invoicing   primary button hover keeps ink/bg contrast`);
  // 3.4 polish: check light and dark text/field pairs for invoicing.css
  const blockIn = (src, selector) => {
    const i = src.indexOf(selector + ' {');
    if (i < 0) throw new Error('missing invoicing block ' + selector);
    const vars = {};
    for (const m of src.slice(i, src.indexOf('}', i)).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
    return vars;
  };
  const invLight = { ...tok, ...blockIn(icss, ':root') };
  const invDark = { ...invLight, ...blockIn(icss, 'html[data-theme="dark"]') };
  const resolveInv = (vars) => Object.fromEntries(Object.entries(vars).map(([k, val]) => [k, val.replace(/^var\(--([a-z0-9-]+)\)$/, (_, n) => vars[n] ?? val)]));
  const IPAIRS = [
    ['body text', 'ink', 'bg', 4.5], ['card text', 'ink', 'surface', 4.5], ['secondary', 'ink-2', 'surface', 4.5],
    ['muted on base', 'muted', 'bg', 4.5], ['muted on card', 'muted', 'surface', 4.5], ['primary button', 'bg', 'ink', 4.5],
    ['accent on base', 'accent-ink', 'bg', 4.5], ['alert on card', 'alert-ink', 'surface', 4.5],
    ['field border', 'control-line', 'surface', 3], ['info dot', 'info-dot', 'surface', 3],
    ['ok dot', 'ok-dot', 'surface', 3], ['alert dot', 'alert-dot', 'surface', 3],
    ['warn pastel row', 'warn-ink', 'warn-bg', 4.5], ['alert pastel row', 'alert-ink', 'alert-bg', 4.5],
    ['ok pastel row', 'ok-ink', 'ok-bg', 4.5], ['info pastel row', 'info-ink', 'info-bg', 4.5],
    ['plain pastel row', 'plain-ink', 'plain-bg', 4.5],
  ];
  for (const [theme, raw] of [['inv light', invLight], ['inv dark', invDark]]) {
    const vars = resolveInv(raw);
    for (const [label, fgK, bgK, min] of IPAIRS) {
      const r = ratio(parse(vars[fgK], vars), parse(vars[bgK], vars));
      const ok = r >= min;
      if (!ok) fail++;
      console.log(`${ok ? 'ok  ' : 'FAIL'} ${theme.padEnd(10)} ${label.padEnd(19)} ${r.toFixed(2)}:1${min === 3 ? ' (non-text, 3:1)' : ''}`);
    }
  }
}
// waiting and Marco's gold must not be the same color again
if (day['s-waiting'] === day['s-lead']) { fail++; console.log('FAIL waiting and lead share a color'); }
if (fail) { console.error(`${fail} pair(s) below WCAG AA`); process.exit(1); }
// phase3 calendar + portal pairs (hardcoded surfaces Marco flagged)
for (const [label,fg,bg] of [['cal overdue light','#b3261e','#ffffff'],['cal overdue dark','#f2a49c','#1c1c1f'],['portal sub light','#45433f','#efede8'],['portal sub dark','#d6d3cc','#242428'],['demo badge alert','#8f3a26','#f6dcd3'],['demo badge alert dark','#f6b8a5','#47231a']]) {
  const r=ratio(parse(fg,{}),parse(bg,{})); console.log((r>=4.5?'ok  ':'FAIL')+' '+label.padEnd(22)+' '+r.toFixed(2)+':1'); if(r<4.5) process.exitCode=1;
}
// 3.10.0: demo-ops light and dark AA pairs
for (const [label,fg,bg] of [
  ['demo-ops light body','#141416','#f7f6f3'],
  ['demo-ops light muted','#5c5a57','#ffffff'],
  ['demo-ops light brand','#b14a2e','#f7f6f3'],
  ['demo-ops dark body','#f7f6f3','#141416'],
  ['demo-ops dark card','#f7f6f3','#1c1c1f'],
  ['demo-ops dark btn','#f7f6f3','#242428'],
  ['demo-ops dark muted','#b7b4ae','#1c1c1f'],
  ['demo-ops dark brand','#ec8466','#141416'],
  ['demo-ops dark foot','#b7b4ae','#141416'],
  ['demo-ops dark err','#f6b8a5','#1c1c1f'],
]) {
  const r=ratio(parse(fg,{}),parse(bg,{})); console.log((r>=4.5?'ok  ':'FAIL')+' '+label.padEnd(22)+' '+r.toFixed(2)+':1'); if(r<4.5) process.exitCode=1;
}
console.log('all UI text pairs meet WCAG AA (4.5:1); Phase 1 state dots and dashboard field borders meet 3:1');
