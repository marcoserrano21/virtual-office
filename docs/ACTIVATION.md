# Activation (3.9.1, preview — Marco merge/deploy gate)

Code for the production wiring that used to be a plan. Everything here is
additive and flag-gated; the dashboard read path is unchanged. Nothing in
this doc contains a secret value, and no step below prints one.

## What is wired in code

- **CRM storage** (`worker/crm-store.ts`): `crm_companies`, `crm_contacts`,
  `crm_identities`, `crm_deals`, `crm_activities`, `crm_tasks`,
  `crm_portal_access`, `crm_events`, `crm_meta` in the OfficeState Durable
  Object SQLite, beside the existing prospect/card/manual data. Backfill
  runs `migrateProspects` over the live prospect rows (synced snapshot +
  manual prospects + card overlay). Dual-write hooks on dashboard sync,
  manual prospect add, and prospect card ops keep CRM current when the
  mode allows; a CRM write failure never breaks the dashboard write.
  `CRM_STORAGE_MODE` is the rollback flag: `off` (no dual-write, backfill
  skipped), `dual` (default when unset), `cutover` (CRM is the record for
  `/api/crm/state`; the dashboard keeps its existing read path until Marco
  approves the cutover step separately). An unrecognized value fails safe
  to `off`.
  - `GET /api/crm/state` (session + dash step-up): mode, full CRM state, health.
  - `POST /api/crm/backfill` (session + dash step-up, same-origin): explicit sync.
  - `GET /api/crm/health` (session + dash step-up): counts, invariants,
    duplicates, source-vs-stored count diff with missing/extra company ids,
    last backfill time, plus the activation object.
  - Backfill preserves CRM-only truth: activities, tasks, recorded consent,
    a won stage, and a founding claim are never overwritten by prospect rows.
  - No polling was added anywhere. Dual-write is skipped when the prospect
    signature is unchanged.
- **Signal Room storage**: `signal_messages`, `signal_receipts`,
  `signal_attachments` (metadata only). Members are marco/iggy/killua.
  Marco posts/reads as marco from his session only; Iggy/Killua post/read
  through the shared runner credential and cannot impersonate Marco.
  `GET|POST /api/signal/messages`, `POST /api/signal/read`,
  `POST /api/signal/messages/:id/pin`. Posting is idempotent by `clientId`
  (retry returns the first message; same id, different content = 409).
  Attachment metadata is guarded (name capped, 10 MB cap, kind derived);
  `storage_key` stays NULL and `storage_status` says `blocked-no-storage`
  until KV/R2 is bound, then `pending-upload`. No binary storage is claimed.
- **Stripe webhook**: `POST /api/stripe/webhook` verifies the raw body
  against `Stripe-Signature` (HMAC SHA-256 over `t.body`, 300s timestamp
  tolerance, constant-time compare, multiple `v1` candidates for key
  rotation) using `STRIPE_WEBHOOK_SECRET` from the environment only. With
  no secret configured it answers `503 {configured:false}` and accepts
  nothing unsigned. Verified events map through `applyStripeEvent`
  (`invoice.paid`, `checkout.session.completed`,
  `payment_intent.succeeded`, `invoice.payment_failed`, others recorded)
  and persist to CRM; event ids are idempotent in `crm_events`, so a
  Stripe retry is a no-op answered `duplicate:true`. Unmatched events are
  recorded and reported unmatched, never dropped silently. Bodies and
  signatures are never logged.
- **Client portal**: `POST /api/portal-access` (session + dash step-up)
  issues a 256-bit server-generated token (`crypto.getRandomValues`),
  returned once to that authenticated session; only its SHA-256 hash is
  stored in `crm_portal_access`. `GET /api/portal-access` lists metadata
  (no hashes). `POST /api/portal-access/:id/revoke` revokes.
  `GET /api/portal/:token` is public and returns exactly one company's
  summary (stage, next step, recorded payments, recent timeline, open
  tasks) or one generic 404 for unknown/expired/revoked. Tokens are
  never logged; responses are `no-store` with `Referrer-Policy: no-referrer`.
- **Readiness**: `GET /api/health` and `GET /api/crm/health` carry an
  `activation` object with booleans/counts only: `kvConfigured`,
  `signalAttachmentsKvConfigured`, `signalAttachmentsR2Configured`,
  `signalAttachmentStorage` (`blocked|kv|r2`), `botTokensConfigured`,
  `botTokensTotal`, `requireBotTokens`, `stripeWebhookConfigured`,
  `crmStorage {mode, counts}`, `signalStorage` counts,
  `runner.lastHeartbeatAt`.

## Exact blockers / access needed (Marco)

1. **Merge + production deploy approval** for this preview branch. Until
   then none of these routes exist in production.
2. **Cloudflare Workers scope** for the deploy (existing deploy path) and,
   only if Marco wants attachment binaries + snapshot backup:
   **Workers KV** and/or **R2** create/bind permission on the account.
   No namespace/bucket ids exist yet; none are invented in code or config.
   To bind after Marco approves creation:
   - Snapshot KV: create a namespace, uncomment the `SNAPSHOT_KV` block in
     `wrangler.toml` with the real id Cloudflare returns.
   - Signal attachments: create a KV namespace or R2 bucket, uncomment the
     `SIGNAL_ATTACHMENTS_KV` / `SIGNAL_ATTACHMENTS_R2` block with the real
     id/name. Metadata rows then read `pending-upload`; the binary upload
     route is a follow-up once storage exists.
3. **Stripe webhook secret**: create the webhook endpoint in Stripe
   pointing at `POST /api/stripe/webhook` on the production host, then set
   `STRIPE_WEBHOOK_SECRET` through the secure secret flow
   (`wrangler secret put STRIPE_WEBHOOK_SECRET`, value pasted only there).
   Until then the endpoint answers 503 `configured:false` by design.
4. **Bot tokens**: generate one token per active bot (at least 32 chars
   each, e.g. from a password manager or `openssl rand -base64 36` run by
   Marco/Iggy in a private terminal — output goes straight into the
   secret, never into chat/files/logs), then set the `BOT_TOKENS` secret
   as `<botId>=<token>` lines via `wrangler secret put BOT_TOKENS`.
   Verify with `/api/health` (`botTokensConfigured` count only). Only
   after every active bot has one, set `REQUIRE_BOT_TOKENS=1` to retire
   the shared credential for `/api/status`.
5. **Runner host + schedule**: pick the always-on host, put
   `OFFICE_URL` + `OFFICE_STATUS_TOKEN` (the shared STATUS_TOKEN) in
   `/etc/virtual-office/runner.env` (mode 600) through the secure flow,
   then install `scripts/activation/virtual-office-runner.{service,timer}`
   (or `runner.cron.example`). Verify via `activation.runner.lastHeartbeatAt`
   in `/api/health`. The runner never approves, sends, or invoices.
6. **CRM cutover decision**: after dual mode shows `countDiff: 0` and no
   invariant errors in `/api/crm/health` for a stretch Marco trusts, set
   `CRM_STORAGE_MODE=cutover` as a Worker var. Rollback is setting it back
   to `dual` or `off`; legacy prospect rows are untouched either way and
   are only ever deleted with Marco naming them.

## Tests

`scripts/test-activation.mjs` (wired into `test:unit`) runs the exact
store SQL against node:sqlite: additive/idempotent schema, backfill
counts/invariants/duplicates/diff, Stripe signature valid/tampered/
replay-window/rotation, webhook apply-once + replay + unmatched, portal
hash-only/one-company/expiry/revoke, Signal idempotent post/receipts/pin/
attachment guard, readiness shape with no secret-shaped values.
