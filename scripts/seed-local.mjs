#!/usr/bin/env node
// Local test fixture: pushes a few test statuses to the LOCAL dev office (wrangler dev) so the
// feed, filters, waiting marker and daily summary have something to show in screenshots.
// Refuses any URL that is not localhost. Reads the throwaway STATUS_TOKEN from .dev.vars and
// never prints it. Lines say "Local test" so nobody mistakes them for real bot work.
import { readFileSync } from 'node:fs';
import { byKey, isActiveBot } from '../src/team.ts';

const BASE = process.env.BASE || 'http://127.0.0.1:8797';
const host = new URL(BASE).hostname;
if (!['127.0.0.1', 'localhost'].includes(host)) { console.error('seed-local only talks to localhost'); process.exit(1); }
const token = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^STATUS_TOKEN\s*=\s*"?([^"\n]+)"?/m)?.[1];
if (!token) { console.error('no STATUS_TOKEN in .dev.vars'); process.exit(1); }

const PUSHES = [
  ['lelouch', 'working', 'Local test: drafting the 90-day focus'],
  ['frieren', 'working', 'Local test: polishing the card'],
  ['levi', 'error', 'Local test: audit could not load'],
  ['kurapika', 'waiting', 'Local test: spec ready for review'],
  ['lelouch', 'done', 'Local test: focus doc ready'],
  ['killua', 'working', 'Local test: checking the feed'],
  // round 3: the new bots must take a status push by their real ids
  ['gojo', 'working', 'Local test: timing a page transition'],
  ['yor', 'working', 'Local test: drafting a client reply'],
];
for (const [key, state, line] of PUSHES) {
  const member = byKey(key);
  if (!member || !isActiveBot(member)) throw new Error(`Not an active seed key: ${key}`);
  const botId = member.botId;
  const res = await fetch(new URL('/api/status', BASE), {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ botId, state, line }),
  });
  console.log(res.status, state, line);
  if (!res.ok) process.exitCode = 1;
  await new Promise((r) => setTimeout(r, 1100));
}
