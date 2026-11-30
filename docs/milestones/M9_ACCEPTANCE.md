# M9 acceptance — partial implementation (M9.1)

Date: 2026-11-30. M8 base aa1ad85.

- All 130 unit tests (21 files) passed. Added cross-tile overlapping clone
  samples, immutable source, exact undo/redo and archive roundtrip; added
  source alpha, selection, sparse and out-of-bounds behavior, and invalid
  offset checks. The initial opacity assertion confused repeated brush dabs
  with a single sample; isolated the single-dab analytic check.
- TypeScript and offline production Vite build passed.
- One targeted Chromium/Playwright E2E test passed (16.3 seconds):
  actual UI source picking, visible marker, pixel readback of a painted
  stroke, unchanged document during source picking, exact undo/redo,
  and no-op sampling from transparency.
- Native execution, hardware performance, full portable CI and prior M8
  release gates remain separate. M9 independent adjustment layers,
  embedded editable sources, and automatic healing are not implemented.
- App remains 0.9.0-alpha.1 / schema 8. No master merge or public release.
