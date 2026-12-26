# Final audit gate (Phase 4, 3.7.3) — preview only, Marco merges/deploys

## Automation schedules ($0)
| Job | Schedule | Owner | Guard |
|---|---|---|---|
| Worker heartbeat + automation tick | every 5m (cron) | Iggy | lease, duplicate count, kill switch |
| Runner (queue/alerts ack) | every 15m 8am–11pm ET, hourly overnight | Iggy | file lock, open-alert print |
| Brief sync | `--if-changed --remote` after brief changes + runner tick | Iggy | lock, freshness never faked |
| Backup snapshot | on dashboard write to KV (checksum, 7d TTL), Cache fallback | system | validate dry-run endpoint |
| Scorecard | Sundays ~8:30pm ET | Iggy | real numbers only |
Never automate: send, spend, delete, merge, deploy, promise, founding claim (signed/paid only).

## Alerts setup
Deduped daily outbox (stale sync/briefs, runner silent, backup, quota).
Dashboard shows them; runner reads `/api/automation/alerts`, delivers chat + email, acks.
Worker never sends chat/email itself. Kill switch: automation state / env gate.

## Activation checklist (after Marco merge + deploy approval)
1. Create KV namespace, uncomment SNAPSHOT_KV id in wrangler.toml, redeploy, health kvConfigured=true.
2. Generate per-bot tokens (32+ chars), set BOT_TOKENS secret, then REQUIRE_BOT_TOKENS=1.
3. Install runner/sync schedules on agent box with production token; verify first check-in + alert ack.
4. Confirm observability logs/traces on; run backup validate; restore only with Marco approval.
5. Signed-in live gate: founding counter, freshness, calendar flip/cluster, portal, dark+light, mobile+desktop, console 0.

## Gate evidence required per release
Rendered mobile+desktop screenshots looked at, duplicate controls 0, highlighted borders 0,
chevron breathing, Next 3 days, cluster contained in cell, flip anchored to page,
contrast AA dark+light, unit+typecheck+contrast pass, recording <90s at 2x.
