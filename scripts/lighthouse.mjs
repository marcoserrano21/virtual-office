// Lighthouse on the local preview (wrangler dev on 127.0.0.1:8787).
// Runs mobile and desktop for the real office (logged in) and the public /demo.
// The session cookie lives only in a temp file that is deleted at the end, and it is
// stripped from the saved JSON. Nothing secret is printed.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.BASE || 'http://127.0.0.1:8787';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) throw new Error('local preview only');
const date = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const outDir = join(root, 'docs', 'lighthouse');
mkdirSync(outDir, { recursive: true });

function password() {
  const m = readFileSync(join(root, '.dev.vars'), 'utf8').match(/^SITE_PASSWORD=(.*)$/m);
  if (!m) throw new Error('no SITE_PASSWORD in .dev.vars');
  return m[1].trim().replace(/^"|"$/g, '');
}

async function sessionCookie() {
  const body = new URLSearchParams({ password: password(), next: '/' });
  const r = await fetch(`${base}/login`, { method: 'POST', body, redirect: 'manual', headers: { origin: base } });
  const c = r.headers.get('set-cookie');
  if (r.status !== 303 || !c) throw new Error(`login failed (${r.status})`);
  return c.split(';')[0];
}

const tmp = mkdtempSync(join(tmpdir(), 'lh-'));
const results = [];
try {
  const hdr = join(tmp, 'headers.json');
  const cookie = await sessionCookie();
  const token = cookie.split('=').slice(1).join('=');
  writeFileSync(hdr, JSON.stringify({ Cookie: cookie }));
  chmodSync(hdr, 0o600);
  const chromeFlags = '--headless=new --no-sandbox --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader';
  const targets = [
    { name: 'office', url: `${base}/`, headers: true },
    { name: 'demo', url: `${base}/demo/`, headers: false },
  ];
  for (const t of targets) {
    for (const form of ['mobile', 'desktop']) {
      const out = join(tmp, `${t.name}-${form}.json`);
      const args = ['--yes', 'lighthouse', t.url, '--quiet', '--output=json', `--output-path=${out}`,
        `--chrome-flags=${chromeFlags}`, '--only-categories=performance,accessibility,best-practices,seo'];
      if (form === 'desktop') args.push('--preset=desktop');
      if (t.headers) args.push(`--extra-headers=${hdr}`);
      execFileSync('npx', args, { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH || '/usr/bin/google-chrome' } });
      const lhr = JSON.parse(readFileSync(out, 'utf8'));
      if (lhr.configSettings) lhr.configSettings.extraHeaders = t.headers ? { Cookie: '[removed]' } : null;
      const text = JSON.stringify(lhr);
      if (token && text.includes(token)) throw new Error('cookie leaked into report');
      writeFileSync(join(outDir, `${date}-${t.name}-${form}.json`), text);
      const s = (k) => Math.round((lhr.categories[k]?.score ?? 0) * 100);
      const a = (k) => lhr.audits[k]?.displayValue ?? '';
      const row = { target: t.name, form, performance: s('performance'), accessibility: s('accessibility'), bestPractices: s('best-practices'), seo: s('seo'),
        fcp: a('first-contentful-paint'), lcp: a('largest-contentful-paint'), tbt: a('total-blocking-time'), cls: a('cumulative-layout-shift'),
        failedA11y: Object.values(lhr.audits).filter((x) => lhr.categories.accessibility.auditRefs.some((r) => r.id === x.id && r.weight > 0) && x.score === 0).map((x) => x.id) };
      results.push(row);
      console.log(JSON.stringify(row));
    }
  }
  writeFileSync(join(outDir, `${date}-summary.json`), JSON.stringify(results, null, 2));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
