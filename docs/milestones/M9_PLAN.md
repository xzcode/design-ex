# M9 — nondestructive photo editing

Base: M8 (aa1ad85), schema 8. Branch: milestone/m9-photo-editing.

## M9.1 — Repair tools: clone stamp (implemented)

- Add a working clone stamp to the pixel toolbar with keyboard S, a source
  marker, explicit Set source and Alt/Option-click resampling.
- Copy from the same layer's raw, immutable pre-gesture pixels. The first
  click sets the source without editing; each new stroke starts at the
  chosen source, with an integer offset throughout that stroke.
- Honor size, hardness, opacity (accumulating dabs), alpha, selection and
  raster bounds. Transparent or absent source is a no-op. No mask painting.
- Use the existing sparse copy-on-write draft, 128 MiB changed-tile limit,
  eight source tiles per segment, live preview and one undo transaction.
  No changes to schema, source asset format or save semantics.
- The stamp changes the selected raster layer; it is undoable, not itself
  an independent nondestructive retouch layer. Cross-layer merged sampling,
  aligned sampling across strokes and automatic texture healing are deferred.

## Remaining M9 work

1. Independent adjustment layers: define stacking/isolation/clipping and
   deterministic effect composition, introduce validated metadata and
   migration, and integrate render, export, persistence and history.
2. Embedded editable source objects: preserve source content, allow editing
   and replacement without losing transforms or adjustments, bound recursion
   and asset usage, and define detached clipboard behavior.
3. Extended repair: separate retouch layers and source-layer sampling,
   brush preview and healing with documented, testable algorithms.
4. Verify archive roundtrip, output pixels, undo/redo, large sparse documents
   and native build/runtime on supported systems. Do not claim universal
   Photoshop compatibility; PSD interchange is M10.

Keep the M8 alpha version and schema until a complete M9 contract passes.
