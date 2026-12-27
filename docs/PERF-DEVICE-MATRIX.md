# Performance device matrix and budgets (Phase 3)
Devices: Marco iPhone Safari, low Android Chrome, low laptop Chrome, slow 4G throttle.
Budgets: Dashboard interactive <2s mid phone; Office first meaningful frame <3s; console errors 0; no horizontal overflow 320/390/768/1280; 10-min battery session office ambient capped fps; bundle guard in CI.
Run: npm run perf, npm run test:contrast, npm run test:unit, preview QA script.
Honest ceiling: headless SwiftShader is not a real GPU; real-device pass is Marco/Iggy live check before merge.

## CRM device matrix (Phase 7)
iPhone Safari 390: CRM interactive <2s, modal fits, no inner scrollbar.
Low Android 360: 1 column, 44px targets, no overflow. Short phone
360x640: modal sections paginate 1-up, timeline 6/page. Tablet 768:
stage bar + search one row. Desktop 1280: Next 3 days horizontal,
card gaps >=12px, console 0. Slow 4G: cache-first sample, freshness
never faked. Dark + light AA on every row.
