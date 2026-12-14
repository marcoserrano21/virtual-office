# 0004: Dashboard 2.0 (step-up, clickable work, ops layout, goal, shelf)

Status: merged (PR #9, `89806f6`) and deployed Nov 24, 2026, 5:59 PM ET (Cloudflare version `fd703224-f320-40cd-8f62-771e60ce4f4a`); superseded in production by 2.1.0 and 2.2.0. Date: Nov 22, 2026 (approved Nov 16, 2026).

## Context
Marco asked for one private desk for everything Serrano Signal does: a dashboard only he can open, cards that open the actual message, proposal or research, a layout that reads like a serious ops console, charts where they help, and a goal he can edit. He approved all five phases of the plan (`/workspace/audit/dashboard-2.0-plan/PLAN.md`, outside the repo) and asked that every risk and unknown be closed. Budget $0, so no paid services, no new accounts and no chart or UI library.

## Decisions

### 1. A step-up, not a second password
A second password on the same box is mostly theater. Instead the dashboard asks for the same password again and keeps its own 8-hour cookie, separate from the 7-day office cookie, and a session version in the Durable Object makes "Log out everywhere" real. The second factor is TOTP with recovery codes, built and off, because turning it on needs Marco to enroll an authenticator and set two secrets himself. Passkeys (WebAuthn) were left for later: recovery on a lost device is the hard part, and TOTP plus recovery codes already solves it at $0.

### 2. Real files, sanitized twice, never chat
The bots' chat transcripts are not on the box, so the drawer shows only what the bots wrote to files: briefs, drafts, proposals, scorecards, strategy notes. A row with no file says so. Text is sanitized in the sync script and again in the Worker with the same pure function, so a bug in one place or a hand-made POST can't leak contact details or credentials. Texts live in the Durable Object, never in git; the repo keeps only fictional fixtures.

### 3. Hand-written SVG charts
Five charts as inline SVG strings, tested in node. A library would add tens of kB to a page that is 23 kB gzip today, and none of them treat "unknown" the way this office must. Every chart prints its values as text, uses patterns as well as color, and has a data table one click away. Unknown is a hatched gap with the word Unknown, never a zero bar.

### 4. The goal is a setting, never a forecast
The $5,000 by Jun 30, 2027 goal is a stretch target Marco picked. It becomes a validated setting in the Durable Object with a change log, editable only after the step-up and only from the page (bots can't change it). Every place that shows it reads the setting and keeps the words "stretch target, not a forecast". Revenue progress only counts money a scorecard says was collected.

### 5. Notes stay on the device
The shelf's notes and checklist use `localStorage`. Syncing them would mean a new write path for private text with no benefit for one user on one phone and one laptop. The panel says "On this device only".

## Risks and unknowns from the plan, and how each is closed
| Risk or unknown | How it is closed |
|---|---|
| Briefs can hold contact details | `sanitizeBody` runs twice (sync and Worker): emails, phones, street addresses, PO boxes, card-like numbers, keys and tokens, and any line naming a password, token or secret are removed; only https links to the prospect's own site or the repo stay links. `scripts/test-sanitize.mjs` (11 cases) plus a fixture with fake private details. On Nov 22 the real briefs (40 texts) were scanned after sanitizing: 0 emails, 0 phone numbers, 0 http links, 0 key-like strings, 0 secret words; the only links left were 8 prospects' own sites. |
| Bot transcripts are not on the box | Not shown, and the drawer says so ("Chat history isn't synced"). Only files are shown. |
| A very short session will annoy | 8 hours for the dashboard (one working day), 7 days for the office, unchanged. Deep links survive the unlock. |
| Passkey recovery is unsolved | Not built. The optional second factor is TOTP with 10 one-time recovery codes; losing the authenticator means using a code, or removing one secret to fall back to password only. |
| Dashboard code leaking into the office first load | `npm run test:bundle` fails if any dashboard marker is in the office load or three.js in the dashboard load. The office load is the same bytes as 1.8.1. `scripts/shots-2.0.mjs` fails if the dashboard requests three.js. (Note, Dec 14, 2026: Phase 1 replaced the old shot suites, including `scripts/shots-2.0.mjs`, with `scripts/shots.mjs`. Run `node scripts/shots.mjs --suite 2.0`.) |
| Phone budget (3 s) is close | No office source changed and the office load is the same bytes as 1.8.1, so 2.0 can't move it. The proxy is noisy on this shared box: on Nov 22, five branch runs had office loads of 2,659 to 2,893 ms; the worst load of each run (office or demo) was 2,629, 2,795, 2,958 and 2,979 ms (pass) and 3,214 ms once, right after a heavy browser run (fail). Master (1.8.1) failed one run the same morning at 3,065 ms. The headroom is the thin margin the plan warned about, not a 2.0 regression. |
| The shared bot token | Per-bot tokens are built and backward compatible; a bot token can only push for its own id and can never push the dashboard or set the goal. Rollout and retiring the shared token need Marco's OK. |
| Stale docs | CURRENT-STATE and CHANGELOG describe 1.8.1 as live and 2.0.0 as the candidate, with every new endpoint, table, flag and test. |
| Hours were estimates | Recorded as estimates in the plan; nothing in the product depends on them. |
| A sync from this branch before the deploy | The 1.8.1 office refuses version 2. The sync script sees that and resends the same rows as version 1 without texts, tested against a local 1.8.1. |
| Stored 1.8.x data after the deploy | A stored version 1 snapshot is upgraded on read; new tables are `CREATE TABLE IF NOT EXISTS`; nothing is dropped, so a rollback to 1.8.1 still reads its own table. |
| Unknown revenue or hours | Shown as Unknown or left out (hours appear only when a scorecard records them), never as 0. |

## Consequences
- The dashboard now holds full texts, so it sits behind two locks and `private, no-store` on every read.
- Turning on TOTP or per-bot tokens, merging, deploying and the first production sync of texts all wait on Marco.
