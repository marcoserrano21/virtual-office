# 0006: Dashboard 2.2 (board, asking sync, drop guard, brief checks, speed beacon)

Status: merged (PR #13, `097c837`) and deployed Nov 29, 2026, 11:14 AM ET (Cloudflare version `7194f048-fffb-4dbe-9d28-00bdd5f79236`). Date: Nov 28, 2026 (approved Nov 28, 2026, 10:32 PM ET).

## Decisions

### 1. Board changes are an op log on top of the files
A move or edit is a row in `card_log` with the fields it set and the file values it was made against. The page shows the files with the newest live ops applied, field by field (a three-way merge): if the file changed a field after Marco did, that field is a conflict and waits for "Keep my move" or "Use the brief". Undo marks an op undone; nothing is rewritten. Bots read the ops with `GET /api/board-changes` (the shared token, Yor or Kurapika; bot ids are looked up safely, so a renamed bot just loses access) and carry them into the briefs.

### 2. Delete is the one permanent thing, and it takes the taps with it
Marco asked for a real delete. The page sends the name its dialog showed and the Worker refuses a mismatch (409), so a stale page can't delete the wrong item. Delete removes all of the item's taps (not only Paid and Hours), its board changes and its synced text, so no orphan totals remain (Marco confirmed this on Nov 29: "Delete removes everything logged on the item"), and records the key in `card_deleted` so a sync that still lists it does not resurrect it.

### 3. Ask before every post, guard in the Worker
The ask lives in the sync script (the Worker can't tell a bot from a person posting with the token); `--post` by hand still posts without an ask, as in 2.1. The drop guard lives in the Worker so no client can skip it: more than 25% down (from 4 rows up) or to 0 from 3 or more is 409 until Marco confirms that exact drop in Needs you and the post names the same counts.

### 4. Speed numbers from real devices, never from /demo
The beacon is web-vitals 6.2.3, loaded lazily in the office and shared with the dashboard as one small chunk. It needs a session, so /demo (served before the session check, with no beacon code) can't write. 200 rows are kept; 10 per page are shown as a trend, not a score.

### 5. Budget choices
To stay under 40 kB gzip: moves are not optimistic, the page doesn't pre-validate taps (the Worker does), the edit and delete dialogs are static HTML, and the speed panel has no summary line (the one P3 dropped for size). 40.00 kB (40,959 bytes) with the fixed check.
On Nov 29 the nav and button work (tab icons, the button system, the phone bar with More, the Log 2x2) came to 321 bytes over. Marco kept the 40 kB limit and picked cut 2 from three measured options: Ctrl K keeps item search but loses its commands, and the goal and rule dialogs lose their change lists (528 bytes). The tabs, bar, More sheet and icon sprite are static HTML, so their markup costs nothing in the budget (it is counted in dashboard.html instead).
