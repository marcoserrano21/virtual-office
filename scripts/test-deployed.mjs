// Unit test for the deploy stamp parser: the About panel must never throw on startup.
// Run: node scripts/test-deployed.mjs
import assert from 'node:assert/strict';
import { parseDeployedAt } from '../src/deployed.ts';

const ms = Date.UTC(2026, 9, 30, 5, 17, 0);
const cases = [
  [String(ms), ms],
  [ms, ms],
  ['2026-10-30T05:17:00Z', ms],
  ['2026-10-30T05:17:00.000Z', ms],
  [String(ms / 1000), ms],
  ['', null],
  ['   ', null],
  ['not a date', null],
  [undefined, null],
  [NaN, null],
];
let fails = 0;
for (const [input, want] of cases) {
  try { assert.equal(parseDeployedAt(input), want); console.log('ok  ', JSON.stringify(input)); }
  catch { fails++; console.log('FAIL', JSON.stringify(input), '->', parseDeployedAt(input), 'want', want); }
}
// every parsed value has to survive formatting, which is what used to throw
for (const [input] of cases) {
  const v = parseDeployedAt(input);
  if (v !== null) new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(v));
}
// the deploy script must stamp epoch ms, not an ISO string
const pkg = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../package.json', import.meta.url), 'utf8'));
if (!/DEPLOYED_AT=\$\(node -e/.test(pkg.scripts.deploy) || /date -u/.test(pkg.scripts.deploy)) { fails++; console.log('FAIL deploy script does not stamp epoch ms'); }
else console.log('ok   deploy script stamps epoch ms');
console.log(fails ? `${fails} failed` : 'deploy stamp: all passed');
process.exit(fails ? 1 : 0);
