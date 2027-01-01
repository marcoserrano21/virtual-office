// Guard: factory reliability audit stays complete and secret-free, and
// superseded runner-cadence docs keep pointing at docs/RUNNER.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const audit = read('docs/FACTORY-RELIABILITY-AUDIT.md');
for (const key of ['Records consistency','Runner schedule egress','Bot tokens','Backups/restore','Stripe','Portal','R2/attachments','Load/quota','Security','A11y','Docs drift','Marco decisions needed'])
  assert.ok(audit.includes(key), `audit missing: ${key}`);
assert.ok(!/(sk_live|whsec_|Bearer [A-Za-z0-9_-]{20,})/.test(audit), 'audit must not contain secret-shaped values');
for (const p of ['docs/AUTOMATION-PHASE2.md','docs/FINAL-AUDIT-GATE.md'])
  assert.match(read(p), /Superseded.*RUNNER\.md/s, `${p} must flag superseded cadence`);
console.log('factory-reliability: ok');
