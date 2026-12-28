# Applications Queue (`virtual-office`)

Private internal review queue for submissions coming from `marco-serrano.com/apply`.

## Contracts

### 1. Intake endpoint (signed machine-to-machine)
- **Route:** `POST /api/applications/intake`
- **Auth:** HMAC SHA-256 header `x-apply-signature: t=<unixSec>,v1=<hex>` signed over `<t>.<rawBody>` using Worker secret `APPLICATIONS_INTAKE_SECRET`. Timestamp tolerance: 300 seconds.
- **Unconfigured:** When `APPLICATIONS_INTAKE_SECRET` is unset, returns `503 { configured: false, error: "applications_intake_not_configured" }` and accepts nothing unsigned.
- **Limits:** 32 KB body cap; JSON only; mirrors portfolio validation (name <=80, email <=254 valid format, phone 10-15 digits non-fake, consent === true).
- **Storage:** Durable Object SQLite table `applications` (`id`, `received_at`, `name`, `email`, `email_norm`, `phone`, `phone_norm`, `business`, `answers_json`, `status`, `duplicate_of`, `notes`, `updated_at`).
- **Idempotency:** Replaying the same `id` returns `200 { duplicate: true }` without creating a second row.
- **90-day duplicate detection:** A different `id` sharing normalized `email` OR `phone` within the trailing 90 days sets `duplicate_of` to the oldest matching application id.
- **Statuses:** `new`, `reviewing`, `fit`, `maybe`, `no-fit`, `partner`.

### 2. Dashboard API (Marco session + step-up required)
- `GET /api/applications`: returns `{ ok: true, applications, counts, intakeConfigured }`.
- `PATCH /api/applications/:id` (same-origin): updates `{ status, notes }`.
- Auth: protected by existing site session (`vo_session`) AND 8-hour dashboard step-up cookie (`vo_dash`).

### 3. Dashboard UI
- Lives inside **Dashboard -> Messages -> Applications** (also reachable via `#applications` and command palette `"Go to Applications"`).
- Production starts honestly empty (`No applications yet`). Sample fixtures in `src/applications.ts` (`sampleApplications`) are used strictly for unit tests and local screenshot verification, never seeded in production.
- Clicking a row opens the `#app-detail` modal displaying contact metadata, duplicate warning banner (if `duplicate_of` is set), review status selector + internal notes editor, and all 12 discovery answers grouped into **Your business**, **Where it stalls**, and **What better looks like**.

## Marco-Only Secret Setup

Generate a random 32+ byte secret in a private terminal (never in git or chat):

```bash
openssl rand -base64 36
```

Store it on the Worker:

```bash
npx wrangler secret put APPLICATIONS_INTAKE_SECRET
```

Set the exact same value in Netlify as `VO_APPLICATIONS_TOKEN`, alongside `VO_APPLICATIONS_URL=https://<vo-host>/api/applications/intake`.

## Internal Review Workflow

1. **Arrival:** Application arrives in email (`hello@serranosignal.com`) and, when configured, in Virtual Office -> Messages -> Applications with status `new`.
2. **First pass (Iggy):** Iggy reviews the 12 answers, checks for duplicates and missing info, sets status to `reviewing` (or proposes `fit` / `maybe` / `no-fit` / `partner`), records concise internal notes, and flags Marco for review.
3. **Decision (Marco):** Marco reviews the application and internal notes, confirms the final fit decision, and approves exact reply copy from `APPLY-REPLY-TEMPLATES.md` before anything is sent.
4. **Reply SLA (placeholder):** Draft target is 1 business day (Tuesdays to Saturdays async), pending Marco confirmation. Nothing sends automatically.
