# M10 — layered interchange and explicit source color

Base: M9. Document schema 10; EXDESIGN ZIP container version 1.

M10 adds PSD, OpenRaster and PDF exchange around the existing editable sRGB
document. Imported artwork becomes a new unsaved EXDESIGN document. Conversion
reports describe rasterization, merged-image fallbacks, unsupported metadata and
color assumptions. The detailed contract is in
[INTERCHANGE.md](../specifications/INTERCHANGE.md).

## Implemented functional contract

| Workstream | Contract |
|---|---|
| M10.1 Exchange boundary | Bounded portable PSD/ORA codecs and raster PDF writer; pixel/resource adapters create validated document nodes and immutable tile assets before replacing the editor |
| M10.2 PSD | PSD v1, 8-bit RGB raster layers and supported groups; names, offsets, visibility, opacity, alpha and mapped blend modes; supported raster masks baked with a report; saved composite fallback for unsupported appearance |
| M10.3 OpenRaster | Validated ZIP/XML/PNG input; named layers and nested isolated/pass-through groups; explicit extension fallback; 0.0.6 output with merged image and thumbnail |
| M10.4 PDF | Local PDF.js 6.5.438 rendering of selected pages at a chosen resolution; editable page images with stable physical dimensions; PDF 1.7 image-page export of a page, selection or all pages |
| M10.5 Color | sRGB working pixels; explicit source assignment for untagged PSD/ORA; bounded ICC v2/v4 RGB matrix/TRC conversion; source-profile provenance; tagged sRGB output |
| M10.6 Persistence and workflow | Undoable document color preference, schema 1–9 migration, source-file protection, conversion reports, offline worker/font assets, separate portable/browser/native validation |

## Read, edit and write scope

| Format | Read | Editable result | Write from the application |
|---|---|---|---|
| PSD | RGB8 raster layers/groups; cached text/smart-object pixels; supported mask application; saved merged fallback where required | Pixel layers and supported group properties; baked masks and cached/generated objects lose their original parameters | Current page or selection as RGB8 raster layers with an actual merged preview and sRGB ICC; nested source structure is rendered; backdrop-dependent content becomes one reported merged layer |
| OpenRaster | PNG layers, stack order, names, offsets, visibility, opacity and mapped blending; supported group isolation | Pixel layers and groups; pass-through opacity is normalized into children; unsupported extensions use the merged image or an explicit approximation report | Current page or selection as PNG layers, merged image and thumbnail; the same scene-flattening policy as PSD |
| PDF | Selected static page appearances, including PDF.js-rendered text and vectors | One editable raster image per selected page, inside a frame sized in document units | PDF 1.7 containing rendered sRGB image pages and soft alpha; page, selection or all document pages |

The portable PSD and ORA writers can serialize supported `ExchangeLayer`
groups. The application export adapter renders each direct source child into a
pixel layer, preserving its outer name, visibility, opacity and blend mode.
Nested vectors, text, groups, masks and photo adjustments are baked. A
nonisolated group whose child blending depends on the surrounding backdrop, or
a selection under an isolating ancestor, requires a whole-image export.
The report makes that reduction explicit. EXDESIGN retains the full editable
scene, photo sources, components, constraints and prototypes. Export leaves the
live editor's undo history unchanged; undo history is not serialized in the
EXDESIGN archive.

## Color and document semantics

Schema 10 adds optional `colorSettings` and group/frame `isolation` metadata.
The working space stays sRGB. Changing the untagged-source preference affects
subsequent PSD/ORA imports; it does not recolor existing pixels. The change
passes through the editor's history, and save/reopen preserves the setting and
available source provenance. Earlier schemas are validated before migration;
older applications reject schema 10.

PSD document ICC data and ORA PNG ICC data are converted only when the supported
RGB matrix/TRC transform is available. Untagged input can be assigned sRGB,
Display P3 or Adobe RGB (1998). A valid unsupported profile requires an explicit
sRGB assumption to continue; malformed profile data fails validation. The
conversion uses relative colorimetric RGB conversion with channel clipping to
sRGB. LUT profiles, CMYK workflows, HDR, print separations, soft proofing and
display calibration are outside this milestone.

One source-profile record can be stored per document. A common ORA profile can
be retained; mixed ORA layer profiles are converted or explicitly assumed to be
sRGB individually and summarized,
with the original per-layer profile bytes remaining in the source ORA. PDF
color conversion is performed by PDF.js, with summary provenance only. These
records describe where pixels came from; they are not the working profile and
do not enable reconstruction of the original external document.

## Safety and offline operation

Import validates a detached result before the unsaved-work replacement flow.
The new document is dirty and has no native save path. Selecting an external
source grants read access only; it does not grant direct writes to that path.
Export creates complete bytes before opening a save dialog, uses the existing
bounded atomic writer, and does not mark the EXDESIGN document saved.

The common file limit is 256 MiB; image dimensions are at most 16,384 px, with
64 × 1,024 × 1,024 pixels per image and in aggregate across imported layers or
selected PDF pages. Layer count, nesting, archive expansion, channel output and
profile size have separate bounds. These are input and working-buffer limits,
not a promise that the process uses less than a single fixed amount of memory.
See the specification for their exact scopes.

PDF worker, standard fonts, CMaps, WASM and ICC resources are copied from the
pinned dependency into local application assets. Input is supplied as bytes;
rendering has no host for PDF scripts, attachment opening or link actions.
Core interchange requires no remote service, runtime CDN or account.

## Validation contract

Portable tests exercise structured layer round trips, meaningful malformed
inputs, decompression limits, profiles, alpha and independent PDF decoding.
Browser tests cover the real import/export dialogs, editable pixels, reports,
undo, save/reopen, group compositing, physical PDF size and offline font/worker
loading. Native validation covers chooser paths, bounded reads and writes,
source protection and the existing EXDESIGN save grant.

The committed [GIMP PSD fixture](../../tests/fixtures/m10-gimp-photoshop.md) and
[GIMP ORA fixture](../../tests/fixtures/m10-gimp-openraster.md) use original,
generated artwork exported by GIMP 3.0.4. They provide independent application
interoperability evidence. They do not establish Adobe Photoshop application
round trips or exhaustive compatibility with any image editor. Build success,
browser behavior and native runtime evidence remain distinct gates.

Executed results and release/platform limitations belong in
[M10_ACCEPTANCE.md](M10_ACCEPTANCE.md). Primary format and library references,
implementation entry points and focused test links are collected in
[INTERCHANGE.md](../specifications/INTERCHANGE.md).
