// 3.9.1 activation: CRM storage/backfill, Signal tables, Stripe webhook
// verification + idempotency, portal hash/expiry/revoke, readiness shape.
// Runs the exact worker/crm-store.ts SQL against node:sqlite. Test values
// below are fictional fixtures generated in-process, never real secrets.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createHmac } from 'node:crypto';
import {
  ensureCrmSchema, ensureSignalSchema, crmStorageMode, backfillCrm, readCrmState,
  crmHealth, crmCounts, verifyStripeSignature, parseStripeEvent, applyStripeWebhook,
  issuePortalAccess, revokePortalAccess, listPortalAccess, portalSummary,
  postSignalMessage, listSignalMessages, markSignalRead, setSignalPin, signalCounts,
  activationReadiness, CRM_SCHEMA_SQL, SIGNAL_SCHEMA_SQL,
} from '../worker/crm-store.ts';
import { SCHEMA_VERSION } from '../src/version.ts';

let n = 0, fails = 0;
const t = async (name, fn) => { n++; try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); } };
const open = () => { const db = new DatabaseSync(':memory:'); return { db, q: (s, ...a) => db.prepare(s).all(...a) }; };
const NOW = Date.parse('2026-12-27T12:00:00Z');

const prospects = [
  { id: 'porchlight-paws', name: 'Porchlight Paws', area: 'Orlando', status: 'Contacted', confidence: 'High',
    contact: 'Sam · sam@porchlight.example', website: 'https://porchlight.example', nextStep: 'Send bump', nextStepDue: '2026-12-29', test: true },
  { id: 'sample-salon', name: 'Sample Salon', area: 'Winter Park', status: 'New', confidence: null,
    contact: '@samplesalon', website: null, nextStep: null, nextStepDue: null, test: true },
  { id: 'porchlight-two', name: 'Porchlight Paws', area: 'Orlando', status: 'New', confidence: null,
    contact: 'sam@porchlight.example', website: null, nextStep: null, nextStepDue: null, test: true },
];

await t('schema is additive and idempotent; mode defaults dual, typo fails safe off', () => {
  const { q } = open();
  q(`CREATE TABLE manual_prospect (id TEXT PRIMARY KEY, name TEXT)`);
  q(`INSERT INTO manual_prospect VALUES ('x', 'Kept')`);
  ensureCrmSchema(q); ensureSignalSchema(q);
  ensureCrmSchema(q); ensureSignalSchema(q);
  assert.equal(q(`SELECT name FROM manual_prospect`)[0].name, 'Kept');
  const tables = q(`SELECT name FROM sqlite_master WHERE type='table'`).map((r) => r.name);
  for (const name of ['crm_companies','crm_contacts','crm_identities','crm_deals','crm_activities',
    'crm_tasks','crm_portal_access','crm_events','signal_messages','signal_receipts','signal_attachments']) {
    assert.ok(tables.includes(name), name);
  }
  assert.ok(CRM_SCHEMA_SQL.every((sql) => /IF NOT EXISTS/.test(sql)));
  assert.ok(SIGNAL_SCHEMA_SQL.every((sql) => /IF NOT EXISTS/.test(sql)));
  assert.equal(crmStorageMode(undefined), 'dual');
  assert.equal(crmStorageMode('off'), 'off');
  assert.equal(crmStorageMode('cutover'), 'cutover');
  assert.equal(crmStorageMode('banana'), 'off');
});

const { q } = open();
ensureCrmSchema(q); ensureSignalSchema(q);

await t('backfill via migrateProspects: counts, invariants, duplicates, diff', () => {
  const h = backfillCrm(q, prospects, NOW);
  assert.equal(h.counts.crm_companies, 3);
  assert.equal(h.counts.crm_deals, 3);
  assert.equal(h.countDiff, 0);
  assert.deepEqual(h.invariants, []);
  assert.ok(h.duplicates.some((d) => d.key === 'email:sam@porchlight.example'));
  assert.equal(h.lastBackfillAt, NOW);
  const state = readCrmState(q);
  assert.equal(state.companies.find((c) => c.id === 'co-porchlight-paws').contacts[0].identities.length, 2);
  assert.equal(state.deals.find((d) => d.companyId === 'co-porchlight-paws').stage, 'contacted');
  assert.ok(state.tasks.some((x) => x.title === 'Send bump'));
  // Re-run is a no-op on counts (deterministic ids, upsert).
  const h2 = backfillCrm(q, prospects, NOW + 1000);
  assert.deepEqual(h2.counts, h.counts);
  // Health against a smaller source reports the diff, never hides it.
  const drift = crmHealth(q, 'dual', prospects.slice(0, 1));
  assert.equal(drift.countDiff, 2);
  assert.equal(drift.extraCompanyIds.length, 2);
});

await t('stripe signature: valid passes, tampered/expired/missing fail', async () => {
  const secret = 'whsec_test_fixture_only';
  const body = JSON.stringify({ id: 'evt_fixture_1', type: 'invoice.paid' });
  const ts = Math.floor(NOW / 1000);
  const sig = createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
  assert.equal(await verifyStripeSignature(body, `t=${ts},v1=${sig}`, secret, NOW), true);
  assert.equal(await verifyStripeSignature(body + ' ', `t=${ts},v1=${sig}`, secret, NOW), false);
  assert.equal(await verifyStripeSignature(body, `t=${ts},v1=${'0'.repeat(64)}`, secret, NOW), false);
  const old = ts - 3600;
  const oldSig = createHmac('sha256', secret).update(`${old}.${body}`).digest('hex');
  assert.equal(await verifyStripeSignature(body, `t=${old},v1=${oldSig}`, secret, NOW), false, 'replay window');
  assert.equal(await verifyStripeSignature(body, null, secret, NOW), false);
  assert.equal(await verifyStripeSignature(body, `t=${ts},v1=${sig}`, '', NOW), false);
  // Key rotation: any matching v1 candidate passes.
  assert.equal(await verifyStripeSignature(body, `t=${ts},v1=${'1'.repeat(64)},v1=${sig}`, secret, NOW), true);
});

await t('stripe webhook applies once: paid wins deal, replay duplicate, unmatched recorded', () => {
  const raw = JSON.stringify({ id: 'evt_fixture_paid', type: 'invoice.paid', created: Math.floor(NOW / 1000),
    data: { object: { customer_email: 'sam@porchlight.example', amount_paid: 40000, currency: 'usd',
      number: 'INV-FIXTURE-1', metadata: { founding: 'true' } } } });
  const ev = parseStripeEvent(raw);
  assert.equal(ev.amountCents, 40000);
  const r1 = applyStripeWebhook(q, ev, NOW);
  assert.deepEqual([r1.duplicate, r1.matched, r1.companyId], [false, true, 'co-porchlight-paws']);
  let state = readCrmState(q);
  const deal = state.deals.find((d) => d.companyId === 'co-porchlight-paws');
  assert.equal(deal.stage, 'won');
  assert.equal(deal.founding, true);
  assert.equal(state.activities.filter((a) => a.kind === 'payment').length, 1);
  const r2 = applyStripeWebhook(q, ev, NOW + 1000);
  assert.equal(r2.duplicate, true);
  state = readCrmState(q);
  assert.equal(state.activities.filter((a) => a.kind === 'payment').length, 1, 'no double payment');
  assert.equal(crmCounts(q).crm_events, 1);
  // Backfill after payment must not demote won/founding or drop the activity.
  backfillCrm(q, prospects, NOW + 2000);
  state = readCrmState(q);
  assert.equal(state.deals.find((d) => d.companyId === 'co-porchlight-paws').stage, 'won');
  assert.equal(state.activities.filter((a) => a.kind === 'payment').length, 1);
  const fail = parseStripeEvent(JSON.stringify({ id: 'evt_fixture_fail', type: 'invoice.payment_failed',
    created: Math.floor(NOW / 1000), data: { object: { customer_email: 'nobody@nowhere.example' } } }));
  const r3 = applyStripeWebhook(q, fail, NOW);
  assert.deepEqual([r3.matched, r3.duplicate], [false, false]);
  assert.equal(applyStripeWebhook(q, fail, NOW).duplicate, true);
  assert.equal(parseStripeEvent('not json'), null);
  assert.equal(parseStripeEvent('{"type":"x"}'), null);
});

await t('portal: hash-only storage, one company, expiry and revoke enforced', async () => {
  const issued = await issuePortalAccess(q, 'co-porchlight-paws', NOW, 30);
  assert.ok(issued.token.length >= 40);
  const rows = q(`SELECT token_hash FROM crm_portal_access`);
  assert.equal(rows.length, 1);
  assert.match(rows[0].token_hash, /^[0-9a-f]{64}$/);
  assert.notEqual(rows[0].token_hash, issued.token);
  assert.ok(!JSON.stringify(rows).includes(issued.token));
  const summary = await portalSummary(q, issued.token, NOW + 1000);
  assert.equal(summary.company.name, 'Porchlight Paws');
  assert.equal(summary.money.paidCents, 40000);
  assert.equal(summary.stage, 'won');
  assert.ok(!JSON.stringify(summary).includes('Sample Salon'), 'only that company');
  assert.ok(!JSON.stringify(summary).includes('sam@porchlight'), 'no contact handles');
  assert.equal(await portalSummary(q, issued.token, NOW + 31 * 86_400_000), null, 'expired');
  assert.equal(await portalSummary(q, 'A'.repeat(43), NOW), null, 'unknown');
  assert.equal(await portalSummary(q, 'short', NOW), null);
  const listed = listPortalAccess(q, NOW);
  assert.equal(listed[0].active, true);
  assert.ok(!('tokenHash' in listed[0]) && !('token_hash' in listed[0]));
  assert.equal(revokePortalAccess(q, issued.id, NOW + 2000), true);
  assert.equal(await portalSummary(q, issued.token, NOW + 3000), null, 'revoked');
  assert.equal(revokePortalAccess(q, issued.id, NOW + 4000), false, 'revoke is not repeatable');
  assert.equal(await issuePortalAccess(q, 'co-nope', NOW, 30), null);
});

await t('signal: idempotent post, receipts, pin, attachment metadata guard', () => {
  const r1 = postSignalMessage(q, { clientId: 'fixture-msg-1', from: 'iggy', body: 'Bumps drafted',
    attachments: [{ name: 'copy.md', sizeKb: 18 }] }, NOW, false);
  assert.equal(r1.ok, true);
  assert.equal(r1.message.receipts.iggy, 'read');
  assert.equal(r1.message.receipts.marco, 'delivered');
  assert.equal(r1.message.attachments[0].storageKey, null);
  assert.equal(r1.message.attachments[0].storageStatus, 'blocked-no-storage');
  const retry = postSignalMessage(q, { clientId: 'fixture-msg-1', from: 'iggy', body: 'Bumps drafted' }, NOW + 1, false);
  assert.equal(retry.duplicate, true);
  assert.equal(listSignalMessages(q).length, 1);
  const conflict = postSignalMessage(q, { clientId: 'fixture-msg-1', from: 'iggy', body: 'Different' }, NOW + 2, false);
  assert.equal(conflict.conflict, true);
  const big = postSignalMessage(q, { clientId: 'fixture-msg-2', from: 'marco', body: 'big',
    attachments: [{ name: 'big.zip', sizeKb: 99999 }] }, NOW, false);
  assert.equal(big.ok, false);
  assert.match(big.error, /10 MB/);
  postSignalMessage(q, { clientId: 'fixture-msg-3', from: 'marco', body: 'Good' }, NOW + 3, true);
  assert.equal(markSignalRead(q, 'marco', NOW + 4).unread, 0);
  assert.equal(markSignalRead(q, 'marco', NOW + 5).unread, 0, 'read is idempotent');
  const pinned = setSignalPin(q, r1.message.id, undefined, NOW + 6);
  assert.equal(pinned.pinned, true);
  assert.equal(setSignalPin(q, r1.message.id, false, NOW + 7).pinned, false);
  assert.equal(setSignalPin(q, 'sig-nope', true, NOW), null);
  const counts = signalCounts(q);
  assert.deepEqual([counts.messages, counts.attachments, counts.attachmentsBlocked], [2, 1, 1]);
});

await t('activation readiness: booleans/counts only, no secret-shaped values', () => {
  const ready = activationReadiness({
    kvConfigured: false, signalKvConfigured: false, signalR2Configured: false,
    botTokensConfigured: 0, botTokensTotal: 15, requireBotTokens: false,
    stripeWebhookConfigured: false, crmMode: 'dual',
    crmCounts: crmCounts(q), signal: signalCounts(q), runnerLastHeartbeatAt: null,
  });
  assert.equal(ready.signalAttachmentStorage, 'blocked');
  assert.equal(ready.crmStorage.mode, 'dual');
  assert.equal(ready.runner.lastHeartbeatAt, null);
  const text = JSON.stringify(ready);
  assert.ok(!/whsec_|sk_live|Bearer|token_hash/.test(text));
  for (const [k, v] of Object.entries(ready)) {
    if (typeof v === 'string') assert.ok(v.length <= 20, `${k} is a label, not a value`);
  }
});


// Route smoke: real worker/index.ts fetch against an in-memory OfficeState.
// Fixture credentials exist only in this process, never in files or logs.
await t('routes: health activation, auth gates, stripe 503/valid, portal, signal bearer', async () => {
  const { registerHooks } = await import('node:module');
  registerHooks({
    resolve(spec, ctx, next) {
      if (spec === 'cloudflare:workers') return { url: 'test:cloudflare', shortCircuit: true };
      return next(spec, ctx);
    },
    load(url, ctx, next) {
      if (url === 'test:cloudflare') return { format: 'module', source: 'export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }', shortCircuit: true };
      return next(url, ctx);
    },
  });
  const { OfficeState } = await import('../worker/office-state.ts');
  const worker = (await import('../worker/index.ts')).default;
  const { signSession } = await import('../worker/crypto.ts');
  const db = new DatabaseSync(':memory:');
  const sql = { exec(query, ...args) { const stmt = db.prepare(query); let rows = [];
    if (stmt.columns().length) rows = stmt.all(...args); else stmt.run(...args);
    return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() }; } };
  const fixture = { site: 'fixture-site', session: 'fixture-session-secret', shared: 'fixture-shared-credential' };
  const env = { SITE_PASSWORD: fixture.site, SESSION_SECRET: fixture.session, STATUS_TOKEN: fixture.shared,
    ASSETS: { fetch: async () => new Response('asset', { status: 200 }) } };
  const office = new OfficeState({ storage: { sql, transactionSync: (fn) => fn() } }, env);
  env.OFFICE = { idFromName: () => 'office', get: () => office };
  const call = (path, init = {}) => worker.fetch(new Request('https://office.example' + path, init), env, { waitUntil() {} });

  const health = await (await call('/api/health')).json();
  const pkgVersion = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
  assert.equal(health.version, pkgVersion, 'health version is the app version');
  assert.equal(health.appVersion, pkgVersion, 'health appVersion matches package.json');
  assert.equal(health.schemaVersion, SCHEMA_VERSION, 'schema stamp matches real schema version');
  assert.equal(health.activation.stripeWebhookConfigured, false);
  assert.equal(health.activation.crmStorage.mode, 'dual');
  assert.equal(health.activation.signalAttachmentStorage, 'blocked');
  assert.ok(!JSON.stringify(health).includes(fixture.session));

  // Unsigned/unconfigured webhook accepts nothing.
  let res = await call('/api/stripe/webhook', { method: 'POST', body: '{}' });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).configured, false);

  // Session APIs are closed without Marco's session + step-up.
  assert.equal((await call('/api/crm/state')).status, 401);
  assert.equal((await call('/api/signal/messages')).status, 401);
  assert.equal((await call('/api/portal-access', { method: 'POST', body: '{}' })).status, 401);
  assert.equal((await call('/api/portal/' + 'A'.repeat(43))).status, 404);

  // Marco session + dash step-up: backfill (empty office), state, portal issue/revoke.
  const version = await office.sessionVersion();
  const cookie = `vo_session=${await signSession(fixture.session, Date.now(), version, 'site')}; vo_dash=${await signSession(fixture.session, Date.now(), version, 'dash')}`;
  const auth = { cookie, origin: 'https://office.example', 'content-type': 'application/json' };
  res = await call('/api/crm/backfill', { method: 'POST', headers: auth, body: '{}' });
  assert.equal(res.status, 200);
  res = await call('/api/crm/health', { headers: auth });
  assert.equal((await res.json()).activation.crmStorage.mode, 'dual');
  // Seed one company through the store, then issue + read + revoke a portal link.
  const { backfillCrm: bf } = await import('../worker/crm-store.ts');
  bf((s2, ...a) => db.prepare(s2).all(...a), prospects.slice(0, 1), Date.now());
  res = await call('/api/portal-access', { method: 'POST', headers: auth, body: JSON.stringify({ companyId: 'co-porchlight-paws', days: 7 }) });
  assert.equal(res.status, 200);
  const issued = await res.json();
  assert.ok(issued.token.length >= 40);
  res = await call(issued.portalPath);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).portal.company.name, 'Porchlight Paws');
  res = await call(`/api/portal-access/${issued.id}/revoke`, { method: 'POST', headers: auth, body: '{}' });
  assert.equal(res.status, 200);
  assert.equal((await call(issued.portalPath)).status, 404);

  // Signal: Marco via session, Iggy via runner credential, Marco impersonation refused.
  res = await call('/api/signal/messages', { method: 'POST', headers: auth,
    body: JSON.stringify({ clientId: 'route-msg-1', body: 'Morning' }) });
  assert.equal(res.status, 201);
  const bearer = { authorization: `Bearer ${fixture.shared}`, 'content-type': 'application/json' };
  res = await call('/api/signal/messages', { method: 'POST', headers: bearer,
    body: JSON.stringify({ clientId: 'route-msg-2', from: 'iggy', body: 'On it' }) });
  assert.equal(res.status, 201);
  res = await call('/api/signal/messages', { method: 'POST', headers: bearer,
    body: JSON.stringify({ clientId: 'route-msg-3', from: 'marco', body: 'Fake Marco' }) });
  assert.equal(res.status, 400);
  res = await call('/api/signal/messages', { headers: auth });
  const sigList = await res.json();
  assert.equal(sigList.messages.length, 2);
  // Attachment endpoint: 404 unknown, 501 honest reason when metadata-only.
  assert.equal((await call('/api/signal/attachments/missing-id', { headers: auth })).status, 404);
  res = await call('/api/signal/messages', { method: 'POST', headers: bearer,
    body: JSON.stringify({ clientId: 'route-msg-att', from: 'iggy', body: 'With file', attachments: [{ name: 'notes.md', sizeKb: 12 }] }) });
  assert.equal(res.status, 201);
  const attId = (await res.json()).message.attachments[0].id;
  // Auth-negative tests: unauthenticated, per-bot token, and site cookie without step-up.
  assert.equal((await call(`/api/signal/attachments/${attId}`)).status, 401, 'unauthenticated refused');
  const botId = '5c1e6083-51ca-4658-a742-e59d384ea663';
  const botTok = 'b'.repeat(40);
  env.BOT_TOKENS = `${botId}=${botTok}`;
  assert.equal((await call(`/api/signal/attachments/${attId}`, { headers: { authorization: `Bearer ${botTok}` } })).status, 401, 'per-bot token refused');
  const siteOnlyCookie = `vo_session=${await signSession(fixture.session, Date.now(), version, 'site')}`;
  res = await call(`/api/signal/attachments/${attId}`, { headers: { cookie: siteOnlyCookie } });
  assert.equal(res.status, 401, 'missing step-up refused');
  assert.equal((await res.json()).error, 'step_up');

  res = await call(`/api/signal/attachments/${attId}`, { headers: auth });
  assert.equal(res.status, 501);
  const attErr = await res.json();
  assert.equal(attErr.ok, false);
  assert.match(attErr.reason, /storage|binary upload/i);

  // R2 miss falls through to KV, serving binary with CSP sandbox + nosniff + attachment disposition.
  db.prepare(`UPDATE signal_attachments SET storage_key = ? WHERE id = ?`).run('sig/test-notes.md', attId);
  env.SIGNAL_ATTACHMENTS_R2 = { get: async () => null };
  env.SIGNAL_ATTACHMENTS_KV = { get: async (k, type) => (k === 'sig/test-notes.md' && type === 'arrayBuffer' ? new TextEncoder().encode('hello').buffer : null) };
  res = await call(`/api/signal/attachments/${attId}`, { headers: auth });
  assert.equal(res.status, 200, 'R2 miss fell back to KV');
  assert.equal(await res.text(), 'hello');
  assert.match(res.headers.get('content-security-policy') ?? '', /default-src 'none'; sandbox/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(res.headers.get('content-disposition') ?? '', /^attachment;/);
  // Missing object when storage IS bound returns accurate 501 reason.
  env.SIGNAL_ATTACHMENTS_KV = { get: async () => null };
  res = await call(`/api/signal/attachments/${attId}`, { headers: auth });
  assert.equal(res.status, 501);
  assert.match((await res.json()).reason, /missing from storage/i);
  delete env.SIGNAL_ATTACHMENTS_R2;
  delete env.SIGNAL_ATTACHMENTS_KV;
  delete env.BOT_TOKENS;

  // Configured webhook: valid signature applies, replay duplicates, bad signature 400.
  env.STRIPE_WEBHOOK_SECRET = 'whsec_route_fixture_only';
  const body = JSON.stringify({ id: 'evt_route_1', type: 'invoice.paid', created: Math.floor(Date.now() / 1000),
    data: { object: { customer_email: 'sam@porchlight.example', amount_paid: 10000, currency: 'usd' } } });
  const ts = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', env.STRIPE_WEBHOOK_SECRET).update(`${ts}.${body}`).digest('hex');
  res = await call('/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${ts},v1=${sig}` }, body });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).matched, true);
  res = await call('/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${ts},v1=${sig}` }, body });
  assert.equal((await res.json()).duplicate, true);
  res = await call('/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': `t=${ts},v1=${'0'.repeat(64)}` }, body });
  assert.equal(res.status, 400);
  db.close();
});

console.log(`activation ${n - fails}/${n}`);
if (fails) process.exit(1);
