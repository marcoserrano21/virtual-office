# Performance device matrix and budgets (Phase 3)
Devices: Marco iPhone Safari, low Android Chrome, low laptop Chrome, slow 4G throttle.
Budgets: Dashboard interactive <2s mid phone; Office first meaningful frame <3s; console errors 0; no horizontal overflow 320/390/768/1280; 10-min battery session office ambient capped fps; bundle guard in CI.
Run: npm run perf, npm run test:contrast, npm run test:unit, preview QA script.
Honest ceiling: headless SwiftShader is not a real GPU; real-device pass is Marco/Iggy live check before merge.
