# M5 — Document-local components and design systems

Version 0.6.0-alpha.1; base M4 e77ae1a.

## Contract

- Main components are existing editable frames or transparent frames around
  adjacent sibling selections. Use ordinary node IDs for the source tree.
- Insert linked materialized frame instances from the inspector or searchable
  design library. The original rendering, picking, layout and export engines
  operate on the actual editable scene nodes, not a screenshot.
- Each instance node records its source-node ID and property override groups.
  Source edits, additions, removals and reorders synchronize across all pages in
  one immutable transaction. Stable source IDs preserve instance node IDs.
  Root placement, visibility and lock remain independent. Reset individual
  override groups or all overrides in an instance; detach to ordinary layers.
- Group main components by variant-set name plus unique variant name. Switch
  instances within a set. Preserve the instance root ID and override groups;
  descendants match by unique same-name/type sibling paths and retain compatible
  overrides. Unmatched/ambiguous descendants use the destination variant.
- Document-local library: named color variables, numeric variables, and shared
  typography captured from text layers. Bind color to fill/stroke, number to
  opacity/stroke width/radius and typography to text. Bound values materialize
  in nodes; edits propagate automatically. Direct edits unlink the affected
  binding. Rich character runs continue to override base text typography.
- Guard against dangling sources, duplicate variants, invalid bindings and
  nested/cyclic component structures. Linked instance trees cannot be structurally
  edited until detached. Removing a used source or library entry is rejected.
- Schema 5 stores component metadata, links, overrides and optional design library.
  Versions 1–4 migrate strictly; ZIP v1 retained. All edits, including catalog-only
  changes and instance propagation, are undoable. Catalogs are document-local;
  clipboard and SVG export carry resolved appearance (not remote dependencies).
  Duplicate instance in the same document preserves linkage; copying to clipboard
  makes a self-contained detached fragment. Duplicate main component is ordinary
  artwork until explicitly made into another component.
- All 13 locale catalogs include M5 controls. Retain the four themes, local-first
  workflow, English-default/Chinese README and existing platform gates.

## Boundaries

No published or cross-file team libraries, nested instances inside masters,
multi-axis variant/property sets, variable aliases/modes, or universal shared
stroke/gradient/effect styles in M5. Override groups are intentionally coarser
than individual fields (e.g. size, fill, text content and typography). Layout
reflows after source synchronization; unconstrained-by-overrides axis-aligned
free children project responsive constraints to an independently resized
instance. More complex rotated/grouped or conflicting geometry overrides do not
promise Figma-equivalent layout semantics. SVG has no live source links.
