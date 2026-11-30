# M5 acceptance — 0.6.0-alpha.1

Branch milestone/m5-design-systems. Base M4 e77ae1a45fbb7f90f27a7b177e3a0989c0281491.

## Implemented

[Contract](M5_PLAN.md): main components, linked editable instances, stable source
identity, structure/property synchronization, local overrides and reset/detach,
component variants, color/number variables and shared typography, searchable
design library, inspector bindings, immutable history and schema-5 migration.
No additional runtime dependency.

## Local evidence

- 101 unit tests passed, including 12 new M5 cases: structure and property
  synchronization, override precedence, variant matching, dependency guards,
  layout, responsive constraints, cross-page/duplicate/clipboard behavior,
  shared variables/typography, schema and archive round-trip.
- Five M5 browser scenarios pass. The initial numeric-variable creation failure
  was caused by Vue's number input coercion; corrected the actual UI handler.
  A test also attempted to select a hidden layer while the library tab was open;
  corrected the tab navigation. Both failed cases passed on rerun.
- Type checking, production build, five Rust persistence tests, formatting and
  native Python harness syntax checks passed. Full portable regression, CSP/offline
  test and desktop/native execution are separately tracked on the PR.
- Native Linux scenario covers creation, instance override, master update,
  override reset, bound color variable propagation and recovery assertions.
  This scenario is not accepted as a native pass until the workflow completes.

## Carryover

M4 exact source e77ae1a45fbb7f90f27a7b177e3a0989c0281491 passed cloud CI
46385509201 / 46385476194 and all four desktop jobs 46385476092, including
Linux WebKit native M4 smoke and ARM64 Mac launch. The previous local 8192px
transparent-background raster regression remains an open reliability gate unless
separate evidence demonstrates resolution.

## Limits

Local document library only. Nested components/instances inside main components
are rejected; single named variant set per main component; override groups, not
arbitrary property paths. No variable aliases/modes or team library publishing.
Clipboard and SVG exchange flatten live links/bindings to resolved artwork.
See plan for responsive layout/variant matching semantics. Earlier manual
platform gates remain (hardware GPU, Dock Quit confirmation, native dialogs,
Windows/Intel Mac interactive acceptance, clean-machine installation and signing).
No master merge or public Release.
