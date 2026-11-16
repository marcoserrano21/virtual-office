#!/usr/bin/env node
// 1.8.0: build the dashboard snapshot from the files the bots write on the box and (only when
// asked) post it to the office. The data never goes into git: it lives in the Durable Object.
//
//   node scripts/sync-dashboard.mjs                      # read /workspace/briefs, print counts only
//   node scripts/sync-dashboard.mjs --print              # also print the snapshot JSON (stays local)
//   node scripts/sync-dashboard.mjs --out /tmp/snap.json # write it to a file (keep it out of the repo)
//   node scripts/sync-dashboard.mjs --post               # POST to OFFICE_URL /api/dashboard
//   node scripts/sync-dashboard.mjs --fixture --post     # post the labeled example fixture instead
//
// Flags: --briefs <dir> (default /workspace/briefs), --scorecards <dir> (default <briefs>/scorecards),
// --fixture (use scripts/fixtures/dashboard-example.json), --remote (allow a non-localhost OFFICE_URL;
// without it the script refuses, so a local test never hits the live site by accident).
// Reads OFFICE_URL and OFFICE_STATUS_TOKEN from env, falling back to ~/.config/virtual-office/env,
// or --local-dev-vars to use the throwaway STATUS_TOKEN from .dev.vars. Never prints the token.
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { buildSnapshot } from './lib/dashboard-parse.mjs';
import { parseSnapshot, summarize } from '../src/dashboard-model.ts';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : d; };

function loadEnvFile() {
  const f = process.env.OFFICE_ENV_FILE || join(homedir(), '.config/virtual-office/env');
  try {
    for (const raw of readFileSync(f, 'utf8').split('\n')) {
      const m = raw.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  } catch { /* no file, fine */ }
}

/** Markdown and JSON files under dir, recursively, as {file, text} with file relative to root. */
export function readTree(dir, root = dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) out.push(...readTree(p, root));
    else if (/\.(md|json)$/i.test(name) && st.size < 512 * 1024) out.push({ file: relative(root, p), text: readFileSync(p, 'utf8') });
  }
  return out;
}

export function snapshotFrom(briefs, scorecardsDir = join(briefs, 'scorecards'), now = Date.now()) {
  return buildSnapshot({
    prospectFiles: readTree(join(briefs, 'prospects')),
    simulationFiles: readTree(join(briefs, 'simulation')).map((f) => ({ ...f, file: `simulation/${f.file}` })),
    scorecardFiles: readTree(scorecardsDir),
    now,
  });
}

async function main() {
  let snap;
  if (flag('--fixture')) {
    snap = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));
    snap.generatedAt = Date.now();
  } else {
    const briefs = resolve(opt('--briefs', '/workspace/briefs'));
    snap = snapshotFrom(briefs, resolve(opt('--scorecards', join(briefs, 'scorecards'))));
  }
  const checked = parseSnapshot(snap);
  if (!checked.ok) { console.error(`snapshot is not valid: ${checked.error}`); process.exit(1); }
  const s = summarize(checked.value);
  console.log(`snapshot${checked.value.example ? ' (example data)' : ''}: ${checked.value.scorecards.length} scorecards, ${checked.value.prospects.length} prospects, ${checked.value.communications.length} messages (${s.awaiting} awaiting your OK, ${s.followUps} follow-ups), ${checked.value.projects.length} projects`);
  if (flag('--print')) console.log(JSON.stringify(checked.value, null, 2));
  const out = opt('--out', null);
  if (out) {
    const abs = resolve(out);
    if (abs.startsWith(resolve(new URL('..', import.meta.url).pathname))) { console.error('refusing to write the snapshot inside the repo (it can hold private business data)'); process.exit(1); }
    writeFileSync(abs, JSON.stringify(checked.value, null, 2));
    console.log(`wrote ${abs}`);
  }
  if (!flag('--post')) return;

  let url, token;
  if (flag('--local-dev-vars')) {
    url = process.env.OFFICE_URL || 'http://127.0.0.1:8797';
    token = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^STATUS_TOKEN\s*=\s*"?([^"\n]+)"?/m)?.[1];
  } else {
    if (!process.env.OFFICE_URL || !process.env.OFFICE_STATUS_TOKEN) loadEnvFile();
    url = process.env.OFFICE_URL; token = process.env.OFFICE_STATUS_TOKEN;
  }
  if (!url || !token) { console.error('OFFICE_URL and OFFICE_STATUS_TOKEN must be set'); process.exit(1); }
  const host = new URL(url).hostname;
  if (!['127.0.0.1', 'localhost'].includes(host) && !flag('--remote')) {
    console.error(`refusing to post to ${host} without --remote (local tests only talk to localhost)`);
    process.exit(1);
  }
  const res = await fetch(new URL('/api/dashboard', url), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(checked.value),
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  if (!res.ok) { console.error(`dashboard push failed, status ${res.status}: ${text.slice(0, 200)}`); process.exit(1); }
  console.log(`posted to ${host}: ${text.slice(0, 200)}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
