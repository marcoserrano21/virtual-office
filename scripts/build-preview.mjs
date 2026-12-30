// Assemble the sample-data-only preview bundle for Cloudflare Pages.
// Input: dist/ from `npm run build` (private build + dist/demo sample build).
// Output: dist-preview/ containing ONLY the demo build plus public static
// assets. Private dashboard/invoicing bundles never enter the preview.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
const out = join(root, 'dist-preview');

if (!existsSync(join(dist, 'demo', 'index.html'))) {
  console.error('dist/demo/index.html missing. Run `npm run build` first.');
  process.exit(1);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// Sample-data demo office at /demo/ (base path baked into the demo build).
cpSync(join(dist, 'demo'), join(out, 'demo'), { recursive: true });

// Public static assets the demo references at root paths.
for (const name of ['fonts', 'brand', 'favicon.svg', 'favicon-32x32.png', 'favicon.ico', 'apple-touch-icon.png', 'manifest.webmanifest']) {
  const src = join(dist, name);
  if (existsSync(src)) cpSync(src, join(out, name), { recursive: true });
}

// Root sends Marco straight into the playable sample office.
writeFileSync(join(out, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Virtual Office preview</title>
<meta http-equiv="refresh" content="0; url=/demo/">
</head><body><p>Opening the sample office. <a href="/demo/">Tap here if it does not open.</a></p>
</body></html>
`);

// Portal doors and nav point at /dashboard and /invoicing. In preview those
// land on the fictional sample ops tour, never the private app.
writeFileSync(join(out, '_redirects'), [
  '/dashboard /demo/demo-ops.html 302',
  '/dashboard/* /demo/demo-ops.html 302',
  '/invoicing /demo/demo-ops.html#invoicing 302',
  '/demo-ops /demo/demo-ops.html 302',
  '',
].join('\n'));

// Phase 6 cache split: HTML is no-store, hashed assets immutable, and the
// two never share a rule. The old /* no-store + /demo/assets/* immutable
// pair emitted duplicate Cache-Control headers; a device that cached HTML
// from one deploy and requested deleted hashed CSS from the next rendered
// unstyled native buttons (solid black day cells in a dark color-scheme).
writeFileSync(join(out, '_headers'), [
  '/*',
  '  X-Robots-Tag: noindex, nofollow',
  // 3.6.0: preview gets production-grade headers. Sample data only, and the
  // page must not be framed, sniffed, or allowed to phone anywhere else.
  "  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  '  X-Content-Type-Options: nosniff',
  '  X-Frame-Options: DENY',
  '  Referrer-Policy: same-origin',
  '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
  '  Cross-Origin-Opener-Policy: same-origin',
  '  Strict-Transport-Security: max-age=31536000',
  '/',
  '  Cache-Control: no-store',
  '/demo/',
  '  Cache-Control: no-store',
  '/demo/*.html',
  '  Cache-Control: no-store',
  '/demo/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '/fonts/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '/brand/*',
  '  Cache-Control: public, max-age=86400',
  '',
].join('\n'));

// Guard: nothing private may ride along.
const banned = [
  { re: /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, why: 'real UUID (bot id?)' },
  { re: /serranosignal\.com/i, why: 'private production domain' },
  { re: /\/api\/(dashboard|invoicing|state|status)/, why: 'private API path' },
  { re: /<script(?![^>]*\bsrc=)[^>]*>/i, why: 'inline script (CSP would block it)' },
  { re: /(sk_live|rk_live|whsec_|BEGIN [A-Z ]*PRIVATE KEY)/, why: 'secret-shaped string' },
];
const walk = (dir) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p) : [p];
});
let files = 0, bytes = 0;
for (const file of walk(out)) {
  files++; bytes += statSync(file).size;
  const rel = relative(out, file);
  if (/dashboard|invoicing/.test(rel) && !rel.startsWith('demo/')) {
    console.error(`preview guard: private bundle leaked: ${rel}`); process.exit(1);
  }
  if (/\.(html|js|css|json|webmanifest)$/.test(file)) {
    const text = readFileSync(file, 'utf8');
    for (const { re, why } of banned) {
      if (re.test(text)) { console.error(`preview guard: ${why} found in ${rel}`); process.exit(1); }
    }
  }
}
console.log(`preview bundle ready: ${files} files, ${(bytes / 1024).toFixed(0)} KiB, sample data only`);
