#!/usr/bin/env node
// 3.1 preview: the overnight agent queue checker/dispatcher stub.
//
//   OFFICE_URL=https://... OFFICE_STATUS_TOKEN=... node scripts/agent-runner.mjs [--dry-run] [--claim] [--sync]
//
// What it does, honestly: it polls GET /api/research/queue and GET /api/agent/jobs
// with the shared STATUS_TOKEN and logs the work items that need an agent
// (pending research, todo Agent tasks). It cannot do research or job work itself:
// a real agent session still has to claim, research and complete through the API.
// The only write it can ever make is claiming ONE pending research item
// (pending -> researching), and only when --claim is passed. --dry-run prints the
// counts and the action it would take and writes nothing, even with --claim.
// It never approves, sends, invoices, hands off, or records an agreement; no such
// route is reachable with the shared token anyway.
//
// Env is required and read from the environment only (no env-file fallback, so a
// cron line that forgot the token fails loudly instead of polling the wrong
// office): OFFICE_URL and OFFICE_STATUS_TOKEN. Missing either exits 2.
// 3.2: after polling it posts a heartbeat (queue depth) to /api/agent/heartbeat,
// except in --dry-run. Scheduling still needs Marco: a production token + cron.
// Exit codes: 0 = queues checked (empty or logged), 1 = office unreachable or
// answered an error, 2 = bad usage or missing env. Nothing is scheduled yet;
// docs/CURRENT-STATE.md has the hourly cron example Marco can install.

import { openSync, closeSync, unlinkSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const lockPath=join(tmpdir(),'virtual-office-agent-runner.lock');
try{const st=statSync(lockPath);if(Date.now()-st.mtimeMs<10*60000){console.log('agent-runner: duplicate run skipped (lock held)');process.exit(0);}unlinkSync(lockPath);}catch{}
let lockFd;try{lockFd=openSync(lockPath,'wx');}catch{console.log('agent-runner: duplicate run skipped (lock held)');process.exit(0);}
process.on('exit',()=>{try{closeSync(lockFd);unlinkSync(lockPath);}catch{}});
const USAGE = 'usage: OFFICE_URL=... OFFICE_STATUS_TOKEN=... node scripts/agent-runner.mjs [--dry-run] [--claim] [--sync]';

const args = process.argv.slice(2);
let dryRun = false;
let claim = false;
let sync = false;
for (const a of args) {
  if (a === '--dry-run') dryRun = true;
  else if (a === '--claim') claim = true;
  else if (a === '--sync') sync = true;
  else if (a === '--help' || a === '-h') { console.log(USAGE); process.exit(0); }
  else { console.error(`unknown flag: ${a}\n${USAGE}`); process.exit(2); }
}

const url = process.env.OFFICE_URL;
const token = process.env.OFFICE_STATUS_TOKEN;
if (!url || !token) {
  const missing = [!url && 'OFFICE_URL', !token && 'OFFICE_STATUS_TOKEN'].filter(Boolean).join(' and ');
  console.error(`agent-runner: ${missing} must be set in the environment (the shared STATUS_TOKEN goes in OFFICE_STATUS_TOKEN; it is never printed). Nothing was polled.`);
  console.error(USAGE);
  process.exit(2);
}
let base;
try {
  base = new URL(url);
  if (base.protocol !== 'https:' && base.protocol !== 'http:') throw new Error('not http(s)');
} catch {
  console.error('agent-runner: OFFICE_URL must be an http(s) URL, e.g. https://virtual-office.example.workers.dev');
  process.exit(2);
}

async function call(path, method = 'GET', body = null) {
  const res = await fetch(new URL(path, base), {
    method,
    headers: { authorization: `Bearer ${token}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  let parsed = null;
  try { parsed = await res.json(); } catch { /* non-JSON error page */ }
  if (!res.ok) {
    const detail = parsed && typeof parsed.error === 'string' ? `: ${parsed.error}` : '';
    throw new Error(`${method} ${path} answered ${res.status}${detail}`);
  }
  return parsed;
}

const list = (v) => (Array.isArray(v) ? v : []);

try {
  // Jan 1, 2027: --sync posts fresh records first (if-changed; a data drop
  // still holds for Marco), then heartbeat. Receipt line is JSON, no secrets.
  // Never sends messages, approves, or invoices.
  let syncReceipt = null;
  if (sync && !dryRun) {
    const { spawnSync } = await import('node:child_process');
    const r = spawnSync(process.execPath, ['scripts/sync-dashboard.mjs', '--if-changed', '--remote'], { encoding: 'utf8', env: process.env, timeout: 120000 });
    syncReceipt = { at: new Date().toISOString(), ok: r.status === 0, exit: r.status };
    console.log(`agent-runner: sync receipt ${JSON.stringify(syncReceipt)}`);
    if (r.stdout) console.log(r.stdout.trim());
    if (!syncReceipt.ok) { console.error((r.stderr || '').trim() || 'agent-runner: sync failed'); }
  } else if (sync && dryRun) console.log('agent-runner: dry run, sync skipped, no writes.');
  const [researchBody, jobsBody, alertsBody] = await Promise.all([
    call('/api/research/queue'),
    call('/api/agent/jobs'),
    call('/api/automation/alerts').catch(() => ({ alerts: [] })),
  ]);
  for (const a of list(alertsBody?.alerts)) console.log(`  alert ${a.severity}: ${a.title} — ${a.detail} [${(a.channels||[]).join(', ')}]`);
  const research = list(researchBody?.jobs);
  const pending = research.filter((j) => j && j.status === 'pending');
  const researching = research.filter((j) => j && j.status === 'researching');
  const jobFulls = list(jobsBody?.jobs);
  const todoAgentTasks = [];
  for (const full of jobFulls) {
    for (const task of list(full?.tasks)) {
      if (task && task.status === 'todo' && task.owner === 'Agent') {
        todoAgentTasks.push({ job: full.job, task });
      }
    }
  }

  // 3.2: heartbeat so the dashboard runner card shows last run + queue depth.
  // A write, so --dry-run skips it. Failure to heartbeat never hides queue work.
  if (!dryRun) {
    try {
      const beat = await call('/api/agent/heartbeat', 'POST', {
        queueDepth: pending.length + researching.length + todoAgentTasks.length,
        researchPending: pending.length,
        agentTasks: todoAgentTasks.length,
        note: sync ? (syncReceipt?.ok ? 'runner auto-sync ok' : 'runner auto-sync FAILED, records may go stale') : claim ? 'runner check with --claim' : 'runner check, log only',
      });
      console.log('agent-runner: heartbeat recorded for the dashboard runner card.');
      if (beat?.runner?.syncRequestedAt) {
        console.log('agent-runner: Marco pressed Sync now in the dashboard. Run the dashboard sync (scripts/sync-dashboard.mjs) from the agent box to post fresh numbers; this runner cannot read the source files itself.');
      }
    } catch (e) {
      console.log(`agent-runner: heartbeat not recorded (${e instanceof Error ? e.message : String(e)}). Queue results below still count.`);
    }
  }

  console.log(
    `agent-runner: research ${pending.length} pending, ${researching.length} researching; `
    + `agent tasks ${todoAgentTasks.length} todo across ${jobFulls.length} job(s)`
    + `${dryRun ? ' (dry run, no writes)' : ''}`,
  );

  if (!pending.length && !researching.length && !todoAgentTasks.length) {
    console.log('agent-runner: queues empty, nothing needs an agent. Exiting.');
    process.exit(0);
  }

  for (const j of pending) {
    console.log(`  research pending #${j.id}: ${j.name ?? j.itemKey ?? 'unnamed'} (${j.itemKey ?? 'no item key'}) needs an agent to claim and research it`);
  }
  for (const j of researching) {
    console.log(`  research researching #${j.id}: ${j.name ?? j.itemKey ?? 'unnamed'} is already claimed; an agent still has to complete or fail it`);
  }
  for (const { job, task } of todoAgentTasks) {
    console.log(`  agent task todo: job #${job?.id ?? '?'} (${job?.client ?? 'unknown client'}) task #${task.id}: ${task.title}`);
  }

  if (!claim) {
    console.log('agent-runner: log only, nothing claimed. Pass --claim to mark the oldest pending research item researching for an agent session to pick up.');
    process.exit(0);
  }
  if (!pending.length) {
    console.log('agent-runner: --claim given but no pending research to claim. Agent tasks are never claimed by this stub.');
    process.exit(0);
  }
  const next = pending[0];
  if (dryRun) {
    console.log(`agent-runner: dry run, would claim research #${next.id} (POST /api/research/${next.id}/claim). No write made.`);
    process.exit(0);
  }
  const claimed = await call(`/api/research/${next.id}/claim`, 'POST');
  console.log(
    `agent-runner: claimed research #${next.id} (${claimed?.job?.name ?? next.name ?? next.itemKey ?? 'unnamed'}), now researching. `
    + 'An agent session still has to do the research and complete or fail it through the API; this stub does not research.',
  );
  process.exit(0);
} catch (e) {
  console.error(`agent-runner: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
