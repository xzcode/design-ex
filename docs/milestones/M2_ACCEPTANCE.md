# M2 acceptance — 0.3.0-alpha.1

Development branch: milestone/m2-paths; base: M1 final e1b2637.

## Implemented

See [M2 contract](M2_PLAN.md). Pen and node editing, primitive-to-path conversion, four destructive boolean operations, one-step history, file round-trip and 13 locale catalogs. No new dependency or schema change.

## Local evidence

- pnpm check: 71 unit tests passed; type check and production build passed.
- Focused M2 browser suite: 4 passed. Full regression: 31/33 passed; all four M2 cases passed. Existing 8192px large-image test returned a transparent pixel instead of the expected fill; existing view-controls test hit a browser target crash. A separate single-worker rerun of both failed cases passed (2/2); the initial failures remain visible.
- Rust native persistence: 5 tests passed; cargo fmt check passed.
- Linux native smoke script extends M1 flow with actual pen, node dragging, undo, boolean result and recovery assertions. Python syntax check passed; runtime remains a separate gate.
- Desktop workflow builds four target architectures; actual M2 build/runtime results must be checked on the exact source revision in GitHub Actions.

## Remaining boundaries

Single anchor selection. Cubic conversion of arcs and ellipses is approximate; segment hit parameter is estimated, then insertion subdivides cubic geometry exactly. Booleans are destructive, operate on closed fill regions (not stroked outlines), and require adjacent siblings. Empty results are rejected without data loss. M1 can read the same schema-2 standard path data. M0 cannot read schema 2. M3 will address rich text, gradients and SVG exchange.

M0/M1 manual platform gates remain: clean-machine installation, signed/notarized packages, Windows and Intel Mac actual editing, Mac editing/clipboard/menu/file-dialog flows, real GPU, direct Cocoa Dock Quit confirmation. Historical evidence is not relabeled as M2 acceptance.
