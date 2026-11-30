# M8 acceptance — 0.9.0-alpha.1

Scope: [M8 plan](M8_PLAN.md). Base M7 98c1e6d. Date: 2026-11-30.

## Executed evidence

- Frozen pnpm workspace install succeeded on Node 24.22.3 / pnpm 11.25.0.
  Renderer now links the existing file-format workspace package; no new
  external runtime dependency.
- 128 unit tests across 20 files passed, including 12 new M8 tests.
  Coverage: tonal/color operations, levels/gamma and curve validation,
  grayscale/inversion, mask density/inversion, cross-tile Gaussian and
  sharpening, sparse 8K candidate keys, cache identity, immutable effect
  history, mask paint undo, selection mask, archive and clipboard, crop,
  expanded blend validation, actual CanvasKit output and difference blend.
  Initial level midpoint quantization exposed a one-byte error; changed
  the tone LUT to interpolated Float64 entries and verified the analytical
  midpoint. TypeScript and production Vite build passed.
- Targeted Playwright run: 7 passed (59.3s), comprising 4 M7 and 3 M8 tests.
  Real pointer interactions and canvas pixel readback verified unapplied
  invert preview, original comparison, apply/cancel, curve editing, levels,
  exposure, blur/sharpen, undo/redo, schema-8 save/reopen, processed SVG
  embedded pixels, selection mask, hide/reveal painting and mask density.
  Original tile references stayed unchanged. 8192² sparse filtered layer
  produced matching neighboring pixels across a tile boundary, exact
  transparent background and bounded 24/48 MiB caches.
- Prior M7 full portable CI push/PR (46400303771 / 46400332635) and all
  four desktop build jobs (46400303781) completed successfully, including
  native Linux cross-tile brush recovery/undo/redo.

## Remaining gates

Native smoke adds actual mask paint, persisted adjustments, source tile
preservation and undo/redo; Python syntax check passes, but M8 native
execution and full portable CI are separate gates. Browser preview uses
software CPU tile evaluation with Skia composition. Dense high-radius
filter performance, physical GPU/manual native checks, clean installation,
signing/notarization, Dock Quit, and approved artwork remain open.
No master merge or public Release. See M8 plan for exact scope: editable
pixel conversion required, master piecewise-linear curve, RGB offsets,
fixed-order per-layer effects, not independent adjustment layers or RAW
development. Those broader non-destructive workflows belong to M9 and later.
