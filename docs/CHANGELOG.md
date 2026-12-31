- **International/remote:** Marco home/travel timezone settings (auto-detect + picker, travel banner), prospect/job/proposal/invoice country, timezone, currency, language, phone code, address country and async handoff; dual Marco/client time, 9-5 overlap/next window or async guidance, proposal call-window conversion, Intl currency formatting (JPY zero decimals), invoice tax/VAT/GST and payment notes (notes only, no tax advice), currency-grouped invoicing/Insights (never mixed), CSV international fields, offline draft queue/retry, PWA manifest. Fictional Berlin EUR, Tokyo JPY and Sydney AUD simulation fixture. Iggy upkeep: check freshness, approvals, follow-ups, stale work and queue; nothing sends itself. Ceilings: runner scheduling/token, Stripe held, sync source, real client results, tax/payment compliance remains Marco/accountant.

Newest first. What is live right now is in [CURRENT-STATE.md](CURRENT-STATE.md). Dated deploy, perf and test records from earlier releases are at the end of this file. Older entries name docs that were merged into CURRENT-STATE.md in 1.8.0 (WORKFLOWS, TESTING, perf-budget, DESIGN and others); their last text is in git: `git show f9209e6:docs/<NAME>.md`. Paths under `screenshots/` name files that were removed from the working tree in 1.8.0; they are still in git history: `git show bba3394:screenshots/<file>`. New shots go to `/tmp/office-shots/<topic>/` and never into the repo.

## 3.11.0 Live Ops wall + lane feed

Dec 30, 2026. Marco approved merge plus lane-feed writer. Dashboard Today gains the Live Ops wall (Iggy + Lanes 1-7: task, status, last update, receipt, preview, next gate, skills/rules/checklist), sample tour labeled Sample. Authenticated `POST /api/lane-feed` (shared STATUS_TOKEN, 30/min per lane, 16 KB cap) writes one `lane_ops` row per lane; server stamps updatedAt so freshness cannot be faked, working older than 2h demotes to Stale, unreported lanes read "No lane feed yet". Writer CLI `scripts/lane-feed.mjs`, contract in `docs/LIVE-OPS.md`. Schema 3.11.0 (lane_ops table, additive).

## 3.10.2 Office load failure truth + Applications queue

Dec 28, 2026. Marco approved fix + redeploy after live verification: office home showed "The office could not load. Try again." while Dashboard and health were fine; PR #74 (Applications queue, schema 3.10.2) never touched office code. Probable causes handled distinctly in `src/boot-error.ts`: stale cached HTML pointing at a hashed chunk removed by a deploy now gets one cache-busting reload per tab session before any error shows; WebGL unavailable is probed and named honestly with an Open Dashboard link on the error screen. Boot failures report kind + error name only (never message or user data) to `POST /api/client-error`, whitelist-validated, structured-logged, kept 7 days in KV, surfaced as `lastClientBootError` in `/api/health`. App version aligned to 3.10.2 with the applications schema. Guard `scripts/test-office-load.mjs` in `test:unit`.

## 3.10.1 Health version truth

Dec 27, 2026. Marco approved fix + redeploy after live check: `/api/health` reported `version: "3.9.1"` while About showed 3.10.0. Root cause: health hard-coded the DB schema stamp as the app version. `schemaVersion: "3.9.1"` was and stays true (last schema change was the 3.9.1 activation; 3.10.x changed no schema, no fake bump). New single source `src/version.ts`: `APP_VERSION` (must equal package.json, guarded by `scripts/test-version.mjs` in `test:unit`) reported by health as `version` + `appVersion`; `SCHEMA_VERSION` drives the migration gate/stamp and only moves on real schema changes.

## 3.10.0 Mobile foundation rebuild (Phase 1 + Phase 2)

Dec 27, 2026. Preview only on `preview/mobile-foundation` (from `ad1e106` v3.9.9). Rechecked every stale-lane audit leak in `docs/MOBILE-FOUNDATION.md`. Phase 1 trust blockers: production Signal Room wired into Dashboard → Messages (`src/dashboard/signal-view.ts` + Worker `GET /api/signal/attachments/:id`, single pin copy, real timestamps, unread clears, honest attachment states, receipts, search, empty/cap states) plus sample Signal Room fixes; mobile-paginated money modals (`src/ui/modal-stepper.ts`, no internal scrollbar on mobile, desktop one-view preserved) with pinned errors, proposal client validation, double-submit guard, and flat pill-to-circle spinner-to-check success morph (`src/ui/submit-morph.ts`); demo private-route exits rewritten to `/demo-ops` / `/demo/`; exact bottom-bar padding math + 320px badge fit; search palette single-column mobile rows; focus restoration; 16px form fields; demo-ops dark contrast AA + forced colors. Phase 2 layout system: compact single-row mobile header (<=72px + safe area) with one mobile nav system; collapsible Filters sheet on Messages/Activity/Work with count badge and 48px search alignment; Office HUD safe zones, first-frame skeleton gate (`src/ui/skeleton.ts`, controls inert until ready), tag lane clamping, dark joystick contrast; 44px/48px target floor; duplicate control sweep; modular 12–32 type scale; rectangular shape system (no pill clutter); neutral inset focus; tap highlight reset; login safe-area. Guarded by `scripts/test-mobile-foundation.mjs` in `test:unit` and `demo-ops` AA pairs in `scripts/contrast.mjs`.

## 3.9.9 Queue empty-state breathing space

Dec 27, 2026. Marco: Iggy's queue empty text ("Nothing due right now.", "No consultations...", "No drafts...") touched the fold edges. Root cause: class `note pad` but `.pad` was never defined. Empty line now insets to the fold title; undefined class removed. All Dashboard/Invoicing empty states audited (.empty, .empty-line, .kempty, .pal-empty, .crm-empty, notes in padded sections already inset); guard `scripts/test-empty-states.mjs`.

## 3.9.8 Export CSV label chevron clearance

Dec 27, 2026. Marco: Invoicing Settings "Export CSV (safe)" label clipped under the chevron. Root cause: the 3.9.7 `.menu-pop .menu-act{padding-inline}` breathing rule overrode the fold summary's 68px chevron clearance. Clearance re-asserted after it for every menu fold label in Invoicing and Dashboard (Export CSV, Deleted items, runner/goal/void/deleted folds audited), label wraps instead of clipping, Settings menu min-width fits the label; guard `scripts/test-export-label.mjs`.

## 3.9.7 Breathing space everywhere

Dec 27, 2026. Marco: prospect modal note text touched box edges and boxes touched the main box; Dashboard and Invoicing eye-test every dropdown/button. Root cause `.prospect-notes{padding:var(--s-3) 0}` zeroed the horizontal inset. Text inset >=12px and child-box inset >=12px now enforced across modal sections, fold bodies, rows, card lists/tables, menus, palette, invoicing archive/line-items/tables; guard `scripts/test-breathing-space.mjs`.

## 3.9.6 Scorecards dropdown breathing space

Dec 27, 2026. Marco: opening every Scorecards dropdown still showed sections/boxes touching, including tables and the record-health archive, and the archive box was not centered. Nested folds, cards, sub-sections, table wraps, rows and archive sections now keep measured gaps/insets on all sides; the archive is centered full width with no empty outer strip when closed.

## 3.9.5 Modal section gaps and less text

Dec 27, 2026. Marco: prospect modal Message thread and Proposals boxes touched; drawer section containers now own a measured gap so concatenated sections cannot collapse together. Redundant subtitle/subtext removed or shortened across pop-up modals; safety, money, sample and privacy notes kept.

## 3.9.4 Message copy stability and box borders

Dec 27, 2026. Marco: prospect modal Message copy button shifted when tapped; summary box is now one fixed 52px height/padding/background open and closed, body grows downward only, scroll anchoring off. Light neutral 1px borders (`--box-line`, never accent/highlighted) on boxes, pop-up modals, sections inside sections, divs inside divs and tables across Dashboard, Invoicing and the sample tour, so starts and ends read clearly in dark and light.

## 3.9.3 Messages filters and Scorecards inset

Dec 27, 2026. Marco: Messages search aligned with filter boxes on Sent & list and Activity (one fixed 48px row), side Reply word replaced by counted notification dot (red overdue, yellow due soon, green reply), filter dropdown chevrons rotate 180ms like fold dropdowns. Scorecards sections (Pipeline funnel, Money, Record health, legacy) inset on all sides, nothing touching edges or lines.

## 3.9.1 activation code (preview candidate, not live)

Dec 27, 2026. Production wiring as code, preview branch `preview/activation-3-9-1`: additive `crm_*` + `signal_*` tables in the OfficeState Durable Object, backfill from live prospect rows with invariants/duplicates/count-diff health, fail-safe dual-write hooks, `CRM_STORAGE_MODE` off|dual|cutover rollback flag, Signal messages/receipts/pin with idempotent client ids and metadata-only attachments (blocked until KV/R2), Stripe webhook raw-body HMAC verification with timestamp tolerance and `crm_events` idempotency (503 `configured:false` until the secret is set), server-issued portal tokens stored as SHA-256 hashes only, activation readiness booleans/counts in health, runner systemd/cron templates. No UI change, no polling added, no deletions, dashboard read path unchanged. Blockers and exact access needed: docs/ACTIVATION.md. Marco merge/deploy approval required.

## 3.6.1 chibi faces (preview candidate, not live)

Dec 25, 2026. Marco: the chibi faces looked ugly and inaccurate. The dark oval face plate and white dot eyes are gone. Every character (Marco, Iggy, Grok bots, scenery bots) now has a detailed drawn anime face on a curved patch hugging the head sphere: large tall eyes low on the face, gradient iris (dark top, light bottom) with striations, pupil, two highlights, thick upper lash line with wing, lower lash, eyelid crease, brows, tiny nose, small mouth, blush. Per-character eye color and expression inspired by each real character, original drawings, no copied artwork. Faces render from one procedural texture atlas in one instanced mesh (one extra draw call, team total six plus shadows), alpha-tested Lambert so lighting matches skin, filter fade included. Hair is tapered clumps instead of boxes: pointed fringe, cheek locks, bob, long fall, twin tails, spikes with two-tone tips, blindfold wrap, glasses rings aligned to the drawn eyes. Ears level with the eyes. Profile-card portrait redrawn as matching SVG chibi from the same face spec; voxel CSS portrait removed. Preview only; Marco merge/deploy approval required.

## 3.4.19 (preview candidate, not live)

Dec 24, 2026. Inside each Messages thread: search, status and channel filters, oldest/newest sort, clear, and 5-per-page pagination so long client histories do not become one scroll; open-thread state survives filtering and paging. Today replaces the separate follow-up card with one Iggy-owned queue grouped Due now, Consultations and calls, Messages to go out, and Coming up, derived from follow-up dues, prospect next steps, scheduled activity, draft/approved/follow-up messages, and future reply dues; Marco's approval inbox stays separate. Scorecards audited and simplified for a normal reader: plain verdict and goal first, four key numbers, then This week in full, Past weeks, and detail accordions (What to do next, pipeline, money/proposals, waiting, sources, messages/jobs, record checks, counting rules) collapsed with chevrons and plain hints; duplicate revenue/funnel walls removed from the first screen. No schema or live-record change. Dashboard bundle 124.41 kB gzip, budget 124 to 126. Marco merge/deploy approval required.

## Proposal v5.4 defaults (preview candidate, not live)

Dec 22, 2026. Proposal generation, agreement terms, job seeds/phases/expectations, handoff rendering/autofill, invoice autofill notes, UI labels, and README pricing updated from v5.2 to canonical v5.4: Marco runs kickoff/walkthrough/close calls, recorded screen walkthrough checked for smooth playback, no Loom and no Iggy client-facing, Discovery agent-readiness audit, Design agent profile package, Launch production build and live deployment to client-owned hosting with custom domain DNS (web records only, MX/TXT untouched) and source repository/project file transfer on final payment, Launch guardrailed to one landing page up to 8 sections or agreed small marketing site (ecommerce/member/custom booking/backend/complex migration quoted separately), agent wiring with boundaries/kill switch and no autonomous booking/payment, $99/month Care Plan via automatic Stripe Subscription with 7-day cancel notice vs self-managed $0/month ($75/small change). Prices unchanged. No schema, live record, merge, or deploy change; existing live drafts/jobs/invoices keep their recorded text/amounts until edited. Marco merge/deploy approval required.

## 3.4.16 (preview candidate, not live)

Quota backoff fix Dec 21, 2026. Root cause of the Dec 21 outage, named by `/api/health`: Durable Objects free-tier rows-read quota (5M/day, resets midnight UTC) was burned by full-dashboard revision polls plus 15s office / 30s invoicing full fetches and 15s failure retries across tabs. Fixes (Marco-approved scope): Sync today stays manual-only, revision stays O(1), one visible leader tab per surface polls every 60s (followers get broadcast payloads, no network), failure backoff 1m/2m/5m/10m/15m with jitter on Dashboard, Invoicing and Office; focus/online/broadcast cannot bypass backoff; quota errors open a shared circuit until midnight UTC (client localStorage + worker isolate short-circuit answering `503 quota_exceeded` with `retryAt`, cron heartbeat skips, DO constructor skips migration DDL on quota); writes and Sync today fail plainly unsaved instead of retrying; last-good Dashboard/Invoicing payloads render labeled stale/paused from session cache; manual Refresh tries once. `manifest.webmanifest` is now public static JSON with `application/manifest+json` (it previously sat behind session/DO checks and returned the 500 text body, hence the browser syntax error). No schema change. Bundle budgets raised honestly: dashboard 120 to 122 kB, invoicing 39 to 41 kB gzip (measured 120.89/40.47). Marco merge/deploy approval required.

## 3.4.15, Dec 21, 2026 (live, quota root cause named)

Constructor never throws, meta fail-safe, public `/api/health` probe. Deployed Dec 21, 2026; health named the rows-read quota. Superseded by 3.4.16 preview.

## 3.4.14, Dec 21, 2026 (live, still broken)

Deployed Dec 21, 2026; authenticated routes still 500. Superseded by 3.4.15/3.4.16.

## 3.4.14 (preview candidate, not live)

Controlled-500 fix Dec 21, 2026: Durable Object migration is read-first and non-fatal. Schema-version gate skips all DDL once current; trigger creation checks existing triggers/tables first; a migration failure on existing production state logs and serves reads instead of throwing in the constructor and bricking every authenticated route. Marco merge/deploy approval required.

## 3.4.13, Dec 21, 2026 (live, controlled 500 remained)

Error 1101 fix Dec 21, 2026: auto-sync revision is now a SQLite trigger-bumped counter read in O(1); 3.4.12's revision endpoint rebuilt and stringified the full dashboard payload every 30s per tab, saturating the single Durable Object. Signed-out homepage/dashboard redirect without touching the DO. Poll in-flight guards (dashboard + invoicing). Top-level fetch handler logs and returns a controlled 500 instead of uncaught Error 1101. Marco merge/deploy approval required.

## 3.4.12, Dec 21, 2026 (live)

Merged in PR #41 (`65e6743`), deployed Dec 21, 2026 via GitHub Actions run 50932883233 success.

Auto-sync expansion: revision endpoint + 30s polling (15s retry, focus/online/cross-tab immediate), Live/Update-ready/Stale/Offline freshness indicator, edit/dialog-safe deferral, invoicing quiet poll; architecture, queue conflict audit and runner schedule design in docs/AUTOSYNC.md. Audit P0/P1/P2 fixes: canonical prospect ID + duplicate warning/merge preview with audit line; sync/runner/approval SLA badges and queue blocker; bulk-approve preview (reviewed, non-sample, placeholder-free only; approve + log follow-up, nothing sends); counts reconciled from dashboardCounts; Messenger blocker with email/Instagram fallback on Today; sample denominators labeled; Clear filters in Messages; recipient draft preservation; US-holiday-aware follow-ups, none before approval; Office scenery label truncation with title, skeleton retry, edit-preserve blanks, 44px mobile tap targets.

## 3.4.11, Dec 21, 2026 (live)

Merged in PR #40 (`4e51761`), deployed Dec 21, 2026 via GitHub Actions run 50915009612 success. The Dec 21 general log was migrated out of the UB Hair Salon note visibly into proper Activity entries, preserving UB-specific note content.

- Proper Office activity/content log in Messages → Activity for posts, outreach, replies, matching intros, business events and notes: entered date/time, channel, related record/label, live link, preview/screenshot link and note, status, response/outcome, details, sample flag.
- Editable entries with create/edit/delete audit history and tombstone delete; deleted entries leave list, global search, calendar and CSV. Search/type/status/channel filters, newest/oldest sort, 10/page pagination.
- Messages calendar includes activity events with `#activity:<id>` deep links; Activity CSV added to Export menu and Export all (6 files). Sample entries labeled and excluded from CSV by default; activity does not change Scorecards or revenue.
- Build route: Antigravity Gemini Pro (`gemini-pro-orchestrator`, verified via `agy models`) headless permission denial, named-exception direct implementation with standard rules block. Marco approved merge/deploy Dec 21.

## 3.4.10, Dec 20, 2026 (live)

Merged in PR #39 (`7107022`), deployed Dec 20, 2026 8:27 PM ET via GitHub Actions run 50707619967 success.

- Editable prospect Name and Next step/due in Edit dialog, shown in prospect header; ID/key, notes, links, status and history preserved; card_log rename audit and drawer Name history; normalized duplicate-name guard server and UI. UB Hair Salon, Maid To Clean and Lam's Detailing renamed visibly after deploy; FRBJJ/Deeply Rooted keep sample labels until outreach.

## 3.4.9, Dec 20, 2026 (live)

Merged in PR #38 (`5d8b063`), deployed Dec 20, 2026 6:29 PM ET via GitHub Actions run 50694871432 success. Includes Marco spacing fix: 12px line-item gaps (total/Remove, Add line/text).

- **Invoicing edit/delete (Marco Dec 20):** Edit in the invoice 3-dot menu for draft, sent, void and sample/test invoices in any status (auto-filled from the exact record, Sample labeled, number/status/paid fields fixed); real paid stays locked. Delete for every invoice including simulated and void, with an exact-record confirm (number, client, amount/currency, status, Sample, linked job); real sent/paid requires typing the exact invoice number.
- **Safe tombstone:** additive `deleted_at`; row, number, job link and append-only audit (`deleted` action with before snapshot) retained, number never reused (sequence still counts it), second delete idempotent with no duplicate audit. Deleted invoices leave lists, search, filters, calendar, summary/totals, CSV, dashboard facts and approval inbox; `Deleted invoices (N)` audit fold shows the retained count/records. Deleted job halves stay suppressed from Ready with explicit Re-issue (tombstone link retired, not erased).
- **Build route:** Antigravity Gemini Pro (`gemini-pro-orchestrator`, verified via `agy models`) quota exhausted 429 (resets about 1h43m), named exception direct implementation with the standard rules block. Preview only, Marco approval before merge/deploy.

## 3.4.8 preview candidate, Dec 20, 2026 (not live)

## 3.4.8, Dec 20, 2026 (live)

Merged Dec 20, 2026 in PR #37 (`a08de6a`), deployed same day 5:55 PM ET via GitHub Actions run 50691348111 success.

- **Discovery includes marketing audit (Marco Dec 20, price unchanged):** proposal defaults, deliverables, agreement scope (via `SPRINTS`), and Discovery job checklist now include local SEO check (Google profile, reviews, service-area presence), funnel leak map, data snapshot where visible (unknowns labeled, never invented), 3 ranked growth moves, and a clickable working preview of the key fix (one core fix/flow, sample data labeled, not a finished rebuild, no production backend/payments/full-site build). Discovery seeds 7 to 11 tasks, all due within 7 to 10 days. Prices unchanged: $400 founding first 3 / $600 standard, Design $1,500, Launch $900, $400 Design credit. Marketing Strategy $2,000 stays off proposal generation/defaults.
- **GA4 habit in Design/Launch:** proposal scope and job checklists add GA4 analytics with booking/contact conversion events, baseline recorded, and monthly data snapshot in the client record. Design seeds 8 to 9, Launch 8 to 9. Default GA4 events are now `book_appointment`, `contact_submit`, `generate_lead`. Measurement ID only, no secrets, no fake live data.
- **Build route:** Antigravity Gemini Pro quota exhausted (429, resets about 2h7m), named exception direct implementation with the standard brief rules block and design inspiration file in the brief. Marco approved merge/deploy Dec 20.

## 3.4.7, Dec 20, 2026 (live)

Merged Dec 20, 2026 in PR #36 (`0ceda06`), deployed via GitHub Actions run 50689307878 success. Production Sync today proof verified.

- **P0 fixed — Sync today actually syncs:** `POST /api/dashboard/sync-today` rebuilds the snapshot from Virtual Office records (manual prospects merged over last imported briefs), preserves detail bodies, stamps `syncTodayAt`, returns counts. Header and Sync card buttons work end to end; red “Nothing synced / Data is stale” text removed. External brief import time stays separate (`syncExternalAt`) and is shown honestly; no freshness is faked. Exact remaining external input: briefs source + `OFFICE_STATUS_TOKEN` on the agent box for automated brief imports (not required for Sync today).
- **P1 fixed — Invoicing pagination:** 10 per page, Previous/Next/page numbers, Showing X–Y of Z, newest/oldest/due/amount sort, filters/search/sort preserved, page resets on filter change and clamps on data change, calendar deep link opens the right page.
- **P1 fixed — List/Calendar shift:** Invoices header is a stable grid with reserved count slot in both views; toggle x-position measured identical desktop/mobile in Playwright audit.
- **P1 fixed — Clean interface:** little subtitles removed across Dashboard/Invoicing/Office/modals; only safety, approval, sample, money-honesty, error and required guidance remain. Location/timezone under invoice amount removed (stays in invoice letter).
- **P1 fixed — Tap targets:** small buttons raised to 44px in Dashboard/Invoicing.
- **P2 deferred:** runner scheduling/production token, automated external brief import schedule, per-stage timestamps, legacy scorecards read-only. Marco approved merge/deploy Dec 20.

## 3.4.6, Dec 20, 2026 (live)

Merged Dec 20, 2026 in PR #35 (`205e3f5`, preview head `4445b51` from master `38c6a33`), deployed same day 4:42 PM ET via GitHub Actions run 50683713208 success. Production simulation proof: `INV-2026-0002`/`INV-2026-0003` $200 draft halves saved with totals $0, 3 logged messages visible in Sent history, calendar history verified. No file deletions.

### 4 Porchlight simulation seams fixed
- **Seam 1 — Standalone job link & server `prospectKey` validation:** New job dialog adds an optional Prospect picker (`#job-new-prospect`) that links `prospectKey`, prefills client/intl fields, and mirrors `test`. Prospect drawer (`prospectJobSectionHtml`) and proposal list (`proposalHtml`) show `Open job` + status badge when a linked job exists (never duplicate `Create job`), offer `Link existing job` when an unlinked standalone job matches the client name, and show `Create job…` for `Won` prospects (not `Not a fit`/`Dropped`). Added `POST /api/dashboard/job/:id/link-prospect` (`parseJobProspectLink`, `linkJobProspect`) with live-prospect existence checks, `job.linked` timeline event, sample inheritance, and tightened `PROSPECT_KEY` (`/^prospect:[a-z0-9][a-z0-9-]{0,79}$/`).
- **Seam 2 — Persisted Sample/test toggle on prospects (no name-prefix reliance):** Added `test` flag to `manual_prospect` (additive `test INTEGER NOT NULL DEFAULT 0`, existing rows default `false`), `parseProspectInput`, `manualToProspect`, `src/board.ts` (`FIELDS.prospect`, `Val` widened to boolean), `Add prospect` (`#padd-form`), and `Edit prospect` (`#cedit-prospect`). Default off; works with `test` badge, counts, and `Show test rows` toggle regardless of business name prefix.
- **Seam 3 — Job sample flag & `$0` contribution everywhere:** Added additive `job.test INTEGER NOT NULL DEFAULT 0` (existing jobs default `false`), `test` toggle in New job form, and automatic inheritance from linked sample prospects (on create and `link-prospect`). Sample jobs render a borderless `Sample` badge and `$400 sample` (currency-aware) in job cards/workspace, and sample invoices carry `test: true` from `job_invoice` (with schema-order-safe lookup in `worker/invoice-store.ts`). Excluded from `readyFromJobs`, `voidedReadyFromJobs`, `summarize` (and `byCurrency`), `paidTotalCents`, `outstandingCents`, `collectedRevenueDollars`, `autoScorecards`, `computeInsights`, `dashboardCounts`, `overdueCount`/`overdueHtml`, `notifications`, `inboxItems` (`valueCents: 0` even when `showTest` is on), `composeRecipientsHtml`, palette search, and CSV exports by default. `testCount(s, jobs)` / `testBreakdownNote(s, jobs)` include sample jobs while keeping `testRowBreakdown(s)` unchanged.
- **Seam 4 — Template tasks, completion gate, phase/status/progress consistency & handoff gate:** Confirmed template seed counts (`discovery` 7, `design` 8, `launch` 8, `marketing` 10). Capped `jobProgress` percent at `99%` whenever `done < total` so `13/21` (`62%`) or `200/201` (`99%`) can never read complete. Added `openTasksForCompletion` and `finalPhase`. `setJobStatus` blocks `Delivered`/`Closed` with open tasks unless Marco confirms `autoCompleteTasks: true`, which marks remaining tasks done, logs `tasks.autocompleted`, and aligns `phase` to `finalPhase(sprint)`. Job cards and workspace show an `N open` warning badge if a Delivered/Closed job still has open tasks, and Checklist heading shows `done/total`. `createHandoff` and the UI gate handoff generation on open tasks as well as missing deliverables unless `override: true`, logging both and noting remaining open tasks in rendered handoff HTML under `Completed checklist`.

### Full leak audit — P0 & P1 fixes
- **P0 — Invoicing & server lookups missed `card_log` edits/moves:** `worker/office-state.ts` `liveMerged()` now applies `applyCards` so Invoicing `readyFromProjects`, client picker, `findLiveProspect`, and stage auto-advance all agree with board moves and `test` edits.
- **P1 — `Create job…` shown on `Not a fit` / `Dropped` prospects & `project:<id>` passed as `prospectKey`:** Fixed in `prospectJobSectionHtml` and `data-job-from` handler (`Won` only for prospects; empty `prospectKey` for projects).
- **P1 — Insights `byCurrency` printed raw `minor` integers & mixed currencies in USD headline counts:** Formatted `byCurrency` with `moneyCents(g.*Minor, g.currency)` in `src/dashboard/insights-view.ts` and filtered USD headline revenue/outstanding/overdue/draft stats to `usdInvoices` in `src/insights.ts`.
- **P1 — Proposal split, invoicing void/job dialogs & job creation dropped currency/intl fields:** Passed `currencyOr(draft.currency)` in `src/proposal.ts` payment split, passed `currencyOr(inv.currency)` in `openVoid`/`openJobForInvoice`, and forwarded invoice/proposal intl fields into `createJob` (`worker/job-store.ts`, `src/invoicing/main.ts`, `src/dashboard/main.ts`).
- **P1 — Notification overdue date used UTC instead of ET:** Switched `notifications()` in `src/dashboard/view.ts` to `etToday(now)`.
- **P1 — Duplicate `<datalist id="tz-list">` & missing `Replied`/`Proposal`/`Won` options in static `#padd-form` HTML:** Deduplicated to one `<datalist id="tz-list">` and added all active stages to `#padd-form` in `dashboard.html`.

### P2 decisions (documented, intentionally unchanged in 3.4.6)
- **Per-stage transition timestamps:** Prospect aging stays measured from `found` date (disclosed in Insights); adding a stage-history table is deferred to avoid unnecessary schema churn.
- **Dashboard invoices CSV uses summary `InvoiceFact` columns:** Full invoice fields export from `/invoicing` (already disclosed in docs and labeled in UI).
- **Legacy manual scorecards remain read-only:** Folded under `Legacy manual scorecards` in Scorecards and excluded from auto-counted totals and `Show test rows` count.
- **Marketing Strategy (`internal/unconfirmed`):** Remains off proposals with no default price; requires Marco-entered `priceCents` in New job.
- **Sync / runner / Stripe ceilings:** Production sync source/token on the agent box, runner scheduling, and manual Stripe payment link paste remain Marco-owned operational steps (never faked in code).
- **Invoicing multi-currency headline cards:** Summary cards remain USD-first alongside the explicit `By currency (never mixed)` line; full per-currency card matrix deferred as P2.
- **`#cedit` scope:** Edit dialog covers core board fields (`area`, `confidence`, `note`, `test` on prospects; `client`, `value` on projects); contact/website/next-step/intl edits remain on Add prospect and drawer notes.
- **`/demo` & `/demo-ops` static fictional copy:** Remain baked-in fictional samples with zero API calls and canonical v5.2 prices.

### Pass 2 additions (Dec 20, 2026)
- **Priority live leak #1 — Invoice `asyncNote` save & `$200` simulation stage proof:** Root cause was `cleanIntl()` attaching `asyncNote` onto `parseInvoiceInput().value` while `EDITABLE` omitted `'asyncNote'`, causing the client→server double-parse to fail `400: unknown field: asyncNote` on every invoice create/edit. Added `'asyncNote'` to `EDITABLE`, `invoiceSig`, `Invoice`/`InvoiceInput`, and CSV (`async_note`) in `src/invoicing-model.ts`; added additive `async_note` column across `worker/invoice-store.ts`; updated `createJobInvoice` in `worker/job-store.ts` to forward `asyncNote` and return `invoiceById()` after inserting `job_invoice` (so `jobId`/`jobKind`/`test` are immediately accurate); added route-only `16 KiB` body cap on `/api/invoicing` in `worker/index.ts`; wired `asyncNote` into `submitEdit`, live preview, and letter rendering in `src/invoicing/main.ts`. Added regression tests proving all `asyncNote` variants round-trip client→server and SQLite, and proving both `$200` simulation stage draft invoices (standalone and `$400` Founding Discovery sample job halves) save cleanly with revenue unchanged (`$0`).
- **Priority live leak #2 — Messages logged-send visibility & Sent view:** Root cause was `messages()` and `dashboardCounts()` ignoring standalone `ops.sends` (`prospect:<id>`, `job:<id>`, or sends when `snapshot.communications` is empty). Added additive `message_send` columns (`body`, `recipient`, `send_kind`, `outcome`) in `worker/ops-store.ts`, extended `parseSendInput`/`SEND_KINDS`/`SEND_OUTCOMES` in `src/ops.ts`, added route-only `16 KiB` cap on `/api/dashboard/message-send`, auto-resolved recipient and handled `reply` auto-advance in `worker/office-state.ts`, created pure `src/messages-model.ts` (unified records distinguishing `draft`, `approved`, `log-as-sent`, `actually-sent`, and `reply`), extended `buildMessagesCsv` in `src/csv-export.ts` (appending `send_kind`, `outcome`, `body`), and rebuilt `messages()` with prospect/channel/date/status filters, multi-word search, exact logged copy/timestamp/recipient/outcome/follow-up, newest/oldest sort, `10/page` pagination preserving state, and mobile-friendly buttons.
- **CSS breathing-space audit:** Added CSP-safe data-URI `<select>` chevrons (`padding-left: 12px; padding-right: 40px; background-position: right 14px center`), date input padding (`12px/16px`), `>=12px` side padding on popups/menus/buttons/headers/close icons across `src/style.css`, `src/dashboard/dashboard.css`, `src/invoicing/invoicing.css`, and `src/styles/calendar.css`, and removed negative horizontal margins on `.menu-pop .menu-act`. Added `scripts/test-padding-audit.mjs` (11/11).
- **Auto-filled forms:** Added pure `src/autofill.ts` and decoupled `src/autofill-invoice.ts` covering prospect, job, proposal, invoice, message (`Exact send script` priority), structured prospect notes (empty `Context`/`Follow-up` only, never overwriting saved text), and handoff. Uses verified facts and canonical v5.2 locked prices (`marketing = null`), leaves unknowns blank/labeled, displays subtle neutral `.autofill-banner` markers (no highlighted borders), keeps one primary action, and keeps editing optional.
- **History / Calendar in Work, Messages, and Invoices:** Added original Serrano `src/calendar-model.ts` (decoupled from runtime `invoicing-model.ts`), `src/calendar-ui.ts`, and `src/styles/calendar.css` with Month/Week/Day views, filters, event dots, list detail, deep links, timezone pill, upcoming schedules & collapsible history, calm 140ms motion with `prefers-reduced-motion`, mobile/desktop layouts, built strictly from real dated records (`prospect.nextStepDue`, `job.dueDate`, `job.tasks[].due`, `proposal.validUntil`, `invoice.dueDate`/`paidDate`, `message_send.sentDate`/`replyDue`) with honest empty states.

### Pass 3 additions (Calendar refinement, Dec 20, 2026)
- **Unified narrow rounded calendar card (`.cal-shell`) with stacked shadow:** Original Serrano Signal calendar layout (zero copied assets) combining scrollable presets, month `<` / `>` chevrons, Sunday-start dynamic 4/5/6-row grid (`monthRowCount` / `data-rows="4|5|6"`, no fixed height or `overflow: hidden` so six-row months like May/Aug 2026 never clip), muted adjacent-month days (`--muted` WCAG AA legible), hover gray / click black filled selection, hairline `--line` divider, and lower event panel.
- **Grouped range presets & morphing wrapping fill:** Scrollable `Days` (`Today`, `Yesterday`, `Tomorrow`), `Weeks` (`Last 7 days`, `Next 7 days`), and `Months` (`Last 30 days`, `Month to date`, `Last month`, `Next month`) presets with active dot indicator and continuous morphing range band wrapping cleanly across week rows (`is-in-range`, `is-range-start`/`end`, `is-row-start`/`end`). Scroll position and focus are preserved on preset clicks; all animations/transitions respect `prefers-reduced-motion`.
- **Selected date / range heading, pre-dated `+` button & pastel event rows:** Lower panel shows the selected date or active range span with a real `+` button opening the scope's dialog pre-dated to that day (`Add prospect` with `nextStepDue` in Work, `Log message` with `sentDate` in Messages, `New invoice` with `dueDate` in Invoicing). Event rows use pastel tone tokens (dot, title/sub, real `timeLabel` for `message-sent` when `createdAt` matches `sentDate` in `tz`, or honest `Due`/`Overdue`/`Paid`/`All day`/date label). Added matching pastel surface/ink tokens to `src/invoicing/invoicing.css` and verified all 5 light/dark pastel pairs in `scripts/contrast.mjs`.
- **CSP, breathing space & responsive layouts:** Zero inline `style=` attributes, zero highlighted borders, `>= 12px` side padding verified in `scripts/test-padding-audit.mjs` (plus no fixed-height or `overflow: hidden` clipping check), mobile horizontal preset strip + desktop sidebar rail alongside Upcoming/Overdue/Recent history, `44px` touch targets on narrow/coarse pointers.

### Pass 4 additions (Porchlight QA leak fixes, Dec 20, 2026)
- **QA leak 1 — Messages sample recipients, Sent visibility, counts & export:** `composeRecipientsHtml` includes all prospects/jobs/messages (real before sample) labeled `(Sample)` with clean `data-recipient` values so Write message never shows `"No matching recipients"` for sample-only data. `buildMessageRecords` keeps logged sample sends visible in Sent history after reload (even when `Show test rows` is off) with a `Sample` badge, exposes `realCount`/`sampleCount`, and renders a distinguishing `X real · Y sample` summary line while keeping real totals/Scorecards unchanged. `buildMessagesCsv` adds `includeSampleSends` (used by Dashboard/Invoicing CSV exports) and writes honest `test` values (`true` for sample sends) while `buildScorecardsCsv` still excludes them.
- **QA leak 2 — Calendar sample events (Work, Messages, Invoices):** Work (`work()`), Messages (`messages()`), and Invoicing calendars include sample events (e.g., Dec 30 sample job due + tasks, sample sends, sample invoices) labeled with hollow sample dots (`.cal-dot.is-sample` / `.cal-ev-dot.is-sample`) and `.cal-sample-tag` pills, honest filter counts (never `All 0`), and a `X real · Y sample` breakdown note; money totals remain excluded.
- **QA leak 3 — Sample `$400` job workspace creates both `$200` draft halves with `asyncNote`:** `Ready to invoice` continues to exclude sample jobs by design, while `jobWorkspaceHtml` `moneyChain` shows `$200.00` uncreated halves, an optional `#job-invoice-async-note` textarea, `Sample` badges, and `Open in Invoicing` links. `createJob` inherits `prospectAsyncNote`, and `createJobInvoice` (via `POST /api/dashboard/job/:id/invoice`) persists optional `asyncNoteOverride` onto `job.async_note` and both draft halves (with `test: true`, revenue `$0`). Invoicing list renders saved `asyncNote` and a `X real · Y sample` note; both drafts appear in Invoicing list and calendar. Also fixed a real bug where mutating inside `#job-workspace` after opening a job from a prospect drawer let `load()` see the stale `#prospect:<id>` hash and re-open the drawer over the job workspace (`src/dashboard/main.ts` now guards `if (item && !openKey && !(openJobId !== null && jobWs.open)) route(false)`).
- **QA leak 4 — Mobile 320px & 390px zero overflow:** Wrapped `.work-bar-acts` and allowed internal horizontal scrolling on `.seg-view` at `<=720px`, stacked `.inv-item` at `<=480px`, stacked `.cal-ev-time` inside `.cal-ev-row` at `<=360px`, and added `min-width: 0` / `max-width: 100%` guards across Dashboard, Calendar, and Invoicing CSS. Confirmed `0px` horizontal overflow across `#today`, `#work` (Board/List/Calendar), `#messages` (List/Calendar), `#scorecards`, and `/invoicing` (List/Calendar) at both `320x844` and `390x844`.

### Verification & bundles (Dec 20, 2026)
- `npm run typecheck`: pass (app + worker).
- `npm run test:unit`: pass (all suites green, including Pass 4 `test-messages` `5/5`, `test-calendar` `7/7`, `test-csv-export` `13/13`, `test-ops` `42/42`, `test-invoicing` `22/22`, `test-job` `21/21`, `test-padding-audit` `12/12`).
- `npm run test:contrast`: pass (all WCAG AA/AAA text, non-text 3:1, Invoicing pastel row pairs light/dark, and primary-button hover guards).
- `npm run build` & `npm run test:bundle`: Office `82.09 kB` gzip + three.js `140.64 kB` (budget `95 kB`); Invoicing `36.46 kB` gzip (budget `37 kB`, margin `0.54 kB`, zero three.js); Dashboard `111.57 kB` gzip (budget `112 kB`, margin `0.43 kB`, zero three.js); `dashboard.html` `6,949 B` gzip (cap `7,100 B`, margin `151 B`).
- Playwright QA (isolated local `wrangler dev`): `33/33` checks passed, including `0px` horizontal overflow at `320px` and `390px` across all tabs/views and zero console/page errors.
- Additive migrations only (`manual_prospect.test`, `job.test`, `invoice.async_note`, `message_send.body/recipient/send_kind/outcome`); zero file deletions. Merged/deployed Dec 20, 2026 (PR #35, `205e3f5`, Actions run 50683713208); production simulation records labeled, totals $0.

## 3.4.5, Dec 19, 2026 (live)

Merged Dec 19, 2026 in PR #34 (`d0579a7`), deployed same day via GitHub Actions run 50579672531 success. Live checks: `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401, `/login` 200. Pricing v5.2 and README case study with fictional labeled screenshots live; live prospect notes re-entry at $400/first-3 remains a data step, nothing auto-repriced.

Branch `preview/pricing-v5-2` from `3d81bd6` (live 3.4.4). Not merged, deployed, or committed; no live data touched.

- Updated Serrano Signal pricing from v5.1 to v5.2 across `src/proposal.ts`, `src/agreement.ts`, `src/job.ts`, `worker/job-store.ts`, `src/invoicing-model.ts`, `src/ops.ts`, `dashboard.html`, `invoicing.html`, `src/dashboard/agreement-view.ts`, `src/dashboard/copy.ts`, `src/dashboard/jobs-view.ts`, and `src/dashboard/main.ts`: Discovery `$600` (`$400` Founding Client Discovery for first 3, recommended start, 7 to 10 days), Design `$1,500` (14 to 21 days), Launch `$900` (14 days), `$400` upgrade credit toward Design only within 30 days, 50/50 Stripe Invoicing (`$200/$200`, `$300/$300`, `$750/$750`, `$450/$450`). Revision, 14-day bug-fix, call, and async terms unchanged.
- Removed the unconfirmed `$2,000` Marketing Strategy default (`MARKETING_PRICE_CENTS`) and labels everywhere, and removed `MARKETING_ADDON_NOTE` / `#proposal-marketing-note` so Marketing Strategy stays completely off proposals. Internal job/agreement workflow template is labeled `internal/unconfirmed` and requires a Marco-entered `priceCents`.
- Updated fictional Serrano offer pricing in `demo-ops.html` (`$1,500` Design, `$600` Discovery, `$300` half, `$750.00` outstanding) and Serrano offer test fixtures across `scripts/test-proposal.mjs`, `scripts/test-agreement.mjs`, `scripts/test-job.mjs`, `scripts/test-dashboard-views.mjs`, `scripts/test-ops.mjs`, `scripts/test-note-research.mjs`, `scripts/test-insights.mjs`, `scripts/test-csv-export.mjs`, and `scripts/test-invoicing.mjs`. Preserved historical docs and generic money-math tests.
- Bundles (Dec 20, 2026): Office `81.78 kB` gzip + three.js `140.64 kB` (budget `95 kB`), Invoicing `26.26 kB` gzip (budget `27 kB`), Dashboard `93.99 kB` gzip (budget `95 kB`, margin `1.01 kB`), `dashboard.html` `6,887 B` gzip (cap `7,100 B`, margin `213 B`).
- Zero schema or live-data changes.

## 3.4.4, Dec 19, 2026 (live)

Merged Dec 19, 2026 in PR #33 (`c56b587`), deployed same day via GitHub Actions run 50513344397 success. Live checks: `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401, `/login` 200.

- Raised shared `NOTE_TEXT_MAX` from 4,000 to 16,000 characters in `src/item-note.ts` and raised `NOTE_RAW_MAX` to 32,000 so over-limit notes (including after sanitizer expansion) are rejected clearly instead of silently truncated.
- Exported `NOTE_BODY_MAX_BYTES` (`128 * 1024`) from `src/item-note.ts` and applied it only to `/api/dashboard/note` in `worker/index.ts`, leaving global `MAX_BODY` (`2048`) and every other route unchanged.
- Updated and expanded boundary tests in `scripts/test-note-research.mjs` covering exact 16,000 acceptance, 16,001 refusal, sanitizer expansion refusal, detailed 7-section notes between 4,000 and 16,000 characters, multibyte/JSON-escaped payload byte sizing under `NOTE_BODY_MAX_BYTES`, and preservation of short/legacy notes.
- Zero schema, sanitizer, or UI/CSS changes.

## 3.4.3, Dec 19, 2026 (live)

Merged Dec 19, 2026 in PR #32 (`8b7da5f`), deployed same day via GitHub Actions run 50491213422 success. Live checks: `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401, `/login` 200.

- Removed the deleted-prospects tombstone list paragraph (`You deleted these here; they're still in our team's files: ...`) from Work and Messages. Backend tombstone protection (`card_deleted`, `isDeleted`, `readDeleted`, `res.deleted`) stays intact; Dashboard menu shows only a collapsed count-only `Deleted items (N)` disclosure with no names.
- Audited subtitles, helper text and small notes across Dashboard (Today/Work/Messages/Scorecards), Invoicing and Office down to max one short sentence each, preserving safety, approval, void-only and non-sending meanings.
- Added structured 7-section prospect notes (`src/prospect-note.ts` + inline drawer editor in `src/dashboard/detail.ts` and `src/dashboard/main.ts`): Context, Evidence, Offer, Exact send script, Follow-up, Objections, Success check. Saved through existing `item_note` / `POST /api/dashboard/note` (additive, backward compatible with legacy unstructured notes), sanitized, guidance placeholders only (never fabricated), and `Copy script` copies only the exact send script.
- Added/extended unit tests for removed deleted list in Work/Messages, one-sentence helper text audit, and structured note parse/serialize/sanitize/SQLite round-trip/copy/render logic.
- Bundles (Dec 19, 2026): Office `81.78 kB` gzip + three.js `140.64 kB` (budget `95 kB`), Invoicing `26.26 kB` gzip (budget `27 kB`), Dashboard `94.00 kB` gzip (budget raised honestly `93` → `95 kB`, still zero three.js), `dashboard.html` `6,876 B` gzip (cap `7,100 B`).

## 3.4.2, Dec 19, 2026 (live)

Merged Dec 19, 2026 in PR #31 (`ea1c1e1`), deployed same day via GitHub Actions run 50488519934 success. Live checks: `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401. Sync stale since Dec 7, production token/source needed.

- Residual cleanup: menu Show test rows count covers only sample/test prospects, messages, projects and reference files with a breakdown note; void invoices stay in Invoicing and legacy scorecards stay read-only in Scorecards, neither counted. Sample prospects kept.
- Today/Scorecards collected revenue reads $0 when invoice facts exist but are only void/draft (paid invoices only, void excluded); Ready to invoice stays empty for void job halves, no trap.
- Stale sync plain status: numbers as of last sync, sync source/token missing on agent box, Marco action needed. No faked freshness.
## 3.4.1, Dec 19, 2026 (live)

Merged Dec 19, 2026 in PR #30 (`8c224d5`), deployed same day via GitHub Actions run 50450964281 success. Live checks: `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401.

Spacing fix from Marco screenshot: Dashboard tab tray no longer touches nav border line (12px breathing space top/bottom, measured 13px gap to line), shared Office/Dashboard/Invoicing header tray and bottom bars padded so buttons never touch edges/corners/lines, select/date arrow padding 40px, menu pop padding. Mobile 320/390 and desktop verified, no overflow.

## 3.4.0, Dec 19, 2026 (live)

Merged Dec 19, 2026 in PR #29 (`2bf72ac`), deployed same day via GitHub Actions run 50448278928 success. Live checks: `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401, `/login` 200.

- Cascade & delete/close fixes: deleting a prospect cascades to its proposals, agreements, jobs, tasks, deliverables, handoffs, events, notes, research jobs and logged message sends while keeping invoice records intact (void-only by design). Job workspace gains Delete job (`DELETE /api/dashboard/job/:id`) with a confirm dialog listing child counts, Close job works from QA (`QA -> Closed` added to `JOB_TRANSITIONS`), and Proposal delete (`DELETE /api/dashboard/proposal/:id`) no longer requires a JSON body on DELETE and removes linked agreements. All confirm dialogs list what will be removed and all delete/close failures toast with the reason.
- Void invoice Ready-to-invoice suppression: `readyFromJobs` suppresses a job's deposit/final half when a void invoice exists for that job+kind. Explicit Re-issue (`{ kind, reissue: true }`) is offered in the job workspace Money section and in Invoicing (collapsed suppressed-void section and the void invoice 3-dot menu).
- Messages & Log message: Write/log message To list includes all prospects, all jobs (with optional stage filter), and existing messages; `Log message` added inside prospect and job drawers; `parseSendInput` accepts `job:<id>` and records a `message.sent` job timeline event.
- Single-drawer rule: opening a drawer replaces the current drawer with a `← Back to …` breadcrumb returning to the previous drawer; overlays/drawers never stack in Dashboard, and opening HUD search/panels in the office closes an open bot dialog (and vice versa).
- Pipeline stages & forward-only auto-advance: `Replied`, `Proposal`, and `Won` added consistently to `PROSPECT_STATUSES`, board columns/drop targets, Move menu, Add Prospect, and list filters. Auto-advance moves forward only (never demotes, never revives `Not a fit`/`Dropped`): reply logged -> `Replied`, proposal generated -> `Proposal`, agreement accepted -> `Won`.
- Freshness >24h demote: `DEMOTE_WORKING_MS` (24h) demotes stale `working` bots from Working to No update (`quiet`) with a `Last seen` chip in the bot profile card and status copy; filter chip counts, summary line, and Dashboard bot search all use `classify()`.
- Contrast fix: fixed `.btn:hover` specificity overriding `.btn-primary` background to white-on-white on hover (including Log handoff as sent and other primary buttons) in Dashboard and Invoicing, plus `.job-next-pin .btn-primary:hover` and `.act-menu-pop .menu-act.del-btn`; guarded in `scripts/contrast.mjs`.
- UX polish: prospect drawer dedupes verbatim repeats of Note/Why in Synced text (`dedupeSyncedText`), Dashboard and Invoicing render structured loading skeletons on initial load, and auto follow-up dates display their reason (`+3 business days after outreach`, `+N business days after outreach`, `+7 days after delivery`).
- Storage: zero schema changes; rollback to 3.3.0 is safe.
- Tests & bundle: typecheck, full unit suite, contrast (including primary-button hover guards), build and bundle green Dec 19, 2026. Dashboard load 67.56 kB gzip (budget raised honestly 66 to 69 kB for the new 3.4 surfaces, still zero three.js); `dashboard.html` 6492 B gzip (cap 6500 B); Invoicing 16.23 kB gzip (budget 25 kB); Office 81.32 kB gzip (budget 95 kB).
- Feature A (Export CSV): added pure zero-runtime-dep `src/csv-export.ts` (lazy-loaded on click), Dashboard `#menu` Export CSV submenu (injected via JS to stay under the `dashboard.html` 6,500 B cap) and Invoicing `#menu` safe Export CSV submenu alongside the existing `/api/invoicing/export.csv` link (labeled server/full). Separate Prospects, Jobs, Messages, Invoices, Scorecards and `Export all CSVs` downloads with UTF-8 BOM, CRLF, RFC 4180 quoting, formula-injection guard (`= + - @ \t \r`), ET dated filenames, default test/MOCK exclusion (Dashboard respects `Show test rows`), and omission of `paymentLink`, `payRef` and secret-ish fields. Tests: `scripts/test-csv-export.mjs` (11/11).
- Feature B (Insights & strategy): added pure `src/insights.ts` and `src/dashboard/insights-view.ts` rendered above Scorecards (`#scorecards` unchanged, `#insights` alias added). Funnel conversion, found-date stage aging, follow-ups, proposal win rate/avg value, revenue & goal pace, cycle times, source/area/confidence breakdowns, messaging response, job status/phase bottlenecks & blocked/QA aging, 8 audit checks, Money→Time→Energy prioritized recommendations with confidence & deep links, separate default-off `Include test/mock data` toggle, CSP-safe `data-w` bars (`role="img"` + `aria-label`) with adjacent data tables, and explicit `Insufficient data` / `small sample (n < 3)` labeling. Tests: `scripts/test-insights.mjs` (7/7). Updated bundles (Dec 19, 2026): Dashboard `87.25 kB` gzip (budget raised honestly `73` → `89 kB`, still zero three.js), `dashboard.html` `6,497 B` gzip (cap `6,500 B`), Invoicing `21.75 kB` gzip (budget `25 kB`), Office `81.73 kB` gzip (budget `95 kB`).

## 3.3.0, Dec 18, 2026

Built on live 3.2.0 (master `0149c94`). Merged Dec 18, 2026 in PR #28 (`ffaebc8`), deployed same day via GitHub Actions run 50237081186 success. Live checks: login shows Virtual Office sign in, `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401. Fixture screenshots (fictional data) in `~/workspace/your_files/virtual-office-preview-3-3/`.

- Approvals: Approve / Request changes / Copy draft footer in the message drawer and on approval inbox rows (proposal, message, deliverable, handoff; invoice rows get Copy draft). Placeholder lint for bracket leftovers, TBD/TODO/lorem blocks approve with a message, in the UI and again on the server for messages, proposals, deliverables, handoffs and logging an invoice as sent. Proposal drafts gain a real changes-requested status.
- Header: same Alerts, Search and Menu slots on Office, Dashboard and Invoicing. Office and Invoicing alerts/search link to the dashboard alerts dialog and command palette (`#alerts`, `#search`); no dead buttons. Nav geometry pinned by the shared grid; phones use a two-row header (brand plus actions, nav centered below) so three slots plus the full nav never clip at 320px and the nav sits in the same place on every page.
- Drawer: solid background, skeleton loading, close returns to the origin tab. Office bot profile card renders above the HUD.
- Counts: one `dashboardCounts` source for tab badges, KPIs, jobs heading and Today. Work count includes open jobs and says so in the KPI note. Deleted rows are excluded everywhere, Closed included. Add Prospect duplicate prompt verified and kept.
- Wording: Mark sent is now Log as sent (doesn't send) everywhere, toasts included. Template greetings use a known contact person or Hi there, never the business name. Messages list first; compose opens in a dialog. Generate Proposal… labels open the proposal dialog.
- Sync and runner: Sync now records a sync request and refreshes the page, stating plainly that source files live on the agent box and numbers stay as of the last sync until the runner or a sync picks the request up; the runner heartbeat hands the request off once and logs the instruction. Runner card collapsed to a one-liner with details and the activation checklist folded. Test-rows toggle moved into the menu.
- Jobs: create or link from a closed prospect/project drawer and from an invoice (create with editable job total, or link an existing job; linked invoices open the job). Next action plus due date on job cards, the workspace pin, Today overdue and search. Today gains an Overdue section for jobs and tasks.
- Invoicing: client picker from prospects, projects and jobs (free text still allowed), line-items editor with live total, letter preview that updates while editing, next-action text and Draft to Sent to Paid buttons, collected all-time total labeled as the same total Scorecards counts. Invoice rows carry `#inv-<id>` anchors so alerts and search deep-link and highlight them.
- Alerts deep-link to the message, prospect, job workspace or invoice. Global search includes invoices, bots and commands, live items first (awaiting approval, blocked, overdue, waiting bots).
- Add Prospect: website, contact, next step and next-step due fields, stored additively and shown in the drawer; stage picker groups named exactly like the board columns (To review, Recommended, Reaching out, Closed).
- Login: plain Virtual Office sign in heading, show/hide password on sign-in and step-up, plain explanation of why the dashboard asks again.
- Storage additive only: `invoice.line_items`, manual prospect website/contact/next-step columns, sync request in `ops_kv`, proposal changes-requested status value. Rollback to 3.2.0 ignores them.
- Tests: typecheck, full unit suite, contrast, build and bundle green Dec 17, 2026. Dashboard load 64.13 kB gzip; budget raised 62 to 66 kB honestly for the new surfaces, dashboard.html 6491 B gzip against the 6500 B cap. Playwright nav pixel check: nav x/y identical on Office, Dashboard and Invoicing at 320 (51, 48), 390 (86, 48), 768 (236.5, 6) and 1440 (572.5, 6).

## 3.2.0, Dec 17, 2026 (live)

Branch `preview/ten-ten-3-2`, draft PR only. No merge, no deploy. Built from the Dec 17 audit (7/10): every flaw code can fix, with the ceilings labeled instead of claimed. Screenshots from the local fixture build (fictional data) in `~/workspace/your_files/virtual-office-preview-3-2/`.

- Approval inbox is one queue sorted by money and age (dollars at stake plus $25 per day waited), not grouped by type. Value and age badges on every row. Snooze 1 day or 1 week lives in each card's 3-dot menu popup (Marco: card buttons were overtaking the screen), persisted, snoozed rows fold under a Snoozed section with Unsnooze in the same menu. Inbox cards show max 2 visible actions: the primary (Approve, or Open and review while review-locked) plus the 3-dot menu holding Open, Request changes where applicable, and Snooze. Card title tap opens the item. Follow-up rows got the same treatment: Replied primary, Snooze/Done in the menu. Deliverables dedupe to the latest version with the older count named. Proposal and handoff Approve is locked until the item is opened and reviewed; until then Open and review is the primary action. No bulk approve, on purpose. The Today tab count and the inbox count come from one function, with a test that they match exactly.
- Job drawer: next action pinned at the top of the scroll, phase is pills only (the duplicate phase dropdown is gone), compact status, and Agreement, Timeline, GA4 and Client timeline fold into collapsible sections.
- Work: prospects and projects come before jobs on desktop too, and the Board/List toggle keeps its text label on phones.
- Scorecards count themselves from jobs, invoices, proposals and logs: prospects found, messages sent, proposals, agreements accepted, jobs started, deliverables approved, paid, hours. Manual scorecard entry is removed; old manual scorecards stay visible read-only, labeled legacy.
- Messages: compose panel with follow-up, proposal sent and check-in templates, copy button, and Mark sent recording channel and date. Reply due is set automatically at 3 business days and labeled. The app still never sends anything; Marco sends, the app records.
- Notifications center (Alerts bell): approval needed, blocked over 24 hours, follow-up due, invoice overdue. Unread badge, mark read persisted, copyable digest. In-app only, said plainly in the dialog: nothing is pushed or emailed.
- Public `/demo-ops`: fictional sample ops tour (inbox, job workspace, messages, scorecards, invoicing), every client and number labeled fictional, no API calls, no real data, same CSP and noindex as the demo. Linked from the demo About panel.
- Accessibility: stronger visible focus, aria labels on icon toggles, aria-live counts, arrow-key menus, Esc closes dialogs and menus, reduced motion respected, contrast suite still green. Selected tab keeps light text on hover.
- Invoicing: Ready to invoice unifies job deposit/final halves with delivered projects, biggest first, source labeled. Outstanding leads the summary; drafts are a quiet note and never count as outstanding. Each invoice can carry an optional payment link, HTTPS only, validated; the letter shows Pay online only when a link is present and the invoice is unpaid. Links are pasted by hand until Stripe is activated.
- Agent runner: heartbeat endpoint (shared token) records last run and queue depth; Today shows a runner and sync card with sync freshness up front, stale warning after 48 hours, per-bot token readiness as counts only (no secret values), and the activation checklist. The runner is still not scheduled: it needs a production token and a cron Marco installs. Stripe activation is still on hold by Marco's call. No client results exist yet, so the demo tour proves workflow, not outcomes.
- Storage is additive only: new `ops_kv` and `message_send` tables and an `invoice.payment_link` column. Rolling back to 3.1.0 ignores them; nothing is dropped or rewritten.
- Tests: typecheck, full unit suite (449 checks, including 16 new ops tests), contrast, build, bundle. Dashboard 59.33 kB gzip against a 62 kB budget raised honestly for the new surfaces; dashboard.html 6333 B gzip against the 6500 B cap.

## 3.1.0, Dec 17, 2026 (live)

Job + handoff system on top of the 3.0.2 work. PR #26 merged as master `d86a022`; deployed Dec 17, 2026, 10:41 AM EST via GitHub Actions run 50091479508 (success). Live verified after deploy: `/` 302, `/demo/` 200, `/api/state` 401, `/invoicing` 302 to login, `/dashboard` 302 to login.

- Job workspace: approved/sent proposal -> Create job, or manual New job. Checklist seeded exact v5.1 scope per sprint (Discovery research/audit/findings/recommendations/roadmap/readout/revision; Design brand/UX flow/wireframes/screens-or-landing/prototype/copy/QA/revision handoff; Launch positioning/landing copy/content calendar/10 posts/GA4 3 events/revision/publish checklist), owner Marco/Agent, status, due, note, progress, next action, blocked callout.
- Marketing Strategy job workflow (Digital Marketing Strategist): audience/persona research, competitor audit, channel strategy, content pillars/calendar, SEO basics incl citations/local SEO, paid/social campaign plan, GA4 measurement plan, KPI dashboard/reporting, optimization sprint/A-B tests. Internal template, $2,000 flat fixed offer over 14 to 21 days (Marco, Dec 17 2026; no estimate wording), not a v5.1 proposal sprint, and the v5.1 sprints are unchanged. Built from standard practice plus Marco's Full Sail coursework folder listing (titles only seen Dec 17, 2026; contents not read, nothing invented from them).
- Deliverables vault per job: Brand kit/Logo/Fonts/Colors/Guidelines/Screenshots/Figma/Documentation/Export/Strategy doc/Audience research/Content calendar/Campaign plan/Analytics report/Other, https link or text, version, added by, Draft/Approved/Delivered. Links/text only, no binary upload in v1, said plainly in UI.
- Approval inbox atop Today: proposal drafts, messages awaiting approval, Draft deliverables, draft invoices, Draft handoffs. Human in the loop: agent submissions land Draft only, nothing client-facing sends without Marco.
- Handoff package: printable/downloadable Serrano Signal letter, summary, completed checklist, deliverables with links/versions, brand kit section, screenshots, documentation, credentials transferred checklist (manual, never store passwords), next steps, 14-day bug-fix support, final invoice reference. Missing required deliverables block generation unless Marco explicitly overrides. Draft -> Approved -> Sent, Marco only, never auto-sent.
- Money chain: deposit/final 50/50 invoice actions into Invoicing, duplicate guard, paid status reflected, Delivered spawns +7d review/follow-up task.
- Client timeline: audit events per job/prospect (job, tasks, deliverables, approvals, invoices, handoff) in workspace.
- Agent API (shared STATUS_TOKEN only): GET /api/agent/jobs, claim/complete/block tasks, POST deliverable as Draft. No agent approve/send/invoice/handoff route. Runner polls; no live runner claimed.
- Agreements: approved/sent proposal -> draft agreement with terms generated from its sprint and price (scope, timeline, one consolidated revision round, 50/50 Stripe Invoicing due in 7 days, IP on final payment, 14-day bug-fix support; Marketing Strategy terms at $2,000). Create is idempotent per proposal; draft -> sent -> accepted, draft/sent -> void. Accepted is Marco recording a real acceptance with date + method, never a forged signature, nothing auto-sent. Proposal job create refuses with 409 `agreementRequired` until the agreement is accepted, unless Marco overrides (`agreementOverride`, logged as an `agreement.override` client event); manual jobs are ungated. Dashboard response gains `agreements`, `JobFull` gains `agreement`, handoff letter prints the agreement reference or "Agreement: not recorded".
- Agent runner stub `scripts/agent-runner.mjs`: polls `GET /api/research/queue` + `GET /api/agent/jobs` with `OFFICE_URL`/`OFFICE_STATUS_TOKEN` from the environment only (missing either exits 2), logs pending research and todo Agent tasks, exits 0 on empty queues, `--dry-run` writes nothing, `--claim` claims one pending research item only. It does no research itself and never approves, sends or invoices. Hourly overnight cron example in CURRENT-STATE; not scheduled anywhere yet, token needed on the box that runs it.
- Dashboard bundle budget 40 -> 50 kB gzip and dashboard.html cap 6000 -> 6500 B, raised honestly for the job system; measured 47.52 kB / 6057 B.

## 3.0.2, Dec 17, 2026 (shipped inside 3.1.0, PR #26)

Preview fixes Marco asked for Dec 17, 2026: delete everywhere in the dashboard, and auto-sync on.

- Messages delete: visible Delete on every Messages row and in the message drawer, same permanent-delete confirm as cards. The tombstone removes the message, its log entries and its synced text, and a later sync cannot bring it back. Deleted messages still in the brief files are named under the table.
- Log entries delete: every entry in Your log has Delete beside Undo, behind its own confirm. Permanent. Undo stays.
- Clients delete: trash icon plus Delete inside the 3-dot menu on board cards, prospect list cards and project rows (Marco, Dec 17). Drawer path stays. Row buttons are smaller than the tabs and aligned in fixed columns.
- Add prospect: Marco can add prospects/clients himself from Work (button in the work bar and empty states). Name, area, stage, confidence, found date, note; duplicate name warns and needs an explicit Add anyway. Manual prospects live in their own Durable Object table merged at read time, so agent syncs never erase them and agent outreach prospects are unchanged. They move, edit, log, search and delete like synced prospects; by Marco, source Added in dashboard.
- Auto-sync on the page: the dashboard re-checks every 60 seconds while visible, on window focus and when shown again, skipping while a dialog is open or a field is focused. The header says Auto-sync on with the last checked time. The stale warning stays.
- Auto-sync in the sync script: `--if-changed` posts changed data without asking by default (Marco, Dec 17, 2026, overriding ask-first). `OFFICE_SYNC_ASK=1` restores ask-first. The shrink guard still holds every big drop for Marco's confirm, in any mode.
- Production caveat, plain: the brief files live on the box, not in this VM. Nothing here schedules the sync. Production auto-sync needs the briefs source plus `OFFICE_URL` and `OFFICE_STATUS_TOKEN` in the env on that box, running `node scripts/sync-dashboard.mjs --if-changed --remote` after brief changes or on a schedule. Until that runs, production data stays as stale as the header says. No fake claim otherwise.
- Mobile Work cleanup: one compact toolbar (Prospects|Projects, Board/List icons, + Add), stage pills one horizontal scroll row, sync line one truncated line, tighter cards. Desktop largely unchanged.
- Invoicing page `/invoicing` behind site password plus dashboard step-up: completed Delivered/Closed projects Ready to invoice, manual invoices, INV-YYYY-#### numbers, draft/sent/paid/void with derived overdue, audit log on every change, summary totals, search/filter, CSV export, print view. No payment processing, nothing sent.
- Marco's note in every prospect/project/message drawer: add/edit/delete text where 'No text synced' showed; sync never erases it; synced text shown separately.
- Agent research queue: adding a prospect queues research; agent polls `GET /api/research/queue` with shared token, claims, completes with sanitized brief text that lands in the drawer as Agent research and survives syncs, or fails with reason. Queue plus contract only; the runner is Marco's agent, no live runner claimed.
- Generate Proposal in prospect drawer and 3-dot menu: v5.1 exact prices/timelines/terms, founding toggle needs Marco slot confirm, metrics only real or omitted, downloadable draft, drafts list Draft for Marco approval -> Approved -> Sent, never auto-sent.
- Package version 3.0.2. Live production still says 3.0.1 until Marco merges and deploys.

## 3.0.1, Dec 17, 2026 (live)

Merged Dec 17, 2026 in PR #25 (`be00949`) after Marco approved merge and deploy, a signed-in live check, and a production backup. Deployed the same day via the new manual GitHub Actions workflow (`72d58b0`, run 50004286005, success). Signed-out production checks after deploy: `/` 302, `/demo/` 200, `/api/state` 401, login shows 11 active bots copy and the demo link, demo bundle shows Open sample feed. Entries below were written while this was a preview candidate Dec 15 to 17, 2026.

Preview fixes from the Dec 15 audit. Marco confirmed Domain Expansion is private-use only for him, as his personal Serrano Signal dashboard for clients, projects and getting work done. The code repo is public. The app stays behind one password, with `/demo` on sample data.

- One bot count everywhere in current copy: 11 active bots, 16 scenery, 28 people with Marco. The unproven zero misses claim is removed from current copy. Historical changelog entries keep their original wording.
- Hook pill fits its text instead of stretching full width. Demo banner sits above Simulate work instead of covering it. Loading text leaves the accessibility tree after first draw.
- Demo feed pill says Open sample feed, with an aria-label that says sample data, not live, so the button says what clicking does.
- About panel no longer says the GitHub repo is private. It says the app is private for Marco and the code repo is public.
- Login page links to `/demo/` for anyone just looking.
- Package version bumped to 3.0.1 so the next deploy does not repeat the 3.0.0 version drift. Live production still says 3.0.0 until Marco merges and deploys.
- Batch 2, same preview: dashboard stale warning now fires from the last received sync even when no sync check was ever recorded, turns alert-colored, and says plainly that data is stale with the last sync time. The screenshot check regex was updated to match the copy it tests. CURRENT-STATE was trimmed: version history sections and the rollback museum moved out, history lives only in this changelog, current rules and contracts stayed. The approved weekly sync routine, its failure mode, and the stale warning as its alert are documented in CURRENT-STATE.
- Batch 3, same preview: screenshot suite harness fixes. Saved shots get a 60 s cap with CSS animations disabled, because slow software rendering timed out at 30 s and crashed the suite mid-desktop. Compass and R key checks wait for the glide to arrive instead of a fixed sleep. Desktop results so far: tag overlaps 0 at every orbit heading, tag turns never shown 0 and overlapping samples 0, tap tests pass, draws 55 to 66, compass and R key pass. Strict idle pixel checks still fail on desktop: tag text, state and position identical, but 348 tag-box pixels changed in 1 s, and reduce-motion idle regions changed 748 px. That failure is not caused by batches 1 or 2, which do not touch the scene, and it is not hidden by weakening the test. Full suite run under software rendering reached desktop lobby and offices, then timed out navigating to the intro-hold page at Playwright's 30 s default and never reached phone or demo. Navigation timeouts are now 120 s, matching the ready wait. The intro-hold page loads in about 1 s standalone, so that timeout was resource exhaustion after a long run, not a page failure. Phone and demo suite sections remain unverified in this environment, and the known phone orbit tap hang under SwiftShader is unchanged.
- Batch 4, same preview: idle pixel diff hunt closed. Root cause was three stacked things. Tag turns swap crowded tags by design every few seconds, screenshot capture under software rendering takes seconds so an idle pair is not 1 s apart in wall time, and the suite measured tag rects after the pair instead of through it. One real app bug fell out: Reduce motion did not stop tag turns. It does now, crowded tags stay put while Reduce motion is on. The suite samples tag state every 250 ms through the pair window and pixel-checks only tags identical in text, state and position at every sample, cutting out every rect a swapped or age-ticked tag occupied. Targeted verification on the local preview: idle pair 51 samples, 4 unstable tags excluded, 18,400 stable tag pixels checked, 0 changed. Reduce motion: 0 tag visibility changes over 12 s, idle plus stable tag diff 0 changed over 78,554 pixels, 1 unstable tag from a waiting age tick. Full suite phone and demo sections remain unverified in this environment.
- Batch 5, same preview: phone and demo suite sections verified. The suite takes an ONLY filter now: ONLY=phone runs the phone view, panel fit and phone demo; ONLY=demo runs just the public demo checks for every view. Phone run exit 0: idle stable-tag diff 0 changed, Reduce motion diff 0 changed, tag turns never shown 0 with 0 overlapping samples, tap and body tap pass, orbit tag overlaps 0 at every heading including 270 (the known SwiftShader tap hang did not recur), gestures pass, Reduce motion no-glide pass, round 2 and round 3 pass, lobby and offices draws 29 to 46, intro hold and skip pass, with-field meeting pass, panel fit 14 panels with 0 problems at 320, 360, 390 and 430 wide, phone demo pass. Demo-only run exit 0: desktop and phone demo pass, sample banner visible, 0 UUIDs in the page, real office 302 to login, /api/state 401 signed out. Desktop full suite still has not completed end to end in this environment; its sections passed individually across batches 3 and 4.
- Batch 6, same preview: desktop suite ran end to end with ONLY=desktop and completed every section including demo, 73 screenshots. Exit 1 on one check only: the with-field handoff walker was still walking at the suite's 30 s cap. Everything else green: idle stable-tag diff 0 changed, Reduce motion diff 0 changed, tag turns never shown 0 with 0 overlapping samples, tap pass, orbit tag overlaps 0 at every heading, compass and R key pass, round 2 and round 3 pass, lobby and offices draws 24 to 44, intro hold and skip pass, desktop demo pass. A targeted probe showed the handoff walk arriving at 30.4 s under software rendering, just past the cap, so the suite wait is now 90 s. The walk is the check, not the wall clock. A full desktop re-run with the longer cap has not been done yet.
- Batch 7, same preview: desktop re-run with the 90 s handoff cap crashed before reaching the handoff section, on a 60 s screenshot timeout at the office-08 shot after about 23 minutes of software rendering. Everything before that was green again: idle and Reduce motion diffs 0 changed, tag turns clean, tap pass, orbit overlaps 0, compass and R key pass, round 2 and round 3 pass. Saved shots now get a 90 s cap and one logged retry on timeout; a second failure still crashes the suite. Desktop exit 0 end to end remains unconfirmed in this environment.
- Batch 8, same preview: desktop re-run with screenshot retry crashed at the same place family, office-06, retry also timed out at 90 s. The renderer wedges after about 20 minutes of software rendering; it is not slow, it is stuck. Everything before the crash green again. The suite now recycles the browser context and logs in again before the lobby and offices sections, keeping every remaining check identical on a fresh renderer. Desktop exit 0 end to end still unconfirmed until a re-run with the recycle completes.
- Batch 9, same preview: desktop re-run with context recycle still wedged at office-04, retry timed out, process then hung to the 30 minute suite cap. The wedge is in the browser GPU process, not the context. The suite now closes and relaunches the whole browser before the lobby and offices sections, then logs in again. Desktop exit 0 end to end still unconfirmed until a re-run with the browser recycle completes.
- Batch 10, same preview: desktop re-run with whole-browser recycle wedged at office-04 again, retry timed out, process hung to the 30 minute cap. The office close-up screenshots intermittently wedge SwiftShader in this VM even on a fresh browser; earlier runs passed the same section. Every check before the crash green again. No further harness change: desktop exit 0 end to end needs a run on real GPU hardware, every desktop section has passed at least once across batches 3, 4, 6, 7, 8, 9 and 10, phone is fully green, demo is green on both views.
- Not in this candidate: signed-in live check, production backup, TOTP or per-bot token rollout, enabling the scheduled sync routine itself. Those need Marco present. The stale warning covers the gap until the routine is on.

## Domain Expansion Phase 1 (PR #22), Dec 14, 2026 (deployed)

The package version is still 3.0.0. It was not bumped, so the app still says 3.0.0.

### Deployed
- PR #22, Domain Expansion Phase 1, merged as `a3970d0` at 12:20 AM ET, Dec 14, 2026.
- Deployed from a clean archive of `a3970d0` at 12:28 AM ET, Dec 14, 2026, Cloudflare version `6e510ffe-1575-46ea-8dd9-37c5f36ed05e` (created `2026-12-14T05:28:43Z`). Previous live version `d426ecea-d8ec-4789-a649-6f5b4feb1334`.
- Before the deploy: `npm ci`, typecheck, unit tests and build passed.
- Checked LIVE after the deploy, signed out only: `GET /` 302, `GET /login` 200, `GET /dashboard` 302, `GET /demo/` 200 with `Content-Security-Policy` `style-src 'self'`, `GET /api/state` 401, `GET /api/waiting` 401. The live `/demo/` HTML and CSS matched the deploy build. The feed pill help text (`feed-pill-help`) is gone, and Sound and Reduce motion have no descriptions.
- LIVE demo in a browser: at 1280 and 768 px the status chips and the feed pill share one row, with no console errors, no failed requests and no sideways scroll. At 375 px the feed pill stays above the chips.
- Not checked live: the signed-in office. No production backup was taken.
- Rollback (needs Marco's OK): `npx wrangler rollback d426ecea-d8ec-4789-a649-6f5b4feb1334`.

## PR #23, Dec 14, 2026 (deployed, superseded by Phase 1)

### Deployed
- PR #23 merged as `9c3433e` at 12:09 AM ET, Dec 14, 2026. Deployed at 12:10 AM ET, Dec 14, 2026, Cloudflare version `d426ecea-d8ec-4789-a649-6f5b4feb1334`. Previous live version `70e8fb32-ad1d-4290-baa2-52f2a61d0c0e` (3.0.0, Dec 9, 2026).
- Phase 1 was deployed after this, at 12:28 AM ET, so PR #23's changes are part of what is live now.

## 3.0.0, Dec 9, 2026 (deployed, superseded on Dec 14, 2026)

Marco approved the merge and the deploy on Dec 9, 2026, 9:45 PM ET.

### Deployed
- Dec 9, 2026, 10:04 PM ET, master `5adf60e` (merge of PR #20), Cloudflare version `70e8fb32-ad1d-4290-baa2-52f2a61d0c0e`. Previous `4b2c80a5-2084-4987-b7d6-65fba4b7427b` (2.3.0). About on `/demo/` reads `3.0.0 (demo)`, last deploy Wed, Dec 9, 10:00 PM ET. Bundles from this build: office first load `80.21 kB` gzip plus three.js `140.64 kB`; dashboard load `34.60 kB` gzip of `40 kB`; `dashboard.html` `4,459 B` gzip of `5,500 B`. No secret, env var, config or storage change. The existing `SITE_PASSWORD`, `SESSION_SECRET` and `STATUS_TOKEN` bindings stayed, as did the `OfficeState` Durable Object and the `*/5 * * * *` cron.
- Checked LIVE after the deploy, signed out only: `GET /` 302 to `/login`, `GET /login` 200, `GET /dashboard` 302 to `/login?next=%2Fdashboard`, `GET /assets/dashboard-Cv20evLg.js` 302 to login (assets still run the worker first), `GET /demo/` 200 with strict `Content-Security-Policy` (`style-src 'self'`, no `'unsafe-inline'`) and About panel reading `3.0.0 (demo)` (`Last deploy Wed, Dec 9, 10:00 PM ET`), `GET /api/state`, `GET /api/waiting` and `GET /api/dashboard` 401, `GET /logout` 405 (`Allow: POST`), `POST /logout` without `Origin` 403, `POST /api/vitals` (signed out) 401; Playwright at `375x844` and `1280x800` on `/login` and `/demo/` reported zero console errors, zero page errors, zero failed requests and zero sideways scroll (`scrollWidth <= clientWidth`). Not checked live: anything signed in (the office roster counts, history, the About panel behind the password, the dashboard itself), and no production backup of `/api/state` and `/api/waiting` was taken, because that needs Marco's password.
- Rollback (needs Marco's OK): `npx wrangler rollback 4b2c80a5-2084-4987-b7d6-65fba4b7427b` returns the code to 2.3.0. No data step. Traffic moved at `2026-12-10T03:04:26Z` (Dec 9, 2026, 10:04:26 PM ET).

- **Office.** Simulate work is back on the private office. The bot list sits under the toolbar, with a sticky header and a close button, and the scene repaints when it opens or closes.
- **Dashboard, four tabs.** Today (your next steps, follow-ups, this week), Work (prospects and projects, as a board or a list), Messages, Scorecards. The phone bar is those four. The More sheet is gone.
- **Reference files** replace the Shelf tab. They open from the header menu and from search. Old links still land: `#overview`, `#pipeline`, `#prospects`, `#projects`, `#communications`, `#analytics`, and `#shelf` opens the files list.
- **Work board.** Five cards per column, then previous and next. The card title and its menu share one row.
- **Voice.** The page talks to you directly. One footer note says it never sends a message.

## 2.3.0, Dec 9, 2026 (deployed, superseded by 3.0.0)

Marco approved deploying 2.3.0 on Dec 9, 2026, 8:34 PM ET.

### Deployed
- Dec 9, 2026, 8:35 PM ET, master `efdaa5b` (merge of PR #19), Cloudflare version `4b2c80a5-2084-4987-b7d6-65fba4b7427b`. Previous `da3b4648-276b-4e87-8332-c80b8d138dcc` (2.2.2). Built from a clean `git archive` of `efdaa5b` after `npm ci`, `typecheck`, `test:unit`, `test:contrast`, `build` and `test:bundle` (office first load `79.92 kB` gzip + three.js `140.64 kB`; dashboard load `32.83 kB` gzip of `40 kB`; `dashboard.html` `4,597 B` gzip of `5,500 B`). No secret, env var, config or storage change.
- Checked LIVE after the deploy, signed out only: `GET /` 302 to `/login`, `GET /login` 200, `GET /dashboard` 302 to `/login?next=%2Fdashboard`, `GET /demo/` 200 with strict `Content-Security-Policy` (`style-src 'self'`, no `'unsafe-inline'`) and About panel reading `2.3.0 (demo)` (`Last deploy Wed, Dec 9, 8:35 PM ET`), `GET /api/state`, `GET /api/waiting` and `GET /api/dashboard` 401, `GET /logout` 405 (`Allow: POST`), `POST /logout` without `Origin` 403, `POST /api/vitals` (signed out) 401; Playwright at `375x844` and `1280x800` on `/login` and `/demo/` reported zero console errors, zero page errors, zero failed requests and zero sideways scroll (`scrollWidth <= clientWidth`). Not checked live: anything signed in (the office roster counts, history, the About panel behind the password, the dashboard itself), and no production backup of `/api/state` and `/api/waiting` was taken, because that needs Marco's password.
- Rollback (needs Marco's OK): `npx wrangler rollback da3b4648-276b-4e87-8332-c80b8d138dcc` returns the code to 2.2.2; no data step (the additive `vitals` table stays untouched). PITR reference `2026-12-10T01:35:42Z` (Dec 9, 2026, 8:35:42 PM ET).

### Beacons & `/api/vitals`
- **Both speed beacons are gone.** The dashboard beacon and office beacon (`src/beacon.ts`, its call after first draw) and the `web-vitals` dependency are removed. Office first load -3,363 B gzip.
- **`POST /api/vitals` now returns `410 Gone`** (`{ error: 'gone', detail: 'speed beacon was removed in 2.3' }`) behind session auth (`401` if unauthenticated). `GET /api/dashboard` no longer reads `vitals`, while the additive `vitals` SQLite table stays untouched so rollback to 2.2.2 remains safe.

### Security
- **POST-only same-origin `/logout`.** Non-POST requests to `/logout` return `405` (`Allow: POST`) and cross-origin requests return `403`, matching `/logout/everywhere` and `/dashboard/lock`. Both `index.html` and `dashboard.html` submit `<form method="post" action="/logout">` instead of a GET link.
- **Streamed body size `413` enforcement.** A bounded `readTextCapped` helper rejects declared `Content-Length > max` immediately with `413` and streams chunked requests without buffering past the cap, returning `413` consistently across `/api/status`, `/api/usage`, `/api/dashboard`, `/api/dashboard/check`, `/api/dashboard/goal`, `/api/dashboard/tap`, `/api/dashboard/followup-rule`, and `/api/dashboard/card*`.
- **Strict `style-src 'self'` CSP.** Removed `'unsafe-inline'` from `style-src` in `APP_CSP`; replaced all inline `style="..."` HTML attributes and `cssText` writes in `src/ui.ts`, `src/dashboard/view.ts`, `src/dashboard/main.ts`, and `src/dashboard/board-ui.ts` with CSS classes or CSSOM property writes.

### Changed
- **One header for the office and the dashboard** (`src/site-head.html`, `src/styles/header.css`, injected at build time): mark + "Serrano Signal" linking to `/`, an Office | Dashboard switch (44px, `aria-current="page"`), Search (label and Ctrl K from 1100 px, icon only below) and a 44x44 Menu (Theme, Settings, About, Sign out; the dashboard menu adds Refresh now). 56 px high under 720, 64 from 720; gutters 16 and 24 (compact below 360 px so 320 px viewports never overflow); no divider. Phones keep the Dashboard link in the office header and the dashboard bottom bar as it was. Sign out stays hidden on `/demo`.
- **Analytics folded into Scorecards (7 dashboard tabs).** Moved the "Revenue collected" / stretch-goal card (`Edit goal`) into `Scorecards` and removed the `Analytics` tab (and its More-sheet entry and `#i-an` sprite symbol). Overview's revenue KPI falls back to `Scorecards`, and `#analytics` hashes redirect to `#scorecards`.
- **Shared CSS tokens consolidated** in `src/styles/tokens.css` (`--c-surface`, `--c-tray`, `--c-ink-2`, `--c-muted`, `--c-dk-surface`, `--c-dk-tray`, `--c-dk-ink-2`, `--c-dk-muted`, `--c-dk-accent`) and referenced across `src/style.css`, `src/dashboard/dashboard.css`, and `src/styles/header.css`.
- **Office at 600 to 1099 px:** panels (menu, search, settings, About, bot list, Latest) stay inside the gutters; the state chips are one non-wrapping 52 px row that scrolls, with a 24 px fade only on the side that has hidden chips, "Clear filter" first, the pressed chip scrolled into view (instant under reduced motion) and a polite "Showing No update, 4 bots" line.
- **Floor lettering follows the room lighting:** its own unlit layer (`labelAtlas`), dark ink (`#1F1B18`) by day and light ink (`#EFE7DA`) after hours (one extra draw call), rendered at weight `700` (using preloaded `satoshi-700.woff2`) with tighter tracking on narrow rugs (`OPERATIONS`, etc.) for stronger contrast margin.
- **Needs you rows under 720 px:** the name on its own line (2 lines at most, no ellipsis), then what, status and date; Log is 44x44 on the right. 720 and up keep one 64 px row.
- **Accessibility:** wrapped the office scene and overlays in a `<main class="stage">` landmark in `index.html` (eliminating the pre-existing axe `region` violation) while keeping `<h1 id="site-name" class="sr-only">Domain Expansion</h1>` unchanged.
- **Phone 4x-CPU startup budget:** compacted `labelAtlas` packing in `src/scene/textures.ts` and trimmed redundant mid-build `pause()` yields in `src/scene/world.ts`.

### Verification (offline local build)
- `npm run typecheck`, `npm run test:unit`, `npm run test:contrast`, `npm run build`, `npm run test:bundle`: all pass.
- Bundles: office first load `79.92 kB` gzip + three.js `140.64 kB` (budget `95 kB`); dashboard load `32.83 kB` gzip (budget `40 kB`, margin `7.17 kB`); `dashboard.html` `4,597 B` gzip (cap `5,500 B`, margin `903 B`).
- Perf budget (`npm run test:budget`): **63 draws** (`< 100`), worst 4x-CPU phone load **2,110 ms** (`<= 3,000 ms`; office `2,101 / 2,110 / 1,977 ms`, demo `1,889 / 1,812 / 1,956 ms`).
- API suites (fresh local `wrangler dev`): `test-local-api.mjs` 20/20, `test-dashboard-api.mjs` 38/38, `test-board-api.mjs` 15/15.
- Playwright suites: `shots-2.0.mjs` 96/96, `shots-2.1.mjs` 297/297, `shots-2.2.mjs` 729/729, `shots-2.3.mjs` + `shots-2.3-header.mjs` all passed, plus 320 px fit and landmark/CSP checks.

## 2.2.2, Nov 29, 2026 (deployed, superseded by 2.3.0)

Marco approved the merge and the deploy on Nov 29, 2026, 1:21 PM ET.

### Deployed
- Nov 29, 2026, 1:22 PM ET, master `f503f37` (merge of PR #17), Cloudflare version `da3b4648-276b-4e87-8332-c80b8d138dcc`. Previous `4505544c-92de-41a0-a039-21f84ad7ea36` (2.2.1). Built from a clean `git archive` of `f503f37` after `npm ci`, typecheck, unit (18/18), contrast, build and the bundle check (40,851 of 40,960 bytes). No secret, env var, config or storage change. Records: `/workspace/audit/v2.2.2-deploy/` (outside the repo).
- Checked LIVE after the deploy, signed out only: `/` 302 to `/login`, `/login` 200, `/dashboard` 302 to the unlock page (`/login?next=%2Fdashboard`, 200), `/demo/` 200 with its About panel reading 2.2.2 (demo), `/api/state`, `/api/waiting` and `/api/dashboard` 401; no console errors, no failed requests and no sideways scroll on those pages at 375 and 1280 px. Not checked live: anything signed in (the office roster counts, history, the About panel behind the password, the dashboard itself), and no production backup of `/api/state` and `/api/waiting` was taken, because that needs Marco's password. `/demo` has no dashboard tabs, so the arrow-key focus fix was checked offline only (shots-2.2 on a local build, 784/784).
- Rollback (needs Marco's OK): `npx wrangler rollback 4505544c-92de-41a0-a039-21f84ad7ea36` returns the code to 2.2.1; no data step. PITR reference 2026-11-29T18:22:05Z (1:22:05 PM ET).

### Fixed
- **Arrow keys on the dashboard tabs.** ArrowLeft, ArrowRight, Home and End selected the next tab, but the redraw then moved focus to the panel, so a second arrow press did nothing. Focus now stays on the newly selected tab (found in the offline checks after the 2.2.1 deploy; it was in 2.2.0 too). `scripts/shots-2.2.mjs` checks it at 768 and 1280 px in every theme. Dashboard bundle 40,851 of 40,960 bytes gzip (2.2.1: 40,834).

## 2.2.1, Nov 29, 2026 (deployed, superseded by 2.2.2)

Small fixes from Frieren's recheck of 2.2.0 (`/workspace/audit/dashboard-2.2-plan/frieren-recheck-2.2.0-a4f492e.md`, outside the repo), routed by Killua. Frieren's 2.2.1 recheck of `d85c404` passed with no must-fix; Marco approved the merge and the deploy on Nov 29, 2026, 11:59 AM ET.

### Deployed
- Nov 29, 2026, 12:04 PM ET, master `166b7ac` (merge of PR #15), Cloudflare version `4505544c-92de-41a0-a039-21f84ad7ea36`. Previous `7194f048-fffb-4dbe-9d28-00bdd5f79236` (2.2.0). Built from a clean `git archive` of `166b7ac` after `npm ci`, typecheck, unit (18/18), contrast, build and the bundle check (40,834 of 40,960 bytes). No secret, env var, config or storage change. Records: `/workspace/audit/v2.2.1-deploy/` (outside the repo).
- Checked LIVE after the deploy, signed out only: `/` 302 to `/login`, `/login` 200, `/dashboard` 302 to the unlock page (`/login?next=%2Fdashboard`, 200), `/demo/` 200 with its About panel reading 2.2.1 (demo), `/api/state`, `/api/waiting` and `/api/dashboard` 401; no console errors, no failed requests and no sideways scroll on those pages at 375 and 1280 px. Not checked live: anything signed in (the office roster counts, history, the About panel behind the password, the dashboard itself), and no production backup of `/api/state` and `/api/waiting` was taken, because that needs Marco's password. The dashboard checks Frieren could not see in shots (the tab row scrolled to its end at 768, keyboard focus on a trailing tab, forced colours at 720 to 1099 px, an empty Area) were checked offline on a local build of `166b7ac`.
- Offline results (local build of `166b7ac`): scrolled to the end at 768, the last tab ends where the fade begins (clear of it); Tab-key focus on Projects keeps its ring clear of the fade, and on Shelf (the last tab) the ring's right edge reaches 4 to 5 px into the 32 px fade but stays visible; in forced colours at 720, 768, 1024 and 1099 px the row scrolls, fades at its end and the selected tab is Highlight, with no page scroll; a prospect with no Area shows "Not recorded" at 375 and 1280 px.
- Rollback (needs Marco's OK): `npx wrangler rollback 7194f048-fffb-4dbe-9d28-00bdd5f79236` returns the code to 2.2.0; no data step. PITR reference 2026-11-29T17:03:55Z (12:03:55 PM ET).

### Fixed
- **Delete… had a grey fill on phones** (Frieren's must-fix, P2). The button hover fill stuck after a tap, so in the Log 2x2 Delete… looked like a fourth status. `.btn:hover` now applies only under `@media (hover: hover)`; Delete… keeps no fill.
- **The tab row at 720 to 1099 px clipped "Communications" mid-word.** The row still scrolls (the page doesn't), but its end now fades over 32 px, with end padding so the last tab scrolls clear of the fade. At 1100 px and up all 8 tabs fit and there is no fade.
- **Area** falls back to "Not recorded" instead of an em dash on prospect cards, matching confidence (Frieren's P3-3 leftover).

### Tests
- `scripts/shots-2.2.mjs` checks that Delete… has no fill at 375, 768 and 1280 in every theme (forced colours aside), and that the tab row fades where it scrolls and has no fade where it fits.
- Dashboard bundle 40,834 of 40,960 bytes gzip (2.2.0: 40,757).

## 2.2.0, Nov 29, 2026 (deployed, superseded by 2.2.1)

Dashboard 2.2: a board Marco can work on, prospects he can scan, syncs that ask first, brief claims that say whether a browser checked them, and real-device speed numbers. Approved by Marco on Nov 28, 2026, 10:32 PM ET (option (b): Levi builds it and opens one PR, no merge or deploy). Scope: `/workspace/audit/dashboard-2.2-plan/LEVI-ENGINEERING-SCOPE.md` and `frieren-design-direction.md` (outside the repo). Reasons: [decisions/0006](decisions/0006-dashboard-2.2.md).

### Deployed
- Nov 29, 2026, 11:14 AM ET, master `097c837` (merge of PR #13, approved by Marco Nov 29, 11:12 AM ET), Cloudflare version `7194f048-fffb-4dbe-9d28-00bdd5f79236`. Previous `a9224265-9d82-46d5-860c-7a14cde45b0f` (2.1.0). Built from a clean `git archive` of `097c837` after `npm ci`, typecheck, unit (18/18), contrast, build and the bundle check (40,757 of 40,960 bytes). No secret, env var or config change. Records: `/workspace/audit/v2.2-deploy/` (outside the repo).
- Checked LIVE after the deploy, signed out only: `/login` 200, `/dashboard` 302 to the unlock page (`/login?next=%2Fdashboard`, 200), `/demo/` 200 with its About panel code at 2.2.0, `/` 302 to `/login`, `/api/state`, `/api/waiting` and `/api/dashboard` 401; no console errors, no failed requests and no sideways scroll on those pages at 375 and 1280 px. Not checked live: anything signed in (the office roster counts, history, the About panel behind the password, and the dashboard itself, its board and Log), and no production backup of `/api/state` and `/api/waiting` was taken, because that needs Marco's password.
- Rollback (needs Marco's OK): `npx wrangler rollback a9224265-9d82-46d5-860c-7a14cde45b0f` returns the code to 2.1.0. The 2.2 tables are additive and 2.1 ignores them, so no data step; PITR reference 2026-11-29T16:13:44Z (11:13:44 AM ET).

### Added
- **Pipeline board** (Prospects and Projects). Stages come from config (`src/board.ts`): prospects To review, Recommended, Reaching out, Closed; projects Proposal, Active (Paused shows as a chip), Done. Phones show one column with a stage pill switcher (the pills are drop targets), 768 px two columns, 1280 px all columns. Move a card by mouse drag, a 300 ms touch long-press, the keyboard (Space lifts, arrows pick a column, Space or Enter drops, Escape cancels) or its "Move to…" menu (arrows and Enter). A column with two statuses (Closed, Done) asks which one. Pointer Events only, no drag library. The drop target is shown by a fill, not an accent border.
- **Edit** a card's fields (prospects: area, note, confidence; projects: client, value) and **Undo** any move or edit from the toast. A failed save leaves the card where it was and says "Couldn't move <name>. Try again." with focus on Retry.
- **Permanent delete** behind a dialog that names the item ("Delete <name>?", Cancel focused; a bottom sheet on phones, a centred dialog from 720 px). It removes the item's board changes, its synced text and every tap logged on it, so the totals drop; Marco confirmed this scope on Nov 29 ("Delete removes everything logged on the item"). The confirm says so: "This removes it and everything logged on it, not just Paid and Hours. Totals drop to match. You can't undo this." It can't be undone. A later sync that still lists the item does not bring it back; the board says "Deleted here, still in the files".
- **Conflicts.** When the brief changes a field after Marco moved or edited it, the card carries "Needs your call" and the drawer compares "Dashboard says" with "The brief says": "Keep the dashboard" or "Keep the brief" (filled buttons, 44 px). Needs you says it in one sentence: "Your change and the brief disagree. Open the card on the board". Conflicts also show in Needs you.
- **Prospects page** per Frieren: a sticky search and filter chips, groups by status, cards on phones (two columns from 720 px) and a lean table grid at 1280 px, sorted by confidence then newest.
- **Brief browser check.** `scripts/verify-links.mjs` opens a brief's site in Playwright at 390 and 1280 px, looks only at visible controls, and blocks every non-GET request. A blocked or walled site reads "Could not check", never "broken". The brief's `check` field shows on the card and in the drawer as "Brief checked", "Unverified claim" or "Could not check".
- **Sync that asks.** `sync-dashboard.mjs --if-changed` hashes the snapshot (generatedAt aside) and calls `POST /api/dashboard/check`. Unchanged: the check time is recorded (so quiet days don't look stale) and nothing is posted. Changed: one "Data changed … OK to sync?" item in Needs you, and the script holds until Marco taps "OK to sync". `OFFICE_SYNC_UNATTENDED=1` would skip the ask; it is off by default.
- **Drop guard** in the Worker: a sync that drops a kind by more than 25% (from 4 rows up), or to 0 from 3 or more, gets 409 and a "Big drop held" item in Needs you ("Confirm the drop" or "Keep the old data"). It posts only after Marco confirms that exact drop and the post carries the matching `x-sync-confirm`.
- **Stale line.** "No sync check since …" after 26 h on weekdays, 74 h across a weekend.
- **Speed beacon (removed again in 2.3, both pages).** web-vitals 6.2.3 on the office (lazy) and the dashboard: LCP, INP, CLS, load and the office's draws go to `POST /api/vitals` (a session, same-origin JSON under 1 KB, numbers only, 10 a minute). The Durable Object keeps 200 rows; Analytics shows the last 10 per page as "Speed on your devices". `/demo` has no beacon code and never reaches the route.
- **Navigation and buttons** (Frieren's button and icon spec, Marco's picks of Nov 29). Every tab has a small inline SVG icon (one sprite in `dashboard.html`, simplified from Lucide, ISC; `currentColor`, no icon library). The selected tab is a Charcoal pill in light and an Off-White pill in dark. Tab counts are a neutral number; Overview adds a small terracotta dot and "need you" for screen readers. Under 720 px the tabs become a bottom bar: Overview, Pipeline, Prospects, Communications and More, where More is a sheet with Analytics, Scorecards, Projects and Shelf. One button system: every button has a 1 px neutral boundary and is at least 44 px; primary is terracotta with a Charcoal label; the delete confirm is Charcoal in light and Off-White in dark; pressing scales to 0.98 unless reduced motion is on; forced colours use Highlight for selected.
- **Log panel 2x2:** Sent, Replied, Follow-up needed and "Delete…" (a trash icon, accent text, no fill) as 56 px tiles. Delete… opens the same permanent-delete confirm ("Delete for good"; it removes the item and everything logged on it). It shows only on prospects and projects, the items the delete endpoint supports; a message's Log has no Delete… (deleting messages needs a Worker change that isn't approved).
- **Endpoints:** `POST /api/dashboard/card`, `/card/<id>/undo`, `/card/delete`, `/sync/<id>` (step-up, same-origin JSON, card 30 and sync decisions 20 a minute, client ids with 409 on reuse); `POST /api/dashboard/check` (shared token, 6 a minute); `GET /api/board-changes` (bearer: the shared token, Yor or Kurapika; other bots 403; 6 a minute); `POST /api/vitals`.
- **Storage (additive):** `card_log`, `card_deleted`, `sync_ask` and `vitals` tables in the Durable Object (`CREATE TABLE IF NOT EXISTS`); `meta` gains `syncHash` and `syncCheckAt`. No table or column is dropped.

### Fixed
- **Layout shift on load (CLS).** The "Example data" banner was inserted into the header when the data arrived, pushing `main` and the footer down: about 0.74 at 1280 px and 0.76 to 0.87 at 375 and 768 px in desktop-mode loads, on master and this branch alike (pre-existing). The banner now renders inside the panel and the panel reserves the viewport height, so nothing moves: 0 to 0.001 at every width. The beacon's CLS matches the browser's own measurement.
- Frieren's and Killua's review: Speed rows are labelled stacked rows under 720 px (the "over" note stays with its value), the delete confirm is a bottom sheet on phones and fits at 375x667 with its buttons on screen, the drop target is a light terracotta fill (Highlight in forced colours), conflict buttons have their own fill (Highlight in forced colours), the stage pills wrap at 375, the Needs your call line sits inside the card padding, a failed move keeps focus on Retry, and Analytics no longer scrolls sideways at 768.
- Copy: "Not recorded" for a missing confidence; empty board: "Nothing in the pipeline yet. Briefs show up after the next sync."; a card being moved dims and says "Saving…"; the current stage in Move to is a filled pill.

### Changed
- Every tab, the theme toggle, card links and "Edit goal" are at least 44 px; no page scrolls sideways at 375, 768, 1280 or 1440 px (Analytics had a chart grid that did at 375 and 768).
- The old read-only kanban is replaced by the board; the phone uses the pill switcher instead of a sideways scroll.
- `scripts/test-bundle.mjs` counts every chunk a page can load (lazy ones too) and the build no longer adds the module-preload polyfill.
- **Cut 2 for the 40 kB budget** (Marco's pick, Nov 29, relayed by Killua at 10:16 AM ET): Ctrl K / Cmd K / "/" now searches items only (prospects, messages, projects, scorecards, files); its commands (Go to tab, Edit goal, Edit rule, Refresh, theme, Show test rows, Lock) are gone, and each still has its own button on the page. The goal and follow-up rule dialogs no longer list past changes; every change is still stored (`goal_log`, the follow-up rule rows). Measured saving: 528 bytes gzip. The other options were the speed panel (496) or all of Ctrl K (1,325).
- Moves are not optimistic: the card moves when the office says it saved. The page no longer pre-checks Hours and Paid input; the Worker's checks (unchanged) answer with the same messages. Both keep the dashboard under its 40 kB budget.

### Unchanged
- `src/team.ts` and the lanes. Nothing on the site sends a message. No new secrets or services. New cards are not in scope.

### Tests added
- `scripts/test-board.mjs` (21: the board model, three-way merge, card store and delete cascade on node:sqlite, the guard edges, the stale rule, vitals parsing, reader access, the sync decision). `scripts/test-board-api.mjs` (16, local wrangler: auth, step-up, Origin, 415/413/400/404/405/409, rate limits, delete cascade and totals, board-changes 401/403, the check and the guard, vitals, /demo). `scripts/test-verify-links.mjs` (7, local fixtures only). `scripts/shots-2.2.mjs` (761 checks and 218 shots in `/tmp/office-shots/2.2/`, including reduced motion, the failed-move Retry toast, the Cancel focus ring, a Paused project, the empty and filtered-empty boards, and the delete sheet at 375x812 and 375x667).
- Dashboard bundle 39.80 kB gzip of 40 kB (40,757 of 40,960 bytes) with the fixed check, after the nav and button work and cut 2; the tabs, bar, More sheet and icon sprite are static HTML (`dashboard.html` is not in the budget; the source grew from 3,992 to 4,888 bytes gzip, 4,945 as built) (master 30.90 kB with the same check).

## 2.1.0, Nov 25, 2026 (deployed, superseded by 2.2.0)

One-tap logging on `/dashboard`: Marco records what happened (Sent, Replied, Follow-up needed, Hours, Paid) with one tap, and the dashboard blends it with what the bots synced. Approved by Marco on Nov 24, 2026, 6:34 PM ET ("Approve, build all at once"), with question 3 corrected: Kurapika owns prospect briefs only, Yor keeps outreach drafts, follow-ups and client replies, and the office roster's lanes do not change. Scope: `/workspace/audit/dashboard-2.1-plan/SCOPE.md` (outside the repo). Reasons: [decisions/0005](decisions/0005-one-tap-logging.md).

### Deployed
- Nov 25, 2026, 2:23 PM ET, master `bd2d241` (merge of PR #10), Cloudflare version `a9224265-9d82-46d5-860c-7a14cde45b0f`. Previous `fd703224-f320-40cd-8f62-771e60ce4f4a` (2.0.0). Records: `/workspace/audit/v2.1-deploy/` (outside the repo).

### Added
- **Log button** on every prospect, message and project row and on Needs you items. A sheet (bottom sheet on phones, centered from 720 px) offers the taps that fit the item: Sent, Replied, Follow-up needed for messages and prospects; Sent, Replied, Paid for proposals; Hours and Paid for other projects. Hours in quarter hours with the week's running total against the scorecard's plan; Paid in whole dollars with a date up to today.
- **Undo.** A 10 s toast with Undo after every tap (it stays while focused), and Undo any time in the item's "Your log" in the drawer. Undo marks the tap undone; nothing is deleted.
- **Merge with the files.** The tap wins unless the file was updated on a later day and is further along. Rows say "logged by you". Taps on items a sync drops show as "Logged, not in files".
- **Funnel, KPIs and revenue.** Weeks with taps count the taps, other weeks count the scorecard, never both; marked "logged" (plus "earlier unknown" when the chain has an unknown). Logged hours replace that week's used hours. The first Paid per client counts toward Clients acquired. The revenue chart says when it includes Paid taps, and still "not a forecast". A week with taps and no scorecard file gets its own row.
- **Follow-up due** right after Needs you: anything Marco marked Sent with no Replied or Done after 5 business days (editable 1 to 30, "Edit the rule", also in the palette), and anything marked Follow-up needed at once. Replied, Snooze 3 days, Done.
- **Endpoints:** `POST /api/dashboard/tap`, `POST /api/dashboard/tap/<id>/undo`, `GET/PUT /api/dashboard/followup-rule` (step-up, same-origin, JSON under 2 KB, 30 and 20 a minute) and read-only `GET /api/followups` for bots (bearer only, no bodies, no test rows). The 9 AM reminder routine is not created; Marco sets it up after the merge.
- **Storage:** `tap_log` and `followup_rule` tables in the Durable Object (`CREATE TABLE IF NOT EXISTS`, nothing dropped).

### Design review fixes (Frieren, Nov 24, 2026)
- One status chip per row: the winner of the merge. When your tap won, a visible "logged by you" follows it, and one short line says what the file says ("File: Draft prepared.") when they differ. No more screen-reader-only label.
- One term: the page says "Follow-up needed" everywhere (chips, filters, charts, drawer, palette, Needs you). Files still say "Follow-up required"; only the words on screen change.
- Phones stack Hours and Week (and Amount and Paid on) full width below 720 px, so the week label is never clipped.
- Analytics intro: "Charts use synced facts plus what you log here."
- "Edit the rule" has a 44 px target. The funnel mark reads "Logged by you" or "Logged by you. Earlier weeks unknown." The scorecard history marks the weeks your taps count in.

### Architecture review fixes (Levi, Nov 24, 2026)
- **No double taps.** Save in the Hours and Paid forms stays disabled while the request is out. Every tap carries a `clientId` made on the page; the office keeps it in a unique column, and a repeat with the same id returns the first tap (`duplicate: true`) instead of logging twice. The same id for a different tap is 409. A request that never got through keeps its id, so trying again is safe.
- **Nothing old is lost.** The page still lists the newest 2,000 taps, but every live tap counts: the Worker sums older Paid (per item and day), Hours (per item and week) and Sent/Replied (per item and hour) in SQL, plus the newest status tap of each kind per item, and sends them as `tapsOlder`. Revenue, Clients acquired, hours, statuses and Follow-up due match a run over every tap (tested with 2,600).
- **Orphans keep their names.** Each tap stores the item's title at tap time; "Logged, not in files" shows "Project: Portfolio refresh", or a tidied id for older taps.
- **Paid dates** must be within the last 12 months, on the page and in the Worker.
- **Rate limit first.** A tap is counted against the limit before the office reads the snapshot or checks that the item was synced.
- **`GET /api/followups`** is limited to 6 a minute and reads only with the shared token or Yor's own token; other bot tokens get 403.
- **Test fix.** The 429 tests in `test-local-api.mjs` start a burst only with room left in the clock minute; a burst across a minute boundary was split over two windows. The limiter is unchanged.
- **Schema (additive):** `tap_log` gains `title` and `client_id` (`ALTER TABLE ... ADD COLUMN`) and a partial unique index on `client_id`. 2.0 never reads `tap_log`, so a rollback stays safe.

### Recheck fixes (Levi, Nov 24, 2026)
- **The Worker loads without Yor.** Yor's bot id is looked up with `ownerBotIdOf` (`?.botId`, else null). If Yor is renamed or removed from the roster, `GET /api/followups` reads with the shared token only and every bot token gets 403.
- **A repeat must match.** A reused `clientId` counts as the same tap only with the same item, kind and values (hours and week, amount and date). Snooze compares item and kind only, since the Worker sets its end date. Anything else is 409.
- **Migration errors show.** `tap_log` reads `PRAGMA table_info` and adds only the columns it lacks; a failing `ALTER TABLE` now throws instead of being ignored.
- **Paid dates go back one calendar year in ET** (Nov 24, 2026 back to Nov 24, 2025), not 365 days; Feb 29 goes back to Feb 28. The same rule sets the date field's minimum on the page.

### Unchanged
- The office roster and its lanes (`src/team.ts`). Nothing on the site sends a message. No new secrets.

### Tests added
- `scripts/test-taps.mjs` (43: parsing, ET days and business days, merge ranks, the blend, follow-up due, snooze, orphans, the payload). `test-dashboard-api.mjs` 2.1 section (8: auth and step-up, 403/415/400/404/405, tap and undo, hours, paid, snooze, the rule, `/api/followups`, a sync keeps taps, the 30 a minute limit). `scripts/shots-2.1.mjs` (browser checks and review shots in `/tmp/office-shots/2.1/`, including reduced motion, the funnel and scorecard marks, empty Follow-up due, Nothing logged yet, and Logged, not in files).
- `scripts/test-tap-store.mjs` (7: the tap SQL on node:sqlite, the additive schema and missing-column migration, client ids and value matching, 2,600 taps against the 2,000 cap).
- Dashboard bundle 30.8 kB gzip of 40 kB (2.0: 23 kB).

## 2.0.0, Nov 24, 2026 (deployed, superseded by 2.1.0)

### Deployed
- Nov 24, 2026, 5:59 PM ET, master `89806f6` (merge of PR #9), Cloudflare version `fd703224-f320-40cd-8f62-771e60ce4f4a`. Previous `4ade67c0-c5db-4469-a550-b33531ad7323` (1.8.1). Records: `/workspace/audit/v2.0-deploy/` (outside the repo).

### Built (branch `feature/2.0-dashboard`)

Dashboard 2.0: `/dashboard` becomes the morning desk. A second lock in front of it, every row opens the real file the bot wrote, an ops layout with charts, an editable revenue goal, and a read-only shelf of the files already on the box. Approved by Marco on Nov 16, 2026 ("implement all phases 0 to 4", charts, "fix all the risks and unknowns", and "make it so that i can also edit the $5,000 goal"). Production stays 1.8.1 until Marco approves a merge and a deploy. Plan: `/workspace/audit/dashboard-2.0-plan/PLAN.md` (outside the repo). Reasons: [decisions/0004](decisions/0004-dashboard-2.0.md).

### Phase 0, docs
- CURRENT-STATE matches production (1.8.1 live, version ids, rollback target).

### Phase 1, access
- **Dashboard step-up.** The site cookie (7 days) still opens the office. `/dashboard` and every `/api/dashboard*` call also need a separate dashboard cookie (`vo_dash`, HttpOnly, SameSite=Lax, Secure on https) that lasts **8 hours**, set at `/dashboard/unlock` by typing the password again. Shares the login lockout (10 fails per IP in 15 min). Deep links (`#comm:...`) survive the unlock. "Lock the dashboard" clears only that cookie.
- **Log out everywhere.** A session version in the Durable Object. `POST /logout/everywhere` bumps it, so every site and dashboard cookie on every device stops working at once. 1.x cookies keep working until the first revoke.
- **Optional second factor (off).** TOTP (RFC 6238, 6 digits, 30 s, one step of skew, no replay) plus 10 one-time recovery codes whose SHA-256 hashes are a secret. Turns on only when Marco sets `TOTP_SECRET` and `TOTP_RECOVERY` (`node scripts/totp-setup.mjs`). Not set by this build.
- **Optional per-bot tokens (off).** `BOT_TOKENS` (`<botId>=<token>` pairs): a bot token pushes status only for its own id, never the dashboard. `REQUIRE_BOT_TOKENS=1` later retires the shared token for `/api/status`. Rollout needs Marco's OK. Not set by this build.

### Phase 2, clickable work
- **Snapshot version 2.** Each row says whether it has text (`hasBody`); the sanitized text of the brief, draft, proposal or scorecard behind it is stored per item in a new `dashboard_body` table, never in git. Version 1 snapshots already stored are upgraded on read.
- **Detail drawer.** Every row, card and KPI with a source opens it: a side panel on desktop, a full-height sheet on phones, native `<dialog>` (focus stays inside, Esc closes, focus goes back to the row). Shows the facts, a note on what the text is ("It has not been sent unless you sent it. Chat history isn't synced."), then the text from `GET /api/dashboard/item/<kind>:<id>`, loaded when opened. No text: "No text was synced for this item. Nothing is made up to fill the gap." Deep links: `/dashboard#comm:<id>`.
- **Strict sanitizing, twice** (`src/dashboard-sanitize.ts`, in the sync script and again in the Worker): emails, phone numbers, street addresses and PO boxes, card-like numbers, keys and tokens go; any line naming a password, token or secret goes entirely; links survive only as https to the prospect's own site or the repo, without query strings (any other link keeps only its host, as text); control and invisible characters go; 48,000 characters per text with a note when cut. The drawer renders text with its own escaper (headings, lists, tables, bold, code), never `innerHTML` of raw text.

### Phase 3, ops layout and charts
- **Overview order:** Needs you, then a KPI strip (revenue collected vs the stretch goal, prospects in play, waiting on you, open work, hours when a scorecard records them), revenue and pipeline charts, the weekly funnel.
- **Pipeline** tab: a kanban by stage (scrolls sideways on phones). **Analytics** tab: five hand-written SVG charts (revenue vs the goal, funnel by stage, pipeline by stage, message status mix, scorecard trend). Series differ by pattern as well as color, values are printed as text, every chart has "Show the numbers" with a real table, and unknown is a hatched gap labelled Unknown, never 0. The trend waits for two scorecards.
- **Search and commands:** Ctrl K / Cmd K (or `/`) opens a palette that searches every row, file and command (tabs, refresh, theme, edit the goal, lock).
- **Editable revenue goal.** Defaults to $5,000 by Jun 30, 2027. "Edit goal" (overview, revenue chart, palette) opens a dialog; `PUT /api/dashboard/goal` (needs the step-up, same-origin, JSON, whole dollars 1 to 1,000,000, a real date from 2000 to 2100, 20 a minute) saves it in the Durable Object and appends to `goal_log` (last 200 kept, last 20 shown as the change log). Every KPI, chart and line that names the goal reads it, and each still says "stretch target, not a forecast".

### Phase 4, freelancer shelf
- **Shelf** tab: read-only cards for the files already on the box (`/workspace/strategy/*.md` and the briefs), grouped as Pitch and pricing, Proposals and scope, Payments, Scorecards, Prospect briefs, Other. Each opens in the drawer. "No invoices or payments live here."
- **Notes and checklist** on this device only (`localStorage`, never synced, never sent).

### Fixed during the 2.0 build
- Phone: the tab counts' screen-reader text made the whole page scroll sideways at 390 px (the layout viewport grew to 849 px). The phone header buttons no longer cover the "Dashboard" title; on narrow phones they drop below the brand. The Search button kept its name only on desktop; it is now "Search and commands" everywhere, and Office gets an icon with a name.
- Focus returns to "Edit goal" after saving the goal. The overview funnel bars are running totals scaled to known totals only.
- `scripts/sync-dashboard.mjs`: if the office still runs 1.8.x (it answers "version must be 1" or "under 256 KB"), the same rows are sent as version 1 without texts, so a sync before the deploy keeps working.

### Unchanged
- The 3D office and `/demo`: no office source file changed; the office first load is the same bytes as 1.8.1 (78.8 kB gzip plus three.js 140.6 kB). The dashboard bundle has no three.js (`npm run test:bundle`).
- Nothing on the site sends a message, approves anything or creates an invoice.

### Tests added
`scripts/test-dashboard-2.mjs` (v2 ingest, goal parser, charts, drawer renderer, tabs, shelf, sync fallback), `scripts/test-sanitize.mjs`, `scripts/test-auth.mjs` (step-up, revoke, TOTP vectors, recovery codes, bot tokens), `scripts/test-bundle.mjs` (office and dashboard bundles stay apart), new cases in `scripts/test-dashboard-api.mjs` (item text, goal, step-up, lock, log out everywhere, TOTP and bot tokens when throwaway values are in `.dev.vars`), `scripts/shots-2.0.mjs` (browser e2e plus review shots, desktop and phone, light, dark, high contrast and forced colors, to `/tmp/office-shots/2.0/`), and the dashboard contrast pairs for charts and the tab pill in `scripts/contrast.mjs`.

## 1.8.1, Nov 16, 2026 (deployed, superseded by 2.0.0)

Dashboard chrome: drop the highlighted borders that made the page look over-outlined.

### Deployed
- Nov 16, 2026, 7:27 PM ET, approved by Marco ("i approve"). PR #8 merged as `a9d0073`. Cloudflare version `4ade67c0-c5db-4469-a550-b33531ad7323` at 100%; previous `776f230e-e88a-4fc4-8d8e-fc1b16c961b4` (1.8.0). 26/26 HTTP checks, history intact (10/10 rows), real dashboard data present, light and dark on desktop and phone. Rollback not run.

### Changed
- **No accent or card borders on `/dashboard`.** The terracotta left bar on "Needs you", the colored active-tab underline, outlined cards, pills, buttons and filter chips, hover border highlights, the dashed test-badge outline, and card shadows are gone in light and dark. Hierarchy comes from spacing, type weight and soft background tone (filled surfaces, selected tabs as the same filled pill on desktop and phone, selected filter chips as a solid ink fill). Neutral hairline separators stay between list and table rows, under the tab bar and above the footer.
- **Accessibility kept.** Keyboard focus is still an outline-offset ring on `:focus-visible` only. High contrast (`prefers-contrast: more`) and forced colors keep plain ink or CanvasText separators so cards, chips and fields stay legible when tints drop out. `npm run test:contrast` also checks input and select borders at 3:1 (WCAG 1.4.11).
- Version 1.8.1. Office 3D page and dashboard data logic are unchanged.

### Fixed
- **Field borders (WCAG 1.4.11).** Inputs and selects (prospect search, scorecard week select, and any other form field) keep a 1px `--control-line` border at 3:1 or better against the page and the field fill in light, dark and high contrast. Cards stay borderless.
- **Desktop selected tab.** The active tab uses the same filled pill as the phone, not a weight-only change.
- **Dark selected tab pill.** In dark mode the active pill (`--tab-pill` #36363c) is lighter than the tray (`--surface-2` #242428), the way the white pill sits on the beige tray in light mode. The previous `--surface` pill was darker than the tray (~1.1:1) and read as pressed in. Same on phone and desktop. Tab label contrast stays well above 4.5:1.

## 1.8.0, Nov 16, 2026 (deployed, superseded by 1.8.1)

Personal space on the floor, handoffs that arrive, an office that is already alive when you arrive, Yor at the front desk, the logo mark, a smaller first load, and a dashboard page for scorecards, prospects, messages and projects.

### Deployed
- Nov 16, 2026, 5:53 PM ET, approved by Marco. PR #6 merged as `7d0bcb6`. Cloudflare version `776f230e-e88a-4fc4-8d8e-fc1b16c961b4`; previous `65ac48fe-af90-4587-99a8-7de008346916` (1.7.4). 20/20 HTTP checks, history intact. First real dashboard sync Nov 16, 5:56 PM ET (1 scorecard, 9 prospects, 5 communications, 1 project).

### Added
- **Personal space** (`src/scene/crowd.ts`). Every walker has a 0.3 m body and keeps a 0.6 m gap. Oncoming walkers keep right, a walker going the same way follows instead of passing through, at crossings whoever is already in the lane goes first, and a walker dodges and slows around anyone standing still. If someone waits too long, they get to pass. Visit and handoff spots are staggered rows, so a queue never stacks people on one spot. Pure functions, about 2 µs a frame for 28 people in node on this box, and it only runs while someone walks.
- **Arrival.** After the Serrano Signal glide (now 3 s with a smoother ease), about half the scenery bots are at their desks with the busy pose and a dim screen, the rest are on break spread over the lounge, the cafe and the new library standing spots. Active bots still go wherever their real status puts them. Nothing about status is invented.
- **Yor at the front desk.** Her home break spot is the reception desk, facing the doors, with a small greeting wave. Real work still sends her to her Clients desk.
- **Ambient strolls** (`src/scene/ambient-life.ts`). Every 9 to 20 s on desktop (22 to 45 s on a phone), one idle or scenery bot walks to another break spot. At most two walkers at a time (one on a phone). Off with reduced motion, the low quality tier, the simulation, the intro and a hidden tab. Motion only.
- **Dashboard** at `/dashboard` (see CURRENT-STATE, "Dashboard"). Needs you first, then At a glance and the funnel; Scorecards, Prospects, Communications, Projects tabs. Data comes from `scripts/sync-dashboard.mjs`, which posts a cleaned snapshot to the new `POST /api/dashboard` (bearer token), stored in the Durable Object, never in git. Empty state when nothing is synced; an Example data banner for the fictional fixture.
- **Logo mark and favicons** (merged from PR #7, `fix/logo-favicon`): the redrawn Serrano Signal mark (`src/brand-mark.ts`, `public/brand/`) in the office and dashboard headers, the login page and the lobby sign; `favicon.svg`, `favicon-32x32.png`, `favicon.ico`, `apple-touch-icon.png`, public with a one-day cache. `scripts/test-brand.mjs` (42 checks).
- **High contrast for the office**: `prefers-contrast: more` and `forced-colors` rules in `src/style.css`. A Dashboard link in the toolbar (hidden in `/demo`).
- Tests: `scripts/test-crowd.mjs`, `scripts/test-handoff-walk.mjs` (new, a node harness with a fake clock and the real simulation), `scripts/test-dashboard.mjs` (21), `scripts/test-dashboard-api.mjs` (local only), dashboard pairs in `scripts/contrast.mjs`. `scripts/profile-load.mjs --net=slow4g`.

### Fixed
- **The handoff walk.** A visit that arrived while a bot was walking waited for the whole walk (and the 2.4 s handoff presentation) to finish, and the crowd step depended on the frame rate. Now the bot turns at the nearest aisle point and goes straight to the visit spot, and the crowd runs in fixed 60 Hz substeps (`BotAgent.stepAll`). With all 27 bots busy (node harness, 60 Hz): Yor arrives at Lelouch's desk in 16.3 s (before: she never settled within 60 s), 25 of 3,361 frames have an overlap (0.7%, before 221 of 6,212), closest gap 0.28 m (before 0.13 m). Same at 30, 20 and 10 Hz (14.2 to 16.4 s). In the browser suite the with-field walk takes about 22 s (was 43.7 s).
- The waiting-card check in `scripts/screenshots.mjs` sets Kurapika's waiting status itself instead of relying on state left by an earlier run.

### Changed
- **Dashboard redesign.** Token-based spacing and type scale in Satoshi, the brand palette (terracotta text #B14A2E by day), one card, table and badge style, tabular numbers, real empty states, a sticky tab bar (segmented on phones), sticky table headers on desktop. Light, dark, high contrast and forced colors kept; AA contrast; keyboard and reduced motion.
- **First load split.** `src/boot.ts` is the new entry: the stylesheet, the first `/api/state` request and the header summary, in a 40.07 kB (14.61 kB gzip) script. The scene (`main`, 159.93 kB / 59.23 kB gzip) and three.js (580.95 kB / 144.97 kB gzip, its own long-cached chunk) are preloaded from the HTML and load in parallel. Before: one 779.77 kB (217.52 kB gzip) script. Phone with slow-4G throttling: the page is interactive (DOMContentLoaded) at about 770 ms instead of 1,660 ms, the real summary line shows at about 950 ms (before: only once the 3D office was up, about 2,300 ms), and the office is on screen at about 2,200 ms instead of 2,310 ms. Total bytes are the same.
- **Screenshots out of the repo.** The 693 tracked screenshots and reports were removed from the tree with `git rm` (history not rewritten), `screenshots/` is gitignored, and every screenshot script writes to `/tmp/office-shots/<topic>/`.
- **Docs.** 22 overlapping docs were merged into CURRENT-STATE.md and this file. README is a short pointer.
- Local test scripts default to port 8797 instead of 8787.
- Version 1.8.0.

## 1.7.4, Nov 10, 2026 (not deployed)

The studio name is Serrano Signal. The office is still called Domain Expansion. Brand color and Satoshi show up on the wordmark, the title, the accents, and the UI chrome. This build is not deployed.

### Changed
- **Name.** User-facing "Serrano Studio" is now "Serrano Signal": About Me, Marco's card, the lobby sign, and the current docs. Older changelog entries and the case study still say Serrano Studio on purpose.
- **Wordmark.** Plain text "Serrano Signal", plus an empty logo slot. Placeholder until the owner supplies the logo file. Nothing is drawn in that slot.
- **Color.** Terracotta #D85A38, charcoal #141416, and off-white #F7F6F3 on the UI chrome and the lobby sign. Raw terracotta on off-white is 3.57:1, so day text that needs the brand color uses #B14A2E (5.00:1 on #F7F6F3, 5.40:1 on white). Night accent text keeps #D85A38 because the night panels stay near charcoal (4.59:1 on the lightest night panel, #18181A). The oak room palette is unchanged. Dots, the tab underline, and the logo-slot rule use the raw terracotta.
- **Type.** Satoshi, from the Indian Type Foundry under the ITF Free Font License, replaces Source Sans 3 and Source Serif 4 for the UI and the canvas lettering. Three official woff2 files, self-hosted, unmodified. See `public/fonts/Satoshi-LICENSE.txt`. Satoshi has no 600, so semibold UI uses the Medium file.
- **Version.** 1.7.4. Not deployed. Production stays 1.7.2. 1.7.3 (the still picture) is still unreleased under this.

### Measured (offline, local)
`npm run test:budget` against local `wrangler dev` on this machine, Nov 10, 2026. Headless Chrome, SwiftShader, 390 x 844 at 3x, CPU slowed 4x, local network. Not a phone, and not the live site.

| | 1.7.3 (master a13dcc3) | 1.7.4 |
|---|---|---|
| Most draw calls | 62 (overview 62) | 66 (overview 66) |
| Office load, 3 runs | 2,809 / 2,414 / 2,417 ms | 2,373 / 2,395 / 2,372 ms |
| Demo load, 3 runs | 2,558 / 2,452 / 2,488 ms | 2,463 / 2,194 / 2,609 ms |

Both pass (under 100 draws, every load at or under 3,000 ms). The sign is painted into the existing art atlas. Vite production JS stayed about the same: office bundle 772.02 kB (gzip 214.68 kB) before, 772.05 kB (gzip 214.59 kB) after. CSS 29.04 kB (gzip 6.67 kB) before, 29.25 kB (gzip 6.66 kB) after. Self-hosted font files went from 52,896 bytes (three Source files) to 76,440 bytes (three Satoshi files).

### Not deployed
1.7.4 has not been deployed. Production remains 1.7.2.

## 1.7.3, Nov 8, 2026 (not deployed)

The still picture is drawn at the screen's own pixel density. While the camera moves or people walk, including during Simulate work, it drops back to the cheaper picture so frame time stays where it was.

### Changed
- **Still vs moving.** Phones were capped at 1.25x (often 1x on the low tier) and then stretched to a 2x or 3x screen. Desktops were capped at 1.5x, or 1.25x on the medium tier. A still view now follows the screen, up to 3x. Motion keeps the old cap, and phones still stay at 1.25x or below while something is moving.
- **Browsers that hide memory.** Safari and Firefox don't report `deviceMemory`. That gap was treated as 4 GB, so every iPhone started on the low tier (no antialiasing, 1x, 512 px art) and a many-core Mac could not reach the high tier. Missing memory is no longer treated as a small device. A reported small memory, or very few cores, still starts low, and the frame monitor can still step down.
- **Textures you actually read.** Anisotropic filtering is 8 on high and medium, so rug lettering holds up when the floor is seen at a slant. Rugs are stored finer (the atlas still stops at 4096 px, so a very close zoom can show the weave). Research screens, the lounge TVs, and the usage board are stored with more pixels. The low tier still uses the 512 px art atlas and no multisample antialiasing.

### Not deployed
1.7.3 has not been deployed. Production remains 1.7.2.

## 1.7.2, Nov 8, 2026 (live as Cloudflare version b650e7aa-5601-4769-ba90-e78a390fba6b, redeployed from master Nov 8, 2026, 3:28 AM ET)
Ayanokoji Kiyotaka is an active bot. Same id `face053e-f02d-42fb-9e76-fdcebee2be8f`. This build has 11 active bots and 16 scenery bots, plus Marco.

### Changed
- **Active CIRO.** Title is Chief Intelligence & Research Officer (CIRO). Department is Strategic Intelligence. He still reports to Lelouch. Name, short name, series, look, telescope, and the private office stay. The office label changes from CSO to CIRO wherever it is shown, including the rug lettering and the desk field `CIRO Office`. The room is still the near-white office with a window seat and one book.
- **Operational membership.** Active bots accept his status pushes. The other 16 scenery bots still get `403 SCENERY_BOT`. He is included in counts, filters, waiting, health, blocked-on targets, and meeting or handoff checks.
- **History.** No migration and no delete. Stored rows stay put. Pruning is still the existing active-bot rule (8 days or 3,000 rows). It now includes him only because the roster flag makes him active, and it runs when a later status change is written.
- **Simulate work** stays in the browser and still moves all 27 bots.

### Deploy
1.7.2 was deployed Nov 8, 2026, 1:43 AM ET as Cloudflare version `e20fc3f7-bf55-4c67-815a-c533fea745ea` (previous `83607aaf-d3e5-45f1-86e4-a5f4b1e9d5e9`, PITR reference 2026-11-08T06:43:17Z). After PR #3 was merged, it was redeployed from master (`ad23128`, same app code) on Nov 8, 2026, 3:28 AM ET as Cloudflare version `b650e7aa-5601-4769-ba90-e78a390fba6b` (previous `e20fc3f7`, PITR reference 2026-11-08T08:28:18Z). `wrangler.toml` and secrets were not changed.

## 1.7.1, Nov 8, 2026 (deployed Nov 8, 2026, 12:15 AM ET, Cloudflare version 83607aaf-d3e5-45f1-86e4-a5f4b1e9d5e9)
Simulate work moves every office character. The 10 active bots and the 17 scenery bots all get up. The motion stays in the browser.

### Changed
- **Scenery joins the fake busy day.** Pressing Simulate work sends scenery bots to their desks, and the same in-browser loop can walk them, sit them in a fake sync, or send them on a fake handoff. Stopping the simulation puts them back on the archival lounge pose.
- **Operational views stay on the active 10.** Counts, the waiting list, filters, the needs banner, health, and blocked-on targets ignore scenery poses, including while the simulation is running. The Simulation label stays up the whole time. Nothing is fetched or pushed.

## 1.7.0, Nov 7, 2026 (consolidation v3; deployed Nov 7, 2026, 11:41 PM ET, Cloudflare version 1a721235-13d0-4154-892b-e63ca078fb47)
Team consolidation: 10 active bots and 17 scenery bots, plus Marco. The consolidation code (commit 004847e) went live Nov 7, 2026, 11:29 PM ET as Cloudflare version a920651a-a8a2-45a3-89f2-e8be1257fb22, still labelled 1.6.1. 1.7.0 is the follow-up that adds the wording fix and the version number.

### New
- **Scenery classification.** Scenery bots stay rendered and searchable with an archival label, but are left out of operational status, waiting, health, counts, filters, routing and simulation. Their status pushes get `403 SCENERY_BOT`. Stored scenery records are kept; history pruning only touches active bots.
- **Levi Ackerman**, Principal Full-Stack Engineer & QA Captain, reports to Lelouch, own Engineering desk.

### Fixed
- Scenery cards say "No operational status (scenery)" instead of "This bot has never sent a status", which was wrong for scenery bots that did push before the consolidation. Active bots keep the old wording.

### Kept as is
- Shared status token: any holder can push as any active bot. Documented in SECURITY; not individual bot authentication.
- Scenery classification is active within the Serrano Studio office application. Platform-level routines and other independent agent activity have not been verified or disabled.

## 1.6.1, Nov 2, 2026 (deployed Nov 2, 2026, 5:32 PM ET, Cloudflare version 7c1228a0-1719-44ea-ab9e-54ed8c94a7ca)
Phase 1.1: closes the gaps left in 1.6.0's freshness work. The office never shows a guess as fact, and it says how old its own data is.

### Fixed
- **No made-up break text.** Bot cards no longer show break lines nobody pushed. If the first poll fails, bots no longer walk to break spots as if they were idle.
- **Last fetched.** The Live pill now says when the page last got the state ("Last fetched 5:07 PM ET"), separate from when a bot last pushed.
- **Three feed states, not one.** Loading (first fetch still out), can't reach the feed with nothing loaded yet, and can't reach the feed while showing the last known state from a given time. Each has its own pill, summary and card text.
- **Bad timestamps.** A malformed or missing time now counts as unknown. It is never treated as fresh or working, and it never makes the feed look live.

### Tests
- New `scripts/test-phase11.mjs` (19 tests, part of `test:unit`): usage and cron don't count as bot pushes, failed first poll, error replaced by a newer state, malformed times, a bot that never pushed.
- `scripts/test-local-api.mjs` now has 17 checks (3 new): a never-pushed bot, a usage push plus the cron leaving bot times alone, and an error replaced by working.

### Kept as is (Marco's call, Nov 2)
- All six items that rode along in 1.6.0 stay: Marco's 403, the rate limits, the roster changes, the Needs you banner, `GET /api/waiting` and the filter chips.
- The waiting-on-Marco routine is live and reads `GET /api/waiting`.
- Waiting still fades to "No recent update" after 7 days with no push.

## 1.6.0, Nov 2, 2026 (deployed Nov 2, 2026, 4:50 PM ET, Cloudflare version 046f4b5d-de5d-462b-90b9-4df5907500c6)
Phase 1, first slice: status freshness and trust. The office says how old every status is, who's waiting on me and for how long, and never shows a guess as fact.

### New
- **Freshness rules in one place.** `src/freshness.ts` (pure, used by the Worker and the browser): working goes stale after 2 hours with no push, waiting is flagged at 4 hours and red at 24, error stays on top until replaced, done counts only for today in ET, and anything but error quiet for 7 days says "No recent update", waiting included (it then leaves the banner and `/api/waiting`). Ages come from when the state began (a new `since_` column), so resending `waiting` doesn't reset the clock.
- **"Needs you" banner** under the summary: errors first, then everyone waiting on me oldest first with their age, "(4h+)" and "(over a day)" marks. Tap a name to fly to that bot.
- **`blocked` state with `blockedOn:<botId>`.** For a bot stuck on another bot, not on me. Purple tag "blocked on Gojo", a "⊘" cue on phones, and the card says "Blocked on Gojo, not on you." `blocked` needs `blockedOn`, `blockedOn` only goes with `blocked`, and it can't name me. `status.sh` and `status.mjs` take it and refuse a blocked without it.
- **Filter chips by kind**, with a separate "No update" chip for bots that never pushed or went quiet for 7 days. No counts while the feed is loading or down.
- **`GET /api/waiting`**, read only, bearer token or session: who's waiting on me, oldest first. Documented in `docs/WORKFLOWS.md`. Nothing calls it yet.
- **Rate limits** in the Durable Object: status 30 a minute per bot, usage 10 a minute. No office-wide cap. 429 with `Retry-After`. See `docs/SECURITY.md`.
- **Clip Bot** (Social Clip Editor) on the roster, in Design, reporting to Will with a dotted line to Gojo. Cards show "Dotted line to" and "Dotted-line reports".
- **Operations zone** next to Product, and Izuku sits there now.
- `scripts/test-freshness.mjs` (47 tests) and `scripts/test-status-view.mjs` (19 tests), both part of `test:unit`, `scripts/test-local-api.mjs` (localhost only HTTP checks) and `scripts/shots-p1.mjs` (the p1 screenshots).

### Changed
- **Honest empty states.** A bot that never pushed says "No update yet" instead of looking idle. If the first poll fails, the summary says "Can't reach the office feed. Retrying." instead of showing everyone idle.
- **The Live badge counts bot pushes only**, within 2 hours. The cron heartbeat and usage readings no longer make the feed look live.
- **Marco's id gets a 403** on `POST /api/status`. His status is never pushed.
- **Waiting color** moved to amber orange (`--s-waiting #b86e14`, tag `#f2b866`) so it no longer looks like my gold. Blocked is plum (`#8a63b0`, night `#a585c6`). Both dots pass 3:1 on the floor colors, and the contrast test fails if waiting ever matches the lead color again.
- Phone tags show a small cue glyph for waiting (?), blocked (⊘) and error (!).
- The bot list sorts by urgency: error, waiting oldest first, blocked, stale, working, done today, the rest.
- Yuta's wording in `src/team.ts`: he drafts new bot profiles for my OK, I own the roster, and Killua maintains it (it said he "runs the bot team setup" and "keeps the roster"). Izuku's desk moved from the Product pod to the new Operations pod. README and `docs/PERSONAS.md` list 26 bots.
- `docs/BOT-STATUS-RULE.md` and `docs/WORKFLOWS.md`: keepalive is about once an hour now (was every 10 minutes), plus blocked, blockedOn, 403, 429 and `/api/waiting`. `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/STRATEGY.md` and `docs/FEATURES.md` updated to match. Reasons in `docs/decisions/0003-status-freshness.md`.

- **Review fixes (Armin, Chrome).** "Today" starts at ET midnight correctly on DST days. Waiting and stale thresholds are strictly past the line. Ages use the server's clock and never go negative. Old rows for my id are skipped everywhere statuses are read, with nothing deleted. The flat 300 office rate cap, which could 429 a bot under its own limit, was replaced (and then dropped, see below). `/api/waiting` and `/api/state` answer GET only (405 with `Allow: GET` otherwise), and `/api/waiting` is `private, no-store` with `Vary: Cookie, Authorization`. Columns are added after a `PRAGMA table_info` check, and `since_` is backfilled from the start of the current run in history, falling back to `updated_at`.

- **Marco's calls, Nov 2.** Waiting now gets "No recent update" after 7 days with no push, like everything but error. A done re-sent after yesterday's done keeps yesterday's time (as built). The office-wide rate cap is gone; it was 1,170 a minute and could never fire.

### Fixed
- **Login `next` open redirect** (PR #1, `worker/safe-next.ts`, tests in `scripts/test-safe-next.mjs`, now part of `test:unit`). Merged on GitHub before this release and folded in here.

### Not in this slice
- The chat ping routine that would read `/api/waiting`.
- Bot instructions outside this repo (the profile files) still say the 10 minute keepalive until someone updates them.

## 1.5.1, Nov 2, 2026 (deployed Nov 2, 2026, 2:48 PM ET, Cloudflare version 179c8145-a3c7-4085-97ba-e4e717e80a59)
A small fix-up release: Kafka's manager, docs that said 1.5.0 wasn't live, and the first perf numbers measured on the live site.

### Fixed
- **Kafka reports to Chrome.** Kafka Hibino had no manager in `src/team.ts` (`reportsTo: null`), but his own instructions say he reports to the CTO. He reports to Chrome now. Everything that reads `reportsTo` picks it up: his card says "Reports to Chrome", Chrome's card lists him under Direct reports, and the org chart the Worker uses to check handoffs (`ROSTER` in `src/team.ts`, used by `src/with.ts`) now gives him the chain Chrome, Lelouch, Marco. So a handoff from Kafka to Chrome is accepted, and one to a manager outside that chain (like Denji) is a 400. Before, with no manager on record, he could hand off to any manager. With two direct reports (Fern and Kafka), Chrome can now host a team sync in Simulate work.
- **Deploy status in the docs.** 1.5.0 was deployed Nov 1, 2026 (Cloudflare version c53dde84-34a5-4c1c-bee5-c202c796ca55, commit a4aadd2), but the CHANGELOG, FEATURES, perf budget, TESTING and the 0002 decision still said it wasn't. They say deployed now. The 1.5.0 test numbers are still labeled as local runs from Nov 1.
- Kafka's "reports to" in the README roster table and in `docs/PERSONAS.md`.

### New
- **`docs/CURRENT-STATE.md`.** One short page with what's live right now: version, Cloudflare version id, commit, URL, deploy date, the latest perf numbers and where they came from, and roster facts. Linked from the README. Older numbers in the other docs are history.
- **Budget check against the live site.** `npm run test:budget -- <url>` now logs in with `OFFICE_SITE_PASSWORD` from the environment for a non-local URL, the same way `scripts/screenshots.mjs` does. First live run: 64 draw calls max, office loads 2,896 / 2,669 / 2,524 ms, demo loads 2,400 / 2,852 / 2,799 ms, pass. The worst office load is only 104 ms under the 3,000 ms line. See `docs/perf-budget.md`.
- A unit test for the Kafka to Chrome handoff in `scripts/test-with.mjs` (33 tests now). The old "no manager on record" test runs on a copy of the roster with Kafka's manager removed, since only Marco has no manager now.
- The 1.5.0 live screenshots from Nov 1 (`screenshots/live150-*`) are in the repo, like the 1.4.1 ones. It's a partial set: the desktop shots plus four phone shots (login, overview, idle), and no report file.

## 1.5.0, Nov 1, 2026 (deployed Nov 1, 2026, Cloudflare version c53dde84-34a5-4c1c-bee5-c202c796ca55, commit a4aadd2)
Bots that work together now meet, bots that hand work up walk it over, the office has a front door, and every C-suite office has its own personality.

### New
- **Meetings and handoffs from real pushes (`with`).** `status.sh` and `status.mjs` take an optional 4th argument: `meeting:<botId>,<botId>` or `handoff:<botId>`. Two or more working, non-stale bots that name each other sit together at the Meeting Room table (six chairs; a group that does not fit stays at its desks). A working or waiting bot with a handoff walks to that manager's desk with a folder and stands there (three visitors per desk); a done push with a handoff is a short walk over and back. The card shows "In a meeting with ..." or "Handing off to ...". Nothing about it is guessed: a one-sided invite does nothing, and every push replaces `with`, so the next push without it ends the meeting. The rule for bots is in `docs/BOT-STATUS-RULE.md`, the protocol in `docs/WORKFLOWS.md`, the reasons in `docs/decisions/0002-with-field-150.md`.
- **Locked down on the server.** The Worker parses `with` down to a mode and a list of roster bot ids (`src/with.ts`, shared with the browser). Free text, unknown ids, more than 5 others, or a handoff to anyone outside the sender's own `reportsTo` chain get a 400. It is stored parsed, never as text, in a new `with_` column (added with `ALTER TABLE`, so the existing Durable Object keeps its data). The browser checks it against the roster again before using it. Pushes without `with` behave exactly as in 1.4.
- **Simulate work shows it.** The simulation holds a team sync every so often (a manager and up to three direct reports, all naming each other, exactly like real pushes) and sends someone up to their manager now and then.
- **Main door and lobby.** A small stone lobby on the front edge of the floor, in front of the Scoop Station: glass double doors with brass pulls, the "Serrano Studio" sign in brass on walnut, a reception desk with a lamp, a door mat, a bench and two plants. Low walls (fascia top 2.55 m) so it never hides the Scoop Station lettering. The glass is one extra transparent draw call; everything else bakes into existing ones.
- **Arrival.** After sign-in the camera starts at the main door, holds a beat on the sign, then glides up and back into the usual overview (2.2 s). Once per tab session, never with Reduce motion, and any tap, key, or the compass skips it. Name tags fade in once the camera is up. `?intro=0` turns it off, `?intro=1` replays it.
- **Ten C-suite offices with their own personality.** Each office keeps the same plan (desk, lamp, shelf, glass front) and gets a wainscot in its own color plus a few props: Lelouch a chess game in progress, Denji a messy desk with toast and a loud orange poster, Erwin a pinned terrain map, a camp table and a coat rack, Senku flasks and a chalkboard of formulas, Chrome a workbench and rocks, Frieren grimoires and small blue flowers under the window, Ayanokoji almost nothing (one book on the window seat), Yuta a sword stand and a ring in a dish, Armin an ocean blue rug, piles of books and a sea chart, Tenya a desk organizer, labeled binders, a rules plaque and a clock. All props are plain geometry that bakes into existing draw calls, and all posters, maps and plaques are original (no words from any show, no logos). Details in `docs/DESIGN.md`, "Offices".
- **Server rack LEDs blink** by vertex color on the shared screen mesh, so six blink groups cost no draw calls.

### Changed
- **Momo Ayase (Dan Da Dan) is the Launch Lead**, replacing Ai Hoshino. Same bot id, title, desk and lane. Her series painting is two overlapping spirals, hot pink and acid green, on near black.
- **Will Serfort (Wistoria: Wand and Sword) is the Art Director**, replacing Rohan Kishibe. Same bot id, title, desk and lane. His painting is a silver vertical bar over pale blue arcs on deep navy.
- Armin, Yor, Will and Gojo's "works with" lists follow the renames.
- The art atlas is 1024 x 1536 now (was 1024 square) to fit the sign, the chalkboard, the maps, the poster and the plaque. Still one texture and one draw call; the low tier stores it at half size.
- Resizing the window during the arrival ends it and fits the overview.

### Fixed
- **Render loop could double itself every frame.** When something inside a frame called `kick()` (an OrbitControls `change` while damping, or while it clamps the view target), the frame booked its next frame twice, so loops doubled each frame. While damping it stopped on its own after a moment (it also made the drag glide die out faster than set, and burned CPU for it), but with the target held against its limit it never stopped: the CAO and CCO close-ups in the 1.5.0 screenshot run froze the page with ever more frame requests. The loop now books at most one frame (`src/main.ts`, `frame`). This was in 1.4.1 too. The glide after a drag may now feel a little longer, because damping finally runs once per frame as intended.
- The close-up test hook (`closeUp`) lifts the view target limit for the shot, and `fitView()` puts it back to 13 m.
- The screenshot script's handoff walk used Nami, whose manager (Lelouch) was in the staged meeting, so no walk happened and nothing failed. It now uses Yor (reports to Killua), and a missing meeting, walk or arrival fails the run.

## 1.4.1, Oct 30, 2026 (shipped)
Names and titles, shipped together with 1.4.0.

### Changed
- **Serrano Studio.** The studio is named in the office now: About Me line 2 reads "Runs Serrano Studio, a product design and dev studio with a 25-bot team. Welcome to his Domain Expansion." and my card reads "Founder, Serrano Studio · Final say on every bot". The office itself is still called Domain Expansion.
- **Killua's formal title.** His card and his office rug read "Lead Bot and Workforce Coordinator". His card says he coordinates the bot team, routes each request to the bot that owns it, and brings every plan to Marco for his OK. The rug lettering can take two lines, so the full title fits the band without shrinking to an unreadable size.
- **Izuku is the Build Consistency Coach.** He reports to Erwin (COO) in Operations and is no longer an X or growth bot. His card describes the new lane: small steps Marco can see working, check-ins on what shipped, and a flag when planning runs ahead of building. His desk moved from the Marketing pod to a second desk in the Product pod (there is no Operations pod), so Kurapika's desk shifted 0.7 m left. His status is still whatever he really pushes.
- Nobara stays X Strategy and Growth Lead and covers X on her own.
- The screenshot run also captures every tab of Killua's and Izuku's cards.

## 1.4.0, Oct 30, 2026 (shipped)
A new interior. The office is a calm, warm studio after hours now, with a few playful corners, original abstract art, plants and living walls. Killua gets his own corner office, and idle bots take their breaks in real shared rooms.

### New
- **Killua's corner office.** Killua (Lead Bot and Workforce Coordinator, see 1.4.1) sits in his own walled corner office at the far right of the back row. It has a lake blue rug and armchair, his feature painting, a living wall, a tall plant and two lamps. It is a step above a C-suite office (4.0 m wide vs 2.65 m) and a step below the founder office (5.5 m), which stays the most prominent space. Click or tap him there to open his card. When his real status is idle he sits in his own armchair.
- **New palette, backed by research.** White oak, warm plaster, linen, a deep clay accent, sage and lake blue. Every hex, its reason and its source are in `docs/DESIGN.md` and `docs/decisions/0001-palette-and-layout-140.md`.
- **Warm studio lighting.** The evening and night light is warmer but the fill stays up, so it never goes muddy.
- **Original abstract art.** 16 series motifs plus a feature piece for Killua and a founder piece, all original compositions made from shapes and colors that hint at each series' mood, hung in a lounge gallery and around the offices. No official artwork, logos, symbols or character images. All of it is one 1024 px texture and one draw call.
- **Plants and three living walls** (founder office, Killua's office, Meeting Room), on the same one texture.
- **Shared rooms.** Lounge with simpler sofas and a gallery wall, a Cafe with a coffee bar, a Meeting Room with a whiteboard wall, and a Library with a quiet reading nook.
- **Ambient motion, not status.** Bots whose real pushed status is working type at their desks. Bots whose real status is waiting do a small look-busy loop there (mouse, a glance, a sip, a few keys, lean back). Bots whose real status is idle go to the lounge, the cafe or the library nook and relax on the sofas or at the coffee bar. The card, tag, dot, header counts, feed and usage board always show the true pushed status; the motion never changes any of them. No new draw calls, still render on demand. Reduce motion stops the loops, and so does the low quality tier.
- **A spot for Yor.** Two lake blue chairs at a small round table with a lamp, in the corner of the Meeting Room, reserved for a future web chat with Yor. Nothing is built behind it.
- **The right wall folds.** Killua's office has an outer wall on the right, and it folds down like the back and left walls when you turn the camera past it.

### Changed
- **Kurapika is the Product Lead.** The Product Lead bot (same bot id) is Kurapika, from Hunter x Hunter, everywhere: roster, cards, search, the demo and the docs. Shikamaru and the Naruto painting are gone, so the gallery has 16 series motifs.
- **Formal titles on cards.** C-suite cards show the formal title that matches each bot, such as Chief Design Officer. Tags and the roster keep the short form (CDO), and search finds both.
- **Nobara and Izuku.** Nobara's title is X Strategy and Growth Lead. Izuku stays on the roster (his new lane is in 1.4.1), and his status is whatever he really pushes. The demo's sample "Drafting a post" line moved from Izuku to Nobara.
- Break Room is now the **Cafe**. The Meeting Room and the Library swapped places so the quiet room sits at the far end.
- My card reads "Founder office · Final say on every bot".
- UI colors are updated to match the new palette. Every text pair is AA or better, the lowest is 5.44:1 (see `docs/UI-UX.md`). A new contrast check enforces it.
- The footer says "Under 70 draw calls a frame".

### Cut to stay inside the budget
- Sofas are one simple slab with no legs.
- The tall plant in my office, the plants in the CSO and CDO offices, one acoustic panel, the library bench and the extra library shelves came out.
- Low tier: a 512 px art texture instead of 1024, and no ambient loops.

### Fixed during the build
- The first 1.4.0 build dropped phone drag from about 21 fps to 13 fps. A CPU profile showed why: the relax and look-busy poses were being recomputed for every bot on every animation frame while the camera moved (39% of all samples were in one rotation function). The ambient poses now update at most 10 times a second, which matches how they are drawn when nothing else moves. Phone drag is back to 21.1 fps.

### Tests
- `npm test` now also runs `test:contrast`, which checks every UI text color pair for AA in day and night themes.
- Idle checks are stricter, not looser: idle tags must keep their text, state and position; no bot whose real status is idle may sit at a desk; bots in the look-busy or relax loops must actually move; with Reduce motion on the bot and tag boxes must not change at all.
- New close-ups: `6-cafe` (was `6-breakroom`), `6-meeting`, `6-library`, `6-killua-office`, each with the tag overlap and lettering checks.
- The budget check samples more views: the overview, open floor, C-suite row, lounge, Killua's office, Meeting Room, Library, turned 180 degrees, and the simulation.
- The status push test now expects Killua to walk to his desk in his own office.

### Performance vs 1.3.1
Same harness, 4x CPU throttle, 10 seconds per test, run back to back on this machine. Files: `screenshots/perf-base131.json` and `screenshots/perf-v140c.json` (after the fix). The pre-fix run is kept as `perf-v140.json` and `perf-v140b.json`.

| | 1.3.1 | 1.4.0 |
|---|---|---|
| Most draw calls in a phone view (budget) | 66 | 64 |
| Draw calls, start view (desktop / phone) | 66 / 66 | 68 / 64 |
| Draw calls, phone turned 90 / 180 / 270 | 54 / 52 / 63 | 58 / 57 / 68 |
| Office load, phone, 4x CPU, 3 runs (budget) | 2,935 / 2,100 / 2,005 ms | 2,479 / 2,129 / 2,091 ms |
| Demo load, phone, 4x CPU, 3 runs (budget) | 2,567 / 1,733 / 1,783 ms | 2,269 / 2,204 / 2,323 ms |
| Idle | 2.0 fps desktop, 1.5 phone | 1.9 desktop, 1.5 phone |
| Hidden tab | 0 fps | 0 fps |
| Desktop drag | 12.9 fps | 11.6 fps |
| Phone drag | 23.3 fps | 21.1 fps |
| Desktop sim | 13.8 fps | 13.0 fps |
| Phone sim | 29.3 fps | 28.5 fps |

Honest read: draw calls and load are inside the budget. The slowest load run is faster than 1.3.1's slowest, but the typical demo load is about 400 to 500 ms slower, and runs on this machine swing by several hundred ms (an earlier 1.4.0 run today had a slowest office load of 2,808 ms, still under 3,000). Drag is about 10% slower than the 1.3.1 rerun (and inside the 20.5 to 21.1 fps range of the earlier 1.3.1 runs on phone). The rest of the per frame cost is the bigger scene (about 46,400 triangles vs 44,200) and the extra folding wall. The simulation is about even.

## 1.3.1, Oct 30, 2026 (live)
You can turn the office all the way around now, on a phone too, and the Settings panel on phones is fixed. This one went live along with everything from 1.3.0.

### New
- **Full 360 turn.** One finger turns the office on a phone, two fingers slide it, a pinch zooms. On a computer you drag to turn, and right-drag or Shift-drag slides it. The tilt still has limits so you can't end up under the floor. A tap still opens a card, and a drag never does.
- **Walls fold down.** When you turn the camera behind the back wall or the left wall, that wall folds down so you see in. From behind the offices or from the left, the C-suite glass and side walls drop to rail height so they don't stand in front of the bots. It's only scaling, no new materials and no see-through sorting. Instant with Reduce motion on.
- **Reset view button.** A round compass button above Simulate work. The needle shows which way you're facing, and one tap glides back to the starting view. `R` does the same on a keyboard. It has a label for screen readers.
- Low curbs along the open sides of the floor, so the edge reads as a floor from every side.

### Changed
- One finger on a phone turns the view now. It used to slide it.
- After you let go of a turn the view glides to a stop. With Reduce motion on it stops right away, and the Settings text says so.
- The card tabs share the width on phones, so Skills and Role don't hide off the edge on small screens.
- On very narrow phones (under 360 wide) the feed pill gets its own line instead of being cut to "Qu...". At 360 it ends in "..." when the time is long.
- The footer says 66 draw calls now. The back wall, the left wall and the C-suite are split into their own pieces so they can fold, which costs 9 more draw calls in the start view (66 vs 57). When you turn around it drops to 52 to 63 because folded walls aren't drawn.

### Fixed
- **Settings on phones.** Text was running over the edges and the Lighting buttons squeezed each other. The panel now stays inside the screen and the safe areas, the three Lighting buttons are equal width and their text wraps, the checkboxes line up with their labels, spacing and corners match the rest, and it scrolls if it's taller than the screen.
- Checked every popover and sheet at 320, 360, 390 and 430 wide (search, filters, settings, help, about, roster, feed, bot cards, my card and the header). Nothing sticks out now.

### Tests
- New full turn check, on desktop and phone: at 0, 90, 180 and 270 degrees there must be no tag overlaps, nothing on any room's lettering, no bot standing on the lettering, and one tap on a tag still has to open the right card. The compass has to bring the view back, and `R` too on desktop.
- The phone gesture check now expects one finger to turn at least 10 degrees without moving what you're looking at, and two fingers to slide. With Reduce motion on, the view must stop the moment the finger lifts.
- New fit check: every popover and sheet at 320, 360, 390 and 430 wide must stay on screen, not scroll sideways, and have no text wider than its box or cut off without "...". It fails the run if anything breaks.
- The phone body tap skips a body that another bot's body overlaps on screen, because the one in front rightly wins the tap.

### Performance vs 1.3.0
Same harness, 4x CPU throttle, 10 seconds per test. Files: `screenshots/perf-v131*.json`. Heads up: the first three 1.3.1 runs (v131, v131b, v131c) ran while a leftover Chrome from an earlier Lighthouse run was still eating CPU in the background. I found it and killed it before v131d and the budget runs.

| | 1.3.0 (3 runs) | 1.3.1 |
|---|---|---|
| Draw calls, start view (desktop / phone) | 57 / 57 | 66 / 66 |
| Draw calls, turned 90 / 180 / 270 (desktop) | can't turn that far | 58 / 58 / 60 |
| Draw calls, turned 90 / 180 / 270 (phone) | can't turn that far | 54 / 52 / 63 |
| Triangles, start view | 44,114 | 44,200 |
| Idle | 1.9 to 2.0 fps desktop, 1.5 phone | same |
| Idle after it settles | 1 fps | 1 fps at 1.42 / 1.16 cores |
| Hidden tab | 0 fps | 0 fps at 0.8 cores |
| Desktop drag | 11.8, 12.6, 13.2 fps | 10.2, 10.8, 11.2, 11.9 fps |
| Desktop sim | 12.7, 12.4, 13.3 fps | 11.4, 11.3, 11.5, 11.6 fps |
| Phone drag | 29.6, 29.7, 30.3 fps | 20.5, 20.9, 20.8, 21.1 fps |
| Phone sim | 26.5, 29.5, 29.8 fps | 28.3, 27.2, 29.1, 26.3 fps |
| Load from Sign in, desktop | 894 to 934 ms | 924 to 1,048 ms |
| Load from Sign in, phone | 821 to 1,041 ms | 885 to 996 ms |

Honest read on drag: the phone drag test isn't the same test anymore. In 1.3.0 one finger slid the view and it ran into the edge fast, then the view sat still. Now one finger turns it, so the whole office stays in view and keeps changing the whole time (60 draw calls a frame vs 48). The main thread is a lot busier during a turn (75% vs 31% on phone), so a turn costs more per frame than a slide did. It still runs about 21 fps on the slowed down proxy. The simulation, which didn't change, is about even.

Budget (`npm run test:budget`, phone proxy, 4x CPU): passes, most draw calls 66 (under 100). Today this machine is slower than when I measured 1.3.0, so I ran 1.3.0 and 1.3.1 back to back on it:

| Worst-of-3 phone load, same machine, same hour | 1.3.0 (ff7dfaf) | 1.3.1 |
|---|---|---|
| Office, 3 rounds | 2,289 / 2,283 / 2,931 ms | 2,494 / 2,514 / 2,489 ms |
| Demo, 3 rounds | 2,391 / 2,622 / 2,325 ms | 2,418 / 2,519 / 2,542 ms |

Both pass the 3,000 ms rule, but 1.3.1's office load is about 200 to 300 ms slower on the middle run of each round (2,400 / 2,478 / 2,380 vs 2,172 / 2,164 / 2,301 ms). My guess is the walls being baked as three pieces instead of one, but I didn't prove that. The demo is about even. That's the thing to pay back next round.

## 1.3.0, Oct 30, 2026 (local only, not deployed yet)
Round 3. Every bot has a character name now, two new bots joined, the C-suite has offices, and clicking a bot opens a real profile card. "Step inside. 25 bots, one domain, zero misses." The why is in `docs/FEATURES.md`.

### New
- **Character names.** All 23 bots renamed (Killua, Lelouch, Frieren and the rest, full list in `docs/PERSONAS.md`). Old names are swept from the code and docs.
- **Gojo Satoru**, Motion Designer, in the Design pod. Reports to Frieren, works with Rohan, Fern, Chrome and Nanami. Status pushes with his id work.
- **Yor Forger**, Advisor (customer experience), in the Clients pod, with a small red rose. Status pushes with her id work.
- **C-suite offices.** Ten small private offices along the back wall: glass fronts, shared side walls kept below head height so the camera sees in, a desk, lamp, books and a plant each, plus one personal touch for a few (trophy, easel, telescope, clock).
- **Pods by department** on a bigger open floor: Marketing, Product, Clients, Engineering, Design and Bot Lab, split by low planters. Lounge (2 TVs), Break Room (TV), my corner office, Scoop Station and the racks all stayed. Felt panels, books and more lamps around the room. Still 4 rug colors.
- **Hair and build** show each bot's gender by its pronouns, plus a small nod to some characters (Gojo's white hair and blindfold band, Frieren's silver twin tails, Denji blond, Mitsuri pink and green, Nami orange, Yor's rose). No logos, no copied art.
- **Profile card (preview).** Portrait, name, "Short, from Anime", title, department and who it reports to, a one-liner, live status and Open chat. Tabs: Role, Responsibilities, Team (click a name to jump to that bot) and Skills (what each skill is used for, no ratings). Arrow keys, Esc, a focus trap and proper tab roles. Full-height sheet on phones with the close button at the bottom. Everything comes from each bot's real instructions. My card uses the same layout with About me, Projects and Team.
- **Perf budget.** Under 3 seconds to load on a mid-range phone, under 100 draw calls a phone frame. `npm run test:budget` fails if either breaks. It's a proxy (headless Chrome, software WebGL, 4x CPU slowdown), not a real phone. Every new feature has to fit, or something else comes out. See `docs/perf-budget.md`.
- **`npm test`** runs the unit test, the budget check and the screenshot checks in a row.

### Changed
- The bot count in the header and page description is counted from `src/team.ts` at build time, so it says 25 now and keeps up on its own.
- About Me line 2: "Runs a product design and dev studio with a 25-bot team. Welcome to his Domain Expansion."
- **Tags take turns.** When tags are crowded out, the hidden ones used to stay hidden until something moved (Killua, Chrome, Kafka and Yor on the live desktop). Now a tag hidden for 6 seconds gets a 5 second turn on top, and the tag it bumps waits for its own turn. Still no overlaps.
- The office builds in stages and gives the main thread back between them, and rug fibers are drawn once as a tile. That's most of the drop in Lighthouse blocking time.
- Fewer vertices: boxes share their corners (24 points a box instead of 36), the undersides of furniture are dropped because the camera never goes below 3 m, small rounded boxes are plain boxes, and the sofa cushions use fewer pieces. That paid for the 2 new bots and 10 offices: 44,114 triangles vs 44,194 in 1.2.0.
- More furniture shares textures, so desktop draw calls went from 72 to 57.
- The footer says 57 draw calls now.
- Two dev hooks were added to `window.__office` for the tests: `botPos` and `openCard`. They read and open, they don't change any data.

### Fixed
- **Deploy time crash.** `npm run deploy` stamped the deploy time as date text, but the About panel expected a number, so live 1.2.0 threw "Invalid time value" at startup. The deploy script stamps milliseconds now, and the panel reads either form and says "Not deployed yet" for anything it can't read. `npm run test:unit` covers it.
- `docs/WORKFLOWS.md` now says wrangler needs `CLOUDFLARE_ACCOUNT_ID` set alongside the token.
- **Live hotfix folded in.** The live site was hotfixed from 1.2.0 with the character names, Gojo and Yor, the server allowing their ids, the 25 hook line and the milliseconds deploy stamp. All of that is in 1.3.0 (the server takes its allowed ids straight from `src/team.ts`), so the next deploy from here keeps it. The hotfix's desk edits for Swatch Studio and the Deal Room are replaced by the new pods.

### Tests
- Screenshot checks: no tag overlaps, nothing on any room's lettering, one tap opens the right card, idle frames match, and on desktop and phone. New: every bot's tag has to show at least once while the overview sits idle for 40 seconds, the card's keyboard and focus trap, and no ratings in Skills.
- Two test changes, both written in `docs/TESTING.md`: the idle diff now cuts out working bots' tag boxes too (they type on purpose and show through the tag, like the TVs), and the phone body tap zooms to the open floor first, because fully zoomed out every body on the bigger floor sits under a tag.

### Not done
- Figma is still behind, the plan limit hit on the first call again. List in `docs/FIGMA.md`.
- Kafka has no "reports to" in his instructions, so his card doesn't show one.
- The card is a preview: it reads, it doesn't write anything.

### Performance vs 1.2.0
Same harness, same machine, same day, clean builds. I ran 1.2.0 (commit 62bff04) 5 times and 1.3.0 3 times, mixed in between each other. 4x CPU throttle, 10 seconds per test. Files: `screenshots/perf-v120-base-r3*.json`, `screenshots/perf-v130*.json`, `screenshots/perf-v130-idle-settled.json`.

| | 1.2.0 (5 runs) | 1.3.0 (3 runs) |
|---|---|---|
| Draw calls, idle (desktop / phone) | 72 / 72 | 57 / 57 |
| Draw calls, phone drag | 55 | 47 to 48 |
| Triangles, desktop | 44,194 | 44,114 |
| Desktop idle | 1.9 to 2.0 fps at 1.66 to 1.83 cores | 1.9 to 2.0 fps at 1.79 to 1.85 cores |
| Phone idle | 1.4 to 1.5 fps at 1.14 to 1.25 cores | 1.5 fps at 1.21 to 1.26 cores |
| Idle after it settles (desktop / phone) | 0.9 fps at 1.27 / 1 fps at 1.07 cores (round 2 file) | 1 fps at 1.36 / 1 fps at 1.14 cores |
| Hidden tab | 0 fps at 0.8 cores | 0 fps at 0.75 to 0.8 cores |
| Desktop drag | 12.7, 14.0, 11.3, 12.8, 12.6 fps | 11.8, 12.6, 13.2 fps |
| Desktop sim | 13.9, 14.9, 12.0, 12.7, 12.9 fps | 12.7, 12.4, 13.3 fps |
| Phone drag | 37.5, 29.2, 29.8, 33.8, 30.2 fps | 29.6, 29.7, 30.3 fps |
| Phone sim | 36.7, 29.4, 30.1, 35.5, 29.4 fps | 26.5, 29.5, 29.8 fps |
| Load from Sign in, desktop | 1,031 to 1,104 ms | 894 to 934 ms |
| Load from Sign in, phone | 1,062 to 1,184 ms | 821 to 1,041 ms |
| Budget: worst phone load, 4x CPU (office / demo) | 1,989 / 1,901 ms | 1,921 / 2,007 ms |
| Budget: most phone draw calls | 74 | 57 |

Lighthouse, mobile (office / demo): performance 61 / 57 to 80 / 76, blocking time 1,720 / 1,870 ms to 630 / 800 ms, largest paint 3.8 / 4.1 s to 2.6 / 2.7 s, first paint 1.8 / 2.0 s to 1.8 / 1.9 s. Desktop: 83 / 82 to 96 / 93. Full report in `docs/lighthouse/2026-10-30-v130.md`.

Honest read: draw calls, load and Lighthouse got clearly better with more in the room. Drag and the simulation are about even with 1.2.0, not won back: the middle desktop runs are 12.6 vs 12.7 fps drag and 12.7 vs 12.9 sim, and phone 1.3.0 sits at the low end of 1.2.0's range (1.2.0 jumped between 29 and 37.5 on its own). Idle after it settles costs a little more CPU (1.36 vs 1.27 cores desktop). I did not pin down why yet. An earlier 1.3.0 build came out at 14.5 / 15.2 fps desktop, but it had a debug hook in it, so I'm not counting it.

## 1.2.0, Oct 30, 2026 (local only, not deployed yet)
Round 2. It's called Domain Expansion now. "Step inside. 23 bots, one domain, zero misses." The why behind each piece is in `docs/FEATURES.md`.

### New
- **Activity feed.** Last few real status changes with Orlando times. Collapsed on phone. Every change is kept for 8 days (max 3,000 rows) in the Durable Object.
- **Filters.** Working, Waiting, Error, Idle chips with counts. Everyone else fades. No extra draw calls.
- **Search and shortcuts.** `/` search, arrows and Enter to fly to a bot, Esc closes, `F` filters, `?` help.
- **Done glow.** Warm glow at the desk for a bit when a bot finishes.
- **Rugs and zones.** Down to 4 rug colors (oat, clay, sage, stone).
- **Time of day.** Light follows Orlando time. Settings has Auto, Day and After hours.
- **Waiting marker and Open chat.** A small bubble over bots waiting on me, a "Waiting on you" box on the card, and an Open chat button that deep links to `grokbot://app/v1/agent?id=<botId>`. No Approve button, because the bots don't read anything back from here (see FEATURES).
- **Daily summary** on the wall board: today's done, waiting and stuck, by name.
- **Feed pill.** "Live, last update 6m ago", quiet or offline. Opens the feed.
- **About panel.** Version, deploy time (stamped by `npm run deploy`), CHANGELOG link.
- **Accessibility.** AA contrast, labels, a screen-reader bot list, visible focus, a skip link, a Reduce motion toggle.
- **Lighthouse.** `npm run lighthouse`, scores in `docs/lighthouse/2026-10-30.md`.
- **Public demo** at `/demo` on sample data, "Sample data. Not live." The real office stays behind the password.
- **Case study** in `docs/case-study.md`.
- **About Me card** on my avatar.
- **"How it's built" footer** on wide screens.
- **Sound**, off by default. Made in the browser, no audio files.
- `/robots.txt` says don't index.

### Changed
- Card text on a 12, 14, 16, 20 type scale and 4 and 8 spacing.
- HUD lists refresh at most once a second, so a busy feed doesn't cost frames.
- Art Director's line is unchanged.

### Not done
- Figma is behind. The Figma connection hit its plan limit again. The list is in `docs/FIGMA.md`.
- Share preview image, custom domain and guided tour are deferred on purpose.

### Performance vs 1.1.1
Same harness, same machine, same day. I re-ran 1.1.1 (commit 3269320) next to 1.2.0 so the numbers compare fairly. 4x CPU throttle, 10 seconds per test. Files: `screenshots/perf-v111-rerun.json`, `screenshots/perf-v120.json`, `screenshots/perf-v120-idle-settled.json`.

| | 1.1.1 | 1.2.0 |
|---|---|---|
| Draw calls, idle (desktop / phone) | 71 / 71 | 72 / 72 |
| Draw calls, moving (phone drag / sim) | 54 / 53 | 55 / 54 |
| Desktop idle | 1.9 fps at 1.71 cores | 2.0 fps at 1.70 cores |
| Phone idle | 1.4 fps at 1.18 cores | 1.5 fps at 1.21 cores |
| Idle after it settles (desktop / phone) | 1 fps at 1.27 / 1 fps at 1.07 cores | 0.9 fps at 1.27 / 1 fps at 1.07 cores |
| Hidden tab | 0 fps at 0.8 cores | 0 fps at 0.8 cores |
| Desktop drag, 3 runs | 14.5, 15.1, 15.0 fps | 13.3, 14.9, 13.2 fps |
| Desktop sim, 3 runs | 15.4, 15.8, 15.9 fps | 13.9, 16.3, 13.7 fps |
| Phone drag | 34.6 fps | 32.7 fps |
| Phone sim | 36.5 fps | 31.7 fps |
| Load from Sign in, desktop, 3 runs | 1,059 to 1,162 ms | 1,012 to 1,121 ms |
| Load from Sign in, phone, 3 runs | 1,019 to 1,109 ms | 970 to 1,075 ms |

The extra draw call is the waiting bubble. The "after it settles" 1.1.1 numbers are from round 1b (`perf-round2-idle-settled.json`). The saved JSON has the first desktop run of each build, the other two runs were desktop only and are in my notes here.

Honest read: idle, hidden tab, draw calls and load held or got a bit better. Drag and the simulation came out a bit slower, roughly 5 to 13% comparing the middle desktop run and the phone runs, and the runs are noisy (one 1.2.0 sim run beat every 1.1.1 run). Hiding the whole HUD didn't change it, so it's not the panels. Worth a look next round.

## 1.1.1, Oct 29, 2026 (local only, not deployed yet)
Two fixes from the last round, plus TVs, a real break room crowd, better touch on phones, one line about each bot, and Goji is now Killua.

### Loads faster
The office took a few seconds to show up after login. I profiled it: almost all of the wait was the browser drawing the 2D canvas textures (floor, rugs, lettering, screens) on the GPU side the first time they were used, one by one. Those canvases now stay on the CPU (`willReadFrequently`), so they go straight up as textures. `scripts/profile-load.mjs` measures it and prints where the time goes.

Measured locally in headless Chrome with software WebGL, no throttle, 3 runs each, from clicking Sign in to the office showing:

| Build | Desktop | Phone |
|---|---|---|
| 1.0 (7deda6f) | 10,878 to 13,944 ms | not measured |
| 1.1.0 (d4b6030) | 3,224 to 3,484 ms | not measured |
| 1.1.1 | 1,072 to 1,223 ms | 941 to 996 ms |

In 1.1.1 the office is on screen 876 to 1,022 ms (desktop) and 743 to 811 ms (phone) after the page starts loading. A third to a half of that is the very first frame, which is slow here because the test browser draws WebGL in software.

### Name tags don't pile up
- Lounge seats are spread out, and the break room and reading nook take people too.
- Tags that would land on top of another tag try a few nearby spots first. If none is free, the tag hides until you hover or tap that bot. The bot you hover or pick always shows its tag.
- The screenshot script now fails if any two visible tags overlap or anything sits on a room's lettering. Both are zero on desktop and phone, in the overview, the close-ups and during the simulation.
- Moved a floor lamp in my office off the "Corner Office" lettering. The new check caught it.

### TVs
Three small TVs: two in the lounge, one in the break room. They are part of the merged furniture, and the pictures (a ball game, a sunset, a fish tank) change on the slow once a second tick, not every frame. No text or numbers on them.

### Break room crowd
Bots whose real status is idle, or who never sent one, sit on the sofas and stools or stand around the lounge and break room. Everyone gets their own spot, so nobody stacks up. When a bot's status turns working it walks back to its desk. A bot marked working that has gone quiet for 10+ minutes stays at its desk. The card says "On break, Lounge" (or Break Room). Statuses are never made up, only where the bot stands follows them.

### Phones
- One finger drags the office around, two fingers pinch to zoom toward your fingers. The camera glides a little after you let go and stays inside the zoom limits and over the office.
- The office keeps drawing during a gesture and while it glides, then goes back to idle.
- Bigger invisible tap targets on every bot, and tapping a name tag works. A tap close to a bot still finds it.
- A quick touch that barely moves counts as a tap and opens the card the first time. A drag doesn't.

### One line per bot
Every card (and the expanded tag) has one plain sentence under the title about what that bot actually does, based on its real role. The Art Director's profile has no written job description yet, so its line says that.

### Killua
Goji is now Killua: "Marco's lead bot. Runs point on product work, coordinates the team, and brings every plan to Marco for his OK." Same bot, same id. Old screenshots with "goji" in the file name still show the old name.

### Performance check
Same harness as 1.1.0 (`scripts/perf.mjs`, 4x CPU throttle, 10 seconds per test, numbers in `screenshots/perf-round2.json`):

| Test | 1.1.0 | 1.1.1 |
|---|---|---|
| Draw calls per frame, desktop / phone | 70 / 64 | 71 / 54 |
| Desktop idle, fps and CPU cores | 1.3 at 1.61 | 1.8 at 1.69 |
| Phone idle, fps and CPU cores | 1.3 at 1.28 | 1.4 at 1.17 |
| Desktop camera drag, fps (p50 / p95 ms) | 11.1 (83.3 / 216.7) | 14.4 (66.7 / 133.4) |
| Phone camera drag, fps (p50 / p95 ms) | 26.7 (33.3 / 66.6) | 37.5 (16.8 / 50) |
| Desktop sim, fps | 13.2 | 15.8 |
| Phone sim, fps | 27.5 | 39.1 |
| Hidden tab, fps and CPU cores (desktop / phone) | 0 at 0.8 / 0 at 0.8 | 0 at 0.8 / 0 at 0.8 |

Idle fps reads a bit higher because the page now loads faster, so part of the 10 second idle window lands before the office drops to its once a second redraw. Waiting 12 seconds before measuring (`--settle=12000`, `screenshots/perf-round2-idle-settled.json`): desktop 1 fps at 1.27 cores, phone 1 fps at 1.07 cores.

## 1.1.0, Oct 29, 2026 (local only, not deployed yet)
My PC fans were screaming on the live site, so this round is mostly about making the office light enough for cheap laptops and phones. Also a cozier look, a new font pair and four new bots.

### Faster
- Picks a quality level on its own (high, medium, low) from the device, and steps down if frames get slow. You can force one with `?tier=low`.
- Pixel ratio capped at 1.5 on desktop and 1.25 on phones or slower devices.
- No real-time shadows. Soft contact shadows are painted into the floor once.
- Static furniture is merged into a few big meshes, and bodies and blob shadows are instanced.
- Only draws when something changes: camera moves, a bot walks, a status changes, or a slow clock tick for the screens. Stops fully when the tab is hidden or the office is scrolled off screen.
- Screens update a few times a second at most, and nothing new is created every frame.

Measured locally in headless Chrome with software WebGL and 4x CPU throttle, 10 seconds per test:

| Test | Before | After |
|---|---|---|
| Draw calls per frame | 2,820 | 64 to 70 |
| Triangles per frame | 228,934 | about 43,700 |
| Desktop idle, CPU cores used | 5.82 | 1.61 |
| Phone idle, CPU cores used | 4.08 | 1.28 |
| Desktop camera drag, frame time p50 / p95 | 366.6 / 466.7 ms (2.7 fps) | 83.3 / 216.7 ms (11.1 fps) |
| Phone camera drag, frame time p50 / p95 | 800 / 900 ms (1.4 fps) | 33.3 / 66.6 ms (26.7 fps) |
| Desktop sim, fps | 2.9 | 13.2 |
| Phone sim, fps | 1.4 | 27.5 |
| Hidden tab, fps and CPU cores (desktop / phone) | 1.9 at 3.83 / 2.4 at 6.38 | 0 at 0.8 / 0 at 0.8 |

Software WebGL runs the GPU work on the CPU, so the CPU numbers above include it. When idle the office redraws about once a second on purpose, which is why idle fps reads around 1.

### Looks
- Warmer studio: oak floor and desks, plaster walls, linen rugs, black metal and brass, muted greens.
- Warm lamps and soft light pools instead of hard shadows.
- More plants, art and shelving, with space left between zones. Carpet lettering stays clear.
- Bodies stay matte and blocky. Name tags are smaller and quieter.

### Fonts
- Switched to Source Sans 3 (400, 600) for the interface and Source Serif 4 (600) for headings. They were made by the same team to work together and stay easy to read at small sizes. Three self-hosted files, `font-display: swap`.
- Figma text styles updated to match.

### Team
- New bots: Art Director (swatch fan), Client Partner (headset), Product Lead (notebook), Launch Lead (small trophy). Their names back then were swept out in 1.3.0; today they are Rohan, Nami, Kurapika (Shikamaru until 1.4.0) and Ai. All neutral shirts. Now it's me plus 23 bots.
- Added to the docs and the Figma roster.

### Fixed
- Bot bodies could disappear after the move to instancing because of a shader color mismatch.
- Phone header no longer breaks the bot count across lines.

## 1.0.1, Oct 29, 2026
- Added `docs/BOT-STATUS-RULE.md`, the rule every bot follows for posting status.
- Made the Figma file (tokens, wireframes, bot roster) and linked it in `docs/FIGMA.md`.
- Noted in the README which screenshots come from my local test setup.

## 1.0.0, Oct 29, 2026
First version.

### Added
- Worker with password login, signed session cookie, and bearer token for bots.
- SQLite Durable Object for bot status, usage reading, heartbeat, and login rate limiting.
- `POST /api/status`, `POST /api/usage`, `GET /api/state`, cron heartbeat every 5 minutes.
- 3D office: a zone per department with its name in the carpet, my glass corner office, lounge, break room, research corner with animated screens, server racks, plants, usage board, clock in Eastern time.
- 19 bots plus me, with walking, five states, name tags, hover details, and a click card with "Open chat".
- In-browser simulation mode with a clear label and stop button, and `?simulate=1`.
- `status.sh`, `status.mjs`, `usage.sh`, `screenshots.mjs`.
- Docs.
- Deployed to https://virtual-office.marcoserrano.workers.dev with preview URLs turned off.

### Fixed along the way
- Login POST got a 403 in Chrome because `Referrer-Policy: no-referrer` made it send `Origin: null`. Switched to `same-origin`.
- Login redirect dropped the query string (like `?simulate=1`). Now it keeps it.
- The "Simulation" label showed even when the simulation was off. CSS was overriding `hidden`.
- Floor was too orange and one rug too loud. Toned both down, and the sunlight is a little less yellow.
- Some props covered carpet lettering from the camera's angle. Moved or shortened the research screens, fridge, bookshelf, whiteboard, pegboard, easel, and two tall plants.
- Phone view cut off the sides. The camera now looks down the long side of the office on phones.
- Bots walked too slowly on slow machines because each frame's step was capped. Now they keep real time.
- Usage board made bigger so it reads from the overview.

---

# Records moved here in 1.8.0

These are the dated deploy, verification, perf and test records that used to live in CURRENT-STATE.md, perf-budget.md and TESTING.md. They are history, copied as they were. Paths under `screenshots/` name files removed from the working tree in 1.8.0 (`git show bba3394:screenshots/<file>`); new runs write to `/tmp/office-shots/`.

## Deploy and verification records (from CURRENT-STATE.md)

### 1.7.4 — built, not deployed

1.7.4 renames the studio to Serrano Signal and puts the brand colors and Satoshi on the wordmark and the UI chrome. The office is still called Domain Expansion. The logo slot is empty until the owner supplies the file. It is not deployed. Production remains 1.7.2 below. 1.7.3 (the still picture) is also not deployed.

### 1.7.3 — built, not deployed

1.7.3 sharpens the still picture (the framebuffer follows the screen, up to 3x, and drops back while the camera or the people move). It is not deployed. Production remains 1.7.2 below.

### 1.7.2 — DEPLOYED (production: Cloudflare version `b650e7aa`, Nov 8, 2026, 3:28 AM ET)

Production is Cloudflare version `b650e7aa-5601-4769-ba90-e78a390fba6b`, redeployed from master (commit `ad23128`, same app code as `a859abe`) on Nov 8, 2026, 3:28 AM ET (2026-11-08T08:28:24Z) with `npm run deploy` from a clean `git archive`. Previous version: `e20fc3f7-bf55-4c67-815a-c533fea745ea`. PITR reference for this redeploy: 2026-11-08T08:28:18Z. Post-redeploy checks passed: login gate, 11 active / 16 scenery / 28 people, Ayanokoji's CIRO card, About shows 1.7.2, scenery push `403 SCENERY_BOT`, history intact against the pre-deploy backup, 0 console errors.

History: 1.7.2 was first deployed Nov 8, 2026, 1:43 AM ET as Cloudflare version `e20fc3f7-bf55-4c67-815a-c533fea745ea` (previous `83607aaf-d3e5-45f1-86e4-a5f4b1e9d5e9`, PITR reference 2026-11-08T06:43:17Z), with `npm run deploy` from a clean `git archive` of commit `a859abe` (PR #3). `wrangler.toml` and secrets were not changed. There is no database migration and no history delete.

Production checks after the e20fc3f7 deploy (headless Chrome, desktop 1280x800 and phone emulation 390x844): 11 active, 16 scenery, 28 people; Ayanokoji's card shows Chief Intelligence & Research Officer, Strategic Intelligence, reports to Lelouch; his status push is accepted and a scenery push still gets `403 SCENERY_BOT`; all 10 stored history rows from the pre-deploy backup are still there; 0 console errors.

What this build changes:
- Ayanokoji Kiyotaka (`face053e-f02d-42fb-9e76-fdcebee2be8f`, key `ayanokoji`) is active. Same bot id, name, short name, series, look, telescope, and private office. The office was the near-white room with a window seat and one book. Its label is now CIRO, including the rug lettering and the desk field `CIRO Office`.
- Title: Chief Intelligence & Research Officer (CIRO). Department: Strategic Intelligence. He still reports to Lelouch (`5c1e6083-51ca-4658-a742-e59d384ea663`). Profile copy (about, role, responsibilities, skills) is unchanged.
- Roster: 11 active bots, 16 scenery bots, 28 people including Marco.
- His status pushes are accepted. The other 16 scenery bots still get `403 SCENERY_BOT`. He is included in active counts, filters, waiting, health, blocked-on targets, and meeting or handoff checks.
- Stored rows are left in place. Opening the office does not rewrite them. History pruning is still limited to active bots, with the existing 8-day or 3,000-row rule, and it runs only when a later status change is written. Because he is active, that rule now includes his rows the same way it includes every other active bot. Scenery rows stay outside it.
- Simulate work stays in the browser and still moves all 27 bots. Counts stay on the active roster.

### 1.7.1 — DEPLOYED (Nov 8, 2026, 12:15 AM ET; replaced by 1.7.2)

1.7.1 is live: Cloudflare version `83607aaf-d3e5-45f1-86e4-a5f4b1e9d5e9`, deployed Nov 8, 2026, 12:15 AM ET (2026-11-08T05:15:12Z) with `npm run deploy` from a clean `git archive` of commit `aec490d` (aec490dc937f94df82af71cbbe3fff4206327ca0). Previous production version `1a721235-13d0-4154-892b-e63ca078fb47` (1.7.0, commit `e816e58`, deployed Nov 7, 2026, 11:41 PM ET). Durable Object point-in-time-recovery reference: 2026-11-08T05:14:59Z. An authenticated pre-deploy snapshot was saved and hashed outside the repo. `worker/` and `wrangler.toml` are unchanged from 1.7.0, so no API, storage or migration change.

Production checks after the 83607aaf deploy (headless Chromium, desktop 1440x900 and phone emulation 390x844):
- VERIFIED: About reads "Version 1.7.1, Last deploy Sun, Nov 8, 12:15 AM ET". Deployed bundles are byte-identical to the archive build.
- VERIFIED: 28 people rendered, 17 labelled scenery, header "10 bots". `/api/state` returns 10 active bots.
- VERIFIED: pressing Simulate work puts all 17 scenery bots and all 10 active bots to work and moving; the header stays "10 bots"; no scenery bot enters the needs banner.
- VERIFIED: during the simulation the page made no requests at all (no POST/PUT to `/api/*`). The only non-GET request in the whole session was the login POST.
- VERIFIED: stopping the simulation returns scenery to idle and active bots to the same states as before. No page or console errors.
- NOT VERIFIED live: scenery push `403 SCENERY_BOT` (no status POSTs were made in this round). INFERRED from the unchanged worker code, which returned 403 in the 1.7.0 checks.
- NOT VERIFIED: real phone (emulation only).

What 1.7.1 changes, in the browser only:
- Simulate work moves all 27 bots: the 10 active bots and the 17 scenery bots. Desk work, walking, fake meetings, and fake handoffs are visual.
- The Simulation label stays visible while that loop runs. Stopping it restores real status. Scenery returns to the archival pose.
- Counts, waiting, filters, banners, health, and blocked-on targets stay active-only while the simulation runs. Scenery poses are not statuses and do not add to those numbers.
- No fetch, no status push, no worker change. Scenery pushes still get `403 SCENERY_BOT`. Naming a scenery bot in a real `blockedOn`, `meeting`, or `handoff` is still a 400.

### Consolidation v3 — DEPLOYED (Nov 7, 2026, 11:29 PM ET; superseded by 1.7.0 and 1.7.1)

Production deploy of consolidation v3 (Marco approved, directive t86u): Cloudflare version `a920651a-a8a2-45a3-89f2-e8be1257fb22`, deployed Nov 7, 2026, 11:29 PM ET (2026-11-08T04:29:34Z) with `npm run deploy` from a clean `git archive` of commit `004847e` (004847eba3b2e56cc0fd53f92434cd9ba006ba61). Previous production version `7c1228a0-1719-44ea-ab9e-54ed8c94a7ca` (1.6.1). Durable Object point-in-time-recovery reference: 2026-11-08T04:28:38Z (OfficeState is SQLite-backed; Cloudflare keeps 30 days of PITR; the app has no restore endpoint, so using PITR needs a separately approved code change). An authenticated pre-deploy state snapshot was saved and hashed outside the repo. That build still said Version 1.6.1 in About; 1.7.0 adds the scenery card wording and the version bump, and is deployed separately (its version id is recorded in the deploy audit report).

Production checks after the a920651a deploy, with evidence labels:
- VERIFIED: `/api/state` returns exactly 10 active bots, Levi included; `/api/waiting`, history and today are active-only (waiting went from 3 to 1); the office renders 28 people with 17 labelled scenery; header "10 bots"; Levi's card reads Principal Full-Stack Engineer & QA Captain, reports to Lelouch; a status push as a scenery bot gets `403 SCENERY_BOT` and writes nothing; Killua `blockedOn`/`meeting` naming a scenery bot gets 400 and writes nothing; Killua working/done/idle pushes show correctly in state, history and today; all active history rows from the pre-deploy snapshot are still present; heartbeat cron ran on the new version and stays separate from bot pushes; Live/healthy derives from active pushes only; unauthenticated `/` is a 302 to /login and `/api/state`, `/api/waiting` are 401; no page or console errors on desktop and phone-size headless Chromium; deployed bundles are byte-identical to the archive build.
- INFERRED: stored scenery status and history rows are preserved (no delete path in code; pruning is scoped to active IDs). They can no longer be read through any API, so this is not directly observed.
- NOT VERIFIED: waiting thresholds (4h/24h/7 days) cannot be time-tested live; real-phone behavior (phone checks are viewport emulation only); platform routine state, including whether the usage refresh is enabled. The usage reading on the wall board was stale (read Nov 2, 1:07 PM ET) at deploy time and no reading was invented.

Scenery classification is active within the Serrano Signal office application. Platform-level routines and other independent agent activity have not been verified or disabled.

#### What the release contains

- Branch `consolidation-v3`, based on `c0b9711` (1.6.1), merged into `master` for 1.7.0.
- 10 active + 17 scenery = 27 bot entries, plus Marco. All IDs verified against existing profile folders, including sanctioned Levi ID `2647dacd-309c-4dea-b133-d10cf614db2d`. [Full roster](CURRENT-STATE.md#roster).
- Active hierarchy follows Directive v3: Killua/Lelouch → Marco; Levi/Frieren/Senku/Kurapika → Lelouch; Gojo → Frieren; Yor/Jin-Woo → Killua; Clip Bot → Gojo (no dotted duplicate). Killua remains Product.
- All scenery stays rendered/searchable; archival reports-to and copy remain. Scenery is excluded from operational snapshots, waiting, banners, health, active counts/filters, and routing. As of 1.7.1 (deployed Nov 8, 2026, 12:15 AM ET) scenery does take part in the in-browser simulation; that motion is not a status. New pushes receive `403 SCENERY_BOT`. No migration deletes scenery data; existing active-history retention remains.
- Compatible Phase 1.2 canonical identity lookups and integrity tests were adapted, not merged wholesale. Older Clip Bot→Will assumptions were superseded. Yuta’s scenery profile copy was deliberately not rewritten.
- Status lifecycle code is unchanged: working stale >2h; waiting flagged 4h/red 24h; errors urgent until replaced; done by ET date; >7 days quiet for applicable non-errors. Heartbeat/usage remain separate from work updates.
- Known security limitation: the shared status token can still impersonate another eligible active bot. Scenery rejection does not fix that. Per-bot credentials are future work; auth architecture unchanged. [Security](CURRENT-STATE.md#security).
- Final local verification: 192/192 unit, 48/48 contrast, 19/19 API (:8798), 16/16 focused browser, 38/38 existing browser pass flags; typecheck/build pass. Final budget: max sampled 64 draws; office worst 2326 ms, demo worst 2388 ms. Initial demo load failure is retained in TESTING.
- Pre-deploy verification was local/offline, on isolated ports 8797 and 8798 (see TESTING). Production checks are listed above with their labels; local results are not production proof.
- Routine pausing and profile-file consolidation are separate workstreams, not proven by this repo’s scenery field.

### Previous live baseline: 1.6.1 (verified Nov 2, superseded by the Nov 7 deploy)
| | |
|---|---|
| Version | 1.6.1 (Phase 1.1: feed trust gaps closed) |
| Cloudflare version id | 7c1228a0-1719-44ea-ab9e-54ed8c94a7ca |
| Deployed | Nov 2, 2026, 5:32 PM ET (`npm run deploy`) |
| Commit | 0ab3800 on `master` (merge of `phase1.1-gaps` at f2085e6, with `--no-ff`; a docs-only commit after it fills in this page) |
| Tags | `v1.6.1` on 0ab3800 (this release), `v1.6.0` on 19ba28e (the rollback point; 1.6.0's deployed code was built from c83734b and 19ba28e adds docs only) |
| Live URL | https://virtual-office.marcoserrano.workers.dev (password protected; only `/demo` is public, on sample data) |
| Previous release | 1.6.0, deployed Nov 2, 2026, 4:50 PM ET, Cloudflare version 046f4b5d-de5d-462b-90b9-4df5907500c6, commit c83734b (tag `v1.6.0`) |

Checked on the live site right after the deploy: `/` with no session is a 302 to `/login`, `/api/state` says 401 without a session and 200 with one (26 bots), the About panel says Version 1.6.1 and Last deploy Mon, Nov 2, 5:32 PM ET, `GET /api/waiting` says 401 without auth and 200 with the bearer token (`Cache-Control: private, no-store`, `Vary: Cookie, Authorization`), a `POST` to `/api/waiting` is a 405 with `Allow: GET`, and a status push for Marco's id is a 403 (stores nothing). The Live pill says "Last fetched" with a time in ET, and no break text appears on the page or in the shipped script. No other statuses were pushed.

### What 1.6.1 changed
- No made-up break text on cards, and no walk to break spots after a failed first poll.
- The Live pill says when the page last fetched the state, apart from when a bot last pushed.
- Loading, can't reach the feed with nothing loaded, and can't reach the feed showing the last known state are three separate states.
- A malformed time counts as unknown, never fresh or working.
- Marco kept all six items that rode along in 1.6.0 (Nov 2). The list is in `/workspace/audit/phase1.1-out-of-scope.md`, outside the repo.

### Endpoints (since 1.6.0)
- `GET /api/waiting`: read only, bearer token or session. Who's waiting on Marco, oldest first, with age and level. Any other method is a 405. The waiting-on-Marco routine is live and reads it, so changing or removing it breaks that routine.
- `POST /api/status` takes `blocked` with `blockedOn:<botId>`, gives Marco's id a 403, and is limited to 30 a minute per bot (429 with `Retry-After`). No office-wide cap.
- `POST /api/usage` is limited to 10 a minute.
- `/api/state` is GET only (405 with `Allow: GET` otherwise).

### Latest perf numbers
Source: `npm run test:budget -- https://virtual-office.marcoserrano.workers.dev`, run against the live 1.6.1 site on Nov 2, 2026, about 5:33 PM ET. One run, it passed (exit 0). It's a phone proxy, not a real phone: headless Chrome with software WebGL (SwiftShader), 390 x 844 at 3x, CPU slowed 4x, real network from my machine to Cloudflare. Draw calls are sampled on `/demo/`.

| | Rule | Measured |
|---|---|---|
| Most draw calls in a phone view | under 100 | 65 (overview) |
| Office load (Sign in to office on screen), 3 runs | 3,000 ms or less each | 2,797 / 2,237 / 2,339 ms |
| Demo load (cold), 3 runs | 3,000 ms or less each | 2,587 / 2,291 / 2,298 ms |

Heads up: the worst load this run is the office at 2,797 ms, 203 ms under the line. The 1.6.0 live run had 62 draws and a worst load of 2,884 ms (demo). Earlier perf numbers in the other docs come from local runs unless they say live.

### Tests for 1.6.1
On the branch and again on `master` after the merge: `npm run typecheck` and `npm run build` pass; `npm run test:unit` passes (deploy stamp, `with` 33 of 33, `safeNext` 37 of 37, freshness 50 of 50, status view 19 of 19, `scripts/test-phase11.mjs` 19 of 19); `npm run test:contrast` passes (48 of 48); `scripts/test-local-api.mjs` 17 of 17 against a local `wrangler dev` on port 8797 with a fresh state folder. Screenshots of the 1.6.1 UI are `screenshots/p11-*` (local, before the release) and `screenshots/live161-*` (live, after it). They are not committed.

### Roster facts for the historical live 1.6.1 baseline
- Marco plus 26 bots (Clip Bot is new in 1.6.0, in Design, reporting to Will with a dotted line to Gojo). The roster lives in `src/team.ts`.
- Marco is the top. He's the only entry with no manager (`reportsTo: null`), on purpose.
- Lelouch (CEO) and Killua (Lead Bot and Workforce Coordinator) report to Marco. The other C-suite report to Lelouch.
- Kafka Hibino (Demo Builder) reports to Chrome, the CTO (fixed in 1.5.1, it was blank before). So Chrome has two direct reports: Fern and Kafka. Kafka's handoff chain is Chrome, Lelouch, Marco.
- Handoffs (the `with` field) only go to a manager in the sender's own chain. The Worker rejects anything else with a 400.


## Perf measurements by release (from perf-budget.md)

### Where 1.3.0 stands (measured Oct 30, 2026)
| | Rule | 1.2.0 (round 2) | 1.3.0 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 74 (72 in the overview) | 57 (57 in the overview) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 1,826, 1,922, 1,989 ms | 1,865, 1,885, 1,921 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 1,856, 1,901, 1,884 ms | 1,830, 1,916, 2,007 ms |

Both versions pass. The 1.2.0 column is the round 2 commit run through the same check. 1.3.0 has 2 more bots, 10 offices and a bigger floor and still uses fewer draw calls with load in the same range, because the extra stuff was paid for (see the CHANGELOG for what came out).

### Where 1.3.1 stands (measured Oct 30, 2026)
The machine was slower today than when I measured 1.3.0 above, so I ran 1.3.0 (ff7dfaf) and 1.3.1 back to back, three rounds each.

| | Rule | 1.3.0, same machine today | 1.3.1 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 57 | 66 (start view), 52 to 63 turned around |
| Office load, phone, 4x CPU, worst of 3 | 3,000 ms or less | 2,289 / 2,283 / 2,931 ms | 2,494 / 2,514 / 2,489 ms |
| Demo load, phone, 4x CPU, worst of 3 | 3,000 ms or less | 2,391 / 2,622 / 2,325 ms | 2,418 / 2,519 / 2,542 ms |

Both pass. 1.3.1 costs 9 draw calls for the folding walls and its office load is a bit slower (details in the CHANGELOG). That's the next thing to pay back.

### Where 1.4.0 stands (measured Oct 30, 2026, local preview)
| | Rule | 1.3.1, same machine today | 1.4.0 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 66 | 64 (overview 64, open floor 56, C-suite 33, lounge 45, Killua's office 39, Meeting Room 42, Library 41, turned 180 degrees 57, simulation 64) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,935 / 2,100 / 2,005 ms | 2,479 / 2,129 / 2,091 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,567 / 1,733 / 1,783 ms | 2,269 / 2,204 / 2,323 ms |

Both pass. The new interior (Killua's office, the new rooms, 16 series paintings plus two feature pieces, three living walls) was paid for by merging all the art and living walls into one texture and one draw call, simpler sofas, and fewer small props (the full list of cuts is in the CHANGELOG). The budget check now samples nine views instead of five: overview, open floor, C-suite row, lounge, Killua's office, Meeting Room, Library, turned 180 degrees, and the simulation.

### Where 1.5.0 stands (measured Nov 1, 2026 on local `wrangler dev`, before the deploy; 1.5.0 was deployed the same day)
| | Rule | 1.4.0 | 1.5.0 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 64 | 60 (overview 60, open floor 48, C-suite 31, lounge 47, Killua's office 33, Meeting Room 44, Library 41, turned 180 degrees 53, simulation 60) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,479 / 2,129 / 2,091 ms | 2,404 / 2,474 / 2,452 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,269 / 2,204 / 2,323 ms | 2,472 / 2,547 / 2,456 ms |

Both pass. The lobby costs one draw call (the door glass) and the ten offices' props bake into existing calls, so the phone overview went down from 64 to 60. Up close the lobby is 44 to 47 calls, the main door 38 or 39, and each office 23 to 32. Two earlier runs the same day: one passed (office 2,280 / 2,449 / 2,352 ms, demo 2,352 / 2,263 / 2,470 ms), and the first failed with a worst office load of 3,320 ms. Both earlier runs had an old headless Chrome from a stuck screenshot run still using about half a CPU in the background, so they measured a loaded machine; the table is from a clean rerun. Loads are 100 to 300 ms slower than 1.4.0 on this proxy (the bigger art atlas and the lobby). That's the next thing to pay back.

### Where 1.5.1 stands, live (measured Nov 2, 2026, 2:48 PM to 2:49 PM ET, on the real site)
First run against the live site instead of local `wrangler dev`: `npm run test:budget -- https://virtual-office.marcoserrano.workers.dev`, run right after the 1.5.1 deploy (Cloudflare version 179c8145-a3c7-4085-97ba-e4e717e80a59). No stray headless Chrome was running before it started. Same proxy as above (headless Chrome, SwiftShader, 390 x 844 at 3x, CPU slowed 4x), but the network is the real one from my machine to Cloudflare, not localhost. The office runs log in with the real password. The draw call views are sampled on `/demo/` like always, so they use sample data, and the simulation there never talks to the API. One run, exit code 0.

| | Rule | 1.5.1 live |
|---|---|---|
| Most draw calls in a phone view | under 100 | 64 (overview 64, open floor 48, C-suite 31, lounge 47, Killua's office 33, Meeting Room 44, Library 41, turned 180 degrees 53, simulation 60) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,896 / 2,669 / 2,524 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,400 / 2,852 / 2,799 ms |

Both pass, but the worst office load (2,896 ms) is only 104 ms under the line. Loads are slower than the local 1.5.0 numbers above, which makes sense since this one goes over the real network. The overview read 64 draw calls here vs 60 in the local 1.5.0 run; 1.5.1 doesn't change any 3D code, so I haven't pinned down why yet. Worth a look on the next run. Still well under 100.

### Where 1.7.4 stands (measured Nov 10, 2026, offline, local `wrangler dev`, not deployed)

Same proxy as the automated check: headless Chrome, SwiftShader, 390 x 844 at 3x, CPU slowed 4x, local network. 1.7.3 is master `a13dcc3`, measured first on this machine. 1.7.4 was measured after, same command (`npm run test:budget` against `http://127.0.0.1:8787`, 3 runs). These are not live-site numbers and not a real phone.

| | Rule | 1.7.3, this machine | 1.7.4 |
|---|---|---|---|
| Most draw calls in a phone view | under 100 | 62 (overview 62, open floor 49, C-suite 30, lounge 52, Killua's office 31, Meeting Room 46, Library 42, turned 180 degrees 55, simulation 61) | 66 (overview 66, open floor 49, C-suite 30, lounge 52, Killua's office 31, Meeting Room 46, Library 42, turned 180 degrees 55, simulation 61) |
| Office load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,809 / 2,414 / 2,417 ms | 2,373 / 2,395 / 2,372 ms |
| Demo load, phone, 4x CPU, 3 runs | 3,000 ms or less | 2,558 / 2,452 / 2,488 ms | 2,463 / 2,194 / 2,609 ms |

Both pass. The rename does not add a mesh. The lobby sign is still painted into the one art atlas. The overview sample read 66 draws after and 62 before. A second look at the 1.7.4 overview, three frames in a row, also read 66. Vite's office JS was 772.02 kB (gzip 214.68 kB) before and 772.05 kB (gzip 214.59 kB) after. CSS was 29.04 kB (gzip 6.67 kB) before and 29.25 kB (gzip 6.66 kB) after. The three self-hosted font files grew from 52,896 bytes to 76,440 bytes.


## Screenshot suite results by release (from TESTING.md)

1.6.1 results, Nov 2, 2026, about 5:20 to 5:34 PM ET: typecheck, build, `npm run test:unit` (deploy stamp, `with` 33/33, `safeNext` 37/37, freshness 50/50, status view 19/19, phase 1.1 19/19), `npm run test:contrast` (48/48) and `scripts/test-local-api.mjs` (17/17 on a local `wrangler dev`, port 8797, fresh state) all passed on the branch, then again on `master` after the merge. Live checks and the live budget run are in `docs/CURRENT-STATE.md`.

1.6.0 results, Nov 2, 2026, about 4:45 to 4:52 PM ET: after Marco's calls (waiting gets "No recent update" after 7 days, office-wide cap dropped), typecheck, build, `npm run test:unit` (deploy stamp, `with` 33/33, `safeNext` 37/37, freshness 50/50, status view 19/19), `npm run test:contrast` and `scripts/test-local-api.mjs` (14/14 on a local `wrangler dev`, port 8797, fresh state) all passed on the branch, then again on `master` after the merge and after folding in PR #1. Live checks and the live budget run are in `docs/CURRENT-STATE.md`.

Local results from Nov 2, 2026, about 4:35 PM ET, branch `phase1-status-freshness` after Armin's and Chrome's review fixes and the R1 backfill fix (not deployed, local only): typecheck and build pass. `npm run test:unit` passes: deploy stamp pass, `with` 33 of 33, `scripts/test-freshness.mjs` 47 of 47 (adds DST midnights, the exact 4h and 24h lines, future timestamps, since keep and reset, the Live badge at exactly 2h, the roster-sized office cap with 25 bots at 30 plus a quiet bot and a noisy bot's 31st, the read-side Marco filter, the PRAGMA check and the `since_` backfill from the start of the current run in history) and `scripts/test-status-view.mjs` 19 of 19 (chips by kind, the "No update" chip, no counts when the feed failed, summary, needs ordering and ties, clock skew, `withoutLeads`). `npm run test:contrast` passes. Against a local `wrangler dev` on 127.0.0.1:8797 with a fresh state folder, `scripts/test-local-api.mjs` passed 14 of 14 (adds blocked without blockedOn is a 400, a new state resets since, `/api/waiting` cache headers, 405 with `Allow: GET` on the read endpoints, and 25 bots x 30 in one minute with the quiet bot getting a 200 and the noisy bot's 31st a 429). Migration check on a temp port and folder: on master's code Denji pushed waiting then a waiting keepalive, and Kurapika went waiting, working, waiting, then a keepalive. Starting this branch on the same folder, `/api/waiting` gave Denji's first push and Kurapika's second waiting push as `since`, not the keepalives, and a keepalive after the upgrade kept it. Screenshots retaken: `screenshots/p1-*`, plus `p1-local-*-5-filter-chips` (chips read Working 2, Waiting 2, Blocked 1, Error 0, Idle 0, No update 21 on the seeded local office). Budget (local, `npm run test:budget -- http://127.0.0.1:8797`, the headless proxy, not a real phone): BUDGET OK, max 62 draws per phone frame (< 100), office loads 2526, 2451, 2176 ms and demo loads 2272, 1986, 2217 ms with the CPU at 4x, worst 2526 ms (<= 3000).

Results from Nov 2, 2026, 1.5.1 (deployed 2:48 PM ET as Cloudflare version 179c8145-a3c7-4085-97ba-e4e717e80a59): `npm run test:unit` passes (deploy stamp pass, `with` parser and planner 33 of 33, including the new Kafka to Chrome handoff case), `npm run test:contrast` passes (every pair AA), typecheck and build pass. The budget check ran against the live site at 2:48 PM to 2:49 PM ET and passed: 64 draw calls max, office loads 2,896 / 2,669 / 2,524 ms, demo loads 2,400 / 2,852 / 2,799 ms. Details in `docs/perf-budget.md`. Live checks after the deploy: `/` sends you to `/login`, `/api/state` says 401 without a session, a wrong password stays on the login page, the right one opens the office, and the About panel says Version 1.5.1. The screenshot script was not rerun for 1.5.1.

Local results from Nov 1, 2026, 1.5.0 (`screenshots/v150-report.json`, local `wrangler dev`, run before the deploy; 1.5.0 was deployed Nov 1, 2026 as Cloudflare version c53dde84-34a5-4c1c-bee5-c202c796ca55): the run exits 0, and everything passes on desktop and phone. Unit tests: deploy stamp pass, `with` parser and planner 32 of 32. Contrast: every pair AA. Idle: 0 tag pixels changed (desktop and phone), and with Reduce motion 0 pixels changed. Tag turns: desktop 4 hidden at the start, phone 10, every tag showed within 40 seconds, 0 overlapping samples. Full turn draw calls: desktop 65 / 54 / 58 / 61, phone 61 / 55 / 54 / 65. Every turn has 0 tag overlaps, nothing on the lettering, and its tap passes. The compass and `R` pass. Phone gestures, the glide stopping under Reduce motion, and the body tap pass. Close-ups:

| | Desktop draw calls | Phone draw calls |
| --- | --- | --- |
| Lobby | 44 | 47 |
| Main door | 39 | 38 |
| Offices (CEO, CMO, COO, CFO, CTO, CDO, CIRO, CAIO, CAO, CCO) | 31, 29, 23, 23, 23, 23, 23, 23, 23, 26 | 32, 32, 32, 30, 30, 27, 27, 27, 27, 27 |
| Meeting with 4 seated | 44 | 45 |

The handoff walk and arrival pass on both. The arrival holds and skips, and the panels fit (15 panels at 320, 360, 390 and 430 wide, 0 with problems). The demo passes. The cards for Will and Momo pass, with no ratings. The first run of the day showed the meeting but no handoff walk, because the handoff used Nami, whose manager was in the meeting. The script didn't check for the walk back then, so the missing walk didn't fail the run. That run also froze for minutes in the CAO and CCO close-ups. The freeze was the render loop doubling (see `docs/CHANGELOG.md`, 1.5.0, Fixed). Both are fixed, and this run is after the fixes.

Local results from Oct 30, 2026, 1.3.1 (`screenshots/v131-report.json`): the run exits 0, everything passes on desktop and phone. Tag turns are the same as 1.3.0 (desktop 3 hidden at the start, phone 13, every tag showed within 40 seconds, 0 overlapping samples). Phone gestures: one finger turned the view 61 degrees and kept the target, two fingers slid it, no card opened. Fit check: 15 panels at each of 320, 360, 390 and 430 wide, 0 with problems. Full turn:

| Turned | Desktop draw calls | Desktop tags shown | Phone draw calls | Phone tags shown | Tag overlaps, lettering, bots on lettering | Tap after the turn |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 66 | 23 | 66 | 15 | 0, 0, 0 | pass |
| 90 | 58 | 21 | 54 | 14 | 0, 0, 0 | pass |
| 180 | 58 | 22 | 52 | 14 | 0, 0, 0 | pass |
| 270 | 60 | 26 | 63 | 15 | 0, 0, 0 | pass |

The compass brings the view back to 0 on both, and `R` does on desktop.

Local results from Oct 30, 2026, 1.3.0 (`screenshots/v130-report.json`): all pass on desktop and phone, 0 tag overlaps, nothing on the lettering, one tap opens the right card, card keys pass, no ratings. Tag turns: desktop had 3 tags hidden at the start (Erwin, Armin, Iida), phone 13, and on both every tag showed within 40 seconds with 0 overlapping samples.

Local results from Oct 30, 2026, 1.2.0 (`screenshots/local-report.json`): all pass, including round 2 and the demo checks, on desktop and phone, with 0 tag overlaps and nothing on the lettering.


## Other test records (from TESTING.md)

### The idle checks (1.4.0)
Since 1.4.0 bots move on purpose even when nothing happens: working bots type, waiting bots do the look-busy loop at their desks, and idle bots relax in the lounge, the cafe or the library nook. That is ambient motion, not status. So the old "idle bots must be pixel-still" rule moved behind Reduce motion, and new checks make sure status never moves. Together they are stricter than before:

- **Tags hold still.** Two snapshots 1 s apart: every name tag must have the same text, the same state classes, and the same position when it shows in both. The tag pixels, with bot bodies and TV pictures cut out, must not change at all (0 px).
- **Place follows the real status.** No bot whose real pushed status is idle may be at a desk. Each idle bot must be on a break (lounge, cafe, library nook, or Killua in his own armchair).
- **The loops must actually run.** Over 2.5 s, the pixels of the bots on a break and the waiting bots have to change. If nothing moved, the check fails.
- **Reduce motion is strict.** With Reduce motion on, idle bots and every tag must be pixel-still (0 px), with only the TV pictures and working bots cut out. This is the pre-1.4.0 rule, now on the setting that promises it.

Local results from Oct 30, 2026, 1.4.0 (`screenshots/v140-report.json`):

| Check | Desktop 1440 x 900 | Phone 390 x 844 |
|---|---|---|
| Tag pixels changed, bots and TVs cut out | 0 of 15,650 | 0 of 37,394 |
| Tag text, state and position identical | yes | yes |
| Idle bots at a desk | 0 | 0 |
| Ambient loops moving (20 bots) | 1,761 px changed | 931 px changed |
| Reduce motion, idle bot and tag boxes | 0 of 48,581 | 0 of 56,719 |
| Whole frame (TVs, screens, loops included) | 1,309 of 1,296,000 (0.10%) | 893 of 1,316,640 (0.07%) |
| Tags hidden at start / never shown in 40 s / overlap samples | 4 / 0 / 0 | 11 / 0 / 0 |

Real statuses in that run: 19 idle, 4 working, 1 waiting, 1 done, 1 error. Of the idle bots, 14 were in the lounge and 5 in the cafe.

Turning the office all the way around, every 90 degrees, had 0 tag overlaps and nothing on the lettering at every stop. Draw calls per stop:

| Turned | 0 | 90 | 180 | 270 |
|---|---|---|---|---|
| Desktop | 68 | 57 | 61 | 64 |
| Phone | 64 | 58 | 57 | 68 |

Everything else in `npm test` passed too: the unit checks, the contrast check (lowest 5.44:1), the budget (64 draws, slowest phone load 2,479 ms), tag and body taps (including Killua in his office), phone gestures, the Settings and card fit at 320, 360, 390 and 430 px wide (15 panels each, 0 problems), round 2 and round 3 keyboard checks, and the demo checks.

### The idle diff
The point: when everyone is idle, nothing should move. The script compares the two idle shots pixel by pixel. It reports the whole frame and, separately, the boxes around every bot and tag. The rest of the frame is allowed small changes from things that are supposed to move (research screens, TVs, server LEDs, the clock).

Since 1.1.1 idle bots hang out near the TVs, so some bot and tag boxes cover a TV picture. The script also reports the bot and tag boxes with the TV pictures cut out, and that number must be zero.

Since 1.3.0 the boxes of working bots are cut out of that number too. Working bots type at their desks on purpose, and behind a see-through tag that shows up as changed pixels. Idle bots still count.

Local results from Oct 30, 2026, 1.3.1:

| Size | Whole frame changed | Bot and tag boxes changed | Same, TV pictures and working bots cut out |
| --- | --- | --- | --- |
| Desktop | 201 of 1,296,000 px | 19 of 56,457 px | 0 of 51,324 px |
| Phone | 62 of 1,316,640 px | 18 of 52,685 px | 0 of 49,486 px |

Local results from Oct 30, 2026, 1.3.0:

| Size | Whole frame changed | Bot and tag boxes changed | Same, TV pictures and working bots cut out |
| --- | --- | --- | --- |
| Desktop | 416 of 1,296,000 px | 16 of 56,457 px | 0 of 51,324 px |
| Phone | 302 of 1,316,640 px | 96 of 52,685 px | 0 of 49,486 px |

Local results from Oct 30, 2026, 1.2.0:

| Size | Whole frame changed | Bot and tag boxes changed | Same, TV pictures cut out |
| --- | --- | --- | --- |
| Desktop | 252 of 1,296,000 px | 22 of 64,276 px | 0 of 62,915 px |
| Phone | 56 of 1,316,640 px | 15 of 64,572 px | 0 of 63,892 px |

Local results from Oct 29, 2026, 1.1.1:

| Size | Whole frame changed | Bot and tag boxes changed | Same, TV pictures cut out |
| --- | --- | --- | --- |
| Desktop | 255 of 1,296,000 px | 16 of 66,272 px | 0 of 65,383 px |
| Phone | 58 of 1,316,640 px | 30 of 56,570 px | 0 of 55,144 px |

Earlier local results, 1.1.0:

| Size | Whole frame changed | Bot and tag boxes changed |
| --- | --- | --- |
| Desktop | 687 of 1,296,000 px | 0 of 28,717 px |
| Phone | 121 of 1,316,640 px | 0 of 26,778 px |

Live results on https://virtual-office.marcoserrano.workers.dev, Oct 29, 2026 (full numbers in `screenshots/live-report.json`):

| Size | Whole frame changed | Bot and tag boxes changed |
| --- | --- | --- |
| Desktop | 678 of 1,296,000 px | 0 of 28,717 px |
| Phone | 110 of 1,316,640 px | 0 of 26,778 px |

### Status push test
1. Set Killua to idle, load the page, see Killua in the lounge.
2. `scripts/status.sh 7ddeb788-b1b2-4903-8730-18960736eaa5 working "Testing the status push"`
3. Within one poll (15 seconds), Killua walks to his desk. Since 1.4.0 that desk is in his own corner office at the far right of the back row, not the Product pod.

Result locally: Killua started walking on the next poll and was seated at the desk 15 seconds after the push. Screenshot: `screenshots/local-desktop-6-goji-working.png`.

Live: pushed Killua `idle` / "Office online" with `scripts/status.sh` (reading `~/.config/virtual-office/env`). `/api/state` returned it and the card (still named Goji back then) showed "Office online, last updated just now, Thu, Oct 29, 10:41 PM ET". Screenshot: `screenshots/live-desktop-6-goji-online.png`.

New bots, Oct 30, 2026, 1.3.0, local: `npm run seed:local` pushed `working` for Gojo (`b46a36d2-0fed-45a0-9fad-a1ee55478c8a`) and Yor (`b4a94468-c129-4fe9-9058-188a8dc095ed`). Both got 200, and both show in the feed and walk to their desks (`screenshots/v130-desktop-2-overview.png`). The same pushes to an unpatched 1.2.0 (62bff04) got 400, which is why the server change from the live hotfix has to ship with this version.


### Round 2 perf and Lighthouse (Oct 30, 2026)
Perf: `screenshots/perf-v120.json` and `screenshots/perf-v120-idle-settled.json`, compared with a fresh run of 1.1.1 (commit 3269320) on the same machine the same day, `screenshots/perf-v111-rerun.json`. The table is in the CHANGELOG under 1.2.0.

Lighthouse: `docs/lighthouse/2026-10-30.md`.

#### 1.3.1 live check (Oct 30, 2026, about 9:40 AM ET)

Deployed from commit d160fe5, Cloudflare version 39d4ad0c-56ac-42fe-937e-196efbbf5bec. Checked on the live site with a throwaway Playwright script (deleted after).

- Login works. No console errors or page errors on desktop or phone.
- /api/state lists Marco plus the 25 anime bots. Statuses came through as they were (14 waiting, 11 idle), and the header says the same.
- About shows Version 1.3.1 and Last deploy Fri, Oct 30, 9:36 AM ET.
- Phone Settings sits inside the screen (14 to 376 px on a 390 px screen) with no side scroll.
- Phone turned to 0, 90, 180 and 270: 0 furniture or bots on the lettering bands at every angle, and the walls fold at 90 and 180.
- A real one finger drag turned the view (0 to 283 degrees) without opening a card. Tapping Senku after that opened the right card. The compass took it back to 0.
- Screenshots: `screenshots/v131-live-*`.


### Consolidation v3 (deployed Nov 7, 2026, 11:29 PM ET as Cloudflare version a920651a; local results below)

The results in this section are local/offline and were the pre-deploy gate. Production checks after the deploy are in `docs/CURRENT-STATE.md` with VERIFIED / INFERRED / NOT VERIFIED labels.

#### 1.7.0 follow-up (Nov 7, 2026 ET; local/offline)

Scenery cards now say "No operational status (scenery)" instead of "This bot has never sent a status"; active bots keep the old wording. New unit case in `scripts/test-phase11.mjs` (now 20) and a Chrome-card assertion in `scripts/test-consolidation-browser.mjs`. From a clean archive of the commit: typecheck pass, unit **193/193** (deploy 11, with 33, safe-next 37, freshness 50, status-view 19, Phase 1.1 20, roster 14, consolidation 9), contrast **48/48**, local Worker API **19/19** on a fresh :8798 state, focused desktop/phone browser **16/16**, build pass.

`test:unit` now includes adapted Phase 1.2 canonical-roster tests and isolated SQLite-backed OfficeState tests. The 1.7.0 run covered 10 active / 17 scenery / 27 bots. As of 1.7.2 (built, not deployed) those tests expect 11 active and 16 scenery, with Ayanokoji active and the other scenery pushes still rejected. They also cover original identity/looks/metadata, archival relationships, active reports-to, Levi, unique finite desks, active-only routing and demos, scenery waiting/error/history/today/health exclusion, preserved stored rows and archived history, old lifecycle behavior, explicit simulation guards, and client approval wording. The Cloudflare DurableObject base class is shimmed in the SQLite tests; SQL queries and actual OfficeState methods execute unchanged against Node SQLite. This is not live Durable Object verification.

`test-local-api.mjs` runs ONLY on localhost, with BASE explicitly set to :8797. Legacy scenery senders in positive cases were replaced by approved active bots. Full-load rate case is now 9 active busy bots ×30 plus one quiet bot, with the same per-bot 31st-request rejection and usage cap. Unit counter tests still cover arbitrary 40-bot load without an office-wide cap.

Screenshots and budget scripts use headless Chrome + SwiftShader. Results are local proxies, not real-device or production claims. Office budget is strictly fewer than 100 draws and no more than 3,000 ms; 60 draws applies only to new client builds, not this office.

#### Final verification results (Nov 7, 2026 ET; local/offline only)

| Check | Passed | Failed | Evidence |
| --- | ---: | ---: | --- |
| Unit (deploy 11, with 33, safe-next 37, freshness 50, status-view 19, Phase 1.1 19, roster 14, consolidation 9) | 192 | 0 | `/home/box/v3-unit-final.log` |
| Contrast | 48 | 0 | `/home/box/v3-contrast-final.log` |
| Local Worker API on fresh :8798 state | 19 | 0 | `/home/box/v3-api-final.log` |
| Focused desktop/phone consolidation browser cases | 16 | 0 | `/home/box/v3-consolidation-browser-verified.log` |
| Existing full browser harness reported pass flags (plus its invariant checks) | 38 | 0 | `screenshots/v3-verified-report.json`; script exit 0 |
| TypeScript, both projects | pass | 0 errors | `/home/box/v3-typecheck.log` |
| Office + demo production builds | pass | 0 errors | `/home/box/v3-build-final.log`; three existing demo font URL build-time warnings |

Final budget (run alone, headless Chrome/SwiftShader, phone 390×844 @3x, 4× CPU, localhost): sampled max **64 draw calls**, office loads **2121/2326/2077 ms**, demo loads **2388/2104/2122 ms**. Both budget gates passed (under 100 draws and under 3,000 ms). The first run had one 3135 ms demo load and failed that load gate; it remains recorded in `/home/box/v3-budget.log`. The final isolated run is `/home/box/v3-budget-final.log`. No real-device or production performance claim.

Initial browser runs caught a missing waiting fixture and simulated handoff churn. Seed fixtures were made active-only and applied before the final run. The smaller active simulation pool could overwrite a staged handoff before arrival; fake visitors now have a 24-tick (40.8-second) hold, and explicit staging may replace an automatic handoff. These changes are **simulation-only**, never real status freshness timers. Targeted regressions and final desktop/phone arrival checks pass. A focused test also waits for the existing one-second roster DOM hydration before asserting its count.

The 17 complete scenery roster objects were independently compared with master: all fields unchanged except the added scenery flag (`/home/box/v3-archive-verification.log`). Profile instruction files and platform routine state are outside this executor’s repository workstream; no routine-inactivity claim is implied.

To rerun focused cases: `BASE=http://127.0.0.1:8797 node scripts/test-consolidation-browser.mjs`. Seed before the existing screenshot harness: `BASE=http://127.0.0.1:8797 node scripts/seed-local.mjs`. Never point local fixtures at production.

