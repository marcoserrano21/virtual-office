# CRM production storage wiring plan (Phase 7, 3.8.7 — preview, Marco gate)

Goal: CRM aggregates become the record inside Dashboard Work. No new site,
no new database: tables live in the existing OfficeState Durable Object
SQLite, beside prospect rows. $0, same quota guards (O(1) revision poll,
leader tab, backoff, stale snapshot).

## Tables (one per aggregate, `CRM_STORAGE_TABLES` in src/crm.ts)
crm_companies, crm_contacts, crm_identities (channel+normalized unique),
crm_deals, crm_activities, crm_tasks, crm_portal_access (hash only),
crm_events (reply/Stripe idempotency keys).

## Sequence (`CRM_WIRING_STEPS`, each reversible until cutover)
1. Schema: additive crm_* tables only. Nothing deleted.
2. Backfill: migrateProspects over live prospect rows; gate = invariants
   pass, duplicate keys listed for Marco merge approval, row counts match
   storageRowCounts.
3. Dual-write: prospect create/edit also writes CRM aggregates in the same
   Durable Object transaction; failures log, never block the prospect save.
4. Dual-read: Dashboard Work CRM surface behind a flag; daily count diff
   (companies/deals/tasks) in automation health; mismatch alerts, no send.
5. Cutover: flag flip after a clean week + Marco merge/deploy approval.
   Founding/money/follow-up derivations read CRM; prospects become a view.
6. Rollback: flag off. Legacy rows stay until Marco approves deletion.

## Activation still owed (not code)
Runner schedule + production token, first brief sync, KV namespace,
per-bot tokens 12/12, Stripe webhook signing secret, server-issued portal
tokens. Final gate card derives readiness from records + activation;
it never claims ready while any check fails.

## Success criteria
One record per business, every touch logged same pass, no follow-up
missed, founding/money derived, zero duplicate sends, Marco only approves
merges, deletions, deployments, build reviews.
