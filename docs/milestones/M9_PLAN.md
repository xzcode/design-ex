# M9 — nondestructive photo editing

Base: M8; M9.1 clone stamp. Version 0.10.0-alpha.1, schema 9.

## Implemented functional contract

| Workstream | Contract |
|---|---|
| M9.1 Clone stamp | Source point, S shortcut, Alt/Option or explicit resample, cross-tile immutable sampling, live preview, one undo per stroke |
| M9.2 Adjustment layers | Independently named, visible/hidden, opacity, ordered bottom-to-top; each layer owns full M8 effects and editable draft |
| M9.3 Embedded raster source | Embed an immutable source pixel snapshot, edit working pixels, restore/release or replace source from PNG/JPEG |
| M9.4 Repair | Separate editable sparse repair layers, clone/brush/eraser and J sampled healing brush; immutable merged raw source/visible repairs |
| M9.5 Stack processing | Source plus visible repairs; base M8 adjustments; ordered adjustment layers; final mask; scene opacity/blend. PNG/SVG and live preview share processor |
| M9.6 Integration | Strict schema 1–8 migration, references, bounded sparse tiles, clipboard, crop, duplication, undo and recovery; portable and native gates tracked separately |

## Semantics and boundaries

A photo stack is attached to a single editable raster object, not a new
document-wide backdrop filter node. Entries are independent local sublayers
with stable IDs, editable names, visibility and opacity. Repair layers are
composited first in their own order, then base effects and independent
adjustments in their own order. Each adjustment can use all M8 controls:
tonal/color/levels/curve, grayscale, invert, Gaussian blur and sharpen.
Partial opacity interpolates premultiplied output and input. Mask coverage is
applied once, last. Existing scene transforms and 16 blend modes apply to the
composited object. Each edit is one undoable command; previews do not serialize.

Embedded sources retain canonical source pixel tiles, not arbitrary encoded
original documents. Source replacement resamples PNG/JPEG into the existing
intrinsic pixel grid (including aspect-ratio stretch when dimensions differ);
it preserves transforms, masks, adjustments and repairs. Restore returns to
the last embedded snapshot. Release drops only the saved snapshot. Replacing
the source makes the replacement the new snapshot; undo restores the old one.
Users edit the source in the normal paint workspace. Nested vector/PSD smart
objects and original encoded-file preservation are outside this raster contract.

Clone/heal on a repair layer samples the immutable pre-stroke raw composite
(source plus visible repairs, before effects or masks). Direct paint samples
the source itself. Each new stroke starts from the chosen source coordinate;
the offset is fixed within the stroke. Missing/transparent samples do not
erase. Healing is an explicit sample brush, using eight bounded neighborhood
taps to adapt local tone while transferring detail. It is not an automatic
content-aware/AI fill, and it does not sample other scene objects.

The photo sublayer budget is 24 combined entries; at most four independent
spatial adjustment stages with total halo <=148 pixels. Existing base effects
are additional. Intermediate tile cache is bounded at 48 MiB per pipeline,
decoded tiles 24 MiB, final processed images 48 MiB; brush draft retains the
existing 128 MiB changed-tile budget. Each grid is limited to the existing
64 megapixel/asset/archive budgets. Sparse candidates expand by filter halo;
no full-frame processing buffer is allocated. Dense high-radius workload
performance requires separate measurement.

Scene copy/paste and duplicate preserve all editable layers and original
snapshot. Pixel selection copy is raw source artwork, not the whole stack.
Photo crops are rectangular, with source/repair/snapshot/mask grids cropped
together. SVG flattens processed pixels; EXDESIGN preserves all sublayers.
No network dependency or account is required. Schema 9 rejects malformed
metadata and mismatched grid dimensions; earlier applications reject schema 9.

See M9_ACCEPTANCE.md for executed evidence and remaining runtime/release gates.
