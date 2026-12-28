// 3.10.2 guard: office boot failure handling. Dec 28 live check showed
// "The office could not load" with Dashboard/health fine. Pins: chunk-skew
// classification + one cache-busting retry, WebGL honest message, error
// telemetry kind+name only, worker whitelist + health surfacing.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  bootErrorMessage, cacheBustUrl, classifyBootError, errorName, shouldRetryChunk,
} from '../src/boot-error.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// Classification: real browser chunk-skew messages.
assert.equal(classifyBootError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/main-abc.js')), 'chunk');
assert.equal(classifyBootError(new Error('error loading dynamically imported module')), 'chunk');
assert.equal(classifyBootError(Object.assign(new Error('x'), { name: 'ChunkLoadError' })), 'chunk');
assert.equal(classifyBootError(Object.assign(new Error('WebGL context unavailable'), { name: 'WebGLUnavailableError' })), 'webgl');
assert.equal(classifyBootError(new Error('Error creating WebGL context.')), 'webgl');
assert.equal(classifyBootError(new Error('boom')), 'other');
assert.equal(classifyBootError(undefined), 'other');
assert.equal(errorName(new TypeError('x')), 'TypeError');
assert.equal(errorName('nope'), 'UnknownError');

// Retry exactly once, chunk only.
assert.equal(shouldRetryChunk('chunk', false), true);
assert.equal(shouldRetryChunk('chunk', true), false);
assert.equal(shouldRetryChunk('webgl', false), false);
assert.equal(shouldRetryChunk('other', false), false);
assert.equal(cacheBustUrl('https://serranosignal.com/?a=1', 123), 'https://serranosignal.com/?a=1&vo-retry=123');

// Honest messages name the cause and the Dashboard escape hatch.
assert.match(bootErrorMessage('webgl'), /WebGL/);
assert.match(bootErrorMessage('webgl'), /Dashboard/);
assert.match(bootErrorMessage('chunk'), /old copy/);

// Wiring: boot retries + reports, main probes WebGL + reports, fail shows Dashboard.
const boot = read('src/boot.ts');
assert.ok(boot.includes('shouldRetryChunk'), 'boot retries chunk skew once');
assert.ok(boot.includes('cacheBustUrl'), 'boot cache-busts the retry');
assert.ok(boot.includes('reportBootError'), 'boot reports telemetry');
assert.ok(boot.includes('Open Dashboard'), 'error screen links Dashboard');
const main = read('src/main.ts');
assert.ok(main.includes('WebGLUnavailableError'), 'main probes WebGL honestly');
assert.ok(main.includes('reportBootError'), 'main reports telemetry');

// Worker: whitelist kind+name, structured log, KV, health surfaces last error.
const worker = read('worker/index.ts');
assert.ok(worker.includes("path === '/api/client-error'"), 'client-error endpoint exists');
assert.ok(worker.includes('client_boot_error'), 'structured log event');
assert.ok(worker.includes('lastClientBootError'), 'health surfaces last boot error');
assert.ok(!worker.includes('parsed.message'), 'telemetry never accepts message bodies');

console.log('office load ok: chunk retry once, webgl honest, telemetry kind+name');
