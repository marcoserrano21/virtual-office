// Unit tests for the login `next` redirect target (open redirect fix, same logic as slop-check c1eddab).
// Run: node scripts/test-safe-next.mjs
import assert from 'node:assert/strict';
import { safeNext } from '../worker/safe-next.ts';

const ORIGIN = 'https://office.example.workers.dev';
let fails = 0, n = 0;
function t(name, fn) {
  n++;
  try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}

t('rejects open-redirect and malformed targets', () => {
  const bad = [
    '/\t/evil.example', // tab stripped by browsers -> //evil.example
    '/\t\\evil.example',
    '//evil.example',
    '/\\evil.example',
    'https://evil.example',
    'https://evil.example/path',
    'evil.example',
    '/\n',
    '/foo\nbar',
    '/\r\nSet-Cookie: x=1',
    '/\x00',
    '/\x7f',
    '/.//evil.example', // dot-segment normalization would give //evil.example
    '/x/..//evil.example',
    '',
    null,
    undefined,
    42,
  ];
  for (const v of bad) assert.equal(safeNext(v, ORIGIN), '/', `expected "/" for ${JSON.stringify(v)}`);
});

t('keeps encoded control chars inert and same-origin', () => {
  const out = safeNext('/%0a', ORIGIN);
  assert.equal(out, '/%0a');
  assert.ok(!/[\x00-\x1f\x7f]/.test(out));
});

t('allows valid same-origin paths', () => {
  assert.equal(safeNext('/index.html?x=1', ORIGIN), '/index.html?x=1');
  assert.equal(safeNext('/', ORIGIN), '/');
  assert.equal(safeNext('/app.js', ORIGIN), '/app.js');
  assert.equal(safeNext('/a/b?c=d&e=f', ORIGIN), '/a/b?c=d&e=f');
});

t('drops the fragment', () => assert.equal(safeNext('/a#frag', ORIGIN), '/a'));

// Fuzz cases from the CTO re-review: every result must stay same-origin, never start with //, and have no control chars or backslashes.
const fuzz = ['/\t/evil.example', '/\n/evil.example', '/\r/evil.example', '/\\evil.example', '/\t\\evil.example', '%2F%2Fevil.example', '/%2F%2Fevil.example', '/%2f/evil.example', '/%5C/evil.example', '/%5Cevil.example', '/%09/evil.example', '/./', '/.//evil.example', '/..//evil.example', '/../..//evil.example', '/x/..//evil.example', '/%2e//evil.example', '/%2e%2e//evil.example', '/.%2e//evil.example', '/x/%2E%2E//evil.example', '/?u=https://evil.example', '/?//evil.example', '/#//evil.example', '/ /evil.example', '/\u3000/evil.example', '/\uFF0F/evil.example', '/\u2028/evil.example', '/@evil.example', '/https://evil.example', '/javascript:alert(1)', '/a'.repeat(1100), '/%00', '/\u0000'];
for (const c of fuzz) {
  t(`fuzz ${JSON.stringify(c.slice(0, 40))}`, () => {
    const o = safeNext(c, ORIGIN);
    assert.equal(new URL(o, ORIGIN).origin, ORIGIN);
    assert.ok(!o.startsWith('//'));
    assert.ok(!/[\x00-\x1f\x7f\\]/.test(o));
  });
}

console.log(fails ? `${fails} of ${n} failed` : `safeNext: all ${n} passed`);
process.exit(fails ? 1 : 0);
