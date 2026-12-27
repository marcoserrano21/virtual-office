// 3.10.1 guard: version truth parity. /api/health reported version 3.9.1
// while About showed 3.10.0 because health hard-coded the schema stamp as
// the app version. This guard pins the single source in src/version.ts:
// APP_VERSION === package.json version, health reports APP_VERSION, and
// SCHEMA_VERSION stays the real schema stamp (never fake-bumped).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));
const versionTs = read('src/version.ts');
const officeState = read('worker/office-state.ts');

const app = versionTs.match(/APP_VERSION = '([^']+)'/)?.[1];
const schema = versionTs.match(/SCHEMA_VERSION = '([^']+)'/)?.[1];
assert.ok(app, 'APP_VERSION exported from src/version.ts');
assert.ok(schema, 'SCHEMA_VERSION exported from src/version.ts');
assert.equal(app, pkg.version, `APP_VERSION ${app} must equal package.json version ${pkg.version}`);
assert.match(app, /^\d+\.\d+\.\d+$/, 'APP_VERSION is semver');
assert.match(schema, /^\d+\.\d+\.\d+$/, 'SCHEMA_VERSION is semver');

// Health reports the app version from the single source, never a literal.
assert.ok(officeState.includes("from '../src/version'"), 'office-state imports version source');
assert.ok(officeState.includes('version: APP_VERSION'), 'health version is APP_VERSION');
assert.ok(officeState.includes('appVersion: APP_VERSION'), 'health appVersion is APP_VERSION');
assert.ok(!/version: '\d+\.\d+\.\d+'/.test(officeState), 'no hard-coded health version literal');

// Schema stamp comparisons/writes use SCHEMA_VERSION, never a literal, so a
// future schema change moves one constant and re-runs migrate() exactly once.
assert.ok(officeState.includes("version !== SCHEMA_VERSION"), 'migration gate uses SCHEMA_VERSION');
assert.ok(officeState.includes("setMeta('schemaVersion', SCHEMA_VERSION)"), 'schema stamp writes SCHEMA_VERSION');
assert.ok(!officeState.includes("'3.9.1'"), 'no hard-coded schema stamp literal in office-state');

console.log(`version truth ok: app ${app}, schema ${schema}`);
