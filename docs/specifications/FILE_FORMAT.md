# EXDESIGN file format, version 1

Extension: `.exdesign`. Container: ZIP. Semantic codec:
`packages/file-format/src/index.ts`. Files are self-contained and require no
remote URL to open.

## Entries

```
manifest.json
document.json
assets/images/<assetId>.png
assets/images/<assetId>.jpg
```

Only assets actually enumerated by the manifest are accepted. V1 does not yet
include thumbnail, metadata extension directories or arbitrary attachments.
Unrecognized entries/fields or a newer version fail explicitly. Do not discard
unknown data and resave a misleading partial document.

The manifest has this shape:

```json
{
  "format": "design-ex",
  "version": 1,
  "document": "document.json",
  "documentSha256": "<64 lowercase hexadecimal characters>",
  "assets": [{"id": "<asset ID>", "path": "assets/images/<asset ID>.png"}]
}
```

M1 writes schema 2 scene data in `document.json` and accepts genuine schema 1
through the migration described below. The ZIP manifest remains version 1; its
version and the document schema version are separate compatibility boundaries.
The manifest digest verifies the exact original document bytes; each asset
descriptor's SHA-256 verifies its original bytes. Image
headers/dimensions must match descriptors. These hashes detect corruption and
identity changes; they are not a signature proving trusted authorship.

## Load pipeline

1. Bound the archive and parse ZIP metadata before inflation.
2. Reject unsafe paths, repeated filenames, overlapping entries, unsupported
   compression, encrypted or multi-disk archives and incompatible versions.
3. Enforce entry and aggregate budgets before decoding, then inflate in bounded
   4 KiB compressed chunks while checking actual output against declared sizes.
4. Decode and validate the manifest, then verify the digest of the original
   `document.json` bytes before parsing or changing the document.
5. Parse document JSON. Strictly validate schema 1 before migrating it to schema
   2, or strictly validate schema 2 directly; reject all other schemas. Validate
   the complete graph, guide data and asset descriptors.
6. Verify every manifest asset's original bytes, digest and image metadata;
   reject missing assets and unlisted archive entries.
7. Replace the live editor only after every validation succeeds.

Limits: archive 256 MiB; total uncompressed contents 512 MiB; any entry 128 MiB;
JSON 32 MiB; entries 10,004. Native reads have the same 256 MiB archive limit;
new image imports are restricted to 64 MiB. Original PNG/JPEG bytes are preserved
rather than recompressed by each document save.

## Saving

Take a consistent document/resource snapshot. Produce the complete ZIP in memory.
The native layer writes a temporary sibling, flushes file contents, atomically
replaces the exact authorized destination and synchronizes the parent directory
on Unix. A failure before replacement preserves the prior file. A post-replacement
sync failure is reported even though the replacement may already be visible.
Windows uses tempfile's platform replacement behavior; sharing/AV/file-lock cases
still require native Windows validation. Full-disk/network filesystem/power-loss
semantics need additional tests before stronger durability claims.

The frontend marks only the saved revision clean. A cancelled Save dialog is not
a save. If the last known on-disk content changed, native Save returns
`FILE_CHANGED_EXTERNALLY` and preserves that version; use Save As to choose an
explicit destination. This is an ordinary conflict check, not an exclusive file
lock or atomic compare-and-swap with external applications.

## Recovery

The desktop recovery snapshot is a full valid `.exdesign` under
`app_local_data_dir/recovery/recovery.exdesign`. It uses the same bounded atomic
writer and codec. Recovery loading must be offered to the user, not silently
replace an active document. Serialize autosave jobs and skip active pointer
transactions. Browser development uses its browser persistence adapter and is
validated independently from native disk recovery.

A process terminated during a sibling temporary write can leave a temporary file;
it cannot truncate the old destination. Automatic cleanup of unknown sibling
files is deliberately avoided. Only the application-owned recovery path is
removed by recovery_clear.

## Migration policy

M0 writes container 1/document schema 1. M1 writes container 1/document schema 2.
The only schema 1 → 2 change is adding an empty `guides` array to each page and
updating `schemaVersion`; existing scene and image data remain intact. A schema
1 document that already contains schema 2 fields is rejected as malformed, not
silently relabeled. Saving a migrated document computes a new checksum over its
schema 2 JSON. Original image bytes are not recompressed or modified.

The regression fixture `tests/fixtures/m0-native-recovery.exdesign` is copied
byte-for-byte from an actual M0 Linux native recovery snapshot. Its provenance
JSON records SHA-256
`fc6616dd7cc79387fa667ac48eef4e15aa6f51a5bf7396e6909253de99c2adc7` and source
commit `6ee797acfca21fd5f9706ef7e173b86a14af9f18`. Tests verify the original
document hash, strict legacy acceptance, migration, preservation of its original
PNG asset and a current-schema save/reopen round trip. Corrupt original JSON
fails its checksum before migration can run.

Future versions must define a deterministic migration and fixture for each
supported old schema. A reader that does not understand a new version rejects
it; M0 therefore safely refuses a schema 2 document. No forward-compatibility
claim is inferred from JSON.

## Clipboard transport

The application clipboard encodes a self-contained single-page EXDESIGN archive
as base64 text after `DESIGN_EX_CLIPBOARD_V1\n`. The envelope version does not
change the ZIP or document compatibility rules. Read bounds are checked before
base64 decoding, and the normal archive decoder validates the resulting bytes.
The clipboard fragment contains selected roots, their descendants and only used
asset descriptors/bytes. Transport-page guides and appearance are excluded.

`Editor.pasteDocument` also validates its direct input and asynchronously checks
every incoming image before mutation. It remaps node IDs and resource references,
copies original image bytes, and can deduplicate identical destination resources.
Its document/revision/transaction guard rejects a paste if editing or document
navigation changed while verification was pending. See COMMAND_SYSTEM.md for
positioning, history and asynchronous Cut behavior.

## M3 document schema 3

The ZIP container version remains 1. Validate schema 1/2 before migration to 3; new fields
are optional: vector fillGradient, path fillRule, and text characterStyle, paragraphFormat,
textRuns. Text ranges are sorted, non-overlapping, bounded UTF-16 code-point ranges.
Gradient positions are normalized local coordinates with 2–32 sorted finite stops. Older
editors reject schema 3; no lossy downgrade is provided.

## M4 document schema 4

The ZIP container remains version 1. Strictly validate schema 1/2/3 before migrating
to 4. Frames may store layout (direction/gap/padding/align/justify); objects may
store layoutItem (flow/absolute, fixed/hug/fill, min/max) and constraints (horizontal/
vertical anchor rules). Validate known fields, finite values and min/max ordering.
Resolved dimensions/transforms are stored with layout metadata so reopening and
undo restore exact geometry. Older readers reject schema 4. SVG exports the resolved
geometry, not the live layout policy.

## M5 document schema 5

The ZIP container remains version 1. Validate schemas 1–4 before migration.
Optional document designSystem contains variables and textStyles maps. Main
component frames have component metadata; instance roots have instanceOf and
all materialized instance nodes have componentLink with sourceId and override
groups. Bindings link supported properties to local catalog entries. Validate
source topology, uniqueness, dependency references, binding kinds and resolved
values. Store the actual renderable geometry and resolved style values, so undo
and reopen preserve exact snapshots. Earlier readers reject schema 5. Clipboard
fragments and SVG contain detached resolved artwork, not library references.


## Schema 6: document-local prototype graph

An optional top-level prototype object contains startFrameId (optional) and
interactions (array). Each interaction includes id, sourceId, trigger, action,
transition, durationMs, and conditional targetId/delayMs. Sources are existing
nodes within a top-level frame; navigation targets are existing top-level frames,
and delay is only valid on a screen. IDs and references, allowed field sets,
trigger/action combinations, bounds, and uniqueness of source + trigger are
validated before the document becomes authoritative. No scripts or URLs.

M6 accepts and strictly migrates schemas 1–5; older readers reject schema 6.
The ZIP container and asset manifest remain unchanged. Preview history is
transient, never serialized. See milestones/M6_PLAN.md.


## Schema 7: editable sparse pixel layers

Raster nodes either retain their legacy assetId or contain raster:
{pixelWidth, pixelHeight, tiles}. Tile keys are canonical "column,row" zero-based
coordinates on a fixed 256 × 256 grid. Edge tile dimensions match the remaining
pixel extent. Tile values reference PNG asset descriptors and ZIP image entries.
A missing tile means fully transparent pixels. Editable tiles are canonical
8-bit RGBA, filter-0 PNGs with bounded zlib expansion, verified chunk CRCs,
dimensions and SHA-256. Content-identical tiles may share a resource ID.
No new ZIP entries or manifest version are necessary. The document metadata,
immutable PNG bytes and references are validated before accepting a load.
Selection masks, draft strokes and preview state are not serialized. Schemas
1–6 are strictly validated before migration, and earlier readers reject 7.


## Schema 8: per-layer image processing and masks

Editable raster nodes may contain imageEffects and mask. imageEffects
contains an enabled flag, bounded scalar color/tonal/filter parameters, input
and output levels, gamma and 2–16 ordered master-curve points with fixed input
endpoints 0 and 1. mask contains enabled, inverted, density (0–1), and a sparse
RasterData grid matching the layer pixel dimensions. Mask PNG alpha stores
hidden coverage; missing tiles have zero coverage. All mask tiles use the
same canonical bounded PNG format and asset manifest as source raster tiles.
Mask and source resources are validated and hashed independently.
The schema admits 16 enumerated blend modes; older schemas retain their
original three-mode validation. Schemas 1–7 migrate strictly to 8; earlier
readers reject schema 8. Transient comparison/preview state is not serialized.

## Schema 9: editable photo objects

The ZIP manifest remains version 1. Editable raster nodes optionally carry
photo: {adjustments, retouches, embeddedSource?}. Each adjustment entry has
id, name, visible, opacity and effects (the complete schema-8 ImageEffects
contract). Each repair entry has id, name, visible, opacity and data
(RasterData). Embedded source is an optional matching RasterData grid. IDs
are unique within the photo; layer arrays are ordered bottom to top.
All grids must match the owning raster's pixel dimensions, and their tiles
refer to validated canonical PNG descriptors and ZIP resources. They are
included in asset traversal, verification, history, pruning, duplication and
clipboard remapping. The existing total image and archive budgets apply.

Bounded processing supports up to 24 photo sublayers and four independent
spatial adjustment stages with combined halo <=148 px. Metadata is validated
strictly and frozen. The rendered sequence is source + repairs, base effects,
ordered adjustments, then mask, followed by scene opacity/blend. No preview,
sample point or active tool is serialized. Earlier schemas 1–8 are validated
under their own field rules before migration to 9. Schema 8 rejects photo
metadata; older applications reject schema 9 rather than dropping sublayers.
## Schema 10: color provenance and isolation (M10)

The ZIP container remains version 1. M10 saves use document schema 10.
Schemas 1–9 are first validated using their original field rules, then migrated
without changing node geometry, photo stacks, assets or pixel bytes. Earlier
applications reject schema 10 rather than dropping its semantics.

`colorSpace` remains `"srgb"`. Optional `colorSettings` stores
`workingSpace: "srgb"`, `renderingIntent: "relative-colorimetric"`,
`untaggedProfile: "srgb" | "display-p3" | "adobe-rgb"`, and optional `source`.
The source has a name, treatment (`"converted"` or `"assumed-srgb"`) and optional
original ICC bytes encoded as base64, bounded to 4 MiB. Provenance is inert;
the renderer never reapplies a source profile to already converted pixels.
Mixed OpenRaster profiles are disclosed in the conversion report; individual
profile bytes remain in the original ORA rather than being mislabeled as one
document profile. Existing 32 MiB document-JSON and archive budgets still apply.

Group/frame nodes may store `isolation: "isolate" | "auto"`. Explicit isolation
creates an independent compositing surface even at normal blend/full opacity.
Absent/auto retains historical composition. Removing an isolation boundary that
would change descendant blending is rejected by the ungroup command. Isolation
participates in component blend overrides, clipboard, duplication, history,
recovery and SVG exchange. It is illegal on leaf nodes and in schema 1–9 inputs.

PSD, ORA and PDF are separate external interchange formats, never alternative
EXDESIGN container encodings. Their editable/lossy capability matrix and input
limits are specified in [INTERCHANGE.md](INTERCHANGE.md).

## Schema 11: game asset metadata (M11)

The ZIP container stays at version 1; current document schema is 11.
Optional document-level `game` metadata contains sprite references, frame clips
and atlas export options. No additional binary entry or generated atlas is
stored in the editable archive. Validate references, names, dimensions and
budgets using the document model before opening. Schemas 1–10 migrate without
changing scene pixels; older applications reject schema 11.
See [game asset contract](GAME_ASSETS.md).
