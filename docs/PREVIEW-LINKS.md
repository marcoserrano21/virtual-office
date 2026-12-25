# Preview links standard (Dec 24, 2026)

Marco reviews the actual working build before any merge or production
deploy. Screenshots and recordings supplement the link, never replace it.

## How it works

- One Cloudflare Pages project: `virtual-office-preview` ($0 free tier).
- Every `preview/**` branch push runs `.github/workflows/preview.yml`:
  typecheck, unit tests, build, assemble sample bundle, deploy.
- Branch alias link shape:
  `https://<branch-with-dashes>.virtual-office-preview.pages.dev/`
  Example: branch `preview/office-life-3-5-1` becomes
  `https://preview-office-life-3-5-1.virtual-office-preview.pages.dev/`
- Production `serranosignal.com` and the `virtual-office` Worker are never
  touched by the preview workflow. Merge and production deploy remain
  separate Marco approvals.

## What is in a preview

- `scripts/build-preview.mjs` assembles `dist-preview/` from the demo build
  only: playable sample office at `/demo/`, fictional sample ops tour for
  the Dashboard and Invoicing portal doors, public fonts and brand assets.
- Sample data only, labeled on screen. No real prospects, messages,
  invoices, bot ids, tokens, or private API calls. The script fails the
  build if a real UUID, the production domain, a private API path, or a
  private dashboard/invoicing bundle appears in the output.
- `noindex` headers on every response. The link is shareable by URL only;
  treat it as unlisted, not secret, which is why sample data is mandatory.

## Local/manual deploy (same bundle)

```bash
npm run preview:bundle
python3 ~/workspace/custom-connectors/custom.cloudflare-deploy/bin/cf_pages.py \
  deploy-dir virtual-office-preview preview-office-life-3-5-1 \
  ~/workspace/virtual-office-office-life-3-5-1/dist-preview
```

## Rules

- Preview first, always: link plus mobile and desktop screenshots plus
  recording in the delivery message, with a short tap-by-tap test script.
- Iggy click-tests the preview link itself (rendered, console clean)
  before Marco sees it. A green build alone is not verification.
- One deploy per approved batch. Preview deploys are static Pages uploads;
  they do not touch the Durable Object or its quota.
- If the GitHub secret token lacks Pages edit permission, the workflow
  deploy step fails loudly; add Cloudflare Pages edit to that token.
  Until then the manual deploy route above produces the same link.
