# Mobile Foundation Rebuild (3.10.0 — Phase 1 + Phase 2)

Branch: `preview/mobile-foundation` (from master `ad1e106`, v3.9.9). Preview only — no merge, deploy, push, delete, send, or production data touched.

## Recheck Log (Audit `virtual-office-mobile-audit-2026-12-27` vs `ad1e106` v3.9.9)

| # | Audit Leak | Stale-lane? | Verdict on `ad1e106` | Evidence & Action |
|---|---|---|---|---|
| 1 | Signal Room not a production Dashboard route; duplicate pin, hard-coded timestamp, stuck unread, dead attachment chips, silent empty/cap | Lane 3 (v3.9.9 tip) | **Still exists** | API existed (`worker/crm-store.ts`, `worker/index.ts`), UI was only in `src/demo-ops/main.ts`. Fixed in both production Dashboard (`src/dashboard/signal-view.ts` + Worker `GET /api/signal/attachments/:id`) and sample tour. |
| 2 | Money modals scroll internally (1,548–3,134px), nested letter scroller, offscreen errors, empty proposal posts, no success morph | Lane 4 (stale `bf9b1be`) | **Still exists** | `.inv-dialog` & `.goal-box` still had `overflow-y:auto`, intl fields expanded, `#proposal-form` posted without client validation, no submit morph. Fixed with `src/ui/modal-stepper.ts`, `src/ui/submit-morph.ts`, `.intl-fold`, pinned `#*-err`, and client validation. |
| 3 | Mobile chrome eats first screen (two-row header ~136px + safe area, stacked nav) | Lane 2 (current) / Lane 6 (stale) | **Still exists** | `src/styles/header.css` rendered two rows + `.views` on mobile alongside `.bbar`. Fixed: single-row compact header (56px + safe area), `.views` hidden on mobile when `.bbar` exists, Office/Invoicing links moved into Settings mobile nav. |
| 4 | Filters bury results (ten 48px controls on Messages, duplicate filter layers on Work) | Lane 2/3/6 | **Still exists** | Stacked 5×48px controls rendered expanded on mobile in `view.ts`; Work had both `Saved views` and status chips. Fixed with collapsible `.filter-sheet` (count badge, 48px aligned search, chevron 180ms) and removed duplicate `Saved views`. |
| 5 | Search palette rows overlap/clip at 320–430 | Lane 6 (stale `bf9b1be`) | **Still exists** | `#palette-list [role="option"]` was two-column flex with `white-space: nowrap` hint. Fixed: single-column grid on `<=719px` with ellipsis truncation. |
| 6 | Office HUD crowding (feed/founding truncation, sample banner clipped 320, simulate clipped 390, Latest overlaps Simulate, tags clip, overlays cover roster) | Lane 1 (current) / Lane 5 (stale) | **Partially** | `src/ui.ts` already added 8px edge clamping for tags (3.4.12), but lacked HUD top/bottom safe-lane clamping; feed/founding truncation, banner/sim collision, `.feed.open` overlap, `.desk-only` specificity bug, and roster overlay hide rule still existed. Fixed all. |
| 7 | First frame has no skeleton; controls live over loading text | Lane 1 (current) / Lane 5 (stale) | **Still exists** | `index.html` had text-only `#loading` and interactive HUD immediately visible. Fixed: `body.is-booting` keeps controls inert, structured skeleton + 3s slow note + 400ms min display. |
| 8 | Demo exits link to private `/dashboard`, `/invoicing`, `/` | Lane 1 (current) | **Still exists** | `site-head.html`, `index.html`, and `onPortal` pointed at private routes. Fixed: demo-only `demoLinks()` plugin in `vite.config.ts` + runtime `DEMO` rewrite in `src/main.ts` to `/demo/` and `/demo-ops#*`. |
| 9 | Bottom bar math (72px bar vs 64px body padding; 320px badge overhangs) | Lane 2 (current) | **Still exists** | `dashboard.css` & `invoicing.css` padded `64px` while bar grew to `72px`; `.bi .tab-n` used `left:30px`. Fixed via single `--bbar-h: 68px` token for bar height + body padding, `right:-4px` badge anchor, and hiding `.bbar` over open dialogs. |
| 10 | Tap target exceptions (<44px: invoice number, Pay online, links, switches, presets, sync fold, Latest) | Lane 2/4/5 | **Still exists** | Header icons were already 44×44 in `header.css` on current master (**already fixed**), but `.inv-preview-link`, `.inv-pay-link`, `.linkish`, `.status-line-fold>summary`, `.workflow-guide-fold>summary`, `.cal-preset`, `.feed-head`, and `.card [role=tab]` were <44px. Fixed all to `>=44px` (`--tap-min`). |
| 11 | Pill clutter & duplicates (Add/Add prospect, New invoice/+ New, Generate Proposal twice, two All rows, duplicate Export/Log) | Lane 4/6 (stale `bf9b1be`) | **Partially** | Add/Add prospect was already single responsive span (`add-lbl-full`/`add-lbl-short`). Still existed: `#inv-bbar-new`, `Saved views` duplicate All row, Messages toolbar `Export CSV`/`Log activity` duplicates, `Generate Proposal` in both drawer footer and menu, mobile card duplicate `.x`, widespread pill radius. Fixed all. |
| 12 | Type scale flat (13px everywhere, 13px button labels inside 48px buttons, heavy copy) | Lane 6 (stale `bf9b1be`) | **Still exists** | Buttons were `--t-sm` (13px) in 48px pills; extra jargon hints & long demo-ops lede remained. Fixed: modular `--t-xs`..`--t-2xl` (12-14-16-20-24-32), 14px button labels, removed injected `.jargon-hint` bloat, shortened demo-ops lede (safety/money/sample/privacy preserved). |
| 13 | Dark separation, Export CSV label clip, box borders, breathing space, queue empty inset, focus ring, tap highlight, login safe-area | Lane 1/3/4/5/6 | **Partially** | **Already fixed on `ad1e106`**: box borders (`3.9.4`), modal section gaps (`3.9.5`), Scorecards inset (`3.9.6`), breathing space (`3.9.7`), Export CSV chevron clearance (`3.9.8`), queue empty-state inset (`3.9.9`). **Still existed**: demo-ops dark contrast gaps (buttons/stat-labels/foot/forced-colors), double focus outline, blue tap highlight, login safe-area & terracotta focus. Fixed all. |
| 14 | Reliability details (invoicing fetch timeout/watchdog, skeleton aria-hidden/slow note, freshness truncation, chip fades, compose double-submit, focus loss, sub-16px fields, unbounded pagination, archive cap 4) | Lane 3/5 (stale `bf9b1be`) | **Still exists** | Fixed: invoicing `10s` `AbortController` timeout + `/boot-watchdog.js`, `src/ui/skeleton.ts` timing gate + `aria-hidden`, status-first wrapping freshness, mobile chip scroll fades, `runSubmitMorph` double-submit guard, `renderWithFocus()` helper, `16px` fields, `pagerWindow` everywhere, full legacy scorecards archive (no `.slice(0, 4)`). |

## Dropped Sub-Items Disposition (QA Round)

| Sub-Item | Disposition | Evidence & Notes |
|---|---|---|
| Keyboard-shrunk modal footer | **Fixed** | `src/ui/modal-stepper.ts` wraps `#*-err` + `.goal-actions` in pinned `.modal-step-foot`; `proposalStepper` split to 6 steps, `invStepper` to 6 steps, `paddStepper` to 4 steps, `jobNewStepper` to 3 steps. Verified at `320×568`, `390×667`, and short `dvh` (`390×430`) with zero internal scrollbar. |
| 320px `Scorecards` label fit | **Retained / verified** | `.bbar > *` drops to `--t-xs` (`12px`) with `padding: 0 2px` and `gap: 2px` under `<=360px` (`dashboard.css`), keeping `Scorecards` single-line without clipping or overflow at 320px. |
| Switches & checkboxes tap evidence | **Fixed** | `.switch` has `min-height: var(--tap-min)` (44px) on Dashboard/Office, `.menu-pop .motion-switch` is 44px, and Work Grid bulk selection checkboxes now wrap in `<label class="bulk-check">` (44×44px). |
| Sample banner prominence | **Fixed / intentional calm tone** | Office demo founding pill restores explicit `"Sample"` qualifier (`3 founding · $400 · Sample`). `.banner.example` and `.sample-banner` stay neutral surface-2 with bold text and neutral border (no loud amber alarm banner), preserving clear sample disclosure while keeping visual hierarchy calm. |
| Messages filter count discrepancy | **Clarified** | `msgFilterCount` counts active *filters* (`selectedStatuses.length + [msgProspect, msgChannel, msgDate, sort !== 'az'].filter(Boolean).length`), whereas the status chip `All` badge displays the total *message record count* (`allRecords.length`). They measure different things by design. |

## What Changed

- **Tokens & Chrome**: `src/styles/tokens.css`, `src/styles/header.css`, `worker/login-page.ts`
- **Signal Room**: `worker/crm-store.ts`, `worker/office-state.ts`, `worker/index.ts`, `src/dashboard/signal-view.ts`, `src/demo-ops/main.ts`, `src/demo-ops/demo-ops.css`
- **Shared Primitives**: `src/ui/submit-morph.ts`, `src/ui/modal-stepper.ts`, `src/ui/skeleton.ts`
- **Dashboard**: `dashboard.html`, `src/dashboard/view.ts`, `src/dashboard/board-view.ts`, `src/dashboard/board-ui.ts`, `src/dashboard/main.ts`, `src/dashboard/dashboard.css`, `src/styles/calendar.css`
- **Invoicing**: `invoicing.html`, `src/invoicing/main.ts`, `src/invoicing/invoicing.css`
- **Office 3D**: `vite.config.ts`, `index.html`, `src/boot.ts`, `src/ui/hud.ts`, `src/main.ts`, `src/ui.ts`, `src/style.css`, `demo-ops.html`
- **Guards & Docs**: `scripts/test-mobile-foundation.mjs`, `scripts/contrast.mjs`, `scripts/test-activation.mjs`, `scripts/test-bundle.mjs`, `package.json`, `docs/CHANGELOG.md`, `docs/MOBILE-FOUNDATION.md`

## Trust Fix Round (Dec 27, 2026 — Pre-Dec 28 Gate)

Preview-only branch `preview/mobile-foundation` (no push, merge, deploy, sends, deletions, or production data edits).

### Diagnosis Evidence (Code + Fixtures + Docs + Memory)

Sources read: `src/dashboard/view.ts`, `src/dashboard-model.ts`, `src/messages-model.ts`, `src/ops.ts`, `src/insights.ts`, `src/dashboard/insights-view.ts`, `src/founding.ts`, `src/dashboard/main.ts`, `src/invoicing/main.ts`, `docs/CURRENT-STATE.md`, `docs/ACTIVATION.md`, `~/memory/topics/serrano-signal-current-state.md`, and `~/memory/topics/serrano-virtual-office-dec22-26-detail.md`.

1. **Today Iggy queue duplicates (`src/dashboard/view.ts`)**: `iggyQueueHtml` built rows independently in four groups with no shared identity dedupe. The same prospect could appear in `Due now` (via both `comm:*` and `prospect:*`), `Consultations and calls` (prospect `nextStep` + scheduled `activity` on same date), `Messages to go out` (`Follow-up required` comm already in `Due now`), and `Coming up` (`buildMessageRecords` keyed by `recipient:replyDue` vs `prospects` keyed by `p:id`, including non-sent draft/approved records).
2. **Atelier Hair Salon missing / gate honesty (`src/dashboard/view.ts`)**: Inclusion logic did check `prospects.filter(x => x.nextStepDue && x.nextStepDue > today && !isCall(x.nextStep))` regardless of stage label `In review`, **but** two code bugs could hide or misroute it:
   - `Coming up` did **not** sort by date and silently dropped everything past `.slice(0, 10)` after undeduped `buildMessageRecords` entries consumed slots ahead of prospects.
   - `isCall()` matched `/walkthrough/i`, misrouting async recorded walkthroughs into `Consultations and calls`.
   - **Exact production record-side check needed (Marco gate, not applied):** confirm Atelier Hair Salon's live prospect row has structured `nextStepDue = "2026-12-28"` (YYYY-MM-DD, not only prose inside `note`), `nextStep` describing the gated Dec 28 send, `test = false`, and `status` not `Dropped`/`Not a fit`.
3. **Scorecards truth (`src/ops.ts`, `src/insights.ts`, `src/dashboard/view.ts`, `src/dashboard/insights-view.ts`)**:
   - `autoScorecards` counted `sendKind === 'reply'` inside `sent` (producing 8 sends instead of 7) and double-counted sends present in both `sends` and `taps`.
   - `paidTotalCents` / `outstandingCents` omitted `!i.deletedAt`, and `collectedRevenueDollars` fell back to legacy manual scorecards or `Unknown` when `invoices` was `[]`.
   - `computeInsights` used raw `s.replyDue` (e.g., Dec 24) instead of overriding with the prospect's stored `nextStepDue` (Dec 28/29), causing contradictory overdue counts.
   - `scorecards()` KPIs showed weekly `Messages sent`/`Proposals`/`Jobs started` instead of the unified truth (`Collected`, `Prospects in play`, `Outreach sent` with replies note, `Follow-ups due` matching Today `Due now`), and did not surface runner/freshness status.
   - `foundingHtml()` did not filter test-prospect records before calling `foundingState()`.
4. **Runner & record health truth (`src/dashboard/view.ts`)**:
   - `runnerCard()` rendered `'Scheduled every 5m'` with tone `'ok'` when `automation.lastTickAt` was `null`, `'Unknown until first heartbeat'` instead of `'Unknown until heartbeat'`, omitted a dedicated `Briefs imported` row, and described an active cron schedule (`every 15m daytime, hourly overnight`) rather than the true Marco-gated activation blocker.
   - `lastSyncAt()` now unifies sync timestamp calculation across `freshness()`, `updateFresh()`, `runnerCard()`, `runnerStatusLine()`, `scorecardTruth()`, and `insightsSectionHtml()`.
5. **Proposal & invoice modal step count (`src/dashboard/main.ts`, `src/invoicing/main.ts`)**:
   - `proposalStepper` and `invStepper` were 6 steps each; consolidated to **4 steps** each (matching Marco's <=4 step max) with pinned `.modal-step-foot` (errors + actions) and mobile jump-to-preview wired to step 4 (`goTo(3)`).

### Before / After Fixture Counts

| Surface / Metric | Before | After | Notes |
|---|---:|---:|---|
| Duplicate-input queue fixture (total rows) | 11 (dup UB, Call Co, Future Call, Leal + sample leak) | 6 (0 dupes) | `due=2, calls=1, outgoing=1, upcoming=2`; priority order preserved |
| Atelier fixture `Coming up` (7 contacted + Atelier + walkthrough + 4 extra) | 10 (truncated, unsorted, `buildMessageRecords` slots) | 13 (exact, sorted) | Atelier once on Dec 28 with `Send gated · not sent`; walkthrough stays in `Coming up` |
| Scorecards `Outreach sent` (7 sends + 1 reply + 1 sample) | 8 (`reply` counted as send) | 7 (1 reply logged) | Matches `Messages` outreach sends & `autoScorecards()[0].sent` |
| Scorecards `Follow-ups due` (Dec 21 send, `nextStepDue` Dec 28/29) | 4 in Insights (stale Dec 24 `replyDue`) | 0 | Matches Today `Due now` and `buildIggyQueue().due.length` |
| Scorecards `Collected` (`invoices: []` or void/sample/deleted + legacy `$1,500`) | `$1,500` or `Unknown` | `$0` | Recorded paid invoices only; legacy archive labeled read-only |
| Founding spots (0 signed/paid, 1 sample paid) | 3 open (sample unguarded in `foundingHtml`) | 3 open, 0 of 3 claimed | Sample prospects filtered before `foundingState()` |
| `proposalStepper` / `invStepper` step count | 6 / 6 | 4 / 4 | `paddStepper` = 4, `jobNewStepper` = 3; guarded `2 <= count <= 4` |

### Activation Blockers (Marco Gate — Not Applied)

1. **Per-bot tokens**: distribute via secure secret flow (`wrangler secret put BOT_TOKENS`) — currently `0 of 12` configured in production.
2. **Runner schedule**: install `scripts/activation/virtual-office-runner.{service,timer}` on an always-on host with `/etc/virtual-office/runner.env` (see `docs/ACTIVATION.md`). Runner never approves, sends, or invoices.
3. **Production record check**: verify Atelier Hair Salon's live record carries `nextStepDue: "2026-12-28"`, `nextStep`, and `test: false`.

## Honest Ceilings

1. **Physical device pass still required**: real iPhone/Android safe-area insets, real virtual keyboard height, real tap highlight, joystick touch drag feel, and 3D GPU FPS cannot be fully proven in headless emulation.
2. **Signal Room binary attachment upload**: `GET /api/signal/attachments/:id` streams binaries from R2 with KV fallback (`Content-Security-Policy: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff`, `Content-Disposition: attachment`), and returns an honest `501` JSON reason distinguishing unbound storage, missing object, and metadata-only records. Cloudflare R2 activation and multipart binary upload route remain Marco-gated (`docs/ACTIVATION.md`).
3. **Production merge/deploy & activations**: preview branch only (`preview/mobile-foundation`); production merge/deploy, Stripe webhook secret, per-bot tokens, and always-on runner schedule remain outside this brief (`docs/ACTIVATION.md`).
4. **Live signed-in private screens**: not accessed during this build; verification uses unit/contract tests, bundle checks, contrast checks, mocked headless browser verification, and sample-only preview bundles.
