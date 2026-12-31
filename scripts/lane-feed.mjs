#!/usr/bin/env node
// Live Ops lane-feed writer. A lane reports its real current work so the
// Virtual Office wall shows truth, not sample data.
//
//   OFFICE_URL=https://serranosignal.com STATUS_TOKEN=... \
//   node scripts/lane-feed.mjs --lane lane1 --status working \
//     --task "Auditing five prospects" --next-gate "Defendable five" \
//     --skills serrano-prospect-research --rules "Competitor audit" \
//     --checklist "Lane 1 slice" \
//     --receipt-label "Audit pack" --receipt-url https://example.com/pack \
//     --preview-label "Demo preview" --preview-url https://example.com/demo
//
// --dry-run prints the payload and sends nothing (token never printed).
// The server stamps updatedAt; stale working demotes to Stale on the wall,
// so report again when the task changes and at least every 2 hours while
// working. Never report work that is not real.
const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--dry-run') { args.dryRun = true; continue; }
  if (a.startsWith('--')) { args[a.slice(2)] = process.argv[++i]; }
}
const list = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined);
const payload = {
  id: args.lane,
  status: args.status,
  task: args.task,
  nextGate: args['next-gate'],
  checklist: args.checklist,
  skills: list(args.skills),
  rules: list(args.rules),
};
if (args['receipt-label']) payload.receipt = { label: args['receipt-label'], ...(args['receipt-url'] ? { href: args['receipt-url'] } : {}), ...(args['receipt-at'] ? { at: args['receipt-at'] } : {}) };
if (args['preview-label']) payload.preview = { label: args['preview-label'], ...(args['preview-url'] ? { href: args['preview-url'] } : {}) };
for (const k of Object.keys(payload)) if (payload[k] === undefined) delete payload[k];

if (args.dryRun) { console.log(JSON.stringify(payload, null, 2)); process.exit(0); }
const base = (process.env.OFFICE_URL || 'https://serranosignal.com').replace(/\/$/, '');
const token = process.env.STATUS_TOKEN;
if (!token) { console.error('STATUS_TOKEN env is required (never pass it as an argument)'); process.exit(2); }
const res = await fetch(`${base}/api/lane-feed`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify(payload),
});
const data = await res.json().catch(() => ({}));
if (!res.ok) { console.error(`lane-feed failed ${res.status}: ${data.error ?? 'unknown'}`); process.exit(1); }
console.log(`lane-feed ok: ${data.entry.id} ${data.entry.status} updatedAt ${new Date(data.entry.updatedAt).toISOString()}`);
