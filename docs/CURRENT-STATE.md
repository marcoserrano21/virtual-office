# Current state

Updated Dec 27, 2026. **Preview candidate (not live): 3.9.1 activation code** on branch `preview/activation-3-9-1`: CRM `crm_*` tables + backfill/dual-write/`CRM_STORAGE_MODE` rollback flag, Signal Room tables + authenticated routes, Stripe webhook HMAC verification + idempotent apply, hash-only portal tokens, activation readiness in health. Code only; production blockers (merge/deploy, KV/R2 scope, Stripe secret, bot tokens, runner host) are listed exactly in [ACTIVATION.md](ACTIVATION.md). Marco merge/deploy approval required.

The one doc to read first. It says what is live, what is only a candidate, how the office works, and how to run, test, deploy and roll it back. Dated records (deploys, perf runs, test runs by release) are in [CHANGELOG.md](CHANGELOG.md). Design decisions with their reasons are in [decisions/](decisions/). The story for outsiders is [case-study.md](case-study.md).

Updated Dec 24, 2026. **Preview candidate (not live): 3.4.19 thread tools, Iggy queue, plain Scorecards** on branch `preview/scorecards-thread-tools-3-4-19`: per-thread search/status/channel/sort with 5-per-page pagination; Today Iggy-owned queue for follow-up dues, consultations/calls, outgoing messages and coming-up items; Scorecards verdict plus four key numbers first with all analysis in plain collapsed accordions. No schema/live-record change; Marco merge/deploy approval required.

Updated Dec 22, 2026. **Preview candidate (not live): proposal v5.4 defaults** on branch `preview/proposal-v5-4`: proposal generation, agreement terms, job seeds/phases/expectations, handoff rendering/autofill, and invoice autofill notes now mirror canonical v5.4 (Marco kickoff/walkthrough/close calls, recorded screen walkthrough checked for smooth playback, no Loom/Iggy client-facing, Launch production build/deploy to client-owned hosting + domain DNS MX/TXT untouched + source transfer on final payment with scope guardrails, $99/month Care Plan via automatic Stripe Subscription cancel with 7 days notice vs self-managed $0/month). Code/defaults only; live records, existing drafts/jobs/invoices, and production data are unchanged, and quota blocks live verification until reset. Marco merge/deploy approval required.

Updated Dec 21, 2026. **3.4.12 is live** (master `65e6743`, PR #41 merge, deployed Dec 21, 2026, GitHub Actions run 50932883233 success; 3.4.11 PR #40 merge `4e51761`, run 50915009612). Audit P0/P1/P2 fixes plus auto-sync live: 30-second revision polling (immediate on focus/online/cross-tab), freshness indicator, stale budget under 60 seconds, editing never clobbered, conflict audit. Office activity/content log live in Messages; the Dec 21 general log was migrated out of the UB Hair Salon note into proper Activity entries, preserving UB-specific note content. Deploys run manually from GitHub Actions, Deploy Virtual Office workflow, using the CLOUDFLARE_API_TOKEN repository secret.


## Live: 3.4.12 (Dec 21, 2026)

Audit P0/P1/P2 fixes plus auto-sync: revision endpoint with 30-second polling (15s retry, immediate on focus/visibility/online/cross-tab), Live/Update-ready/Stale/Offline freshness indicator on Dashboard and Invoicing, stale budget under 60 seconds, edit/dialog-safe deferral so typing is never clobbered, invoicing quiet poll, queue conflict audit and runner schedule design in docs/AUTOSYNC.md. Dedupe canonical ID with duplicate warning/merge preview, sync/runner/approval SLA badges, bulk-approve preview gating, counts from one source, Messenger blocker fallback, sample denominators, Clear filters, recipient draft preservation, holiday-aware follow-ups, Office label/skeleton/edit-preserve/mobile-tap polish. Merged in PR #41 (`65e6743`) and deployed Dec 21, 2026, Actions run 50932883233 success. Ceilings: duplicate merge and bulk approve remain preview/gating surfaces with per-record confirm; runner scheduling/token and external brief import remain Marco activations, external freshness never faked.

## Live: 3.4.11 (Dec 21, 2026)

Activity/content log inside Messages: posts, outreach, replies, matching intros, business events and notes with entered date/time, channel, related prospect/job/message or general label, live link, preview/screenshot link and note, status, response/outcome, details and sample flag. Create/edit/delete with append-only audit and tombstone; search/filters/pagination, global search deep link, Messages calendar events, Activity CSV and Export all. Nothing sends or publishes from the log. Merged in PR #40 (`4e51761`) and deployed Dec 21, 2026, Actions run 50915009612 success. The Dec 21 general log was migrated out of the UB Hair Salon note visibly into proper Activity entries, preserving UB-specific note content.

## Live: 3.4.10 (Dec 20, 2026)

Editable prospect Name and Next step/due in Edit dialog, shown in prospect header; ID/key, notes, links, status, proposals, jobs, messages and history preserved; duplicate-name guard and rename/next-step audit history. Merged in PR #39 (`7107022`) and deployed Dec 20, 2026 8:27 PM ET, Actions run 50707619967 success. UB Hair Salon, Maid To Clean, and Lam's Detailing renamed visibly after deploy; FRBJJ and Deeply Rooted keep sample labels until their outreach.

## Live: 3.4.9 (Dec 20, 2026)

Invoicing edit/delete built on 3.4.8 (`a08de6a`): edit draft/sent/void/sample invoices (real paid locked), delete any invoice including simulated/void via exact-record confirm (typed number for real sent/paid), soft-delete tombstone with audit/number retention, deleted count fold, totals/calendar/CSV/dashboard exclusion, Ready suppression with re-issue. Merged in PR #38 (`5d8b063`) and deployed Dec 20, 2026 6:29 PM ET, Actions run 50694871432 success. Marco spacing fix included: 12px gaps between line-item total and Remove, and Add line helper text and button.

## Preview candidate: 3.4.8 (not live)

## Live: 3.4.8 (Dec 20, 2026)

Discovery marketing audit in proposal defaults and job checklist (local SEO, funnel leak map, visible-data snapshot, 3 ranked growth moves, clickable working preview; prices unchanged, Marketing Strategy $2,000 off defaults) plus GA4 habit in Design/Launch (booking/contact events, baseline recorded, monthly data snapshot). Built on 3.4.7 (Sync today, Invoicing pagination, stable List/Calendar header, clean subtitles). Merged PR #37 (`a08de6a`), deployed Dec 20, 2026 5:55 PM ET, Actions run 50691348111. 3.4.7 merged PR #36 (`0ceda06`), Actions run 50689307878; Sync today verified in production.

## Live: 3.4.6 (Dec 20, 2026)

Merged Dec 20, 2026 in PR #35 (`205e3f5`, preview head `4445b51`), deployed same day 4:42 PM ET via GitHub Actions run 50683713208 success. Production simulation proof (fictional Porchlight Paws, clearly labeled): invoice drafts `INV-2026-0002` and `INV-2026-0003` ($200 halves) saved, invoicing/revenue totals stayed $0, 3 logged messages visible in Sent history, calendar history verified across Work/Messages/Invoices.

- **4 Porchlight seams fixed:** (1) Optional prospect picker in New job + `Open job`/status or `Link existing job` in prospect/proposal drawers + server `prospectKey` validation (`POST /api/dashboard/job/:id/link-prospect`); (2) Persisted `test` flag toggle in Add/Edit prospect forms (`manual_prospect.test`, `card_log` edit, no name-prefix reliance, default off); (3) Job sample flag (`job.test`, inherited from sample prospects or toggled in New job) with `Sample` badge and `$400 sample` label, excluded from revenue, Insights, Scorecards, Ready-to-invoice, approval money, overdue/Today counts and CSVs by default ($0 contribution); (4) Template task counts verified (7/8/8/10), `jobProgress` capped at `99%` with open tasks, `Delivered`/`Closed` gated on open tasks with explicit auto-complete confirm (`tasks.autocompleted` event + phase alignment), and handoff gated on open tasks as well as missing deliverables unless overridden.
- **Audit P0/P1 fixes:** Invoicing/lookups now read `card_log`-overlaid `liveMerged()`; `Create job…` hidden on `Not a fit`/`Dropped` prospects and never passes `project:<id>` as `prospectKey`; Insights `byCurrency` formats currency (no raw `minor` units) and USD headline metrics filter to USD; proposal split, invoicing dialogs, and invoice-to-job preserve currency/intl fields; notifications overdue uses ET; deduplicated `<datalist id="tz-list">` and synced static `#padd-form` stages in `dashboard.html`.
- **P2 decisions:** Listed in [CHANGELOG.md](CHANGELOG.md) under `3.4.6` (per-stage timestamps, summary-only Dashboard invoice CSV, legacy read-only scorecards, unconfirmed Marketing Strategy off proposals, operational sync/runner/Stripe ceilings, Invoicing USD-first headline cards, `#cedit` field scope, static `/demo` & `/demo-ops` copy).
- **Measured bundles (Dec 20, 2026):** Office `82.09 kB` gzip + three.js `140.64 kB` (budget `95 kB`); Invoicing `36.46 kB` gzip (budget `37 kB`, margin `0.54 kB`, zero three.js); Dashboard `111.57 kB` gzip (budget `112 kB`, margin `0.43 kB`, zero three.js); `dashboard.html` `6,949 B` gzip (cap `7,100 B`, margin `151 B`).
- **Pass 2 additions (Dec 20, 2026):**
  - *Priority live leak #1 — Invoice `asyncNote`:* Fixed root cause where `cleanIntl()` injected `asyncNote` onto `parseInvoiceInput().value` while `EDITABLE` omitted `'asyncNote'`, causing every create/edit to fail `400: unknown field: asyncNote`. Added `asyncNote` across `src/invoicing-model.ts` (`EDITABLE`, `invoiceSig`, CSV `async_note`), `worker/invoice-store.ts` (additive `async_note`), `worker/job-store.ts` (`createJobInvoice` forwards `asyncNote` and returns fresh `invoiceById` after `job_invoice` insert), `worker/index.ts` (route-only `16 KiB` cap on `/api/invoicing`), and `src/invoicing/main.ts` (`submitEdit`, live preview, letter). Proven both `$200` simulation stage draft invoices (standalone and sample `$400` Discovery job halves) save cleanly with revenue unchanged (`$0`).
  - *Priority live leak #2 — Messages visibility + Sent view:* Fixed root cause where `messages()` and `dashboardCounts()` ignored standalone `ops.sends` (`prospect:<id>`, `job:<id>`, or sends when `communications` is empty). Added additive `message_send` columns (`body`, `recipient`, `send_kind`, `outcome`), route-only `16 KiB` cap on `/api/dashboard/message-send`, pure `src/messages-model.ts` (unified records distinguishing `draft`, `approved`, `log-as-sent`, `actually-sent`, and `reply`), multi-filter bar (prospect/recipient, channel, date, status, search), newest/oldest sort, `10/page` pagination preserving filters/search/sort, mobile-friendly buttons, and extended `buildMessagesCsv`.
  - *CSS breathing-space audit:* Updated `src/style.css`, `src/dashboard/dashboard.css`, `src/invoicing/invoicing.css`, and `src/styles/calendar.css` with CSP-safe data-URI `<select>` chevrons (`padding-left: 12px; padding-right: 40px; background-position: right 14px center`), date padding (`12px/16px`), `>=12px` side padding on popups/menus/buttons/headers/close icons, and zero negative horizontal popup margins. Guarded by `scripts/test-padding-audit.mjs` (11/11).
  - *Auto-filled forms:* Added pure `src/autofill.ts` and decoupled `src/autofill-invoice.ts` covering prospect, job, proposal, invoice, message (`Exact send script` priority), structured notes (empty `Context`/`Follow-up` only, never overwriting saved text), and handoff. Verified facts only, canonical v5.2 locked prices (`marketing = null`), unknowns blank/labeled, subtle neutral `.autofill-banner` markers (no highlighted borders), single primary action.
  - *History / Calendar:* Added original Serrano `src/calendar-model.ts`, `src/calendar-ui.ts`, and `src/styles/calendar.css` wired into Work (`Board | List | Calendar`), Messages (`Sent & list | Calendar`), and Invoicing (`List | Calendar`). Month/Week/Day views, filters, event dots, deep links, timezone pill, upcoming schedules & collapsible history, calm 140ms motion with `prefers-reduced-motion`, built strictly from real dated records with honest empty states.
- **Pass 3 additions (Calendar refinement, Dec 20, 2026):** Upgraded History / Calendar across Work, Messages, and Invoicing into a unified narrow rounded `.cal-shell` card with stacked shadow, month chevrons, Sunday-start dynamic 4/5/6-row grid (no six-row clipping), muted adjacent-month days (`--muted`), hover gray / click black filled selection, hairline divider, scrollable `Days`/`Weeks`/`Months` range presets (9 presets with active dot and morphing row-wrapping range fill respecting `prefers-reduced-motion`), selected date/range heading with real pre-dated `+` button (`Add prospect`, `Log message`, `New invoice`), and WCAG AA pastel event rows (dot, title/sub, real `timeLabel` or honest date/status tag; pastel tokens added to `src/invoicing/invoicing.css` and verified in `scripts/contrast.mjs`). Zero inline `style=` attributes, `>= 12px` breathing space, mobile/desktop responsive layouts, zero highlighted borders. Tested by `scripts/test-calendar.mjs` (6/6) and `scripts/test-padding-audit.mjs` (11/11).
- **Pass 4 additions (Porchlight QA leaks, Dec 20, 2026):**
  - *Messages:* `composeRecipientsHtml` includes sample prospects/jobs/messages labeled `(Sample)` with clean `data-recipient`; logged sample sends stay visible in Sent history after reload with a `Sample` badge, `realCount`/`sampleCount` breakdown (`X real · Y sample`), and `includeSampleSends` CSV export (honest `test=true`); real totals and Scorecards stay unchanged.
  - *Calendar:* Work, Messages, and Invoices calendars include sample events with hollow sample dots, `.cal-sample-tag` row pills, honest filter counts (never `All 0`), and a `X real · Y sample` note while excluding sample money totals.
  - *Sample `$400` job invoices:* Ready excludes sample by design, while the job workspace exposes both `$200.00` draft halves (deposit + final), an optional `#job-invoice-async-note` textarea persisted onto `job.async_note` and both draft halves, `Sample` labels, and `Open in Invoicing` links; Invoicing list shows saved `asyncNote` and real/sample counts while totals stay `$0.00`. Also guarded `load()` in `src/dashboard/main.ts` so a stale `#prospect:<id>` hash never closes an open `#job-workspace` after saving.
  - *Mobile 320/390 overflow:* Fixed Work bar wrapping, internal `.seg-view` scrolling, stacked `.inv-item` (`<=480px`), stacked `.cal-ev-time` (`<=360px`), and `min-width: 0` guards; Playwright verified `0px` horizontal overflow at `320x844` and `390x844` across all tabs/views (`33/33` checks, zero console/page errors).
- **Migrations:** Additive only (`manual_prospect.test DEFAULT 0`, `job.test DEFAULT 0`, `invoice.async_note`, `message_send.body/recipient/send_kind/outcome`). Rollback to `3.4.5` is safe.

## Live: 3.4.5 (Dec 19, 2026)

Merged Dec 19, 2026 in PR #34 (`d0579a7`), deployed same day via GitHub Actions run 50579672531 success. Live checks: `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401, `/login` 200. Pricing v5.2 and README case study live. Live prospect notes still need re-entry at $400/first-3; existing drafts/jobs/invoices keep recorded amounts until Marco edits them.

Branch `preview/pricing-v5-2` from `3d81bd6` (live 3.4.4). No merge, deploy or production data touched.

- **Pricing v5.2 (Marco Dec 19 canonical):** Discovery Sprint `$600` standard / **`$400` Founding Client Discovery** (first 3 clients, recommended start, 7 to 10 calendar days), Design Sprint **`$1,500`** (14 to 21 calendar days), Launch Sprint **`$900`** (14 calendar days), `$400` upgrade credit toward Design Sprint only within 30 days of completing Discovery, 50/50 Stripe Invoicing (`$200/$200` founding, `$300/$300` standard Discovery, `$750/$750` Design, `$450/$450` Launch). One consolidated revision round, 14-day bug-fix support, and call/async windows unchanged.
- **Marketing Strategy (`$2,000` unconfirmed):** Removed completely from proposals and the proposal dialog (`#proposal-marketing-note` deleted); removed the `$2,000` default (`MARKETING_PRICE_CENTS`) and `$2,000` labels across `src/agreement.ts`, `src/job.ts`, `worker/job-store.ts`, `src/dashboard/agreement-view.ts`, `src/dashboard/main.ts`, `dashboard.html`, and `invoicing.html`. Retained internal job/agreement workflow template is labeled `internal/unconfirmed` and requires a Marco-entered `priceCents`.
- **UI, demo-ops & fixtures:** Updated proposal/new-job dialogs, glossary (`Founding slot`), `invoicing.html` placeholder, `demo-ops.html` fictional Serrano pricing, and Serrano offer test fixtures (`test-proposal`, `test-agreement`, `test-job`, `test-dashboard-views`, `test-ops`, `test-note-research`, `test-insights`, `test-csv-export`, `test-invoicing`). Generic money-math tests and historical docs stay preserved.
- **Measured bundles (Dec 20, 2026):** Office first load `81.78 kB` gzip + three.js `140.64 kB` (budget `95 kB`); Invoicing `26.26 kB` gzip (budget `27 kB`); Dashboard `93.99 kB` gzip (budget `95 kB`, margin `1.01 kB`); `dashboard.html` `6,887 B` gzip (cap `7,100 B`, margin `213 B`).
- **Compatibility:** Zero schema or live-data changes.

## Live: 3.4.4

Merged in PR #33 (`c56b587`) and deployed Dec 19, 2026, Actions run 50513344397 success. Live checks: `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401, `/login` 200.

- **Note-save size fix:** Raises shared `NOTE_TEXT_MAX` from 4,000 to 16,000 characters in `src/item-note.ts` (the UI counter and error already read it) and raises `NOTE_RAW_MAX` to 32,000 so notes over 16,000 characters after sanitizing are refused clearly instead of silently truncated.
- **Route-only body cap:** Exports `NOTE_BODY_MAX_BYTES` (`128 * 1024`) from `src/item-note.ts` and passes it only to `pageJson` on `/api/dashboard/note` in `worker/index.ts`; global `MAX_BODY` (`2048`) and all other routes remain unchanged.
- **Compatibility:** Existing `item_note` storage, schema, sanitizer rules, and short/legacy note formats stay unchanged with no UI or CSS changes.

## Previously live: 3.4.3

Merged in PR #32 (`8b7da5f`) and deployed Dec 19, 2026, Actions run 50491213422 success.

- **Deleted-prospects tombstone list removed from UI:** Work (board/list) and Messages no longer render the `"You deleted these here; they're still in our team's files: ..."` name list. Backend tombstone protection (`card_deleted`, `isDeleted`, `readDeleted`, `res.deleted`) stays intact. A collapsed count-only `Deleted items (N)` disclosure appears inside the Dashboard menu when `data.deleted.length > 0` (never showing item names).
- **One-sentence helper copy audit:** Subtitles, helper notes and small text across Dashboard (`Today`, `Work`, `Messages`, `Scorecards`), Invoicing and Office tightened to max one short sentence each while keeping safety, approval, legal and void-only meanings intact. No highlighted borders added.
- **Structured prospect notes:** Prospect drawers render 7 structured sections (`Context`, `Evidence`, `Offer`, `Exact send script`, `Follow-up`, `Objections`, `Success check`) stored additively in the existing `item_note` table via `POST /api/dashboard/note` (sanitized, backward compatible: existing unstructured note text is preserved under `legacy` / `Existing note`). Empty sections and sample prospects show guidance placeholders only (never invented facts, never saved). `Copy script` copies only the saved `Exact send script` text.
- **Measured bundles (Dec 19, 2026):** Office first load `81.78 kB` gzip + three.js `140.64 kB` (budget `95 kB`); Invoicing `26.26 kB` gzip (budget `27 kB`); Dashboard `94.00 kB` gzip (budget raised honestly `93` → `95 kB` for structured prospect notes + inline editor/copy script, still no three.js); `dashboard.html` `6,876 B` gzip (cap `7,100 B`).
- **Limits:** Guidance placeholders are not persisted; the then-current `item_note` 4,000-character sanitized cap applied across all sections combined (raised to 16,000 in 3.4.4); stale sync on production still needs the source/token on the agent box (unchanged from 3.4.2).

## Previously live: 3.4.2

Residual cleanup merged in PR #31 (`ea1c1e1`) and deployed Dec 19, 2026, Actions run 50488519934 success. Menu Show test rows count honest (5 sample prospects; void INV-2026-0001 and legacy scorecards excluded with note), totals $0, no Ready-to-invoice trap. Sync still stale since Dec 7: production token/source needed from Marco, freshness not faked.

## Previously live: 3.4.1

Tab/header/bottom-bar breathing space fix merged in PR #30 (`8c224d5`) and deployed Dec 19, 2026, Actions run 50450964281 success. Dashboard tab tray clear of nav border line (12px breathing space), shared header and mobile bottom bars padded, select/date arrow padding.

## Previously live: 3.4.0

- **International/remote:** Marco home/travel timezone settings (auto-detect + picker, travel banner), prospect/job/proposal/invoice country, timezone, currency, language, phone code, address country and async handoff; dual Marco/client time, 9-5 overlap/next window or async guidance, proposal call-window conversion, Intl currency formatting (JPY zero decimals), invoice tax/VAT/GST and payment notes (notes only, no tax advice), currency-grouped invoicing/Insights (never mixed), CSV international fields, offline draft queue/retry, PWA manifest. Fictional Berlin EUR, Tokyo JPY and Sydney AUD simulation fixture. Iggy upkeep: check freshness, approvals, follow-ups, stale work and queue; nothing sends itself. Ceilings: runner scheduling/token, Stripe held, sync source, real client results, tax/payment compliance remains Marco/accountant.

Merged in PR #29 (`2bf72ac`) and deployed Dec 19, 2026, Actions run 50448278928 success. Fixes live mock audit leaks with minimal additive changes:
- **Cascade delete & working delete/close:** Deleting a prospect removes its proposals (including sent), agreements, jobs, tasks, deliverables, handoffs, events, notes, research jobs and logged sends; invoice records stay untouched (void-only by design). Job workspace gains Delete job (confirm listing child counts + invoices kept) and Close job works from QA as well as Active/Blocked/Delivered. Proposal delete works without requiring a DELETE JSON body and removes linked agreements. Every delete/close confirm lists what will be removed and every failure toasts with the reason (never silent).
- **Void invoice Ready-to-invoice suppression:** Voiding a job's deposit/final invoice suppresses that job+kind from Ready to invoice until Marco explicitly chooses Re-issue (in Job workspace Money or Invoicing's suppressed-void fold / void invoice 3-dot menu).
- **Messages To list & drawer Log message:** Write/log message To list includes all prospects + all jobs (with an optional stage filter) plus existing messages; `Log message` added inside prospect and job drawers; `message_send` accepts `job:<id>` and logs a timeline event on the job.
- **Single-drawer rule:** Opening a drawer replaces the current drawer with a `← Back to …` breadcrumb returning to the previous drawer; no stacked overlapping drawers/panels in Dashboard, and opening HUD search/panels in the 3D office closes an open bot dialog (and vice versa).
- **Stages `Replied` / `Proposal` / `Won` + forward-only auto-advance:** Added consistently to `PROSPECT_STATUSES`, board columns/drop menus, Move menu, Add Prospect, and list filters. Auto-advances forward only (never demotes, never revives `Not a fit`/`Dropped`): reply logged -> `Replied`, proposal generated -> `Proposal`, agreement accepted -> `Won`.
- **Freshness demote >24h:** Working bots stale >24h demote from Working to No update (`quiet`) with a `Last seen …` chip on the bot card and status label; chip counts, summary line, and Dashboard bot search all read the same `classify()` source.
- **Contrast fix:** Fixed `.btn:hover` overriding `.btn-primary` background to white-on-white (including Log handoff as sent and other primary buttons) in Dashboard and Invoicing, plus `.job-next-pin .btn-primary:hover` and `.act-menu-pop .menu-act.del-btn`; guarded in `scripts/contrast.mjs`.
- **Prospect Synced text dedupe, loading skeletons, follow-up reasons:** Prospect drawer dedupes verbatim repeats of Note/Why in Synced text; Dashboard and Invoicing render structured loading skeletons instead of blank Loading text; auto follow-up dates state their reason (`+3 business days after outreach`, `+N business days after outreach`, `+7 days after delivery`).
- **3.4 ten-out-of-ten polish pass (code-fixable bar):**
  - *First-timer onboarding & empty states:* Plain-English guided next step at the top of Today (`startGuideHtml`: overdue → approval inbox → follow-ups → first prospect → caught up) plus a single-column collapsible quick guide defining Stage, Confidence, Founding slot, Step-up unlock, Sync, and Runner. Every empty state (un-synced `noData`, inbox, follow-ups, Work boards, jobs, messages, filtered messages, projects, Ready to invoice, invoices, filtered invoices) teaches what belongs there and offers one clear CTA. Concise jargon hints injected on Add/Edit prospect, Proposal, and New job dialogs; `dashboard.html` stays at 6,494 B gzip (cap 6,500 B).
  - *Mobile (320 / 390 / 430) & touch targets:* Added thumb-reachable fixed mobile bottom nav (`#inv-bbar`) on Invoicing (`Office`, `Dashboard`, `Invoicing`, `+ New`); fixed mobile/tablet bug that hid the Edit note button (`<= 1024px`); raised mobile/coarse-pointer controls to 44 px minimum tap targets across Office, Dashboard, Invoicing, Login, and demo-ops; added 320px overflow guards, stacked line-item rows/letter headers/ready items on small screens, lifted toasts above bottom nav bars, and stacked `.sim-wrap` vertically on narrow phones to avoid colliding with the feed toggle.
  - *Prospect drawer & progressive disclosure:* Removed repeated `Stage` fact and unrecorded-field walls (moved to collapsible `More details`), omitted empty `Brief check: Not in the brief`, folded `Activity log` and long `Synced brief` blocks (deduping against both brief note and Marco's note), removed the duplicate action row inside the card, and made `#drawer-foot` sticky with one clear primary action for prospects (`Generate Proposal…` + `Log message`), projects (`Log`), and draft messages (`Approve` / `Request changes` / `Copy draft`).
  - *Scorecards:* Added `scorecardVerdict()` plain-English verdict line + one recommended action CTA; hid zero walls by rendering only non-zero current-week metrics (zeroes folded into a summary disclosure) and hiding quiet history weeks with no recorded activity.
  - *Keyboard-first Search & commands:* `rankPaletteCommands()` supports `>` command mode and surfaces 4 quick commands on open: `Add prospect…` (opens dialog directly), `Generate proposal…` (with prospect picker injected in `#proposal-form`), `New invoice…` (links to `/invoicing#new`, opening the new-invoice dialog on load), and `Log message…`. Invoicing supports `Ctrl+K`/`Cmd+K` to search and `/` to focus invoice search.
  - *Invoicing guidance & letter preview:* Added calm 3-step `Draft → Sent → Paid` workflow guide, explicit `Step X of 3` next-action text on every invoice card, clickable invoice number to preview the letter, `Preview letter ↓` jump button inside the create/edit dialog, and `#letter-title` ready-to-print label. Removed highlight outline on `.inv-item.is-target` in favor of neutral surface tone.
  - *Office clarity & simulate explanation:* Added plain-English tooltips on all 6 status filter chips, a single-column `What statuses mean` legend inside the bot list, `Last seen …` chips and explanations for both `stale` (2h–24h) and `quiet` (>24h/7d) bots plus scenery copy, and clear `Preview only · Fake activity` labeling/`aria-describedby` explanation on `Simulate work`. Removed glowing halo shadow on `.pill[data-state="live"] .pdot`.
  - *Accessibility, reduced motion & content-shaped skeletons:* Added `@media (prefers-reduced-motion: reduce)` CSS blocks to Office and Login/Unlock; raised Login show/hide password toggle to 44 px with dynamic `aria-label` and tightened step-up unlock text; synced `Alerts` `aria-label` with visible label; aligned `demo-ops.html` (`Log as sent (doesn't send)`, single primary + 3-dot menu, dark-mode contrast fixes, 44 px targets); upgraded loading skeletons to tab-shaped (Dashboard) and row-shaped (Invoicing) layouts; extended `scripts/contrast.mjs` with Invoicing light/dark checks and `scripts/test-ops.mjs` with polish/copy/markup guards.
- **Feature A (Export CSV) & Feature B (Insights & strategy):**
  - *Export CSV (`src/csv-export.ts`):* Client-side Export CSV submenu in Dashboard (`#menu`, injected via JS to keep `dashboard.html` under the 6,500 B cap) and safe Export CSV submenu in Invoicing (`#menu`, keeping the existing `/api/invoicing/export.csv` link clearly labeled as server/full). Separate downloads for Prospects, Jobs, Messages, Invoices, Scorecards, and `Export all CSVs` (staggered). Pure zero-runtime-dep module, lazy-loaded on click in both pages: UTF-8 BOM, CRLF rows, RFC 4180 quoting, formula-injection guard (`'` prefix for `= + - @ \t \r`), Eastern-time dated filenames (`serrano-<entity>-YYYY-MM-DD.csv`). Excludes test/MOCK rows by default (Dashboard respects `Show test rows`; Invoicing defaults off). Omits `paymentLink`, `payRef`, tokens, passwords, and other secret-ish fields. Note: Dashboard invoices export uses summary `InvoiceFact` columns only (full invoice fields export from Invoicing).
  - *Insights & strategy (`src/insights.ts`, `src/dashboard/insights-view.ts`):* Added above Scorecards (tab/hash `#scorecards` unchanged, `#insights` alias added). Computes funnel conversion, found-date stage aging (avg/median/oldest), overdue/due follow-ups, proposal win rate & avg value, collected/outstanding/overdue revenue & goal pace, cycle times (`found→proposal`, `proposal→agreement`, `job start→delivered`), source/area/confidence breakdowns, messaging response stats, job status/phase bottlenecks & blocked/QA aging, 8 audit checks (stale sync, duplicate normalized names, placeholder leftovers, missing contact/website, missing next step, overdue approvals >48h, voided job invoice ready trap, missing invoice on delivered work), and deterministic Money → Time → Energy prioritized recommendations with confidence (`high`/`medium`/`low`) and deep links. Separate default-off `Include test/mock data` toggle. Accessible `role="img"` bar visuals using `data-w` (CSP-safe, no inline `style=`) with adjacent semantic data tables, 44 px targets, single-column mobile layout (320/390 no overflow), and explicit `Insufficient data` / `small sample (n < 3)` labels with no invented benchmarks.
  - *Data limitations:* Per-stage transition timestamps are not stored yet (prospect aging measures from `found` date); email/DM inboxes are not auto-synced (replies count only when logged as Replied); Dashboard holds minimal invoice facts rather than full invoice records.
  - *Tests:* Added `scripts/test-csv-export.mjs` (11 checks) and `scripts/test-insights.mjs` (7 checks), wired into `test:dashboard` / `test:unit`.
- **Measured bundles (Dec 19, 2026):** Office first load `81.73 kB` gzip + three.js `140.64 kB` (budget `95 kB`); Invoicing `21.75 kB` gzip (budget `25 kB`); Dashboard `87.25 kB` gzip (budget raised honestly from `73` to `89 kB` for Feature A lazy `csv-export` chunk `3.30 kB` gz + Feature B `Insights & strategy`, still no three.js); `dashboard.html` `6,497 B` gzip (cap `6,500 B`).
- **Remaining non-code ceilings (cannot be fixed in code):** (1) Agent runner is not scheduled and needs a production token + cron on a host running `scripts/agent-runner.mjs`; (2) Stripe is live (Dec 19, 2026; real invoice only after confirmed yes + written scope, letters show Pay online only when a real https link is pasted); (3) No real client results exist yet (fixtures/demo/demo-ops are fictional and labeled); (4) Sync source files live on the agent box (Sync now requests fresh data but cannot pull files directly).
- **Storage & rollback:** Zero schema changes (reuses existing additive tables); rollback to 3.3.0 is safe.

## Previous live: 3.3.0

Merged in PR #28 (`ffaebc8`) and deployed Dec 18, 2026, Actions run 50237081186 success. Screenshots from the local fixture build (fictional data) in `~/workspace/your_files/virtual-office-preview-3-3/`. What 3.3 changes: real Approve / Request changes / Copy draft footers in the approval drawer and inbox rows, with placeholder lint (bracket leftovers, TBD, lorem) blocking approve in the UI and on the server; the same Alerts, Search and Menu header slots on Office, Dashboard and Invoicing (Invoicing and Office link to the dashboard alerts and palette, no dead buttons; phones use a two-row header so the nav never shifts or clips at 320px); solid drawer background, skeleton loading, close returns to the tab Marco came from; office bot card above the HUD; one counts source for tabs, KPIs, jobs heading and Today, deleted rows count nowhere including Closed; every Mark sent renamed Log as sent (doesn't send); template greetings never use a business name; Messages list-first with compose in a dialog. P1: Sync now posts a sync request for the agent box and refreshes, saying plainly that source files live on that box and numbers stay as of the last sync until something there picks it up; runner jargon collapsed to a one-liner with details folded; test-rows toggle moved into the menu; jobs create or link from a closed prospect/project and from an invoice, next action plus due date everywhere a job appears, Today overdue section; invoicing client picker from prospects, projects and jobs, line-items editor, live letter preview while editing, Draft to Sent to Paid next-action buttons, collected all-time total that matches Scorecards; alerts deep-link to the item, job or invoice; global search covers invoices, bots and commands, live items first; Add Prospect gains website, contact and next-step fields and stage groups named exactly like the board columns, duplicate prompt kept. Login heading is plain Virtual Office sign in with show/hide password and a plain step-up explanation. Generate Proposal buttons read Generate Proposal… and open the dialog. Storage stays additive (`invoice.line_items`, manual prospect website/contact/next-step columns, sync request in `ops_kv`), so rollback to 3.2.0 is safe. Honest ceilings unchanged: Stripe activation on hold, runner not scheduled, sync source lives on the agent box.

## What this is and what it does for you

Domain Expansion is your private ops console for Serrano Signal. It has two pages behind one password:

- **The office** (`/`) is a small 3D office where your bots hang out. Each bot's spot and tag show its latest status, so you can see who is working, who is stuck, and who is waiting on you without scrolling through chats.
- **The dashboard** (`/dashboard`) has four tabs: Today, Work, Messages and Scorecards. It shows what our team wrote down and synced, plus what you log here, like Sent, Replied, Hours and Paid.

The site never sends a message to anyone. You always send things yourself. `/demo` is a public copy of the office that runs on sample data.

## Live vs candidate

| | Version | Where | Status |
|---|---|---|---|
| **Production (live)** | Live code: master `a3970d0` (merge of PR #22, Domain Expansion Phase 1). The app still says **3.0.0**, because the package version was not bumped. | master `a3970d0`, Cloudflare version `6e510ffe-1575-46ea-8dd9-37c5f36ed05e` | Deployed Dec 14, 2026, 12:28 AM ET, from a clean archive of `a3970d0`. Previous version `d426ecea-d8ec-4789-a649-6f5b4feb1334` (PR #23, deployed Dec 14, 2026, 12:10 AM ET). Before that: `70e8fb32-ad1d-4290-baa2-52f2a61d0c0e` (3.0.0, Dec 9, 2026). |
| Live | 3.0.1, batches 1 to 10: one bot count, no zero misses claim, hook pill fits its text, demo banner clears Simulate work, loading leaves the accessibility tree, feed pill says Open sample feed, About says the code repo is public, login links to the demo, version bumped, dashboard stale warning fires and shows plainly, Reduce motion stops tag turns, screenshot suite harness hardened. | master `72d58b0`, PR #25 merge `be00949` | Deployed Dec 17, 2026, GitHub Actions run 50004286005 success. Signed-out checks after deploy: `/` 302, `/demo/` 200, `/api/state` 401, login shows new copy and demo link, demo bundle shows Open sample feed. |

Live now, newest first:
- **Domain Expansion Phase 1 (PR #22).** Merged as `a3970d0` at 12:20 AM ET, Dec 14, 2026. Deployed from a clean archive of `a3970d0` at 12:28 AM ET, Dec 14, 2026, as Cloudflare version `6e510ffe-1575-46ea-8dd9-37c5f36ed05e` (created `2026-12-14T05:28:43Z`). Previous live version `d426ecea-d8ec-4789-a649-6f5b4feb1334`. Before the deploy, `npm ci`, typecheck, unit tests and build passed.
- **PR #23.** Merged as `9c3433e` at 12:09 AM ET, Dec 14, 2026. Deployed at 12:10 AM ET, Dec 14, 2026, as Cloudflare version `d426ecea-d8ec-4789-a649-6f5b4feb1334`. Previous live version `70e8fb32-ad1d-4290-baa2-52f2a61d0c0e` (3.0.0, Dec 9, 2026).
- **PRs and branches.** PR #25 merged Dec 17, 2026 and 3.0.1 deployed the same day. PR #22 and PR #23 are both merged. Three old remote branches, `origin/cursor/serrano-signal-rebrand-728e`, `origin/cursor/sharper-still-frame-023b` and `origin/docs/readme-live-2.2`, only hold changes that are already in master (`git cherry` shows every patch as already applied). They were not deleted.

The live site at `https://virtual-office.marcoserrano.workers.dev` runs the code from master `a3970d0`. Checked LIVE after the Phase 1 deploy, signed out only: `GET /` 302, `GET /login` 200, `GET /dashboard` 302, `GET /demo/` 200 with `Content-Security-Policy` `style-src 'self'`, `GET /api/state` 401, `GET /api/waiting` 401. The live `/demo/` HTML and CSS matched the deploy build. The feed pill help text (`feed-pill-help`) is gone, and the Sound and Reduce motion switches have no descriptions. In a browser on the LIVE demo, at 1280 and 768 px the status chips and the feed pill share one row, with no console errors, no failed requests and no sideways scroll. At 375 px the feed pill stays above the chips. Not checked live: the signed-in office and dashboard. No production backup was taken.

### What is live (3.0.0 features, in the live code from `a3970d0`)
- The 3D office "Domain Expansion" for the studio Serrano Signal, behind one password, plus the public `/demo` on sample data.
- 27 bots plus Marco (28 people): **11 active, 16 scenery**. Active bots push status; scenery bots are rendered with an archival label and their pushes get `403 SCENERY_BOT`.
- Status protocol with meetings, handoffs and blocked-on (below), freshness rules, the "Needs you" banner, `/api/waiting` (read by the live waiting-on-Marco routine, so don't change it), activity feed, filters, search, profile cards, simulation, opt-in sound, after-hours lighting, About panel.
- Personal space for walkers, handoffs that arrive, ambient strolls, Yor at the front desk, the logo mark and favicons, the boot split, and `/dashboard` with real synced data. Dashboard surfaces have no accent or card borders; form fields keep a 3:1 border; the selected tab is a filled pill on desktop and phone.
- Brand: Serrano Signal wordmark and logo mark, Satoshi, terracotta #D85A38, charcoal #141416, off-white #F7F6F3; daytime brand text #B14A2E.
- Production dashboard data: synced Nov 25, 2026, 2:27 PM ET (2 scorecards, 16 prospects, 7 communications, 1 project, 29 shelf files; test rows hidden by default). This was not rechecked on Dec 14, 2026. Nothing syncs it on a schedule yet.

Release history lives in [CHANGELOG.md](CHANGELOG.md). This file keeps only what is live now, how it works, and how to run, test, deploy and roll it back.

## How it works

```
  bots (status.sh / status.mjs)                 browser
          |  Bearer STATUS_TOKEN                    |  session cookie
          v                                         v
  +--------------------------------------------------------------+
  |                  Cloudflare Worker (worker/index.ts)          |
  |  /login /logout /api/status /api/usage /api/state /api/waiting|
  |  /api/dashboard (1.8.0)  /dashboard (1.8.0)  static files      |
  +-------------------------------+------------------------------+
                                  | RPC
                                  v
                +-----------------------------------+
                |  Durable Object "OfficeState"     |
                |  SQLite: status, usage, heartbeat,|
                |  login_fail, rate, dashboard      |
                +-----------------------------------+
                                  ^  every 5 min
                           Cron trigger (heartbeat)
```

### Requests
- Every request goes through the Worker first (`run_worker_first = true`), so the JS, CSS and textures are not reachable without a session.
- **Public:** `/login`, `/fonts/*` (the login page needs them), the brand mark and favicons (`/brand/*`, `/favicon.*`, `/apple-touch-icon.png`, 1.8.0), `/demo/`, and the bot endpoints, which check the bearer token instead.
- **Needs a session:** everything else. Pages redirect to `/login`; API calls get a 401. `/logout` is POST-only with same-origin check (405 on GET, 403 cross-origin).

### Endpoints
| Endpoint | Auth | What it does |
|---|---|---|
| `POST /api/status` | Bearer `STATUS_TOKEN` | A bot's status push (contract below). 30 a minute per bot. |
| `POST /api/usage` | Bearer | A usage reading for the wall board. 10 a minute. |
| `GET /api/state` | Session | The operational snapshot: active bots, history, today lists, usage, heartbeat, server `now`. |
| `GET /api/waiting` | Bearer or session | Who's waiting on Marco, oldest first: `{ now, waiting: [{ botId, name, line, since, ageMs, level }] }`, level 0/1/2 for fresh / past 4 h / past 24 h. Read only, `Cache-Control: private, no-store`, `Vary: Cookie, Authorization`. The live waiting-on-Marco routine reads it. |
| `POST /api/dashboard` | Bearer (1.8.0), shared token only | Replaces the dashboard snapshot. 415 not JSON, 413 over 256 KB (2.0: 2 MB with texts, rows alone still 256 KB), 400 invalid with the reason, 429 over 6 a minute. |
| `GET /api/dashboard` | Session only (1.8.0); 2.0: plus the step-up | `{ now, snapshot, receivedAt, goal }`, `snapshot` null until the first sync. 2.0: 401 `step_up` without the dashboard cookie. |
| `GET /dashboard` | Session (1.8.0); 2.0: plus the dashboard step-up | The dashboard page. Not in `/demo`. Without the step-up cookie it redirects to `/dashboard/unlock`. |
| `GET/POST /dashboard/unlock` | Session (2.0) | The step-up: password again (plus a TOTP or recovery code when TOTP is on). Sets the 8-hour `vo_dash` cookie. Same-origin POST, shares the login lockout. |
| `POST /dashboard/lock` | Session (2.0) | Clears the dashboard cookie only. Same-origin with an Origin header. |
| `POST /logout` | Same-origin POST (2.3) | Clears the site and dashboard cookies and redirects to `/login`. 405 (`Allow: POST`) on non-POST; 403 without a matching `Origin` header. |
| `POST /logout/everywhere` | Session (2.0) | Bumps the session version: every cookie on every device stops working. Same-origin with an Origin header. |
| `POST /api/vitals` | Session (2.3) | Retired speed beacon endpoint: `401` if unauthenticated, `410 Gone` otherwise. Additive `vitals` table kept for rollback safety. |
| `GET /api/dashboard/item/<kind>:<id>` | Session + step-up (2.0) | One item's sanitized text `{ key, title, source, text, links, receivedAt }`; 404 `no_body` when none was synced; 400 bad key. `private, no-store`. |
| `POST /api/dashboard/tap` | Session + step-up (2.1) | Logs one tap `{ key, kind, hours?, week?, amount?, date?, clientId? }`; a repeat `clientId` returns the first tap (`duplicate: true`) only when the item, kind and values match (Snooze: item and kind); any other tap with that id is 409: kinds `sent`, `replied`, `followup`, `done`, `snooze` (3 days, the server sets the date), `hours` (0.25 to 80 in quarter hours, a Monday week up to 8 back), `paid` (whole dollars 1 to 1,000,000, a date from the same day a year earlier to today ET, Feb 29 back to Feb 28). Same-origin with an Origin header, JSON under 2 KB; 403 other origin, 415 not JSON, 400 bad values, 404 not in the snapshot, 429 over 30 a minute (checked first). Returns the tap with the item's title. |
| `POST /api/dashboard/tap/<id>/undo` | Session + step-up (2.1) | Marks a tap undone (`undone_at`); nothing is deleted. Same checks and the same 30 a minute; 404 unknown id. |
| `GET/PUT /api/dashboard/followup-rule` | Session + step-up (2.1) | The follow-up rule `{ businessDays }`, default 5. PUT: 1 to 30 whole days, same-origin JSON, 20 a minute. |
| `GET /api/followups` | Bearer only: the shared token or Yor's own token; other bot tokens 403. If Yor leaves the roster, the shared token only (2.1) | What is due: `{ now, rule, owner, note, due: [{ key, kind, title, who, reason, sentDay, dueDay, daysOverdue }] }`. No bodies, no test rows, `private, no-store`. GET only (405 otherwise); the page session is refused; 429 over 6 a minute. Read by the 9 AM weekday follow-up reminder routine. |
| `GET/PUT /api/dashboard/goal` | Session + step-up (2.0) | The revenue goal and its last 20 changes. PUT: same-origin with an Origin header, JSON `{ amount, date }`, whole dollars 1 to 1,000,000, a real date 2000 to 2100; 403 other origin, 415 not JSON, 400 bad values, 429 over 20 a minute. Bot tokens can't set it. |

`/api/state` and `/api/waiting` are GET only (405 with `Allow: GET` otherwise).

### Data (one Durable Object)
- `status`: one row per bot: state, line, `with`, `updated_at`, `since_` (when the current state began; a push in the same state keeps it).
- `usage`: the latest reading. `heartbeat`: last cron tick. `login_fail`: failed logins per IP. `rate`: push counts per key per one-minute window, cleared after 10 minutes.
- History: active bots keep 8 days / 3,000 rows. Scenery rows are kept, excluded from operational reads and exempt from pruning.
- `dashboard` (1.8.0): one row, the latest snapshot JSON and when it arrived.
- 2.0: `dashboard_body` (the sanitized text per item, replaced with each sync), `goal_log` (goal changes, last 200), `recovery_used` (spent recovery codes); the goal, the session version and the last TOTP step live in `meta`. 2.1: `tap_log` (every tap with its time, `undone_at`, the item `title` and the page's `client_id` (unique when set), never deleted; the two later columns are added only when `PRAGMA table_info` lacks them; the page lists the newest 2,000 and the Worker sums every older live tap in SQL as `tapsOlder`) and `followup_rule` (the newest row is the rule). All `CREATE TABLE IF NOT EXISTS`; nothing is dropped, and older code ignores them.
- Only known bot ids from `src/team.ts` are accepted. Stored relationships are rechecked on read, so a reference to scenery can't start a meeting or handoff or name a blocked target.

### Front end
- Three.js scene built by Vite into `dist/`, served as Worker assets. 1.8.0 entry is `src/boot.ts` (stylesheet, first `/api/state` request, early summary line), which then loads `src/main.ts` and the `three` chunk; both are preloaded from the HTML so they download in parallel.
- Polls `/api/state` every 15 s. Ages use the server clock (`officeNow`), not the browser clock.
- Quality tier from `src/perf.ts` (cores, memory, a quick frame check); it only steps down. Draws on demand: smooth frames only while the camera or a bot moves, slow ticks otherwise, nothing when hidden.
- No real-time shadows. Static furniture is merged at load (`src/scene/bake.ts`); bots are instanced (`src/scene/bodies.ts`).
- Who sits where in meetings and visits is one pure function, `planGatherings` in `src/with.ts`, sorted by bot id, so every viewer sees the same thing.
- `/demo` is the same app built with `--mode demo` on `src/demo-data.ts`: never calls the API, no real bot ids, "Sample data. Not live." banner.
- The simulation (`src/sim.ts`, "Simulate work" or `?simulate=1`) plays a fake busy day in the browser only and is labeled the whole time.

### Code map
| Path | What it is |
|---|---|
| `src/team.ts` | The roster: names, titles, departments, reporting lines, looks, bot ids, active vs scenery. Source of truth for the Worker and the page. |
| `src/boot.ts`, `src/main.ts` | Entry and the app: renderer, camera, polling, picking, simulation. |
| `src/scene/` | Room, layout, bots, agents (walking), crowd, ambient life, textures, materials, screens, lighting. |
| `src/ui.ts`, `src/ui/hud.ts` | Name tags, profile card, header summary; feed, filters, search, settings, help, About, screen-reader list. |
| `src/freshness.ts`, `src/status-view.ts`, `src/with.ts` | Freshness thresholds, summary and needs lists, the `with` parser and gathering planner. Pure and unit tested. |
| `src/copy.ts` | User-facing copy. `src/brand-mark.ts` the logo mark (1.8.0). |
| `src/dashboard/`, `dashboard.html`, `src/dashboard-model.ts` | The dashboard page and its data model (1.8.0). |
| `worker/` | Router and headers (`index.ts`), login page, session crypto, the Durable Object (`office-state.ts`), rate limits. |
| `scripts/` | Status and usage push scripts, the dashboard sync, tests, perf and screenshot harnesses. |

## Bot status contract

This is what every active bot follows.

```
POST {OFFICE_URL}/api/status
Authorization: Bearer {OFFICE_STATUS_TOKEN}
Content-Type: application/json

{ "botId": "<id from src/team.ts>", "state": "working", "line": "Drafting the weekly recap" }
```

Easiest way: `scripts/status.sh <botId> <state> "<line>" ["<with>"]` or `node scripts/status.mjs ...`. Both read `OFFICE_URL` and `OFFICE_STATUS_TOKEN` from the environment or `~/.config/virtual-office/env` and pass the token to curl on stdin.

| Field | Rules |
|---|---|
| `botId` | An active bot in `src/team.ts`. Unknown: 400. Scenery: `403 SCENERY_BOT`. Marco: 403 (his status is never pushed). |
| `state` | `working`, `waiting` (on Marco), `blocked` (on another bot), `error`, `done`, `idle`. |
| `line` | Optional plain text, 60 characters max. No secrets, links or private details. Shown as text, never HTML. |
| `with` | Optional. `meeting:<id>,<id>` (up to 5 other bots, each must name you back), `handoff:<id>` (one manager in your own reporting chain), or `blockedOn:<id>` (only with `blocked`, and `blocked` needs it; not yourself or Marco). Ids only, 300 characters max. The next push without it ends the meeting, handoff or block. |

Body: a JSON object under 2 KB. Responses: 200 saved (echoes it with `updatedAt`), 400 bad body/bot/state/`with`, 401 bad token, 403 Marco or scenery, 429 over 30 a minute with `Retry-After`.

| State | Send it when | What the office shows |
|---|---|---|
| `working` | You start a task, then about hourly on long jobs. | At its desk. After 2 h without a push: "Working (no update in 2+ hr)", back to the lounge. |
| `waiting` | You need Marco to answer or approve. | At its desk with "waiting on Marco, 5 hr", in the Needs you banner, oldest first. Flagged past 4 h, red past 24 h. Never stale, but no push in 7 days is "No recent update", so resend hourly. |
| `blocked` | Stuck on another bot. | At its desk with "blocked on <name>". The card says "not on you". |
| `error` | Something broke and you stopped. | Red marker, top of the list and banner until a newer push. |
| `done` | You finished. | Walks a folder to Marco's office (only if under 2 min old when seen), then the lounge. Counts for today (midnight to midnight ET). To finish a new task, send `working` first. |
| `idle` | Nothing going on. | On a break in the lounge, cafe or library. |

Meetings: bots sit at the Meeting Room table only when at least two are `working`, fresh, and name each other; mutual links chain into one group; six chairs, biggest group first, a group that doesn't fit stays at its desks. Handoffs: the bot walks to the manager's desk and stands there (three visitors per desk; no visits to a host in a meeting); a `done` with a handoff is a short walk over and back.

Rules for bots: use your own id, never post for another bot, don't name bots you aren't working with, don't loop (a 429 means you are looping, so stop), and if the script fails keep working and mention it. Never print the token. List order in the office: error (newest first), waiting (oldest first), blocked, stale, working, done today, the rest. Thresholds live in `src/freshness.ts`; reasons in [decisions/0003-status-freshness.md](decisions/0003-status-freshness.md).

Usage board: `scripts/usage.sh <percentLeft> <resetsAt ISO> [readAt ISO]`. With no reading it says "No reading yet". The header's "Live" badge is the feed pill (`#feed-pill`). It counts bot status pushes only (not the heartbeat): "Live, last update Xm ago", "Feed quiet since ..." after 2 h, "Can't reach the feed" when the API fails.

## Dashboard (live since 1.8.0)

`/dashboard` is a second page behind the same password, with a second password check that keeps it unlocked for 8 hours. It shows what our team wrote down and synced, plus what you log here. You can log taps, and move, edit and delete board items. Nothing on it sends a message.

- **Four tabs (3.0.0):** Today, Work, Messages and Scorecards. Today opens first and shows "Your next steps", the Follow up list and a strip of key numbers. Work holds prospects and projects, as a board or a list. Reference files open from the header menu and from search. The phone bar has the same four tabs.
- Messages use exactly the five statuses: Draft prepared, Awaiting Marco's approval, Approved, Sent, Follow-up required. Statuses are always words plus a shape, never color only.
- Phone first: segmented sticky tab bar, cards with a label per field. From 720 px: the same filled selected-tab pill as on a phone (no colored underline) and real tables with sticky headers. Surfaces have no accent bars, card borders or shadows; hierarchy comes from spacing, type weight and background tone. Inputs and selects keep a 1px border at 3:1 or better (WCAG 1.4.11); cards stay borderless. Neutral hairlines stay between list and table rows. Light, dark and auto themes; high contrast (`prefers-contrast: more`, 7:1) and forced colors keep plain neutral separators for legibility; reduced motion; full keyboard use (`:focus-visible` outline-offset ring). Times in ET; refreshes every minute while visible. Colors and field borders are checked by `npm run test:contrast`.

### Lock, tabs, drawer and goal
- **Lock:** the office cookie alone sends `/dashboard` to `/dashboard/unlock`. Type the password (and a code, if TOTP is on) and it stays unlocked for 8 hours on that browser. The ... menu has Lock the dashboard, Sign out on this device, and Log out everywhere.
- **Tabs:** 4 tabs in 3.0.0: Today, Work (prospects and projects, board or list), Messages, Scorecards. Reference files open from the header menu and from search. `#analytics` still opens Scorecards. `#overview`, `#pipeline`, `#prospects`, `#projects` and `#communications` still open the tab that holds that content. `#shelf` opens Reference files. Ctrl K / Cmd K or `/` searches prospects, projects, messages and files.
- **Today** (the old Overview): "Your next steps" first, then the Follow up list, then the KPI strip (revenue collected vs the stretch goal, prospects in play, waiting on you, open work, and hours only when the scorecard records them). There are no charts since 2.3.0. The weekly funnel is on Scorecards (bars are running totals; hatched or `?` means the scorecard says unknown).
- **Drawer:** every row, board card, reference file and linked KPI opens the item: a side panel from 720 px, a full-height sheet on phones. It shows the facts, then the sanitized text of the file the bot wrote, loaded from `/api/dashboard/item/...` when opened. A draft says it has not been sent unless Marco sent it. No text means "No text synced for this one", never a made-up body. Links: `/dashboard#prospect:<id>`, `#comm:<id>`, `#project:<id>`, `#scorecard:<week>`, `#file:<id>`.
- **Charts** (`src/dashboard/charts.ts`): removed in 2.3.0 (replaced by compact revenue/funnel meters and plain tables in Overview and Scorecards).
- **Revenue goal:** defaults to $5,000 by Jun 30, 2027. Edit goal (overview, scorecards) after the step-up; stored in the Durable Object with a change log. Every place it appears reads the stored goal and says "stretch target, not a forecast". Revenue itself only ever comes from what a scorecard says was collected.
- **Reference files** (called the Shelf before 3.0.0): cards for `/workspace/strategy/*.md` and the briefs, grouped (Pitch and pricing, Proposals and scope, Payments, Scorecards, Prospect briefs, Other), each opening in the drawer.
- **Weight:** the dashboard bundle is 34.60 kB gzip in 3.0.0 (`dashboard.html` 4,459 B gzip, cap 5,500 B; budget 40 kB) and never loads three.js; the office first load is 80.21 kB gzip + three.js 140.64 kB (budget 95 kB) and has no dashboard code (`npm run test:bundle`).

### One-tap logging and follow-up
- **Log.** Messages and prospects offer Sent, Replied, Follow-up needed. Proposals offer Sent, Replied, Paid. Other projects offer Hours and Paid. A bottom sheet on phones, a centered dialog from 720 px; 52 px tap buttons. The row then shows one status chip (the winner) with a visible "logged by you", and "File: ..." when the file says something else. The page says "Follow-up needed" everywhere; files keep "Follow-up required".
- **Merge** (`src/dashboard-taps.ts`, pure, shared by the Worker and the page): the file status is the start, the tap wins unless the file was updated on a later day and says something further along (Sent, then Follow-up, then Replied). Hours and Paid only add. Taps on items a later sync drops show under "Logged, not in files".
- **Funnel blend:** before the first week with taps for a stage the scorecards stand as written; from then on a week with taps counts the taps and any other week counts the scorecard, never both. Marked "Logged by you", or "Logged by you. Earlier weeks unknown." when an unknown is in the chain; the scorecard history marks those weeks too. The first Paid per client counts toward Clients acquired.
- **Follow up** (called Follow-up due before 3.0.0): your latest Sent with no Replied or Done after it, once the rule's business days have passed; Follow-up needed is due at once. Replied, Snooze 3 days, Done. A 9 AM weekday follow-up reminder routine reads `GET /api/followups`.
- **Lanes:** Kurapika is the only prospect lane; Yor keeps outreach drafts, follow-ups and client replies; Jin-Woo does weekly automation and template briefs only. The office roster in `src/team.ts` is unchanged.

### Rules
- **No invented data.** Every row comes from a file a bot wrote. Missing numbers show as unknown, never 0. With nothing synced the page says "Nothing synced yet". Example rows appear only when the snapshot is flagged `example`, with an **Example data** banner on every tab.
- **No private data in git.** The snapshot lives only in the Durable Object. The repo holds code and fictional fixtures (`scripts/fixtures/dashboard-example.json`, `scripts/fixtures/dashboard-briefs/`, every name marked EXAMPLE or TEST / FICTIONAL).
- **Short fields only** in the rows. Names, areas, dates, statuses, a one-line note. Links, emails and phone numbers are stripped twice (parser and Worker, `cleanText`). No street addresses.
- **2.0 texts:** the body behind a row is the file the bot wrote, passed through `sanitizeBody` (`src/dashboard-sanitize.ts`) in the sync script and again in the Worker: emails, phones, street addresses, PO boxes, card-like numbers, keys and tokens go; a line naming a password, token or secret goes entirely; only https links to the prospect's own site or the repo stay links. Bots' chat transcripts are not on the box and are never shown. `scripts/test-sanitize.mjs` holds the cases.
- **Test rows stay separate.** Anything from `briefs/simulation/` or headed TEST / FICTIONAL is `test: true`, never counted, hidden until "Show test rows".

### Data model
`src/dashboard-model.ts` is the single source of truth for the Worker, the page and the sync script.

```
DashboardSnapshot {
  version: 1
  generatedAt: ms
  example: boolean                  // true only for the fictional fixture
  scorecards: Scorecard[]           // newest week first, id = week (YYYY-MM-DD)
  prospects: Prospect[]             // id, name, area, status, found, by, note, confidence, test, source
  communications: Communication[]   // id, title, who, channel, status, updated, by, test, source
  projects: Project[]               // id, title, client, stage, updated, value, test, source
}
```

- Ids: lowercase letters, digits and dashes, unique per list.
- Prospect status: New, In review, Recommended, Outreach drafted, Contacted, Not a fit, Dropped. Project stage: Scoping, Proposal, Proposal sent, Active, Delivered, Paused, Closed.
- Limits: 256 KB per snapshot, 300 rows per list. Unknown keys are dropped; bad values are refused with the row and field.
- 2.0, version 2: every row also has `hasBody`; the snapshot adds `shelf: ShelfFile[]` (id, title, group, source, updated, test) and `bodies: [{ key, title, source, text, links }]` (up to 600, 48,000 characters each, 2 MB per push; the rows alone still 256 KB). Bodies are stored per item, not in the snapshot row. A stored version 1 snapshot is upgraded on read (`upgradeStored`).

### Sync
```sh
node scripts/sync-dashboard.mjs                 # read /workspace/briefs, print counts only
node scripts/sync-dashboard.mjs --print         # also print the snapshot JSON
node scripts/sync-dashboard.mjs --out /tmp/dashboard.json   # save outside the repo (refuses a repo path)
node scripts/sync-dashboard.mjs --fixture --post --local-dev-vars   # fictional fixture to a local server
node scripts/sync-dashboard.mjs --post --remote # production: needs Marco's OK the first time
```
- Reads `OFFICE_URL` / `OFFICE_STATUS_TOKEN` like the status scripts and never prints the token. `--post` alone only talks to localhost; anything else needs `--remote`. `--local-dev-vars` uses the throwaway token in `.dev.vars`. `--briefs` and `--scorecards` change the folders (defaults `/workspace/briefs`, `/workspace/briefs/scorecards`).
- Live 3.1.0 jobs: Work Jobs section + workspace, deliverables vault (links/text, no binary upload), Today approval inbox, handoff package generator with missing-deliverable block/override, deposit/final invoice chain, client timeline, Marketing Strategy workflow template ($2,000 flat, 14 to 21 days, fixed offer; v5.1 proposal sprints unchanged). Agreements: an approved/sent proposal generates a draft agreement (terms from its sprint and price; scope, timeline, one revision round, 50/50 Stripe Invoicing, IP on final payment, 14-day support), Marco marks it sent, then records acceptance with the date and method it arrived by; no signature is ever forged and nothing auto-sends. A job created from a proposal is refused with `agreementRequired` until that agreement is accepted, unless Marco explicitly overrides, which logs an `agreement.override` timeline event; manual jobs have no gate. Dashboard response carries `agreements`, each job carries its `agreement`, and the handoff letter prints the agreement reference (or "Agreement: not recorded"). Agent contract `GET /api/agent/jobs`, `POST /api/agent/job/<id>/task/<tid>/claim|complete|block`, `POST /api/agent/job/<id>/deliverable` (Draft only) with shared STATUS_TOKEN; `scripts/agent-runner.mjs` polls the research queue and agent jobs and logs what needs an agent (see Agent runner below), no live runner. Nothing auto-sends. Job phase (per-workflow) + status setters log to timeline, prospect stage does not auto-move. Timeline expectations per sprint (v5.1 exact, Marketing Strategy 14 to 21 days) with deliverable due dates and overdue flags. GA4 card stores measurement ID + Marco-confirmed connected + 3-event checklist only, no secrets, no live GA4 data. Approval inbox spacing 8/12/16, 40px taps, foldable 320px layout.
- Live 3.0.2 mobile Work: one compact toolbar row and one horizontal stage scroll row on phones; desktop unchanged. Invoicing `/invoicing` (site password plus step-up): Ready to invoice from Delivered/Closed projects, invoice CRUD/status/void, sequential numbers, audit log, summary, CSV, print. Drawer Marco's note add/edit/delete beside synced text. Research queue: manual prospect enqueues job; agent contract `GET /api/research/queue`, `POST /api/research/<id>/claim|complete|fail` with shared STATUS_TOKEN; complete body sanitized, stored as Agent research, preserved across syncs; drawer badge queued/researching/failed. No production agent runner exists yet; Marco's agent must poll the queue.
- Live 3.0.2 Generate Proposal: drawer + 3-dot menu, v5.1 mirror, founding confirm, placeholder fail, selected sprint detail only plus comparison, downloadable HTML draft, status draft/approved/sent Marco-only, never auto-send.
- Live 3.0.2 add prospect: Work tab Add prospect dialog (name required, area, stage, confidence, found date, note, duplicate-name warning). Rows live in additive `manual_prospect` table merged into the snapshot at read time; sync posts never erase them, agent prospects unchanged. Full lifecycle: move/edit/log/drawer/search/delete like synced prospects.
- Live 3.0.2: `--if-changed` posts changed data without asking by default (Marco, Dec 17, 2026); `OFFICE_SYNC_ASK=1` restores ask-first; the shrink guard still holds big drops. The dashboard page re-checks every 60 s, on focus and on show, and the header says Auto-sync on with the last checked time. Production schedule still needs the briefs source plus `OFFICE_URL` and `OFFICE_STATUS_TOKEN` on the box that holds the briefs; nothing in this VM runs it, so production stays stale until that box runs it.
- Nothing runs it on a schedule yet. Production was first synced Nov 16, 5:56 PM ET, and last synced Nov 25, 2026, 2:27 PM ET (2 scorecards, 16 prospects, 7 communications, 1 project, 29 shelf files). Until a schedule is on, the dashboard must label that data stale, and 3.0.1 does: the header line turns alert-colored and says data is stale with the last sync time, even when no sync check has ever been recorded.
- Approved weekly routine, not yet enabled: once a week, Marco or a bot he designates runs `node scripts/sync-dashboard.mjs --post --remote` on the box that holds the briefs, then checks the dashboard header shows a fresh sync time. Failure mode: if the run fails or is skipped, the stale warning is the alert. Do not act on prospects, messages or scorecards while it shows. A held big drop still needs Marco's call in Needs you, the routine never confirms its own drop.
- 2.0: it also reads `/workspace/strategy` for the shelf (`--strategy <dir>`), and `--no-bodies` sends rows only. If the office still runs 1.8.x (it answers "version must be 1" or "under 256 KB"), the script resends the same rows as version 1 without texts, so a sync from this branch before the deploy still works.

| List | Files | How |
|---|---|---|
| Scorecards | `briefs/scorecards/*.md` (one per week, format in `/workspace/strategy/weekly-scorecard-format.md`) or `*.json` in the Scorecard shape | Numbered funnel lines like `1 Prospects identified 4 / 6`, or table rows. `unknown` stays unknown. |
| Prospects | `briefs/prospects/*prospect brief*`, `*weekly-prospect-brief*.md`, `recommended-log.md` | Merged by business name; the furthest stage wins, an EXCLUDED line always wins. A message makes it Outreach drafted, or Contacted once Sent. |
| Communications | `briefs/prospects/*outreach*`, `*reply*`, `*review*`, same under `briefs/simulation/` | The latest status line wins. Negations ("Nothing sent") never count as sent. |
| Projects | `<date>-<name>-scope.md` with `-proposal.md` or `-proposal-reply.md` | Proposal sent only when the proposal message says Sent. Value unknown unless a file states it. |

### Agent runner (3.1.0, not scheduled)

`scripts/agent-runner.mjs` is a queue checker/dispatcher stub, not a researcher. It polls `GET /api/research/queue` and `GET /api/agent/jobs` with the shared STATUS_TOKEN and logs the work items that need an agent (pending research, todo Agent tasks); empty queues exit 0 right away. It cannot do research or job work itself: a real agent session still has to claim, research and complete through the API. Its only possible write is claiming one pending research item (pending -> researching), and only with `--claim`; `--dry-run` prints counts and the would-be action and writes nothing. It never approves, sends, invoices, hands off or records an agreement. `OFFICE_URL` and `OFFICE_STATUS_TOKEN` must be set in the environment (no env-file fallback); missing either exits 2 and polls nothing. The token is never printed.

Nothing schedules it yet, in this VM or in production. To run it hourly overnight on a box that has the repo and the token, Marco can install a cron line like this (times are the box's local time; drop `--claim` for log-only, and keep the token in a chmod-600 env file the line sources, never in the crontab itself):

```cron
# Virtual Office agent queue check, hourly overnight (00:05-07:05). Not installed anywhere yet.
5 0-7 * * * . "$HOME/.config/virtual-office/env" && cd "$HOME/virtual-office" && OFFICE_URL="$OFFICE_URL" OFFICE_STATUS_TOKEN="$OFFICE_STATUS_TOKEN" node scripts/agent-runner.mjs --claim >> "$HOME/.local/state/virtual-office-agent-runner.log" 2>&1
```

Until that line (or an equivalent schedule) is installed on a box with `OFFICE_URL` plus `OFFICE_STATUS_TOKEN`, the queues only move when Marco or an agent session polls them by hand. No fake claim otherwise.

## Security
- Three secrets, set with `wrangler secret put`, never in a file in this repo: `SITE_PASSWORD`, `SESSION_SECRET`, `STATUS_TOKEN`. Local dev uses throwaway values in the gitignored `.dev.vars`. On the box, `OFFICE_URL` and `OFFICE_STATUS_TOKEN` live in `~/.config/virtual-office/env` (chmod 600). A missing secret makes the Worker answer 503 rather than run open.
- Login: constant-time compare, same-origin POST only, 10 failures per IP in 15 min locks that IP for the window, HMAC-signed HttpOnly SameSite=Lax cookie (Secure on https) for 7 days, nonce for the login page's inline script.
- Bot endpoints: bearer token, constant-time compare, active ids only, validation before the rate limit is counted. Limits are kept in the Durable Object so they hold across Worker instances; there is no office-wide cap.
- Headers: strict CSP (`style-src 'self'` with no `'unsafe-inline'` in 2.3.0), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: same-origin` (not `no-referrer`, which made Chrome send `Origin: null` and broke the login check), locked-down `Permissions-Policy`, HSTS. Streamed body size enforcement (`readTextCapped`) returns `413` on oversize payloads (including chunked requests without `Content-Length`) before buffering.
- **2.0 session version.** Every cookie carries the session version from the Durable Object. Pages and API calls read the current version on every request; only hashed static files (code, no data) may use a copy up to 30 s old. "Log out everywhere" bumps it. Cookies from 1.x carry none and keep working until the first revoke.
- **2.0 dashboard step-up.** A second HMAC cookie, `vo_dash`, 8 hours, scoped by a `dash` prefix so a site cookie never passes as a dashboard cookie or the reverse. Needed for `/dashboard` and every `/api/dashboard*` read or write.
- **2.0 optional TOTP (off).** Enroll with `node scripts/totp-setup.mjs` in a private terminal (prints a secret, its otpauth link and 10 recovery codes once; `--put` pipes `TOTP_SECRET` and `TOTP_RECOVERY` straight into `wrangler secret put`, which needs Marco's OK and `CLOUDFLARE_API_TOKEN`). Then the unlock page asks for a 6-digit code or a recovery code. Codes can't be replayed; each recovery code works once. If the authenticator is lost: a recovery code, or remove the `TOTP_SECRET` secret to fall back to password only.
- **2.0 optional per-bot tokens (off).** `BOT_TOKENS` holds `<botId>=<token>` pairs (tokens 32+ characters). Such a token pushes status only for its own bot, may push usage and read `/api/waiting`, and can never push the dashboard or set the goal. Rollout (needs Marco's OK): set `BOT_TOKENS`, give each active bot its own token in its env file, then set the var `REQUIRE_BOT_TOKENS=1` to retire the shared token for `/api/status`. The dashboard sync keeps the shared token.
- **Known gaps:** until per-bot tokens are rolled out, one shared bot token, so a holder can impersonate any active bot (not Marco or scenery) and read `/api/waiting`; scenery rejection is membership validation, not identity. The second factor is off until Marco enrolls it. Passkeys (WebAuthn) are not built.

## Roster
`src/team.ts` is the source of truth; `scripts/test-roster.mjs` (part of `test:unit`) checks it. 27 bots plus Marco. Marco owns the roster; Killua maintains it. Scenery reporting lines are archival, not handoff targets. Active direct-report and collaborator lists exclude scenery.

| Bot | Class | Bot id | Reports to | Placement |
|---|---|---|---|---|
| Lelouch vi Britannia | Active | `5c1e6083-51ca-4658-a742-e59d384ea663` | Marco | CEO Office |
| Senku Ishigami | Active | `85b4a122-4d20-495d-a348-bcddaa0ac3cc` | Lelouch | CFO Office |
| Erwin Smith | Scenery | `4977c314-8069-418b-89c5-a5224c97b75d` | Lelouch | COO Office |
| Denji | Scenery | `7ec2b757-80c6-4261-8642-49d54957b383` | Lelouch | CMO Office |
| Chrome | Scenery | `f8886aaf-d993-4821-b114-f287cc7b7dea` | Lelouch | CTO Office |
| Frieren | Active | `86cffb9c-e754-467c-818c-855e5b04ead7` | Lelouch | CDO Office |
| Armin Arlert | Scenery | `ff9222b8-fce0-48b9-a3a5-e59050bbf7c9` | Lelouch | CAO Office |
| Tenya Iida | Scenery | `b2df8216-ffe8-478e-88da-554a04f58db6` | Lelouch | CCO Office |
| Ayanokoji Kiyotaka | Active | `face053e-f02d-42fb-9e76-fdcebee2be8f` | Lelouch | CIRO Office |
| Yuta Okkotsu | Scenery | `57e245aa-6c12-48d3-8a92-8c53f9ed92b5` | Lelouch | CAIO Office |
| Killua | Active | `7ddeb788-b1b2-4903-8730-18960736eaa5` | Marco | Killua Office |
| Kurapika | Active | `e7d6687b-842f-4f23-98d1-dfd8018ac6c3` | Lelouch | Product |
| Nami | Scenery | `9d221e68-159f-4e6c-bc5a-3692669e60df` | Lelouch | Clients |
| Yor Forger | Active | `b4a94468-c129-4fe9-9058-188a8dc095ed` | Killua | Clients |
| Momo Ayase | Scenery | `9fe9b4b2-e041-4a4d-b23e-cf5dbb9325c0` | Denji | Marketing |
| Nobara Kugisaki | Scenery | `4e62b9d3-3633-44b7-9920-d815be7793c5` | Denji | Marketing |
| Izuku Midoriya | Scenery | `6de33074-cad5-47b9-8f9a-e0d50d8f4ef0` | Erwin | Operations |
| Mitsuri Kanroji | Scenery | `c7e9eec1-0a91-4a46-b395-b022cbf47ab0` | Denji | Marketing |
| Sung Jin-Woo | Active | `9ebf2250-94ba-49f3-ac3a-4ee24ccfab7d` | Killua | Bot Lab |
| Hange Zoë | Scenery | `32dccb3e-716d-4691-bfb4-14c99f3e3cf8` | Denji | Scoop Station |
| Fern | Scenery | `9a0beac9-176c-4652-b57b-5699eab0d92e` | Chrome | Engineering |
| Kafka Hibino | Scenery | `9d0a0ff6-fa91-40c9-8ae3-b3d0e1fde785` | Chrome | Engineering |
| Nanami Kento | Scenery | `c90ac185-c85a-40f3-983b-ae5fd36546d2` | Frieren | Design |
| Will Serfort | Scenery | `67a18f63-4726-428c-a366-d189241362d5` | Frieren | Design |
| Gojo Satoru | Active | `b46a36d2-0fed-45a0-9fad-a1ee55478c8a` | Frieren | Design |
| Clip Bot | Active | `d950075f-4c90-4536-9dca-b4f8f7652817` | Gojo | Design |
| Levi Ackerman | Active | `2647dacd-309c-4dea-b133-d10cf614db2d` | Lelouch | Engineering |

Scenery classification is inside the office app only. It does not pause chats or platform routines, and nothing here claims scenery routines have stopped.

## Design
- **Brand:** Serrano Signal. Satoshi (ITF Free Font License, self-hosted, `public/fonts/`; no 600, semibold uses Medium). Terracotta #D85A38 for marks, dots and rules; #B14A2E for terracotta text on light backgrounds (5.00:1 on #F7F6F3); charcoal #141416; off-white #F7F6F3. The office's oak room palette is separate (`src/scene/materials.ts`, [decisions/0001](decisions/0001-palette-and-layout-140.md)).
- **Room:** warm studio after hours. Moderate wood, plants and living walls, strong color kept small (reasons and sources in decision 0001 and the 1.4.0 changelog). C-suite offices with glass fronts along the back wall, the open floor in pods by department, shared rooms (lobby, cafe, Meeting Room, Library, lounge), Marco's glass corner office.
- **Motion:** ambient motion is never status. Reduce motion stops all loops and glides. Idle tags never move.
- **UI:** name tags are real page elements with the true status in their label; tags take turns so none overlap; the profile card is a side panel on desktop and a full-height sheet on phones; every UI text pair is AA or better (`npm run test:contrast`). Empty and error states say what is true ("No update yet", "Can't reach the office feed. Retrying.") rather than showing everyone idle.
- **Figma:** [Domain Expansion design file](https://www.figma.com/design/hxlntQwIiOVfVGN7npWFOw/Virtual-Office) (design system, wireframes, roster). It is behind the code: it still has Source fonts, the old names and no Serrano Signal brand colors. The code is the source of truth.

## Perf budget
Two hard rules for the office on a phone: **loads in 3 s or less** and **under 100 draw calls a frame**. A new feature fits or something else comes out. Accessibility wins when it conflicts with speed.

- `npm run test:budget` (`scripts/budget.mjs`) fails when either breaks: draws sampled in nine phone views, and three office plus three demo loads with the CPU slowed 4x, every run at or under 3,000 ms. It is a proxy (headless Chrome, SwiftShader, 390 x 844 at 3x), not a phone.
- Quality tiers (`src/perf.ts`): a phone with 4 cores or fewer, or 4 GB or less, starts on **low** (1.0 pixel ratio while moving, no antialiasing, 30 fps cap, no ambient loops, 512 px art). High and medium use 1.5 and 1.25 while moving; all tiers sharpen up to 3x the screen while still. The frame monitor steps down a tier if busy frames average under about 30 fps. `?tier=low` forces it.
- How to stay inside it: merge new furniture into the shared meshes, put bots in the instanced meshes, put art on the one art atlas, and run the budget before and after anything that needs its own draw call.
- Latest numbers: 2.3.0 offline local run, **63 draws**, office loads `2,101 / 2,110 / 1,977 ms`, demo loads `1,889 / 1,812 / 1,956 ms` (worst `2,110 ms <= 3,000 ms`). Earlier: 1.7.4 offline local run, 66 draws, office loads 2,373 / 2,395 / 2,372 ms (CHANGELOG).

## Run it locally
```sh
npm install
# throwaway values only; .dev.vars is gitignored
printf 'SITE_PASSWORD=pick-anything-local\nSESSION_SECRET=any-long-random-string\nSTATUS_TOKEN=another-random-string\n' > .dev.vars
npm run build
npx wrangler dev --port 8797 --ip 127.0.0.1 --test-scheduled --persist-to .tmp/wrangler-local
BASE=http://127.0.0.1:8797 npm run seed:local     # a few test statuses, localhost only
```
Open http://127.0.0.1:8797. The scripts default to 8797. Don't use 8787 when another office may be running there. Test the cron with `curl "http://127.0.0.1:8797/__scheduled?cron=*/5+*+*+*+*"`.

## Test
| Command | What it checks |
|---|---|
| `npm run typecheck` | Front end and Worker. |
| `npm run build` | Office, dashboard and `/demo`. |
| `npm run test:unit` | Deploy stamp, `with` parser and planner, safe redirects, freshness, status view, phase 1.1, roster, consolidation, brand mark and favicons, crowd, handoff walk (60 Hz and 20 Hz), dashboard model, parsers and view. No server. Run the TS tests through the npm scripts; they need `scripts/lib/ts-hooks.mjs`. |
| `npm run test:contrast` | Every UI text pair in the office and dashboard, light, dark and high contrast. |
| `BASE=... node scripts/test-local-api.mjs` | Auth, validation, rate limits, freshness, waiting. Needs a **fresh** state folder and `wrangler dev --test-scheduled`; on a used state 3 tests fail. |
| `BASE=... npm run test:dashboard-api` | Dashboard auth, limits and read-back; 2.0: step-up, lock, log out everywhere, item text, the goal API. With throwaway `TOTP_SECRET`, `TOTP_RECOVERY`, `TEST_RECOVERY_CODE` and `BOT_TOKENS` in `.dev.vars` it also checks TOTP (one code per 30 s step, so that run takes several minutes, and a recovery code works once, so restart with a fresh state before running it again) and per-bot tokens. Localhost only, refuses 8787. |
| `node scripts/shots.mjs --suite 2.1 [base] [dir]` | 2.1 one-tap logging e2e and review shots (Log sheet, toast and Undo, Follow-up due with Snooze and Done, the rule editor, hours and paid, the blended charts, the drawer log), desktop and phone in light, dark, high contrast, plus forced colors on desktop. Posts the example fixture, undoes its taps after each view, and waits out the 30-a-minute tap limit. Default `/tmp/office-shots/2.1`. |
| `scripts/test-tap-store.mjs` (in `test:unit`) | 2.1: the tap log's SQL on node:sqlite: the additive schema and missing-column migration, client ids and value matching, and 2,600 taps against the 2,000 list cap. |
| `npm run test:bundle` | 2.0: the office load has no dashboard code, the dashboard load has no three.js, and both stay inside their size budgets. Run after `npm run build`. |
| `node scripts/shots.mjs --suite 2.0 [base] [dir]` | 2.0 dashboard e2e and review shots (unlock, overview, drawer focus and deep links, kanban, charts, shelf and notes, palette, goal editor), desktop and phone in light, dark, high contrast, plus forced colors on desktop. Default `/tmp/office-shots/2.0`. Exits non-zero on any failure, page error, CSP violation or a three.js request. |
| `npm run test:budget [url]` | The perf budget. Local by default; with the live URL it reads `OFFICE_SITE_PASSWORD` from the environment and only runs the simulation on `/demo/`. |
| `node scripts/screenshots.mjs [base] [prefix]` | The full browser suite, desktop 1440 x 900 and phone 390 x 844: login, overview, cards, simulation, idle diff, tag overlap, lettering, taps, gestures, full turn, panel fit, feed, filters, search, waiting, demo, offices, arrival, meetings and the handoff walk. Writes shots and `<prefix>-report.json` to `/tmp/office-shots/<prefix>/` (override with `SHOTS_DIR`) and exits non-zero on any failure. Known harness issue: the phone orbit-270 tap can hang under SwiftShader; it hangs on master too. |
| `node scripts/shots.mjs --suite 1.8 [base] [dir]` | 1.8.0 review shots (dashboard and office, light, dark, high contrast), default `/tmp/office-shots/1.8.0-review`. |
| `node scripts/perf.mjs`, `node scripts/profile-load.mjs [base] --view=desktop\|phone --runs=3 [--net=slow4g]` | Frame rate and CPU; time from Sign in to the office showing, with startup marks. |
| `npm run lighthouse` | Lighthouse on the local office and demo. Reports go to `docs/lighthouse/` with the cookie scrubbed. |

`?perf=fixed` turns off the automatic step-down and exposes the read-mostly test hook `window.__office` so shots are repeatable. Screenshots and previews never go in the repo: they go to `/tmp/office-shots/<topic>/`, and `screenshots/` is gitignored.

Idle checks in the suite: tags must not move between two shots 1 s apart, idle bots must be on a break and not at a desk, the ambient loops must actually move, and with Reduce motion idle bots and tags must be pixel-still.

## Deploy (needs Marco's OK)
1. Merge the approved PR to master. Deploy from a clean `git archive` of that commit, after `npm ci`, typecheck, unit tests and build.
2. Record the current version (`npx wrangler deployments list`) and a PITR reference time, and back up `/api/state` and `/api/waiting`.
3. With `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` exported in the shell (never in a file): `npm run deploy`. It builds the office and `/demo`, stamps the deploy time for the About panel, and runs `wrangler deploy`. Without the account id, wrangler fails with Cloudflare authentication error 9106.
4. Secrets only when they change, piped so they never land in a file or history: `printf '%s' "$OFFICE_SITE_PASSWORD" | npx wrangler secret put SITE_PASSWORD`, `openssl rand -hex 32 | tr -d '\n' | npx wrangler secret put SESSION_SECRET`. A new `STATUS_TOKEN` goes straight into `~/.config/virtual-office/env` on every bot machine. A new `SESSION_SECRET` logs everyone out.
5. Check: unauthenticated `/` is 302, `/api/state` and `/api/waiting` 401, `/demo/` 200; logged in, the roster counts (11 active, 16 scenery, 28 people), a scenery push gets `403 SCENERY_BOT`, history matches the backup, the About panel shows the new version, no console errors. Then update the "Live vs candidate" table here and add the deploy record to CHANGELOG.

## Roll back (needs Marco's OK)
- Code: `npx wrangler rollback <previous version id>`. For the live deploy (master `a3970d0`, Cloudflare version `6e510ffe-1575-46ea-8dd9-37c5f36ed05e`) the previous version is `d426ecea-d8ec-4789-a649-6f5b4feb1334` (PR #23), then `70e8fb32-ad1d-4290-baa2-52f2a61d0c0e` (3.0.0). Older rollback targets and PITR references are in [CHANGELOG.md](CHANGELOG.md).
- Data: code rollbacks do not touch the Durable Object. New tables and meta fields are additive and older code ignores them, so no data step is needed for a code rollback. Deleted board items stay deleted. If state ever has to be restored, use the PITR reference taken before that deploy, recorded in CHANGELOG.
- Then rerun the checks in Deploy step 5 and record it in CHANGELOG.

## Open items
- TOTP and per-bot tokens are built but off; both need Marco to set secrets.
- No scheduled dashboard sync yet; Marco approved a weekly routine, which runs `node scripts/sync-dashboard.mjs --post --remote`.
- Per-bot token rollout; passkeys; a ping when a bot has waited a long time; usage readings on a schedule; the Figma file is behind the code.

The docs this file replaced in 1.8.0 (ARCHITECTURE, WORKFLOWS, BOT-STATUS-RULE, SECURITY, TESTING, perf-budget, DASHBOARD, ROSTER, DESIGN, UI-UX, FEATURES, COMPONENTS, FIGMA, WIREFRAMES, BLUEPRINT, PERSONAS, PHASES, TIMELINE, STRATEGY, MARKETING, RECOMMENDATIONS and docs/README) are in git history: `git show f9209e6:docs/<NAME>.md`.
