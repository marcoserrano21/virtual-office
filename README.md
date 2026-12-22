# Domain Expansion — Virtual Office & Ops Console

![Live 3.4.12](https://img.shields.io/badge/live-3.4.12-2e7d32)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare%20Workers-F38020?logo=cloudflareworkers&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-141416?logo=threedotjs&logoColor=white)

![Private app · Public code](https://img.shields.io/badge/access-Private%20app%20%C2%B7%20Public%20code-555)

**Domain Expansion** is the private 3D bot office and client-operations console built by **Marco Serrano** for **Serrano Signal** (Orlando, FL) on a **$0/month** Cloudflare Workers free-tier stack. One glance at the studio floor shows which bots are working, blocked, or waiting on Marco — and one disciplined console moves work from prospect to paid invoice without ever auto-sending a message.

- **Public 3D Office Demo (fictional sample data):** [serranosignal.com/demo/](https://serranosignal.com/demo/)
- **Public Ops Walkthrough (fictional sample data):** [serranosignal.com/demo-ops](https://serranosignal.com/demo-ops)
- **Private App (Marco only):** [serranosignal.com/login](https://serranosignal.com/login)

> **Live:** `3.4.12` (`master` `65e6743`, merged in PR #41 and deployed Dec 21, 2026 via GitHub Actions run 50932883233; 3.4.11 merged in PR #40 `4e51761`, run 50915009612). Audit P0/P1/P2 fixes plus auto-sync are live: 30-second revision polling (immediate on focus/online/cross-tab), freshness indicator, stale budget under 60 seconds, editing never clobbered, conflict audit; plus dedupe/counts/approval fixes, Office activity/content log, editable prospect name/next step, Invoicing edit/delete, Sync today, Invoicing pagination, clean interface, Discovery marketing audit, and GA4 habit. Private app; public code repo. Full release history lives in [docs/CHANGELOG.md](docs/CHANGELOG.md).

## What It Is

Domain Expansion brings an AI studio floor and a client-delivery console under one password:

- **The 3D Office (`/`):** A live Three.js studio floor for **27 bots + Marco** (**11 active** bots pushing real status, **16 archival scenery** bots). Working bots sit at desks, waiting bots flag Marco, and finished bots walk a folder to Marco's corner office.
- **The Ops Dashboard & Invoicing (`/dashboard`, `/invoicing`):** Protected by an extra 8-hour step-up unlock, managing prospects, structured notes, proposals, agreements, jobs, deliverables, handoffs, invoicing, Insights, and CSV exports.

*Historical local benchmark (v1.0 → v1.3.0, headless Chrome, software WebGL — see [docs/case-study.md](docs/case-study.md)): desktop draw calls cut from 2,820 to 57 and load time from 10.9–13.9 s down to ~0.9 s.*

## End-to-End Workflow

```mermaid
flowchart LR
  P["Prospect"] --> N["Notes & Script"]
  N --> D["Proposal Draft"]
  D --> M{"Marco Approval"}
  M --> A["Agreement"]
  A --> J["Job"]
  J --> V["Deliverables"]
  V --> H["Handoff"]
  H --> I["Invoice"]
```

**Human approves and sends at every external step — nothing auto-sends.** Bots and scripts can draft, queue, and report status; they can never approve, email, or bill a client.

## Preview Walkthrough (Fictional Sample Data)

Every screenshot below uses **fictional sample data** — no real client details appear in this repo.

![Approval inbox in demo-ops showing fictional sample clients and explicit Approve, Request changes, and Log as sent buttons](docs/images/demo-ops.png)
*Fictional sample data (`demo-ops` preview): Approval inbox sorted by money and age, with explicit `Approve`, `Request changes`, and `Log as sent (doesn't send)` controls.*

![Structured 7-section prospect notes drawer for fictional sample prospect FICTIONAL Pricing Salon with Copy script button](docs/images/prospect-notes.png)
*Fictional sample data (fictional sample data): Structured 7-section prospect notes (`Context`, `Evidence`, `Offer`, `Exact send script` with `Copy script`, `Follow-up`, `Objections`, `Success check`).*

![Generate Proposal dialog showing Pricing v5.4 Discovery Sprint at $600 and $400 Founding Discovery checkbox for fictional sample prospect](docs/images/generate-proposal.png)
*Fictional sample data (fictional sample data): Proposal draft generator using Pricing v5.4 (`$600` Discovery Sprint / `$400` Founding Discovery option for the first 3 clients).*

![New invoice dialog showing a $200 Founding Client Discovery 50/50 deposit line item for fictional sample prospect](docs/images/invoicing.png)
*Fictional sample data (fictional sample data): Invoicing console creating a `$200` 50/50 Founding Client Discovery deposit draft.*

## Core Capabilities

| Area | What it does |
| --- | --- |
| **3D Virtual Office (`/`)** | 27 bots + Marco (11 active + 16 scenery), live status desks, mutual meetings, handoff walks, >24h freshness demotion, Orlando daylight/after-hours lighting, keyboard search, accessible bot list. |
| **Dashboard (`/dashboard`)** | Four tabs (`Today`, `Work`, `Messages`, `Scorecards`), 8-hour step-up unlock, single-drawer navigation, one-tap logging with undo (`Log as sent (doesn't send)`). |
| **Structured Prospect Notes** | 7 sections (`Context`, `Evidence`, `Offer`, `Exact send script`, `Follow-up`, `Objections`, `Success check`), `Copy script`, 16,000-char sanitized cap, placeholders never persisted. |
| **Proposals, Agreements, Jobs & Handoff** | Fixed-price sprint proposal drafts with placeholder lint, Marco approval gate, written agreements, job workspaces with tasks/deliverables, handoff packets. |
| **Invoicing (`/invoicing`)** | Sequential invoice numbers (`INV-YYYY-NNNN`), client picker, line items, live print-ready letter preview, `Draft → Sent → Paid` progression, void-only audit trail tied to Scorecards. |
| **Insights & CSV Export** | Funnel conversion, stage aging, cycle times, 8 deterministic hygiene audits, Money → Time → Energy recommendations; client-side RFC 4180 CSV exports with formula-injection protection and secret stripping. |
| **International & Remote** | Home/travel timezone auto-detect + picker, dual Marco/client clocks, 9–5 overlap or async guidance, Intl currency formatting (including zero-decimal JPY), currency-grouped totals (never mixed), offline draft queue, PWA manifest. |
| **Agent API & Runner** | Bearer-scoped status/queue endpoints and `scripts/agent-runner.mjs` dispatcher stub; agents and the runner can poll queues or push status only and can never approve, send, invoice, or record agreements. |

## Pricing v5.4 (preview candidate, not live)

Canonical Serrano Signal proposal v5.4 defaults in this preview. Live data/records are unchanged until Marco merges and deploys.

| Sprint | Price | 50/50 Stripe Split | Timeline | Scope Highlights |
| --- | --- | --- | --- | --- |
| **Founding Client Discovery** *(Recommended — first 3 clients)* | `$400` | `$200 / $200` | 7–10 calendar days | Full Discovery Sprint scope; first 3 clients only (Marco-confirmed slot) |
| **Discovery Sprint** *(Standard)* | `$600` | `$300 / $300` | 7–10 calendar days | Teardown, marketing + agent-readiness audits, working preview, prioritized fix list, Marco kickoff/readout calls, recorded screen walkthrough |
| **Design Sprint** | `$1,500` | `$750 / $750` | 14–21 calendar days | 1 core user flow (6–8 screens) or 1 landing page (up to 8 sections), clickable Figma prototype, agent profile package, dev handoff |
| **Launch Sprint** | `$900` | `$450 / $450` | 14 calendar days | Positioning, copy, 10 posts, GA4 (up to 3 events), production build/live deployment to client-owned hosting, domain DNS, source handoff; guardrailed to one landing page up to 8 sections or agreed small marketing site |

- **Upgrade credit:** `$400` credit toward a **Design Sprint only**, booked within **30 days** of completing Discovery.
- **Terms:** 50/50 via Stripe Invoicing; **one consolidated revision round**; **14-day bug-fix support**; Marco runs kickoff/walkthrough/close calls; recorded screen walkthrough checked for smooth playback (no Loom, no Iggy client-facing). After 14 days: **self-managed $0/month** ($75/small change) or **$99/month Care Plan via automatic Stripe Subscription**, cancel with at least **7 days notice**.
- **Marketing add-on:** Unconfirmed and kept off proposals (no price published).

## Architecture

- **Front end:** Three.js + Vite + TypeScript compiled into `dist/` with strict per-page gzip budgets (Dashboard and Invoicing never load Three.js).
- **Back end:** Single Cloudflare Worker (`worker/index.ts`, `run_worker_first = true`) protecting all private HTML, JS, CSS, textures, and APIs behind session auth plus the Dashboard step-up cookie.
- **Persistence:** One SQLite-backed Durable Object (`OfficeState`) storing bot status, history, rate limits, synced snapshots, notes, taps, proposals, agreements, jobs, and invoices.
- **Heartbeat & Deploy:** 5-minute Cloudflare Cron Trigger (`*/5 * * * *`); manual GitHub Actions workflow (`Deploy Virtual Office`) using `CLOUDFLARE_API_TOKEN`.
- **Cost:** **$0/month** on Cloudflare Workers free tier (self-hosted open fonts, browser-synthesized audio, zero paid APIs).

## Design Decisions & Guardrails

- **Human-in-the-loop:** Every outbound message, proposal, agreement, handoff, and invoice requires Marco's manual approval and send. Placeholder lint refuses `[TBD]` / bracket leftovers on both client and server.
- **No invented data:** Missing figures display as unknown or `Insufficient data` — never zeroed, extrapolated, or benchmark-faked. Empty note placeholders are guidance-only and never saved.
- **Dual-layer privacy & auditability:** Synced text is sanitized twice (sync script + Worker) to strip emails, phones, addresses, cards, tokens, and secrets. Invoices are void-only; deleted prospects cascade cleanly without altering void-only invoice records.
- **Repo hygiene:** Secrets never go in this repo. **Real-data screenshots never go in this repo** (they go to `/tmp/office-shots/<topic>/`); clearly labeled **fictional-data** README screenshots in `docs/images/` are the sole exception.

## Quick Start (Local Development)

Local only, using throwaway values in a gitignored `.dev.vars`:

```sh
npm install
npm run build
npx wrangler dev --port 8797 --ip 127.0.0.1 --test-scheduled
npm run typecheck && npm run test:unit
```

Open `http://127.0.0.1:8797`.

## Documentation

- [docs/CURRENT-STATE.md](docs/CURRENT-STATE.md) — Live vs preview status, endpoints, bot status contract, deploy & rollback
- [docs/CHANGELOG.md](docs/CHANGELOG.md) — Full release history and dated deploy/perf records
- [docs/case-study.md](docs/case-study.md) — Engineering story, trade-offs, and historical benchmarks
- [docs/decisions/](docs/decisions/) — Architecture Decision Records (ADRs)

## Current Status & Honest Ceilings

- **Live:** `3.4.12` (`master` `65e6743`, PR #41, deployed Dec 21, 2026, Actions run 50932883233; 3.4.11 PR #40 `4e51761`, run 50915009612). Audit fixes and auto-sync live (30s revision polling, freshness indicator, edit-safe deferral, conflict audit; docs/AUTOSYNC.md); activity/content log live in Messages; Dec 21 general log migrated out of the UB Hair Salon note into Activity entries.
- **Sync source & token:** Dashboard sync files live on the agent box; production sync needs the source and token wired (stale sync is stated plainly, never faked).
- **Agent runner unscheduled:** `scripts/agent-runner.mjs` is implemented as a queue poller/dispatcher stub, not yet scheduled with a production token and cron host.
- **No real client results yet:** Public demos, test fixtures, and README screenshots use clearly labeled fictional sample data; no client outcomes or testimonials are claimed.
- **Stripe live (Dec 19, 2026):** Real Stripe invoices only after a confirmed yes plus written scope; invoice letters show Pay online only with a real HTTPS payment link, never an invented one.

## Contact

**Marco Serrano** — Serrano Signal (Orlando, FL)

- Email: [hello@serranosignal.com](mailto:hello@serranosignal.com)
- Book a 30-min call: [calendly.com/mhmjay15/30min](https://calendly.com/mhmjay15/30min)
- Portfolio: [marco-serrano.netlify.app](https://marco-serrano.netlify.app)
