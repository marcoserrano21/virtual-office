#!/usr/bin/env node
// 1.8.0: build the dashboard snapshot from the files the bots write on the box and (only when
// asked) post it to the office. The data never goes into git: it lives in the Durable Object.
//
//   node scripts/sync-dashboard.mjs                      # read /workspace/briefs, print counts only
//   node scripts/sync-dashboard.mjs --print              # also print the snapshot JSON (stays local)
//   node scripts/sync-dashboard.mjs --out /tmp/snap.json # write it to a file (keep it out of the repo)
//   node scripts/sync-dashboard.mjs --post               # POST to OFFICE_URL /api/dashboard
//   node scripts/sync-dashboard.mjs --fixture --post     # post the labeled example fixture instead
//   node scripts/sync-dashboard.mjs --if-changed         # post when the data changed (auto-sync)
//
// Auto-sync (--if-changed, what the bots run after writing a brief): the snapshot is hashed
// (generatedAt aside) and checked against the office. Unchanged: the check is recorded (so quiet days
// don't look stale) and nothing is posted. Changed: it posts right away, no ask (Marco, Dec 17, 2026:
// fully updated every time, overriding the Nov 28 ask-first rule). OFFICE_SYNC_ASK=1 restores
// ask-first: the office opens one "Data changed, OK to sync?" item in Needs you and the script holds
// until Marco taps OK. A run that would drop data (src/sync-guard.ts) never posts until Marco
// confirms that exact drop, in any mode; the office answers 409 otherwise. --ask-as <botId> also
// pushes a waiting status line for /api/waiting when a run is held.
//
// Flags: --briefs <dir> (default /workspace/briefs), --scorecards <dir> (default <briefs>/scorecards),
// --strategy <dir> (default /workspace/strategy; 2.0, the freelancer shelf), --no-bodies (rows only),
// --fixture (use scripts/fixtures/dashboard-example.json), --remote (allow a non-localhost OFFICE_URL;
// without it the script refuses, so a local test never hits the live site by accident).
// Reads OFFICE_URL and OFFICE_STATUS_TOKEN from env, falling back to ~/.config/virtual-office/env,
// or --local-dev-vars to use the throwaway STATUS_TOKEN from .dev.vars. Never prints the token.
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync, openSync, closeSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { homedir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { buildSnapshot } from './lib/dashboard-parse.mjs';
import { buildDetail } from './lib/dashboard-bodies.mjs';
import { parseIngest, summarize, DASHBOARD_MAX_BYTES } from '../src/dashboard-model.ts';
import { countsOf, snapshotHash, tripText } from '../src/sync-guard.ts';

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
    else if (/\.(md|json)$/i.test(name) && st.size < 512 * 1024) out.push({ file: relative(root, p), text: readFileSync(p, 'utf8'), mtime: st.mtimeMs });
  }
  return out;
}

/**
 * 2.0: version 2 snapshot: the rows, the sanitized body behind each row, and the shelf.
 * strategyDir null (or --no-bodies) leaves bodies and the shelf out.
 */
export function snapshotFrom(briefs, scorecardsDir = join(briefs, 'scorecards'), now = Date.now(), strategyDir = null, withBodies = true) {
  const files = {
    prospectFiles: readTree(join(briefs, 'prospects')),
    simulationFiles: readTree(join(briefs, 'simulation')).map((f) => ({ ...f, file: `simulation/${f.file}` })),
    scorecardFiles: readTree(scorecardsDir),
  };
  const snap = buildSnapshot({ ...files, now });
  snap.version = 2;
  if (!withBodies) return { ...snap, shelf: [], bodies: [] };
  const strategyFiles = strategyDir ? readTree(strategyDir).filter((f) => !f.file.includes('/')) : [];
  const { bodies, shelf } = buildDetail({ snapshot: snap, ...files, strategyFiles });
  return { ...snap, shelf, bodies };
}

/** True when the answer comes from a 1.8.x office: it refuses version 2, or anything over 256 KB. */
export function isOldOffice(status, text) {
  return (status === 400 && /version must be 1\b/.test(text)) || (status === 413 && /under 256 KB"/.test(text));
}
/** The same rows as a version 1 snapshot (what 1.8.x accepts): no texts, no shelf, no hasBody. */
export function toV1(v) {
  const strip = (rows) => rows.map(({ hasBody, ...r }) => r);
  return { version: 1, generatedAt: v.generatedAt, example: v.example, scorecards: strip(v.scorecards), prospects: strip(v.prospects), communications: strip(v.communications), projects: strip(v.projects) };
}

async function main() {
  if (flag('--post') || flag('--if-changed')) {
    const lockPath = join(tmpdir(), 'virtual-office-sync.lock');
    try { const st = statSync(lockPath); if (Date.now() - st.mtimeMs < 10 * 60000) { console.log('sync: duplicate run skipped (lock held)'); return; } unlinkSync(lockPath); } catch {}
    let fd; try { fd = openSync(lockPath, 'wx'); } catch { console.log('sync: duplicate run skipped (lock held)'); return; }
    process.on('exit', () => { try { closeSync(fd); unlinkSync(lockPath); } catch {} });
  }
  let snap;
  if (flag('--fixture')) {
    snap = JSON.parse(readFileSync(new URL('./fixtures/dashboard-example.json', import.meta.url), 'utf8'));
    snap.generatedAt = Date.now();
  } else {
    const briefs = resolve(opt('--briefs', '/workspace/briefs'));
    snap = snapshotFrom(briefs, resolve(opt('--scorecards', join(briefs, 'scorecards'))), Date.now(), resolve(opt('--strategy', '/workspace/strategy')), !flag('--no-bodies'));
  }
  const ing = parseIngest(snap);
  if (!ing.ok) { console.error(`snapshot is not valid: ${ing.error}`); process.exit(1); }
  const v = ing.value.snapshot;
  const s = summarize(v);
  const size = new TextEncoder().encode(JSON.stringify(snap)).length;
  if (size > DASHBOARD_MAX_BYTES) { console.error(`snapshot is ${Math.round(size / 1024)} KB, over the ${DASHBOARD_MAX_BYTES / 1024} KB limit`); process.exit(1); }
  const withText = [...v.prospects, ...v.communications, ...v.projects, ...v.scorecards].filter((r) => r.hasBody).length;
  console.log(`snapshot${v.example ? ' (example data)' : ''}: ${v.scorecards.length} scorecards, ${v.prospects.length} prospects, ${v.communications.length} messages (${s.awaiting} awaiting your OK, ${s.followUps} follow-ups), ${v.projects.length} projects, ${v.shelf.length} shelf files; ${ing.value.bodies.length} texts (${withText} rows have one), ${Math.round(size / 1024)} KB`);
  const checked = { value: { ...v, bodies: ing.value.bodies } };
  if (flag('--print')) console.log(JSON.stringify(checked.value, null, 2));
  const out = opt('--out', null);
  if (out) {
    const abs = resolve(out);
    if (abs.startsWith(resolve(new URL('..', import.meta.url).pathname))) { console.error('refusing to write the snapshot inside the repo (it can hold private business data)'); process.exit(1); }
    writeFileSync(abs, JSON.stringify(checked.value, null, 2));
    console.log(`wrote ${abs}`);
  }
  if (!flag('--post') && !flag('--if-changed')) return;

  let url, token;
  // OFFICE_SYNC_ASK=1 restores ask-first; read from the env, or the env file for real syncs.
  // Local test runs (--local-dev-vars) never read the env file, so they can't pick up the live URL.
  if (flag('--local-dev-vars')) {
    url = process.env.OFFICE_URL || 'http://127.0.0.1:8797';
    token = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^STATUS_TOKEN\s*=\s*"?([^"\n]+)"?/m)?.[1];
  } else {
    loadEnvFile();
    url = process.env.OFFICE_URL; token = process.env.OFFICE_STATUS_TOKEN;
  }
  if (!url || !token) { console.error('OFFICE_URL and OFFICE_STATUS_TOKEN must be set'); process.exit(1); }
  const host = new URL(url).hostname;
  if (!['127.0.0.1', 'localhost'].includes(host) && !flag('--remote')) {
    console.error(`refusing to post to ${host} without --remote (local tests only talk to localhost)`);
    process.exit(1);
  }
  const send = (body, headers = {}) => fetch(new URL('/api/dashboard', url), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  let confirm = null;
  if (flag('--if-changed')) {
    const r = await decideIfChanged(url, token, v, ing.value.bodies, host);
    if (!r.post) return;
    confirm = r.confirm;
  }
  let res = await send(checked.value, confirm ? { 'x-sync-confirm': confirm } : {});
  let text = await res.text();
  // 2.0: a 1.8.x office (before the 2.0 deploy) only takes a version 1 snapshot under 256 KB.
  // Then send the same rows as version 1, without texts or the shelf, so the weekly sync
  // keeps working on the old site. A 2.0 office never answers this way.
  if (isOldOffice(res.status, text)) {
    const v1 = toV1(checked.value);
    console.log('the office runs 1.8.x: sending the rows only (version 1, no texts or shelf)');
    res = await send(v1);
    text = await res.text();
  }
  if (res.status === 409 && /shrink_guard/.test(text)) {
    console.error(`held by the drop guard: ${JSON.parse(text).detail}`);
    process.exit(3);
  }
  if (!res.ok) { console.error(`dashboard push failed, status ${res.status}: ${text.slice(0, 200)}`); process.exit(1); }
  console.log(`posted to ${host}: ${text.slice(0, 200)}`);
}

/** 3.0.2: auto-sync posts without asking by default (Marco, Dec 17, 2026). OFFICE_SYNC_ASK=1 restores ask-first. */
export const unattended = (env = process.env) => env.OFFICE_SYNC_ASK !== '1';

/**
 * 2.2: the --if-changed decision. Returns { post, confirm }. Pure apart from the one check request,
 * so scripts/test-board.mjs drives it with a fake answer.
 */
export function decide(answer, isUnattended, localTrips = []) {
  if (!answer.changed) return { post: false, why: 'unchanged since the last post (check recorded, nothing posted)' };
  const trips = answer.trips?.length ? answer.trips : localTrips;
  if (trips.length) {
    if (answer.tripConfirmed) return { post: true, confirm: answer.confirm, why: `Marco confirmed the drop (${tripText(trips)})` };
    return { post: false, held: 'guard', why: `held: this sync drops ${tripText(trips)}. Marco confirms or refuses it in Needs you.`, trips };
  }
  if (answer.ask?.decision === 'ok') return { post: true, confirm: null, why: `Marco said OK (ask #${answer.ask.id})` };
  if (answer.ask?.decision === 'no') return { post: false, held: 'declined', why: `Marco said not now (ask #${answer.ask.id}); a new change asks again` };
  if (isUnattended) return { post: true, confirm: null, why: 'auto-sync: changed, posting without asking (no shrink)' };
  return { post: false, held: 'ask', why: `held: waiting for Marco's OK in Needs you (ask #${answer.ask?.id})` };
}

async function decideIfChanged(url, token, v, bodies, host) {
  const counts = countsOf(v);
  const hash = await snapshotHash(v, bodies);
  const r = await fetch(new URL('/api/dashboard/check', url), { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ hash, counts }), signal: AbortSignal.timeout(15000) });
  if (r.status === 404) { console.error(`${host} has no /api/dashboard/check yet (an office before 2.2.0); not posting`); process.exit(1); }
  if (!r.ok) { console.error(`sync check failed, status ${r.status}`); process.exit(1); }
  const answer = await r.json();
  const d = decide(answer, unattended());
  console.log(d.why);
  const askAs = opt('--ask-as', null);
  if (d.held && d.held !== 'declined' && askAs) {
    const line = d.held === 'guard' ? `Sync held: ${tripText(d.trips)}`.slice(0, 60) : 'Dashboard data changed. OK to sync?';
    const s = await fetch(new URL('/api/status', url), { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ botId: askAs, state: 'waiting', line }), signal: AbortSignal.timeout(15000) });
    console.log(s.ok ? `pushed a waiting line as ${askAs}` : `waiting line not pushed (status ${s.status})`);
  }
  return d;
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
