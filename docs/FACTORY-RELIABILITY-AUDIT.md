# Factory reliability audit (Jan 1, 2027, preview only)

Base: `~/workspace/virtual-office-runner-sync`, task context master `a5b7ac4`
(receipt in that worktree says base `1669b69`; this copy is not a git repo, so
neither hash was re-verified here). No merge, deploy, send, or secret use.

## Ranked gaps

1. **Records consistency:** Activity (`activity_log`), Messages/Sent
   (`message_send` + synced snapshot communications), bot `history`, and CRM
   dual-write are separate sources; counts can disagree. CRM health exposes
   `countDiff`/invariants/duplicates, but dashboard read path is still legacy
   and a CRM dual-write failure never breaks (or visibly flags) the main write.
   Fix: one canonical activity/event source, reconciliation report, then
   Marco-approved CRM cutover after `countDiff: 0` holds.
2. **Runner schedule egress:** Manual runner + lane-feed verified Jan 1 after
   STATUS_TOKEN rotation, but systemd on this VM cannot egress (proxy cancels
   systemd requests; timer disabled) and this host has no briefs source, so the
   shrink guard correctly held an empty sync (prospects 11 to 0). Records stay
   honestly stale until a host + briefs source exist. Options and costs are in
   the token-setup receipt; agent cron burns ~144 runs/day.
3. **Bot tokens:** `botTokensConfigured` was 0/12 at last receipt. One shared
   STATUS_TOKEN still powers sync, lane feed, research/agent, Signal bearer;
   `REQUIRE_BOT_TOKENS=1` only retires it for `/api/status`. Generate per-bot
   tokens via secure flow, verify count, then require them; scope shared-token
   routes down after.
4. **Backups/restore:** KV last-good snapshot is one checksummed copy, 7-day
   TTL, overwritten on dashboard load; validate is dry-run only and there is
   no restore path or versioned/offsite copy. A bad-but-valid write can replace
   the only backup. Fix: dated versioned backups + tested restore drill
   (Marco-approved) before first paying client data depends on it.
5. **Stripe:** Webhook code is solid (HMAC, 300s window, idempotent event ids,
   unmatched recorded) but unconfigured answers 503 by design until Marco
   creates the endpoint + secret. No reconciliation poll, so a missed webhook
   is silent until someone looks. Manual invoice state can drift from Stripe.
6. **Portal:** Hash-only 256-bit tokens, one-company summary, expiry/revoke,
   generic 404, no-store/no-referrer. Gaps: token travels in URL path (browser
   history/log exposure), no visible rate limit on the public read, API-only
   (no client-facing page verified), no access audit trail.
7. **R2/attachments:** R2 not enabled on the account (403/10042); Signal
   attachments are metadata-only (`blocked-no-storage`/`pending-upload`), no
   binary upload route. KV namespaces for snapshot + attachments are bound.
   Do not promise file sharing until upload/download + virus/size policy ship.
8. **Load/quota:** Single Durable Object + free-tier rows quota already caused
   a Dec 21 outage; mitigations (O(1) revision, leader-tab 5m poll, backoff,
   quota circuit, KV stale snapshot) are in and tested. Remaining: full
   dashboard payload per load, bundle budgets tight (dashboard ~152/153 kB
   gzip), no load test, real-device/GPU pass unverified (SwiftShader only).
9. **Security:** Strong base: CSP, HSTS, frame deny, same-origin JSON writes,
   body caps, step-up cookie, sanitization, placeholder lint. Watch: public
   `/api/health` leaks config/counts/error strings (diagnosability tradeoff),
   public client-error endpoint is unauthenticated (whitelisted, capped),
   shared-token blast radius (gap 3), portal URL tokens (gap 6).
10. **A11y:** Contrast AA, 44/48px targets, focus, reduced-motion, mobile
    foundation tests pass. Unverified: real iPhone Safari, screen reader pass
    on Dashboard/portal, 3D office non-visual equivalent beyond bot list.
11. **Docs drift (trust leak):** README still claims live 3.4.12 while
    package/version say 3.11.0; CURRENT-STATE is Dec 22; AUTOMATION-PHASE2 and
    FINAL-AUDIT-GATE still say 15m daytime runner vs RUNNER.md 10m 24/7.
    Stale docs make every other receipt harder to trust. This audit copy flags
    the superseded cadence; README live version needs a verified deploy record
    before anyone edits it.

## Safe preview fixes in this copy

- This audit + `scripts/test-factory-reliability.mjs` guard (checklist stays
  complete, no secret-shaped strings, superseded-cadence notes present).
- Superseded notes in `docs/AUTOMATION-PHASE2.md` and `docs/FINAL-AUDIT-GATE.md`
  pointing at `docs/RUNNER.md` (10m 24/7) and this audit. Docs only.

## Marco decisions needed

1. **Runner host:** agent cron (~144 runs/day, usage), Marco host + timer, or
   GitHub Actions heartbeat-only. Plus: where the briefs source lives.
2. **Merge/deploy** of runner-sync preview, then two-run <15m verification.
3. **Bot tokens:** approve generation/rotation pass + `REQUIRE_BOT_TOKENS=1`.
4. **R2:** enable in Cloudflare dashboard, or stay KV/metadata-only.
5. **Stripe:** create webhook endpoint + secret via secure flow; approve
   reconciliation check cadence.
6. **CRM cutover:** trust window for `countDiff: 0`, then `CRM_STORAGE_MODE`.
7. **Backups:** approve versioned backup + restore drill scope.
8. **Portal:** approve client-facing page + rate limit + access log before any
   client link is issued.
