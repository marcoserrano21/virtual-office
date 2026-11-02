#!/usr/bin/env node
// Push a bot status to the office.
//   node scripts/status.mjs <botId> <working|waiting|blocked|error|done|idle> "<short line>" [meeting:<botId>,<botId>|handoff:<botId>|blockedOn:<botId>]
// Reads OFFICE_URL and OFFICE_STATUS_TOKEN from env, falling back to ~/.config/virtual-office/env.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const STATES = ['working', 'waiting', 'blocked', 'error', 'done', 'idle'];

function loadEnvFile() {
  const f = process.env.OFFICE_ENV_FILE || join(homedir(), '.config/virtual-office/env');
  try {
    for (const raw of readFileSync(f, 'utf8').split('\n')) {
      const m = raw.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  } catch { /* no file, fine */ }
}

export async function pushStatus(botId, state, line = '', withField = '') {
  if (!process.env.OFFICE_URL || !process.env.OFFICE_STATUS_TOKEN) loadEnvFile();
  const url = process.env.OFFICE_URL, token = process.env.OFFICE_STATUS_TOKEN;
  if (!url || !token) throw new Error('OFFICE_URL and OFFICE_STATUS_TOKEN must be set');
  if (!STATES.includes(state)) throw new Error(`bad state: ${state}`);
  if (/^blockedon:/i.test(withField || '') && state !== 'blocked') throw new Error('blockedOn only goes with state blocked');
  if (state === 'blocked' && !/^blockedon:/i.test(withField || '')) throw new Error('state blocked needs blockedOn:<botId> naming who you are stuck on');
  const res = await fetch(new URL('/api/status', url), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(withField ? { botId, state, line, with: withField } : { botId, state, line }),
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`status ${res.status}: ${text}`);
  return JSON.parse(text);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [botId, state, line, withField] = process.argv.slice(2);
  if (!botId || !state) {
    console.error('usage: status.mjs <botId> <working|waiting|error|done|idle> "<short line>" [meeting:<botId>,<botId>|handoff:<botId>]');
    process.exit(2);
  }
  pushStatus(botId, state, line, withField).then((r) => console.log(JSON.stringify(r)), (e) => { console.error(e.message); process.exit(1); });
}
