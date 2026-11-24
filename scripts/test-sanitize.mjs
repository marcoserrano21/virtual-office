#!/usr/bin/env node
// 2.0: the dashboard body sanitizer against a fictional fixture holding one of every
// private detail it must strip (scripts/fixtures/sanitize/private-brief.md).
//   npm run test:sanitize
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeBody, cleanAllowed, allowedLink, hostOf, REPO_LINK } from '../src/dashboard-sanitize.ts';

let fails = 0, n = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } }

const raw = readFileSync(new URL('./fixtures/sanitize/private-brief.md', import.meta.url), 'utf8').replace('\\u0007', '\u0007').replace('\\u200b', '\u200b')
  // fake key shapes are put together here, so no key-shaped string sits in git (secret scanners)
  .replace('{{STRIPE}}', ['sk', 'live', '51ExampleExampleExample00'].join('_'))
  .replace('{{GITHUB}}', ['ghp', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].join('_'))
  .replace('{{SLACK}}', ['xoxb', '123456789012', 'abcdefghijkl'].join('-'))
  .replace('{{AWS}}', 'AKIA' + 'ABCDEFGHIJKLMNOP');
const out = sanitizeBody(raw, ['https://example-bakery.test.com']);
const has = (s) => out.includes(s);

t('emails are stripped', () => { assert.ok(!/@/.test(out)); assert.ok(has('[email]')); });
t('phone numbers are stripped (US and international)', () => {
  for (const p of ['010-0199', '010.0142', '7946 0958']) assert.ok(!has(p), p);
  assert.ok((out.match(/\[phone\]/g) ?? []).length >= 3);
});
t('street addresses and PO boxes are stripped', () => {
  for (const p of ['123 Main St', 'Suite 4B', 'Harbor Blvd', 'Box 4411']) assert.ok(!has(p), p);
  assert.ok(has('[address]'));
  assert.ok(has('Sampletown'), 'the town alone stays');
});
t('card-like numbers are stripped', () => { assert.ok(!has('4111')); assert.ok(!has('5500-0000')); assert.ok(has('[number]')); });
t('keys and tokens are stripped', () => {
  for (const p of ['sk_live_', 'ghp_', 'xoxb-', 'AKIA', 'eyJhbGci', '0123456789abcdef0123', 'AbCdEfGh1234567890']) assert.ok(!has(p), p);
  assert.ok(!/\{\{/.test(raw), 'every placeholder was filled');
  assert.ok(has('[key]'));
});
t('any line with password, token or secret goes entirely', () => {
  for (const p of ['hunter2', 'Use token', 'secret sauce']) assert.ok(!has(p), p);
  assert.ok((out.match(/\[line removed: private detail\]/g) ?? []).length >= 3);
});
t("links: only https to the prospect's own site or the repo survive, without query strings", () => {
  assert.ok(has('https://www.example-bakery.test.com/menu'));
  assert.ok(!has('ref=abc'));
  assert.ok(has('https://github.com/marcoserrano21/virtual-office/pull/8'));
  assert.ok(!has('https://competitor.test'), 'other sites become text');
  assert.ok(has('[link: competitor.test]'));
  assert.ok(has('[link: other-shop.test]'));
  assert.ok(has('[link: github.com]'), 'a fork is not the repo');
  assert.ok(!has('http://example-bakery'), 'http is never a link');
});
t('control and invisible characters go; ordinary facts stay', () => {
  assert.ok(!/[\u0007\u200b]/.test(out));
  for (const p of ['24 planned hours, 30 max', '$1,250', 'week of 2026-11-09', '3 of 5 done']) assert.ok(has(p), p);
});
t('allowed list: https only, no credentials, no ports, max 5', () => {
  assert.deepEqual(cleanAllowed(['http://a.com', 'https://u:p@b.com', 'https://c.com:8443', 'https://d.com/x/', 'javascript:alert(1)', 7]), ['https://d.com/x']);
  assert.equal(cleanAllowed(Array.from({ length: 9 }, (_, i) => `https://s${i}.com`)).length, 5);
  assert.equal(allowedLink('https://evil.com/?q=https://d.com', ['https://d.com']), null);
  assert.equal(allowedLink('https://d.com.evil.com/', ['https://d.com']), null);
  assert.equal(allowedLink(`${REPO_LINK}-fork/x`, [REPO_LINK]), null, 'a lookalike repo name');
  assert.equal(hostOf('www.Shop.com/x'), 'shop.com');
});
t('long bodies are cut with a note; empty and non-text are null', () => {
  const big = sanitizeBody('word '.repeat(20000), [], 1000);
  assert.ok(big.length <= 1000);
  assert.match(big, /\[cut: the file is longer than this\]$/);
  assert.equal(sanitizeBody('   \n  '), null);
  assert.equal(sanitizeBody(42), null);
});
t('sanitizing twice changes nothing (the Worker runs it again)', () => {
  assert.equal(sanitizeBody(out, ['https://example-bakery.test.com']), out);
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
