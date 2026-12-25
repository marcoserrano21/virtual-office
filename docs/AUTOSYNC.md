# Auto-sync architecture (3.4.12, quota-hardened 3.4.16 preview)

Goal: updates, edits and approvals visible within about five minutes, no manual refresh, no clobbered typing. Sync today stays manual-only; nothing auto-syncs records.

## Design chosen: revision polling (not WebSockets)
- Server: Durable Object SQLite is the single writer/source of truth. `GET /api/dashboard`
  now carries `revision` (FNV-1a content hash, volatile `now/serverTime/lastSeen` excluded)
  and `serverTime`. `GET /api/dashboard/revision` returns revision + queue + approval count.
- Client (Dashboard): one visible leader tab polls the O(1) revision counter every
  5 minutes; follower tabs make no network calls and apply the leader's broadcast payload.
  Full fetch only when revision changes. Sync today is manual-only (button/command).
- Client (Invoicing): leader tab 5-minute quiet poll, same edit/dialog deferral, broadcast payload to followers.
- Client (Office): leader tab `/api/state` every 5 minutes while visible (was every tab at 15s before 3.4.16); followers apply the leader broadcast snapshot.
- Freshness indicator (both pages): `Live · checked Ns ago · auto-sync 5m`,
  `Update ready · finish editing…`, `Stale · checked Ns ago · retrying`,
  `Offline · last checked Ns ago`. Age ticks every 5s without rerendering the panel.
- Why not WebSockets/SSE: DO hibernation WebSockets are viable later, but polling at 5 minutes
  meets Marco's Dec 24 requirement with zero new infra, works through sleep/offline, and keeps
  the $0 free-tier budget. Revisit only if sub-5s presence is ever required.

## Queue conflict resolution audit
| Case | Resolution |
|---|---|
| Two tabs, one edits | BroadcastChannel triggers immediate revision poll in other tab; apply if not editing |
| Server changes while Marco types / dialog open | Deferred (`update-ready`), applied automatically when editing ends; typing never clobbered |
| Stale tab saves over newer record | Server guards win: duplicate-name, typed-confirm delete, placeholder lint, status transitions; error shown, local draft text preserved for copy, no silent overwrite |
| Double approve (two tabs/devices) | Idempotent status transition; second approve is no-op success, never duplicate send/invoice |
| Edit a tombstoned (deleted) record | Clear error, no resurrection; tombstone/audit retained |
| Offline edit | Indicator shows Offline; save fails plainly with retry, nothing queued silently as "sent" |
| Approval vs follow-up scheduling | Follow-up only after Approved/Sent (audit fix), holiday-aware |
| Sample/test records | Excluded from counts/rates/CSV by default; revision still tracks them so labels stay honest |

Nothing in auto-sync sends, publishes, approves or invoices. Sync only refreshes views.

## Runner scheduled design (activation still Marco's)
Current: `scripts/agent-runner.mjs` polls research + agent job queues, heartbeats queue
depth, never approves/sends/invoices. Not scheduled; needs production `OFFICE_STATUS_TOKEN`.
Proposed schedule once Marco activates (token on the agent box only, never in repo/chat):
- Every 15 min, 8:00 AM–11:00 PM ET: `node scripts/agent-runner.mjs` (log-only heartbeat).
- Hourly overnight: same with `--claim` only when queue depth > 0 (claims oldest research).
- Dashboard sync from briefs: `node scripts/sync-dashboard.mjs --if-changed --remote`
  after brief changes; shrink guard + sync ask remain the conflict gate.
- SLA already in UI: runner warn 12h / breach 24h, queue-blocked badge when depth > 0.
- Failure mode: missed runs show as aging/breach badges, never fake freshness.

## Audit P0/P1/P2 verification (3.4.12)
- P0 duplicate prospects (Twinkle/Sam class): canonical ID + duplicate warning + merge preview — unit tested (`test-audit-fixes`).
- P0 stale sync/runner truth: SLA badges, queue count, one counts source — tested; auto-sync now every 5 minutes.
- P1 approval aging: SLA badges + bulk-approve preview (reviewed, non-sample, placeholder-free) — tested.
- P1 counts disagreement Work/Today/Messages/Calendar: `dashboardCounts` reconciliation + Clear filters — tested.
- P1 Messenger blocker: Today fallback card email/Instagram DM, no Messenger channel — tested.
- P2 sample denominators, draft preservation, holiday follow-ups, scenery truncation,
  skeleton retry, edit-preserve blanks, 44px targets — tested in `test-audit-fixes`.
- Honest ceilings: duplicate merge + bulk approve are preview/gating surfaces; execution
  stays per-record Marco confirm. Runner scheduling/token + external brief import remain
  Marco activations. External brief freshness is never faked by Sync today or auto-sync.


## Quota hardening (3.4.16 preview, Dec 21, 2026 outage)

Free-tier Durable Objects SQLite: 5M rows read/day, 100k rows written/day, reset
00:00 UTC. Dec 21 the new day's read quota burned in about an hour: 3.4.12 revision
polls rebuilt the full dashboard, office polled full state every 15s, invoicing
fetched full data every 30s, and failures retried every 15s across tabs.

- Leader election: per-surface localStorage lease (75s TTL, 15s heartbeat/check).
  Hidden tabs release; followers take over on expiry. Manual Refresh always works.
- Backoff: consecutive failures delay polls 5m, 10m, then 15m cap, plus up
  to 20% jitter. Success resets. Focus/online/broadcast respect the backoff clock.
- Circuit breaker: a quota error (`503 quota_exceeded` + `retryAt` from the worker)
  pauses all polling until midnight UTC. The circuit is shared across tabs
  (localStorage), enforced in the worker isolate (API answered without touching
  the DO; `/api/health` exempt), the cron heartbeat skips, and the DO constructor
  skips migration DDL while quota is exhausted. Manual Refresh tries once.
- Stale fallback: last-good Dashboard/Invoicing payloads are cached in
  sessionStorage (tab session only) and render labeled stale/paused instead of an
  error screen. Writes and Sync today fail plainly unsaved during quota; nothing
  retries silently.
- Steady-state math with the O(1) revision counter: one leader tab at 5 minutes is
  288 polls/day at a few rows each, roughly 0.03% of the daily read quota,
  regardless of how many tabs are open.

Marco Dec 24, 2026: normal auto-sync is 5 minutes on Dashboard, Invoicing and Office (one visible leader tab per surface, followers make no network calls, focus/online/broadcast cannot bypass the clock). The Dashboard Synced/Live line shows for the first 5 seconds after first normal load, then disappears; error, offline, quota and update-ready states bring it back.
