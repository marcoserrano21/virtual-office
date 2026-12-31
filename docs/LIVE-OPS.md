# Live Ops wall and lane feed

The Dashboard Today tab shows the Live Ops wall: Iggy plus Lanes 1-7, each
with current task, status, last update, receipt, preview, next gate, and the
skills/rules/checklist in use. The public sample tour shows fictional lanes
labeled Sample.

## Honesty rules

- A lane only reads **Working** while its report is fresh. Working older
  than 2 hours demotes to **Stale**. The feed line reads Live, Stale, Sample,
  or No feed yet; stale and sample never read Live.
- `updatedAt` is stamped by the server on write. A lane cannot fake
  freshness, and a receipt time in the future is rejected.
- A lane that never reported reads "No lane feed yet" with no timestamp.
  Nothing is invented.

## Writing to the feed

`POST /api/lane-feed` with the shared `STATUS_TOKEN` bearer (same trust as
the dashboard sync; per-bot tokens cannot speak for a lane). One report
replaces that lane's row. Rate limit 30/minute per lane, body under 16 KB.

```bash
OFFICE_URL=https://serranosignal.com STATUS_TOKEN=... \
node scripts/lane-feed.mjs --lane lane1 --status working \
  --task "Auditing five prospects" --next-gate "Defendable five" \
  --skills serrano-prospect-research --rules "Competitor audit" \
  --checklist "Lane 1 slice" \
  --receipt-label "Audit pack" --receipt-url https://example.com/pack \
  --preview-label "Demo preview" --preview-url https://example.com/demo
```

`--dry-run` prints the payload and sends nothing. The token is read from the
environment only, never an argument, and is never printed.

Report when the task, status, receipt, preview, or gate changes, and at
least every 2 hours while working so the wall stays honest. Statuses:
`working`, `waiting`, `blocked`, `idle`. Links must be https or same-site
paths. `GET /api/lane-feed` with the same token reads the feed back; the
dashboard receives it inside `/api/dashboard` (no extra polling).

## Storage and quota

One `lane_ops` row per lane (8 max) in the office Durable Object. Dashboard
load reads those rows; each push is one upsert. Lane writes bump the
dashboard revision, so open tabs refresh on their normal poll.
