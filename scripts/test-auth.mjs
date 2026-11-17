#!/usr/bin/env node
// 2.0: unit tests for the access hardening, no server. Session version and revoke, the
// dashboard step-up cookie and its expiry, 1.x cookies, TOTP against the RFC 6238 test
// vectors, the replay guard, recovery codes and per-bot tokens. Throwaway values only.
//   npm run test:auth
import assert from 'node:assert/strict';
import { signSession, signLegacySession, verifySession, sessionVersionOf, safeEqual, sha256Hex, SESSION_TTL_S, DASH_TTL_S } from '../worker/crypto.ts';
import { base32Decode, base32Encode, hotp, totp, verifyTotp, stepOf, normalizeRecovery, parseRecoveryHashes, totpKey } from '../worker/totp.ts';
import { parseBotTokens, identifyBearer } from '../worker/bot-tokens.ts';
import { makeEnrollment } from './totp-setup.mjs';

let fails = 0, n = 0;
async function t(name, fn) {
  n++;
  try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n     ', e.message.split('\n')[0]); }
}
const SECRET = 'throwaway-test-secret-not-used-anywhere';
const NOW = Date.UTC(2030, 0, 21, 15, 0, 0);
const enc = new TextEncoder();

// ---------- sessions ----------
await t('a site cookie verifies with the version it was signed with', async () => {
  const tok = await signSession(SECRET, NOW, 1);
  assert.match(tok, /^v2\.\d+\.1\.[\w-]+$/);
  assert.equal(await verifySession(SECRET, tok, NOW + 1000, 1), true);
});
await t('revoke: a bumped session version rejects every cookie signed before', async () => {
  const tok = await signSession(SECRET, NOW, 3);
  assert.equal(await verifySession(SECRET, tok, NOW, 3), true);
  assert.equal(await verifySession(SECRET, tok, NOW, 4), false);
  const dash = await signSession(SECRET, NOW, 3, 'dash');
  assert.equal(await verifySession(SECRET, dash, NOW, 4, 'dash'), false);
});
await t('1.x cookies keep working until the first revoke, then stop', async () => {
  const old = await signLegacySession(SECRET, NOW);
  assert.equal(await verifySession(SECRET, old, NOW, 1), true);
  assert.equal(await verifySession(SECRET, old, NOW, 2), false);
  assert.equal(await verifySession(SECRET, old, NOW, 1, 'dash'), false, 'a v1 cookie is never a dashboard cookie');
});
await t('site cookies last 7 days, then expire', async () => {
  const tok = await signSession(SECRET, NOW, 1);
  assert.equal(await verifySession(SECRET, tok, NOW + (SESSION_TTL_S - 60) * 1000, 1), true);
  assert.equal(await verifySession(SECRET, tok, NOW + (SESSION_TTL_S + 1) * 1000, 1), false);
});
await t('step-up expiry: the dashboard cookie lasts 8 hours, then expires', async () => {
  assert.equal(DASH_TTL_S, 8 * 3600);
  const tok = await signSession(SECRET, NOW, 1, 'dash');
  assert.match(tok, /^d2\./);
  assert.equal(await verifySession(SECRET, tok, NOW + 7.9 * 3600 * 1000, 1, 'dash'), true);
  assert.equal(await verifySession(SECRET, tok, NOW + 8 * 3600 * 1000 + 1000, 1, 'dash'), false);
});
await t('a site cookie never passes as a dashboard cookie, and the reverse', async () => {
  const site = await signSession(SECRET, NOW, 1);
  const dash = await signSession(SECRET, NOW, 1, 'dash');
  assert.equal(await verifySession(SECRET, site, NOW, 1, 'dash'), false);
  assert.equal(await verifySession(SECRET, dash, NOW, 1, 'site'), false);
});
await t('tampered, foreign-key, junk and oversized tokens are refused', async () => {
  const tok = await signSession(SECRET, NOW, 1);
  const [p, e, v, sig] = tok.split('.');
  assert.equal(await verifySession(SECRET, `${p}.${Number(e) + 999}.${v}.${sig}`, NOW, 1), false, 'longer expiry');
  assert.equal(await verifySession(SECRET, `${p}.${e}.2.${sig}`, NOW, 2), false, 'forged version');
  assert.equal(await verifySession('another-secret', tok, NOW, 1), false);
  for (const junk of [undefined, '', 'v2', 'v2.x.1.y', 'v2.1.0.abc', 'x'.repeat(500), 'v2.99999999999.1.%%%']) assert.equal(await verifySession(SECRET, junk, NOW, 1), false, String(junk));
  assert.equal(await sessionVersionOf(SECRET, tok, NOW), 1);
});
await t('safeEqual compares by value, any length', async () => {
  assert.equal(await safeEqual('abc', 'abc'), true);
  assert.equal(await safeEqual('abc', 'abd'), false);
  assert.equal(await safeEqual('abc', 'abcd'), false);
});

// ---------- TOTP, RFC 6238 Appendix B ----------
const k1 = enc.encode('12345678901234567890');
const k256 = enc.encode('12345678901234567890123456789012');
const k512 = enc.encode('1234567890123456789012345678901234567890123456789012345678901234');
const VECTORS = [
  [59, '94287082', '46119246', '90693936'],
  [1111111109, '07081804', '68084774', '25091201'],
  [1111111111, '14050471', '67062674', '99943326'],
  [1234567890, '89005924', '91819424', '93441116'],
  [2000000000, '69279037', '90698825', '38618901'],
  [20000000000, '65353130', '77737706', '47863826'],
];
await t('TOTP matches every RFC 6238 test vector (SHA-1, SHA-256, SHA-512, 8 digits)', async () => {
  for (const [sec, s1, s256, s512] of VECTORS) {
    assert.equal(await totp(k1, sec * 1000, 8, 'SHA-1'), s1, `SHA-1 @${sec}`);
    assert.equal(await totp(k256, sec * 1000, 8, 'SHA-256'), s256, `SHA-256 @${sec}`);
    assert.equal(await totp(k512, sec * 1000, 8, 'SHA-512'), s512, `SHA-512 @${sec}`);
  }
});
await t('HOTP matches the RFC 4226 test values (6 digits)', async () => {
  const want = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  for (let i = 0; i < want.length; i++) assert.equal(await hotp(k1, i), want[i], `counter ${i}`);
});
await t('base32 round trips, and the RFC secret decodes', async () => {
  assert.equal(base32Encode(k1), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.deepEqual(base32Decode('gezd gnbv-gy3t qojq gezd gnbv gy3t qojq'), k1);
  assert.equal(base32Decode('not base32 1890'), null);
  assert.equal(totpKey(undefined), null, 'off without a secret');
  assert.equal(totpKey('ABCD'), null, 'off with a too-short secret');
  assert.ok(totpKey('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'));
});
await t('a correct 6-digit code is accepted, a wrong one is rejected', async () => {
  const code = await totp(k1, NOW);
  assert.equal(await verifyTotp(k1, code, NOW), stepOf(NOW));
  const wrong = String((Number(code) + 1) % 1e6).padStart(6, '0');
  assert.equal(await verifyTotp(k1, wrong, NOW), null);
  for (const bad of ['', '12345', '1234567', 'abcdef', '12 34 5x']) assert.equal(await verifyTotp(k1, bad, NOW), null, bad);
});
await t('one 30 s step of clock skew either way is accepted, two are not', async () => {
  const code = await totp(k1, NOW);
  assert.ok(await verifyTotp(k1, code, NOW + 30_000));
  assert.ok(await verifyTotp(k1, code, NOW - 30_000));
  assert.equal(await verifyTotp(k1, code, NOW + 61_000), null);
  assert.equal(await verifyTotp(k1, code, NOW - 61_000), null);
});
await t('replay: a code at or before the last used step is refused', async () => {
  const code = await totp(k1, NOW);
  const step = await verifyTotp(k1, code, NOW);
  assert.equal(await verifyTotp(k1, code, NOW, step), null);
  assert.equal(await verifyTotp(k1, code, NOW, step - 1), step);
});
await t('recovery codes: normalized before hashing, junk hashes ignored', async () => {
  assert.equal(normalizeRecovery(' ABCD-efgh-2345 '), 'abcdefgh2345');
  const h = await sha256Hex('abcdefgh2345');
  assert.deepEqual(parseRecoveryHashes(`${h}, nothex,\n${'0'.repeat(64)}`), [h, '0'.repeat(64)]);
  assert.deepEqual(parseRecoveryHashes(undefined), []);
});

await t('enrollment makes a 160-bit secret and 10 one-time codes whose hashes match (nothing printed)', async () => {
  const e = await makeEnrollment();
  assert.equal(totpKey(e.secret).length, 20);
  assert.match(e.uri, /^otpauth:\/\/totp\/.+secret=[A-Z2-7]+&issuer=Serrano%20Signal&algorithm=SHA1&digits=6&period=30$/);
  assert.equal(new Set(e.codes).size, 10);
  for (const c of e.codes) assert.match(c, /^[a-z2-7]{4}-[a-z2-7]{4}-[a-z2-7]{4}$/);
  assert.deepEqual(parseRecoveryHashes(e.hashes.join(',')), e.hashes);
  assert.equal(await sha256Hex(normalizeRecovery(e.codes[0].toUpperCase())), e.hashes[0]);
});

// ---------- per-bot tokens ----------
const BOT_A = '5c1e6083-51ca-4658-a742-e59d384ea663';
const BOT_B = '85b4a122-4d20-495d-a348-bcddaa0ac3cc';
const TOK_A = 'a'.repeat(40), TOK_B = 'b'.repeat(40), SHARED = 's'.repeat(40);
const RAW = `${BOT_A}=${TOK_A}\n${BOT_B}=${TOK_B}, bad-id=${'c'.repeat(40)}, ${BOT_B}=short`;
await t('per-bot tokens parse, skipping bad ids and short tokens', async () => {
  assert.deepEqual(parseBotTokens(RAW).map((x) => x.botId), [BOT_A, BOT_B]);
  assert.deepEqual(parseBotTokens(undefined), []);
});
await t('the bearer is identified as shared, one bot, or nobody', async () => {
  assert.deepEqual(await identifyBearer(`Bearer ${SHARED}`, SHARED, RAW), { kind: 'shared' });
  assert.deepEqual(await identifyBearer(`Bearer ${TOK_B}`, SHARED, RAW), { kind: 'bot', botId: BOT_B });
  assert.equal(await identifyBearer('Bearer nope', SHARED, RAW), null);
  assert.equal(await identifyBearer(null, SHARED, RAW), null);
  assert.equal(await identifyBearer(`Bearer ${SHARED}`, undefined, undefined), null, 'no shared token configured');
  assert.deepEqual(await identifyBearer(`Bearer ${SHARED}`, SHARED, undefined), { kind: 'shared' }, 'backward compatible without BOT_TOKENS');
});

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
