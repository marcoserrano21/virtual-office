# Phase 2 automation

- Worker cron every 5m: heartbeat + automation tick, lease duplicate guard, deduped alerts.
- Alerts outbox: Dashboard visible; shared-token runner reads `/api/automation/alerts`, acks after chat/email delivery. Worker never sends chat/email itself.
- Runner schedule ($0): every 15m 8am-11pm ET, hourly overnight; sync `--if-changed --remote` after brief changes. Both scripts lock against duplicates.
- KV: create namespace, uncomment `SNAPSHOT_KV` in wrangler.toml with id, deploy. Until then Cache API fallback, health says kvConfigured false.
- Observability: logs/traces enabled in wrangler.toml on deploy.
- Per-bot tokens: health/UI counts only; generate 32+ char tokens per active bot, set BOT_TOKENS secret, then REQUIRE_BOT_TOKENS=1.
- Backup: KV checksum + 7d TTL; `/api/dashboard/backup/validate` dry-run only. Restore needs Marco approval.
- Kill switch: automation state killSwitch / AUTOMATION_KILL_SWITCH planned env gate; never automate send/spend/delete/merge/deploy/promise.

> Superseded Jan 1, 2027: runner cadence is now every 10 minutes, 24/7 per docs/RUNNER.md; ranked gaps in docs/FACTORY-RELIABILITY-AUDIT.md. Lines below are historical.
