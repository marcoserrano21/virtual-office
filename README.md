# Domain Expansion

Domain Expansion is your private ops console for Serrano Signal. It has two parts:

- **The office** (`/`): a small 3D office where your bots hang out. A bot at its desk is working. A bot with a "waiting" tag needs you. When a bot finishes, it walks a folder to your corner office. One look tells you who is busy, stuck, or waiting on you.
- **The dashboard** (`/dashboard`): four tabs, Today, Work, Messages and Scorecards. It shows what our team wrote down and synced, plus what you log here.

## What it does for you

- Shows each bot's latest status, so you don't have to scroll through chats to find who needs you.
- Keeps prospects, projects, messages and weekly scorecards in one place.
- Lets you log Sent, Replied, Follow-up, Hours and Paid with one tap, and undo a tap.
- Never sends a message to anyone. You always send things yourself.

**Live:** 3.4.3, master `8b7da5f` (PR #32 merge), deployed Dec 19, 2026, GitHub Actions run 50491213422 success. Live checks: `/` 302, `/demo/` 200, `/demo-ops` 200, `/api/state` 401, `/login` 200. What's live and when it shipped is in [docs/CURRENT-STATE.md](docs/CURRENT-STATE.md). The app is private for Marco. This code repo is public.

**3.4.4 candidate (preview, not deployed):** Raises the shared note text cap (`NOTE_TEXT_MAX`) from 4,000 to 16,000 characters, raises `NOTE_RAW_MAX` to 32,000 so sanitizer expansion is refused rather than silently truncated, and applies a route-only `NOTE_BODY_MAX_BYTES` (`128 * 1024`) JSON body limit to `/api/dashboard/note` while keeping global `MAX_BODY` at 2,048 bytes.

**3.4.3 live:** Removes the deleted-prospects tombstone list paragraph from Work (and Messages) while keeping backend tombstone protection intact and showing only a collapsed count-only menu entry (`Deleted items (N)`), refines subtitles and helper text across Dashboard, Invoicing and Office to one short sentence each (preserving safety, approval and legal meaning), and adds structured 7-section prospect notes (Context / Evidence / Offer / Exact send script / Follow-up / Objections / Success check) stored additively in existing `item_note` storage with guidance placeholders only and a `Copy script` button.

**3.4.2 live:** Residual cleanup honest counts/totals: menu test-row count covers sample prospects only (void invoice and legacy scorecards excluded, noted in menu), revenue $0 with only void/draft, no Ready-to-invoice trap, stale sync stated plainly (production token/source needed, not faked). **3.4.1:** Tab/header/bottom-bar breathing space: Dashboard tab tray clear of nav border line, shared Office/Dashboard/Invoicing header and mobile bottom bars padded so buttons never touch edges, corners or lines, select/date arrow padding. **3.4.0:** Cascade prospect delete (removes proposals, agreements, jobs, deliverables, handoffs; invoices stay void-only), job Delete + Close (including QA -> Closed) and Proposal delete with child-listing confirms and toasted failure reasons, void-invoice Ready-to-invoice suppression with explicit Re-issue, Write-message To list covering all prospects and jobs (with stage filter) plus Log message inside prospect/job drawers, single-drawer rule with breadcrumb Back (and search closing bot card in the office), `Replied`/`Proposal`/`Won` stages with forward-only auto-advance, >24h working freshness demotion to No update with last-seen chip, primary-button hover contrast fix, deduped prospect Synced text, Dashboard/Invoicing loading skeletons, and explicit auto follow-up date reasons.

Everything runs behind one password, except `/demo`, which is public and uses sample data.

**3.3.0:** Approval footers with placeholder lint, same Alerts/Search/Menu header slots on Office, Dashboard and Invoicing, solid drawer with skeleton loading and return-to-origin tab, one counts source, Log as sent (doesn't send) wording everywhere, Messages list-first with compose dialog, Sync now that honestly asks the agent box, jobs from closed prospects and from invoices with next action plus due everywhere, Today overdue, invoicing client picker, line items, live letter preview and collected total tied to Scorecards, alert deep links, global search over invoices, bots and commands, Add Prospect website/contact/next-step fields with board-exact stage groups, plain Virtual Office sign in with show/hide password. Screenshots: `~/workspace/your_files/virtual-office-preview-3-3/`.

## Quick start

Local only, with throwaway values in the gitignored `.dev.vars`:

```sh
npm install
npm run build
npx wrangler dev --port 8797 --ip 127.0.0.1 --test-scheduled
npm run typecheck && npm run test:unit
```

Then open http://127.0.0.1:8797.

## Learn more

Start with **[docs/CURRENT-STATE.md](docs/CURRENT-STATE.md)**: what is live, how it works, the bot status contract, and how to run, test, deploy and roll it back. Release history is in [docs/CHANGELOG.md](docs/CHANGELOG.md), design decisions in [docs/decisions/](docs/decisions/), and the story in [docs/case-study.md](docs/case-study.md).

Secrets never go in a file in this repo. Screenshots never go in the repo either; they go to `/tmp/office-shots/<topic>/`.
