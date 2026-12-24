// Guard: dashboard boot can never hang on Loading forever.
// Fetch timeouts + external boot watchdog must stay wired.
import { readFileSync } from 'node:fs';
const main = readFileSync('src/dashboard/main.ts', 'utf8');
const html = readFileSync('dashboard.html', 'utf8');
const watchdog = readFileSync('public/boot-watchdog.js', 'utf8');
let fail = 0;
const check = (name, ok) => { console.log(`${ok ? 'ok' : 'FAIL'} ${name}`); if (!ok) fail++; };
check('fetchTimeout helper with AbortController', main.includes('AbortController') && main.includes('fetchTimeout'));
check('dashboard load uses timeout', main.includes("fetchTimeout('/api/dashboard', 15_000)"));
check('revision poll uses timeout', main.includes("fetchTimeout('/api/dashboard/revision', 10_000)"));
check('no bare dashboard fetch', !main.includes("fetch('/api/dashboard'"));
check('booted flag set', main.includes('__voBooted'));
check('watchdog script in shell', html.includes('/boot-watchdog.js'));
check('watchdog offers reload + clears leader lease', watchdog.includes('boot-reload') && watchdog.includes('vo-poll-leader:'));
process.exit(fail ? 1 : 0);
