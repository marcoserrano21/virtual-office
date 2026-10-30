#!/usr/bin/env node
// Local test fixture: pushes a few test statuses to the LOCAL dev office (wrangler dev) so the
// feed, filters, waiting marker and daily summary have something to show in screenshots.
// Refuses any URL that is not localhost. Reads the throwaway STATUS_TOKEN from .dev.vars and
// never prints it. Lines say "Local test" so nobody mistakes them for real bot work.
import { readFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const host = new URL(BASE).hostname;
if (!['127.0.0.1', 'localhost'].includes(host)) { console.error('seed-local only talks to localhost'); process.exit(1); }
const token = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').match(/^STATUS_TOKEN\s*=\s*"?([^"\n]+)"?/m)?.[1];
if (!token) { console.error('no STATUS_TOKEN in .dev.vars'); process.exit(1); }

const PUSHES = [
  ['5c1e6083-51ca-4658-a742-e59d384ea663', 'working', 'Local test: drafting the 90-day focus'],
  ['9a0beac9-176c-4652-b57b-5699eab0d92e', 'working', 'Local test: polishing the card'],
  ['c90ac185-c85a-40f3-983b-ae5fd36546d2', 'error', 'Local test: audit could not load'],
  ['e7d6687b-842f-4f23-98d1-dfd8018ac6c3', 'waiting', 'Local test: spec ready for review'],
  ['5c1e6083-51ca-4658-a742-e59d384ea663', 'done', 'Local test: focus doc ready'],
  ['7ddeb788-b1b2-4903-8730-18960736eaa5', 'working', 'Local test: checking the feed'],
  // round 3: the new bots must take a status push by their real ids
  ['b46a36d2-0fed-45a0-9fad-a1ee55478c8a', 'working', 'Local test: timing a page transition'],
  ['b4a94468-c129-4fe9-9058-188a8dc095ed', 'working', 'Local test: drafting a client reply'],
];
for (const [botId, state, line] of PUSHES) {
  const res = await fetch(new URL('/api/status', BASE), {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ botId, state, line }),
  });
  console.log(res.status, state, line);
  if (!res.ok) process.exitCode = 1;
  await new Promise((r) => setTimeout(r, 1100));
}
