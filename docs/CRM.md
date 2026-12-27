# CRM — Phase 1 identity (3.8.0, preview)
Bounded contexts: Identity (Company, Contact, ChannelIdentity), Pipeline (Deal).
Later phases: Engagement, Money, Delivery, Insight, Automation.
Aggregates in `src/crm.ts`; Prospect rows migrate via `migrateProspects` — unknown stays null, consent starts `unknown`, route words never become people. Duplicate keys surface by normalized name/email/Instagram/X/website for merge execution (Phase 2 gate: Marco deletion approval). Invariants: one primary contact per company, identity belongs to its contact, deal company exists, do-not-contact blocks outreach (`canOutreach`).
Success: one record per business, zero duplicate sends, no follow-up missed.

## Phase 2 engagement (3.8.1, preview)
Activity timeline (every touch, newest first), Tasks derived from deal next steps + manual, complete/overdue, consent recorded per identity with audit activity and `outreachAllowed` gate, dedupe merge execution (`mergeCompanies`, throws without Marco approval flag, survivor keeps contacts/deals/activities/tasks, audit logged), JSON export/import with invariant check, CSV export/import one row per company. Sample timeline in demo tour, fictional labeled.

## Phase 3 automation + record modal (3.8.3, preview)
Reply detection matches normalized channel identity (company-name fallback), idempotent by signal id, logs reply activity, moves deal to replied, creates Iggy reply task + alert, never sends. Runner/sync activation plan and readiness checks are explicit; production activation still needs schedule/token/KV access. CRM cards are clickable buttons opening an accessible record modal: company, contact, identities + consent, deal/next step, timeline, tasks; Esc/backdrop/close, focus returns to card, dark/light, mobile sheet.

## Phase 4 (3.8.4) — Money + portal auth
Stripe webhook events apply idempotently by event id (`applyStripeEvent`):
paid moves the deal to won, founding claims only on a recorded founding
payment, testimonial task lands day 30, payment-failed creates a follow-up
task. Portal access is one expiring, revocable link per company; only the
token hash is stored. Calendar: Next 3 days below the calendar, horizontal
wrap; no date numbers on icons (duplicate of the cell date).

## Phase 5 (3.8.5) — Insight: segments + reporting, timeline pagination
Segments (`segments`) derive from records: stage, founding, due soon,
overdue, consent, channel; a company can sit in several, counts are
company counts. Reporting (`crmReport`) derives funnel (contacted →
replied → proposal → won, rates null when no denominator), money from
recorded payments, tasks open/overdue/done, by area/source/channel.
Modal rule (Marco): pop-up modals never scroll inside — timeline
paginates 6 per page with a subtle right-side pager, tasks 3 per page,
dialog `overflow:hidden`, content fits desktop and mobile.

## Phase 6 (3.8.6) — founding hide, filter bar, backup
Founding sections disappear at 3/3 on every surface (`foundingVisible`).
One honesty banner; section subtitles removed. Filters: segmented stage
bar + More filters multi-select, zero bubble pills. Checksummed backup,
Marco-gated restore, redacted export, O(1) index, retention plan.

## Phase 7 (3.8.7) — award polish + final gate + wiring plan
Record search (name/area/contact/handle, every word matches) with live
result count and a clear-filters empty state; unused pill CSS deleted.
Final gate (`crmFinalGate`) derives pass/fail from records + activation —
invariants, duplicates, next steps, overdue, consent, activation — and
renders in the sample tour. Production storage wiring plan:
docs/CRM-PRODUCTION-WIRING.md (tables, backfill, dual-write/read,
flag cutover, rollback). Device matrix budgets in src/crm.ts
(`CRM_DEVICE_MATRIX`) and docs/PERF-DEVICE-MATRIX.md.

## Activation storage (3.9.1, preview)
`worker/crm-store.ts` persists the aggregates in additive `crm_*` tables in
the OfficeState Durable Object. Backfill (`POST /api/crm/backfill`) runs
`migrateProspects` over live prospect rows; dual-write hooks keep CRM
current; `CRM_STORAGE_MODE` off|dual|cutover is the rollback flag (unset =
dual). `GET /api/crm/state` and `GET /api/crm/health` (session + dash
step-up) report counts, invariants, duplicates, and the source-vs-stored
count diff. Stripe events land idempotently via `crm_events`; portal
access is hash-only in `crm_portal_access`. Exact blockers/access:
[ACTIVATION.md](ACTIVATION.md).
