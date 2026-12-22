# Auto-sync architecture (3.4.12 preview, not live)

Goal: updates, edits and approvals visible within 60 seconds, no manual refresh, no clobbered typing.

## Design chosen: revision polling (not WebSockets)
- Server: Durable Object SQLite is the single writer/source of truth. `GET /api/dashboard`
  now carries `revision` (FNV-1a content hash, volatile `now/serverTime/lastSeen` excluded)
  and `serverTime`. `GET /api/dashboard/revision` returns revision + queue + approval count.
- Client (Dashboard): poll revision every 30s while visible; immediate poll on focus,
  visibility return, `online`, and cross-tab `BroadcastChannel('virtual-office')`.
  Full fetch only when revision changes. Failure retries in 15s (inside the 60s stale budget).
- Client (Invoicing): 30s quiet poll, same edit/dialog deferral, cross-tab broadcast.
- Freshness indicator (both pages): `Live · checked Ns ago · auto-sync 30s`,
  `Update ready · finish editing…`, `Stale · checked Ns ago · retrying`,
  `Offline · last checked Ns ago`. Age ticks every 5s without rerendering the panel.
- Why not WebSockets/SSE: DO hibernation WebSockets are viable later, but polling at 30s
  meets the ≤60s requirement with zero new infra, works through sleep/offline, and keeps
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
- P0 stale sync/runner truth: SLA badges, queue count, one counts source — tested; auto-sync now ≤60s.
- P1 approval aging: SLA badges + bulk-approve preview (reviewed, non-sample, placeholder-free) — tested.
- P1 counts disagreement Work/Today/Messages/Calendar: `dashboardCounts` reconciliation + Clear filters — tested.
- P1 Messenger blocker: Today fallback card email/Instagram DM, no Messenger channel — tested.
- P2 sample denominators, draft preservation, holiday follow-ups, scenery truncation,
  skeleton retry, edit-preserve blanks, 44px targets — tested in `test-audit-fixes`.
- Honest ceilings: duplicate merge + bulk approve are preview/gating surfaces; execution
  stays per-record Marco confirm. Runner scheduling/token + external brief import remain
  Marco activations. External brief freshness is never faked by Sync today or auto-sync.
