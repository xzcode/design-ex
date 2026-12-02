# M11 acceptance — 0.12.0-alpha.1

Scope: [M11 plan](M11_PLAN.md), [game asset contract](../specifications/GAME_ASSETS.md).
Date: 2026-12-01.

## Local evidence

- 181 unit tests across 30 files passed, including six M11 tests.
- TypeScript check and production build passed.
- Three production browser smoke tests passed, including offline startup,
  PDF import, and game preset/ZIP export under the native CSP.
- Three focused M11 browser scenarios passed: grid slicing, nine-slice and
  animation, real PNG colors/transparency at 1×/2×/3×, archive reopen and
  undo; editable UI preset and atomic invalid-grid rejection; 3× rendering
  across a 256-pixel source tile boundary.
- Independent Phaser 3.90.0 runtime loaded the exported atlas and animation
  JSON, checked frame dimensions/order and observed a real animation frame
  transition. Run scripts/check-phaser.mjs with a locally available Phaser
  3.90.0 distribution and test-results/m11-phaser-bundle.zip.
- All five engine-specific descriptors are tested at output level. Actual
  Godot, Unity, Cocos Creator and Unreal application import/playback remain
  unverified.

## Remaining gates

Native Rust toolchain was not available on the local verification server;
the M11 native ZIP chooser, four-platform builds and native runtime
validation are separate GitHub Actions gates. No master merge or public
release. M10 native evidence applies only to its recorded source commits.

## Cloud verification

On implementation commit `7f57abe`, the [portable CI](https://github.com/xzcode/ex-design/actions/runs/46561172482) passed, native Rust tests passed, and [all four desktop jobs](https://github.com/xzcode/ex-design/actions/runs/46561172491) passed (including Linux native workbench and macOS ARM64 launch). The persistence job failed only rustfmt on the new ZIP chooser line. This follow-up applies the exact rustfmt diff; rerun CI is required. Actual native OS ZIP chooser use and the four non-Phaser engine runtime imports remain unverified.

The formatting follow-up `d9c5421` subsequently passed [all CI jobs](https://github.com/xzcode/ex-design/actions/runs/46585169410) and [all four desktop jobs](https://github.com/xzcode/ex-design/actions/runs/46585169438).
