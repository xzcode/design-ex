# M7 — Sparse pixel editing

Version 0.8.0-alpha.1; base M6 052870a. Keep one authoritative document,
scene transforms, and existing Skia renderer. No new runtime dependency.

| Workstream | Deliverable |
|---|---|
| M7.1 | Schema 7, sparse 256px RGBA tiles, canonical bounded lossless PNG codec |
| M7.2 | Pixel layers, streaming image conversion, direct region-by-region vector rasterization |
| M7.3 | Brush, pencil, eraser; interpolated pointer dabs and transient preview |
| M7.4 | Size, color, hardness, opacity; intrinsic-pixel coordinates |
| M7.5 | Rectangle, ellipse, lasso selection; view-only masks |
| M7.6 | Move, clear, copy to layer, crop, system clipboard region copy/cut/paste |
| M7.7 | Atomic history, exact immutable PNG tiles, copy-on-write duplicates and recovery |
| M7.8 | Sparse large surfaces, tile culling, bounded memory, 4K/8K regression |

## Ownership

Tile keys map to immutable content-addressed PNG resources in the existing
asset store. Transparent tiles are absent. Missing tiles require no decoded
allocation. Scene width/height are logical dimensions and independent of
intrinsic pixels. Brush coordinates invert the complete scene transform.
Renderer culls tile bounds, uses nearest sampling to avoid seams, and renders
changed raw RGBA tiles during pointer interaction. An editor command encodes
only touched tiles at pointer-up; stale revision/page checks reject edits.
Cancel/Escape discards the transient draft. Asset pruning and history retain
bytes referenced by current nodes and undo/redo. Duplicate layers share
unchanged tiles; new edits do not mutate other layers. Component asset overrides
include the tile grid. Conversion/crop that changes geometry or node type is
limited to independent supported layers rather than breaking component/layout
contracts. Vector rasterization keeps the prior page-root/adjacent/normal
blend scope; region RGBA rendering avoids a large flattened intermediate.

## Selection and limits

Pixel selection is view state owned by one active layer. Brushes are clipped
to it. Rectangles, ellipses and closed lasso use pixel-center inclusion (binary
mask). The move operation reads from the original image, clears the source,
and composites into its destination; outside pixels are clipped. Crop uses
the selection's bounding rectangle, preserves the selected pixels and updates
the layer transform. Copy to layer keeps the original canvas and placement.
Ctrl/Cmd+C copies the selected region as a self-contained EXDESIGN fragment;
paste creates a layer, and cut clears source only after successful OS clipboard
write and stable revision. No global bitmap clipboard format is claimed.

A layer is bounded by the existing 64 megapixel image budget (8192² or
equivalent), up to 32,768 per axis. Brush working drafts are capped at 128 MiB
of touched decoded tiles, and large dense selection operations may encounter
that cap. Image conversion and vector rasterization stream tile regions.
Current encoded resource budget reserves 32 MiB under the 256 MiB archive cap;
retained compressed assets plus undo resources cannot exceed 512 MiB.
The usual 64 MiB history budget includes tile byte costs; retain the newest
large pixel edit where necessary rather than silently making it non-undoable.
Preview is CPU/GPU Skia using the same scene renderer; PNG export is software.
Brush size is 1–512 pixels, opacity/hardness 0–100%. Opacity accumulates
per dab, not per entire stroke. No pressure/tilt, feathered masks, magic wand,
filters, color-managed photo development or smart-object behavior yet.

Keep platform tests separate from portable evidence. No merge or release is
implied by the milestone.
