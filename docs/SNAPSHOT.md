# Last-good snapshot (3.4.17)

Goal: existing data stays visible when the Durable Objects free-tier quota is
spent. Data itself was never deleted; reads were blocked.

## Options evaluated ($0, no spend)
- Cache API (chosen now): free, no provisioning or binding, deployable today.
  Per-colo and best-effort eviction, 7-day max age here. Visibility net.
- Workers KV: durable and global, free tier fits (1k writes/day, 100k
  reads/day; we write on dashboard load only when changed by revision in a
  future pass). Needs a namespace created in Cloudflare + wrangler binding.
  Recommended durable upgrade when Marco approves the one-time setup.
- R2: durable object storage, free tier exists, but bucket setup and S3-style
  access are heavier than one JSON document needs.

## Behavior
- Every successful GET /api/dashboard saves a copy to the Cache API.
- During quota, GET /api/dashboard serves that copy with
  snapshotMeta { stale, savedAt } and X-VO-Snapshot headers; UI labels it.
- GET /api/dashboard/backup downloads the same copy as JSON (backup export).
- Auth during quota: signed site + dash cookies, same session version.
  Read-only; writes still fail plainly until reset.
- Browser last-good copy moved sessionStorage -> localStorage (7 days), so a
  fresh tab during quota shows labeled stale data, not an empty screen.
