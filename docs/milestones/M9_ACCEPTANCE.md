# M9 acceptance — 0.10.0-alpha.1

Date: 2026-11-30. Functional scope: [M9 contract](M9_PLAN.md).

## Executed portable evidence

- 138 unit tests in 22 files passed, including M9 clone stamp tests plus eight
  new tests for photo commands, strict schema migration, immutable source
  snapshots, replacement, retouch, healing, crop, clipboard, sparse spatial
  processing, opacity, masks, layer ordering and actual Skia output.
- TypeScript and offline production Vite build passed.
- Three M9 Chromium/Playwright E2E tests passed: clone tool, live adjustment
  preview and committed ordered pixels, visibility/opacity, independent
  repair and healing tools, embedded source restore and resized replacement,
  undo/redo, EXDESIGN save/reopen and processed SVG pixel verification.
- Targeted M7/M8/M9 regression: all 10 tests passed (1.6 minutes), including
  8192² sparse output and neighboring tile blur. No prior acceptance evidence
  relabelled as a fresh native runtime result.
- Updated native Linux smoke script with independent source, adjustment and
  repair recovery assertions. Python syntax checked; native execution is
  separate from the browser/Skia portable tests.

## Remaining verification gates

Tokyo development host has no Cargo/Rust toolchain. Native cross-platform
build/runtime (including the new native smoke), full portable CI, physical
GPU/manual platform checks, dense multistage filtering performance, clean
installation, signing/notarization and Dock Quit are not claimed as passed.
The approved pinned EX Brand V1.0 commit is retained. No master merge or
public Release. M9 delivers the bounded raster-photo contract, not global
adjustment nodes, nested vector/PSD smart objects or automatic inpainting.
