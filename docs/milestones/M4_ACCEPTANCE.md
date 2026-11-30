# M4 acceptance — 0.5.0-alpha.1

Branch milestone/m4-layout. Base M3 839dd68.

## Implemented

[Contract](M4_PLAN.md): editable frame presets, horizontal/vertical layout,
padding/gap/align/distribute, fixed/hug/fill sizing and min/max, nested frames,
absolute positioning, responsive constraints, wrap selection and canvas/inspector
flow reordering. Geometry and metadata are transactional in schema 4. No new
runtime dependency.

## Local evidence

- 89 unit tests passed (11 new M4 cases), including allocation, nested hug/fill,
  constraints, hidden/absolute objects, transformed children, overflow, immutable
  history, copy/reparent and archive round-trip.
- M4 browser suite: 4/5 passed initially. The insert marker was a vertical SVG
  line whose zero-width DOM bounding box caused a visibility assertion failure.
  Changed the actual overlay to a filled narrow polygon; the entire failed
  canvas reorder/undo/cancel/absolute-position case then passed on rerun.
- Type checking, production build, five Rust native persistence tests, Rust
  formatting and native Python harness syntax checks passed.
- Full browser and production offline checks run separately; see exact
  revision CI and final status on the PR.
- Linux native M4 scenario adds real frame/shape drawing, layout controls,
  fill sizing, reorder/undo and persisted recovery assertions. Execution
  and platform installer evidence remain separate from local compilation.

## Carryover

M3 source 839dd683082b66b8d69e978c2d46f7105d4c45ee passed both cloud CI runs
(46381304420, 46381263236) and all four desktop jobs (46381263470), including
Linux WebKit M2/M3 smoke and macOS ARM64 launch. Prior intermittent 8192 px
local regression remains a known reliability gate; cloud success alone does
not prove resolution.

## Limits

Single-line horizontal/vertical flow, not wrapping or grid; hug supported for
automatic-layout frames, not intrinsic text measurement. Fill/stretch applies
to axis-aligned non-group children. Fill in a hug parent uses current size.
Layout configuration is preserved in EXDESIGN/clipboard, not SVG. New
schema-4 saves require M4 or newer. M0–M3 files migrate without changing their
stored geometry. Existing manual platform gates (hardware GPU, Mac Dock Quit
confirmation, Windows/Intel Mac interaction, native dialogs, signed installers,
clean installations) remain open. No master merge or public release.
