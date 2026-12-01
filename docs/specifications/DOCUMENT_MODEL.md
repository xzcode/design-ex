# Document model, schema version 2

The executable authority is `packages/document-model/src/types.ts` plus its
validator. The format is intentionally strict so unsupported data is rejected
rather than silently lost on save.

## Root

`DesignDocument` has `schemaVersion: 2`, stable `id`, user `name`, `colorSpace:
'srgb'`, ordered `pageIds`, `nodes` keyed by stable node ID and `assets` keyed by
asset ID. There is no serialized viewport, selection, renderer handle or absolute
filesystem path. The active page is editor session state.

## Nodes

Kinds implemented in schema 2 are page, frame, group, rectangle, ellipse, path, text,
image and raster. Each node contains identity/type/name, parentId/ordered children,
local affine transform, local width/height, visible/locked, opacity, blendMode,
fill/stroke/strokeWidth and optional type-specific fields. Frame clipping,
rectangle corner radius, text/fontSize/fontFamily, normalized SVG pathData and
assetId have explicit semantics. Normal, multiply and screen are the M0 blend
modes. Colors use the supported sRGB representation.

Only page/frame/group are containers. Pages are roots; each other node has
exactly one valid parent. Children are ordered back-to-front. Parent pointers and
child lists must agree; duplicates, cycles, detached nodes, unsupported fields,
invalid references, non-finite geometry and singular transforms are invalid.
Visibility and locking are inherited. Group/ungroup preserves world placement.

No Component/Instance/AdjustmentLayer/Mask placeholder is serialized in schema 2.
Those capabilities need semantics and a versioned migration before support is
advertised. The generic command/render boundaries provide extension points
without accepting data the app cannot faithfully preserve.

## Coordinates, paths and guides

Transforms are six-element affine matrices `[a, b, c, d, tx, ty]`. A node's
transform maps local coordinates into its parent; `worldMatrix` composes the
entire parent chain, including the page. Selection transforms use document/world
coordinates and are converted back through each root's parent matrix. Geometric
bounds are world axis-aligned bounds; group bounds derive from their descendants.
Bounds used for alignment do not include stroke expansion or clipping effects.

Paths use normalized local coordinates, conventionally 0–100, scaled by node
width and height. The M1 line, arrow, polygon and star tools create ordinary path
nodes; they add no new serialized node kinds or hidden primitive metadata. A
degenerate line axis has a one-pixel extent with its path centered on that axis.
Path stroke picking measures distance after scaling into node-local pixels, so a
long thin line does not acquire a large false hit area. These generated paths do
not imply general SVG import/export or editable Bézier anchors.

Only pages may carry an optional `guides` array. New pages and migrated M0 pages
have `guides: []`. Each entry has exactly this shape:

```ts
interface Guide {
  id: string;
  axis: 'x' | 'y';
  position: number;
}
```

An `x` guide is a vertical line at world x=`position`; a `y` guide is a horizontal
line at world y=`position`. Guides are independent of the page's transform and
are not scene children, selection targets, or rendered/exported document content.
Guide IDs use the same safe ID syntax as node IDs and are unique across all page
guide arrays. Position must be finite and between −1,000,000,000 and
1,000,000,000. The document has a combined limit of 10,000 guides. Unknown guide
fields, duplicate guide IDs and guides on non-page nodes are rejected. Editor
snapshots freeze the arrays and their items; all changes use commands.

## Resource model

Asset descriptors contain id, original filename, PNG/JPEG MIME, width, height,
byteLength and SHA-256. Original bytes live in a separate `Map<string,Uint8Array>`
and archive entries. Image and experimental raster nodes reference resources;
no base64 image data is embedded into scene JSON. Source bytes are immutable and
retained while undo/redo may reference them. Resource deduplication uses content
identity; rendering caches are derived and disposable.

The schema 2 color description is sRGB and ordinary 8-bit image content. ICC, CMYK,
wide gamut and 16/32-bit editing are future semantic additions, not active hidden
fields.

## Safety and scale bounds

The validator limits a document to 100,000 nodes, 10,000 pages/assets and depth
128. Decoded source-image area is limited to 67,108,864 pixels with each dimension
at most 32,768. These are defensive input boundaries, not performance guarantees
or a claim that every such document can be edited interactively on all devices.
Imported image bytes are limited to 64 MiB. Archive compatibility budgets are
specified separately in FILE_FORMAT.md.

## Schema compatibility

`validateDocument` accepts schema 2 only. `validateLegacyDocument` accepts the
genuine M0 schema 1 only, including rejection of the later `guides` field.
`migrateDocument` first validates the supplied schema, clones it, changes schema
1 to schema 2 and adds empty page guide arrays, then validates the result. Node
IDs, transforms, paths, text and asset descriptors are retained. Neither helper
mutates its caller's object, discards unsupported fields, or accepts a future
schema. M0 readers reject schema 2 rather than silently losing guides.

The ZIP container remains version 1. Its decoder verifies the original
`document.json` checksum before parsing/migrating the scene. The compatibility
fixture `tests/fixtures/m0-native-recovery.exdesign` is an unchanged real M0
native recovery archive; its adjacent provenance file records the original
runtime commit, artifact and SHA-256. Migration tests also verify exact original
PNG bytes and a schema 2 save/reopen round trip.

## Schema 10 extension

The schema-2 sections above describe the historical baseline. Current schema
and migration rules are specified in FILE_FORMAT.md and milestone plans.
Schema 9 adds photo metadata to an editable raster with independent ordered
adjustment and retouch layers and an optional embedded source pixel grid.
The editor owns all mutations; each grid shares the immutable content-addressed
asset contract. The renderer derives processed pixels without mutating
the document or storing previews. See milestones/M9_PLAN.md for semantics.

Schema 10 additionally stores document color settings/source provenance and
group/frame isolation. Canonical colors remain sRGB; import conversion happens
before pixel tiles enter the document. Color-source preference edits are
ordinary undoable metadata commands and never recolor existing pixels. Original
ICC bytes are inert bounded provenance. Explicit isolation is a compositing
boundary, included in component blend overrides and protected during ungroup.
See FILE_FORMAT.md and INTERCHANGE.md for the exact serialization and conversion
contracts.

## Current schema 11 extension

Optional `game` contains sprites bound to scene node IDs, animations bound
to sprite IDs, and export settings. Editor history owns this metadata.
Source deletion prunes dependent sprites/frames, while undo restores them.
Document clipboard fragments detach game metadata. See [game asset contract](GAME_ASSETS.md).
