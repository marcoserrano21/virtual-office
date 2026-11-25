# 0005: One-tap logging (Dashboard 2.1)

Status: built on branch `feature/2.1-one-tap-logging`, not merged and not deployed. Date: Nov 24, 2026 (approved Nov 24, 2026, 6:34 PM ET).

## Context
The dashboard only knew what the bots wrote to files, and the files lag what Marco actually did: he sends the message, gets the reply, does the hours, gets paid, and the scorecard catches up days later. He asked for one-tap logging on the Dashboard page only, follow-up reminders for anything he marked sent, and Kurapika as the prospect lane. Scope: `/workspace/audit/dashboard-2.1-plan/SCOPE.md` (outside the repo).

## Decisions

### 1. An append-only tap log, read straight
Every tap is a row in `tap_log` with its time; Undo sets `undone_at` and never deletes, so the drawer can show the whole history and a mistaken undo is visible. There is no cached "current state" table: the page reads the newest 2,000 taps and the pure merge in `src/dashboard-taps.ts` works out the rest, the same code in the Worker and the browser. At one person's tapping rate that limit is years away.

### 2. The files stay the start, the tap wins unless the file is newer and further along
A tap is what Marco saw happen, so it beats an older file. A file updated on a later day that says something further along (Sent, then Follow-up, then Replied) means the bots caught up, so it wins. Hours and Paid never override; they add. A tap on an item that is not in the snapshot is refused (404); items that vanish from a later sync keep their taps under "Logged, not in files" instead of losing them.

### 3. Never count twice
For each funnel stage, a week with taps counts the taps and a week without counts the scorecard, never both; weeks before the first tapped week stand as written. A number built on an unknown stays marked. The first Paid per client is the client-acquired signal. This keeps "unknown stays unknown" and keeps the revenue line from double-counting a payment that is both tapped and later written in a scorecard week Marco did not tap.

### 4. Reminders from Marco's own Sent, read by a bot, sent by nobody
Follow-up due comes only from Sent taps (a file status of Sent has no reliable send day) plus anything marked Follow-up needed. Default 5 business days, editable 1 to 30. `GET /api/followups` is read-only, bearer-only, without bodies or test rows, and says "Draft a follow-up for Marco to approve. Never send anything to a client." Yor owns follow-ups, so the payload names Yor. The 9 AM routine is Marco's to create after the merge.

### 5. Lanes stay as they are
Question 3 was corrected by Marco: Kurapika owns prospect briefs only; Yor keeps outreach drafts, follow-ups and client replies. `src/team.ts` is not changed.

### 6. Cost
The dashboard bundle grows from about 23 to 29.5 kB gzip (budget 40 kB), more than the 4 to 6 kB the scope guessed, mostly the sheet, toast, rule dialog and the shared merge code. No library, no new service, no new secret.
