// Unit tests for Applications queue: schema, HMAC SHA-256 verification,
// 90-day duplicate detection, idempotent intake, review updates, and XSS-safe rendering.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import {
  DUPLICATE_WINDOW_MS,
  sampleApplications,
  validateApplicationIntake,
} from '../src/applications.ts';
import {
  applicationsCounts,
  ensureApplicationsSchema,
  insertApplication,
  listApplications,
  updateApplicationReview,
  verifyApplicationSignature,
} from '../worker/applications-store.ts';
import {
  applicationDetailHtml,
  applicationsQueueHtml,
  emptyApplicationsState,
  filterApplications,
} from '../src/dashboard/applications-view.ts';

const NOW = Date.parse('2026-12-28T17:00:00Z');

function openDb() {
  const db = new DatabaseSync(':memory:');
  const q = (sql, ...args) => db.prepare(sql).all(...args);
  ensureApplicationsSchema(q);
  return { db, q };
}

function makeIntake(overrides = {}) {
  return {
    id: 'app-test-001',
    submittedAt: new Date(NOW).toISOString(),
    contact: {
      name: 'Jordan Rivera',
      business: 'Rivera Bakehouse',
      email: 'jordan@example.com',
      phone: '(407) 555-0248',
      preferred: 'Text',
      preferredOther: '',
      consent: true,
    },
    answers: {
      q1: { who: 'My business', text: 'Fresh bread and coffee', area: 'Orlando' },
      q9: { picked: ['Clearer website'], other: '' },
    },
    social: { platforms: ['Instagram'], platformOther: '', handle: '@riverabakehouse', link: '', rhythm: 'Weekly' },
    ...overrides,
  };
}

test('validateApplicationIntake enforces required fields and rejects bad inputs', () => {
  assert.equal(validateApplicationIntake(makeIntake()).ok, true);
  assert.equal(validateApplicationIntake(null).ok, false);
  assert.equal(validateApplicationIntake(makeIntake({ id: 'x' })).ok, false);

  const noConsent = makeIntake();
  noConsent.contact.consent = false;
  assert.equal(validateApplicationIntake(noConsent).ok, false);

  const badPhone = makeIntake();
  badPhone.contact.phone = '1111111111';
  assert.equal(validateApplicationIntake(badPhone).ok, false);

  const badEmail = makeIntake();
  badEmail.contact.email = 'not-an-email';
  assert.equal(validateApplicationIntake(badEmail).ok, false);
});

test('verifyApplicationSignature accepts valid HMAC and rejects tampered, expired, or wrong secret', async () => {
  const secret = 'fixture-intake-secret';
  const body = JSON.stringify(makeIntake());
  const ts = Math.floor(NOW / 1000);
  const sig = createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');

  assert.equal(await verifyApplicationSignature(body, `t=${ts},v1=${sig}`, secret, NOW), true);
  assert.equal(await verifyApplicationSignature(body + ' ', `t=${ts},v1=${sig}`, secret, NOW), false);
  assert.equal(await verifyApplicationSignature(body, `t=${ts},v1=${sig}`, 'wrong-secret', NOW), false);
  assert.equal(await verifyApplicationSignature(body, null, secret, NOW), false);
  const oldTs = ts - 600;
  const oldSig = createHmac('sha256', secret).update(`${oldTs}.${body}`).digest('hex');
  assert.equal(await verifyApplicationSignature(body, `t=${oldTs},v1=${oldSig}`, secret, NOW), false);
});

test('90-day duplicate flagging checks normalized email OR phone, idempotent on same id', () => {
  const { q } = openDb();
  ensureApplicationsSchema(q); // idempotent check

  const first = insertApplication(q, makeIntake({ id: 'app-001' }), NOW);
  assert.equal(first.duplicate, false);
  assert.equal(first.record.duplicateOf, null);
  assert.equal(first.record.status, 'new');

  // Replaying same ID is idempotent
  const replay = insertApplication(q, makeIntake({ id: 'app-001' }), NOW + 1000);
  assert.equal(replay.duplicate, true);
  assert.equal(listApplications(q).length, 1);

  // Same email (case-insensitive) within 90 days -> flagged duplicate
  const dupEmail = makeIntake({ id: 'app-002' });
  dupEmail.contact.email = 'JORDAN@EXAMPLE.COM';
  dupEmail.contact.phone = '(321) 555-0899';
  const r2 = insertApplication(q, dupEmail, NOW + 10 * 86_400_000);
  assert.equal(r2.duplicate, false);
  assert.equal(r2.record.duplicateOf, 'app-001');

  // Same phone (different formatting, leading +1) within 90 days -> flagged duplicate
  const dupPhone = makeIntake({ id: 'app-003' });
  dupPhone.contact.email = 'other@example.com';
  dupPhone.contact.phone = '+1 407-555-0248';
  const r3 = insertApplication(q, dupPhone, NOW + 20 * 86_400_000);
  assert.equal(r3.record.duplicateOf, 'app-001');

  // Beyond 90-day window -> NOT flagged as duplicate
  const old = makeIntake({ id: 'app-004' });
  old.contact.email = 'jordan@example.com';
  const r4 = insertApplication(q, old, NOW + DUPLICATE_WINDOW_MS + 1000);
  assert.equal(r4.record.duplicateOf, 'app-002'); // app-002 is the oldest matching email within 90 days of r4

  const far = makeIntake({ id: 'app-005' });
  far.contact.email = 'fresh@example.com';
  far.contact.phone = '(904) 555-0771';
  const r5 = insertApplication(q, far, NOW + DUPLICATE_WINDOW_MS * 3);
  assert.equal(r5.record.duplicateOf, null);

  // Review status & notes update
  const updated = updateApplicationReview(q, 'app-001', { status: 'fit', notes: 'Strong Discovery fit.' }, NOW + 5000);
  assert.equal(updated.status, 'fit');
  assert.equal(updated.notes, 'Strong Discovery fit.');
  assert.equal(updateApplicationReview(q, 'missing-id', { status: 'fit' }, NOW), null);

  const counts = applicationsCounts(q);
  assert.equal(counts.total, 5);
  assert.equal(counts.fit, 1);
  assert.equal(counts.duplicates, 3);
});

test('dashboard queue view renders honest empty state, duplicate badge, and escapes HTML', () => {
  const emptyState = { ...emptyApplicationsState(), loaded: true, intakeConfigured: true };
  const emptyHtml = applicationsQueueHtml(emptyState, () => 'Today');
  assert.match(emptyHtml, /No applications yet/);

  const items = sampleApplications(NOW);
  assert.equal(filterApplications(items, 'fit', '').length, 1);
  const queueHtml = applicationsQueueHtml(
    { ...emptyApplicationsState(), loaded: true, intakeConfigured: true, items },
    () => 'Today',
  );
  assert.match(queueHtml, /Duplicate/);
  assert.match(queueHtml, /Sample/);

  const xssItem = {
    ...items[0],
    name: '<script>alert(1)</script>',
    notes: '<img src=x onerror=alert(1)>',
  };
  const detailHtml = applicationDetailHtml(xssItem, { saving: false, saveError: '', saveNote: '' }, () => 'Today');
  assert.ok(!detailHtml.includes('<script>'));
  assert.ok(detailHtml.includes('&lt;script&gt;'));
  assert.ok(!detailHtml.includes('<img src=x'));
});

console.log('applications queue tests registered');
