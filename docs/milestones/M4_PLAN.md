# M4 — Responsive UI design and automatic layout

Version 0.5.0-alpha.1. Base M3 839dd68.

## Contract

- Frame tool: custom size, eight logical-pixel presets (two phone sizes, tablet,
  desktop, laptop, HD, square, A4), Ctrl/Meta nested frame drawing.
- Frame auto layout: horizontal/vertical flow, four independent padding values,
  gap, cross-axis start/center/end/stretch, main-axis start/center/end/space-between.
- Objects: fixed, hug (auto-layout frames), fill (axis-aligned flow children);
  independent width/height, optional min/max, absolute positioning.
- Wrap selected adjacent siblings into a transparent hug-sized frame via inspector,
  Edit/context menu or Shift+A. Preserve scene order. Managed single-child canvas
  drag and inspector reorder; layer tree drag/drop also reflows.
- Free or absolute frame children can anchor independently on either axis to
  start, center, end, stretch both edges, or proportional scale when the frame
  changes dimensions. Resize a nested frame to propagate constraints.
- Pure TypeScript command-layer measure/arrange solver; all resulting geometry
  belongs to the same immutable transaction, including undo, redo and cancellation.
- Strict schema 4 validation and migration from schema 1/2/3; EXDESIGN ZIP v1
  retained. Reopening preserves resolved geometry and layout metadata. SVG exports
  resolved artwork, not interactive layout rules. Renderer unchanged.
- Localized UI in all 13 catalogs and historical platform validation gates retained.

## Semantics

Flow includes visible non-absolute children in back-to-front scene order; hidden
and absolute items do not contribute to measurement. Locked children may be
repositioned by the unlocked parent's layout, but direct edits remain locked.
Main-axis fill shares remaining space with min/max caps, with overflow rather
than negative dimensions when the minima cannot fit. Cross-axis stretch takes
precedence over fixed cross size (except hug); rotated/sheared/grouped children
are measured using parent-space AABBs and remain fixed. Stroke widths do not
contribute. Fill under a hug-sized parent on the same axis retains its current
resolved size, breaking cyclic dependencies. Manual W/H edits change that axis
to fixed. Free/absolute constraints use the previous parent size and current
child bounds, skip explicitly modified geometry, and apply nested top-down.
If a group or rotated object needs responsive stretch, affine scaling is used.
No wrap-lines, grid layout, text intrinsic hug, live responsive breakpoints or
CSS source generation in this version.
