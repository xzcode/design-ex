# M7 acceptance — 0.8.0-alpha.1

Scope: [M7 plan](M7_PLAN.md). Base M6 052870a. Date: 2026-11-30.

## Executed local evidence

- 116 unit tests across 18 files passed, including eight new M7 cases;
  TypeScript and Vite production build passed. The new cases cover exact
  tile PNG bytes/CRC, cross-tile strokes, sparse 8192² far-edge painting,
  erase/reclaim, ellipse and lasso masks, move overlap, crop transform,
  clipboard round trip, duplicate isolation, stale edit and schema validation,
  image conversion, and atomic vector rasterization/undo.
- First targeted Playwright run: 11 passed (2.4 min), comprising the eight
  existing editor scenarios and three M7 browser scenarios. Tested actual
  pointer strokes, eraser, Escape, undo, save/reopen, selections and crop.
- Second targeted Playwright run: six passed (42.1 s), comprising the four M7
  scenarios plus the existing 4096 and 8192 px raster/vector regression tests.
  The new conversion/OS clipboard scenario verified original undo and
  copy/paste of selected pixels. The 8192² sparse layer exact transparent and
  opaque pixel checks and thumbnail passed. Existing 4096/8192 legacy raster
  background and vector pixel comparisons passed for both requested renderer
  backends. Prior local 8192 background failure did not recur in this run.
  Browser GPU is SwiftShader/software, not physical GPU validation.
- Native smoke extended with real pointer cross-tile painting and ZIP recovery
  resource/hash validation, undo/redo. Python syntax validation only until
  native runner completes.

## Prior and remaining gates

M6 push/PR portable CI runs 46395934382 and 46395972868 succeeded.
M6 Desktop build 46395934383 compiled the installers; Windows and both macOS
jobs succeeded. Linux job failed during the M3 gradient select's WebDriver
option click (element not interactable), after earlier native checks. M7 scrolls
the containing select rather than the option; M7 native outcome must confirm
whether that fix resolves it.

Full M7 CI, offline production and native builds remain separate acceptance.
The 8192 regression is passing locally now; physical GPU, dense maximum-sized
editing, native OS dialogs, Windows/Intel Mac interaction, Dock Quit, clean
installation, signing/notarization and approved artwork remain release gates.
No master merge or public Release. Large dense selection operations still have
the documented working-tile budget. M8 will cover filters and masks.
