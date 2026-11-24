#!/usr/bin/env node
// 2.0: enroll the optional dashboard second factor. Run by Marco (or with his OK), in a
// private terminal. Nothing here is written to disk or to git.
//
//   node scripts/totp-setup.mjs          # prints a new secret, its otpauth link and 10 recovery codes
//   node scripts/totp-setup.mjs --put    # same, then pipes TOTP_SECRET and TOTP_RECOVERY straight
//                                        # into `npx wrangler secret put` (needs CLOUDFLARE_API_TOKEN)
//
// The secret goes into an authenticator app (scan or paste the otpauth link). The recovery
// codes are shown once; save them in a password manager. Only their SHA-256 hashes become
// the TOTP_RECOVERY secret. Each code works once. Full steps: docs/CURRENT-STATE.md (Security).
import { webcrypto } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { base32Encode, normalizeRecovery } from '../worker/totp.ts';

export async function makeEnrollment(count = 10) {
  const secret = base32Encode(webcrypto.getRandomValues(new Uint8Array(20)));
  const codes = [];
  for (let i = 0; i < count; i++) {
    const raw = base32Encode(webcrypto.getRandomValues(new Uint8Array(8))).toLowerCase().slice(0, 12);
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`);
  }
  const hashes = [];
  for (const c of codes) {
    const h = new Uint8Array(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(normalizeRecovery(c))));
    hashes.push([...h].map((b) => b.toString(16).padStart(2, '0')).join(''));
  }
  const uri = `otpauth://totp/${encodeURIComponent('Serrano Signal:dashboard')}?secret=${secret}&issuer=${encodeURIComponent('Serrano Signal')}&algorithm=SHA1&digits=6&period=30`;
  return { secret, uri, codes, hashes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const e = await makeEnrollment();
  console.log('Add this to your authenticator app (secret, or the link as a QR code):');
  console.log(`  secret: ${e.secret}`);
  console.log(`  link:   ${e.uri}`);
  console.log('\nRecovery codes. Each works once. Save them somewhere safe now; they are not shown again:');
  for (const c of e.codes) console.log(`  ${c}`);
  if (process.argv.includes('--put')) {
    for (const [name, value] of [['TOTP_SECRET', e.secret], ['TOTP_RECOVERY', e.hashes.join(',')]]) {
      const r = spawnSync('npx', ['wrangler', 'secret', 'put', name], { input: value, stdio: ['pipe', 'inherit', 'inherit'] });
      if (r.status !== 0) { console.error(`wrangler secret put ${name} failed`); process.exit(1); }
    }
    console.log('\nTOTP is on. The next dashboard unlock asks for a code.');
  } else {
    console.log('\nNot saved anywhere. Run again with --put to set the wrangler secrets (this prints a NEW secret).');
  }
}
