# Document model, schema version 1

The executable authority is `packages/document-model/src/types.ts` plus its
validator. The format is intentionally strict so unsupported data is rejected
rather than silently lost on save.

## Root

`DesignDocument` has `schemaVersion: 1`, stable `id`, user `name`, `colorSpace:
'srgb'`, ordered `pageIds`, `nodes` keyed by stable node ID and `assets` keyed by
asset ID. There is no serialized viewport, selection, renderer handle or absolute
filesystem path. The active page is editor session state.

## Nodes

Kinds implemented in v1 are page, frame, group, rectangle, ellipse, path, text,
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

No Component/Instance/AdjustmentLayer/Mask placeholder is serialized in v1.
Those capabilities need semantics and a versioned migration before support is
advertised. The generic command/render boundaries provide extension points
without accepting data the app cannot faithfully preserve.

## Resource model

Asset descriptors contain id, original filename, PNG/JPEG MIME, width, height,
byteLength and SHA-256. Original bytes live in a separate `Map<string,Uint8Array>`
and archive entries. Image and experimental raster nodes reference resources;
no base64 image data is embedded into scene JSON. Source bytes are immutable and
retained while undo/redo may reference them. Resource deduplication uses content
identity; rendering caches are derived and disposable.

The v1 color description is sRGB and ordinary 8-bit image content. ICC, CMYK,
wide gamut and 16/32-bit editing are future semantic additions, not active hidden
fields.

## Safety and scale bounds

The validator limits a document to 100,000 nodes, 10,000 pages/assets and depth
128. Decoded source-image area is limited to 67,108,864 pixels with each dimension
at most 32,768. These are defensive input boundaries, not performance guarantees
or a claim that every such document can be edited interactively on all devices.
Imported image bytes are limited to 64 MiB. Archive compatibility budgets are
specified separately in FILE_FORMAT.md.
