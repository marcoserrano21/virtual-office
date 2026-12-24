// Visible-copy guard: rendered tabs never leak undefined/NaN/object placeholders,
// and Today has one Sync today control path (header) with no duplicate panel button.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const view = readFileSync(new URL('../src/dashboard/view.ts', import.meta.url), 'utf8');
const copy = readFileSync(new URL('../src/dashboard/copy.ts', import.meta.url), 'utf8');
assert.match(copy, /Number\.isInteger\(days\)/, 'followup days guarded');
assert.doesNotMatch(view, /data-sync-today/, 'no duplicate Sync today button in Today body');
assert.match(view, /Needs Marco|approvalInboxHtml/, 'ownership split present');
for (const bad of ['undefined business days','NaN business','[object Object]']) assert.ok(!view.includes(bad) && !copy.includes(bad), bad);
console.log('ok   visible copy guard');
