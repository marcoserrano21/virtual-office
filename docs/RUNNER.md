# Runner: durable auto-sync (Jan 1, 2027)

Marco approved: schedule the runner so records never go stale past 15
minutes, with honest stale labeling when they do. No sends, ever.

- **Cadence:** every 10 minutes, 24/7 (`scripts/activation/` systemd timer
  with `Persistent=true` catch-up, or `runner.cron.example`).
- **Each run:** `agent-runner.mjs --sync` posts fresh records
  (`sync-dashboard.mjs --if-changed`; a data drop still holds for Marco),
  polls queues, posts heartbeat, prints a JSON sync receipt (no secrets).
- **Stale rule:** records or heartbeat older than 15 minutes read
  "Records stale, Xm old, auto-sync overdue" on the Dashboard and raise a
  dashboard alert (`src/runner-health.ts`, `src/automation.ts`). Never
  hidden in a tooltip, never rounded down to look fresh.
- **Worker cron** (`*/5`) stays the alive-heartbeat + automation tick.
- **Install:** approved host, `/etc/virtual-office/runner.env` mode 600 via
  secure flow, install service+timer, verify `activation.runner` in
  `/api/health` and Dashboard records age under 15m across two runs.
- **Never:** sends messages, approves, invoices, or claims without `--claim`.
