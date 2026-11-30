# PSD, OpenRaster, PDF and source color interchange

This document specifies the M10 exchange boundary. EXDESIGN remains the working
format for the complete editable scene. External files are converted into a
new schema-10 document; exporting creates a separate representation of the
selected artwork. A conversion report records reductions and color decisions.

## Capability matrix

| Format | Read | Edit after import | Write from Design EX | Principal boundary |
|---|---|---|---|---|
| PSD | PSD v1, RGB, 8 bits/channel; supported raster layers and groups; RAW, RLE, ZIP and ZIP prediction channels | Named pixel layers and groups with offsets, visibility, opacity and mapped blending | RGB8 raster layers, RLE channels, Unicode names, transparency, real merged preview, generated sRGB ICC | Text/smart objects use saved pixels; masks may be baked; complex appearance may require the saved whole composite. PSB and other color modes/depths fail explicitly |
| OpenRaster | Validated ZIP, stack XML and PNG resources; nested groups and supported isolation | Named pixel layers/groups; normalized pass-through opacity; PNG samples become 8-bit RGBA | 0.0.6 archive with PNG layers, `stack.xml`, `mergedimage.png` and a bounded thumbnail | Unsupported rendering extensions use a merged preview when available; otherwise recovered layers carry an approximation report |
| PDF | PDF.js-rendered selected static pages, including their text/vector appearance and static annotations | One raster image per page; pixels remain paintable and each frame keeps the page's logical size | PDF 1.7 image pages, ICCBased sRGB, optional soft alpha, explicit page dimensions | PDF text, paths, layers, links, forms and other source objects are not retained as editable PDF structures |

The application exports the current page or selection to PSD/ORA. PDF also
supports all document pages. Both layered formats use the same scene adapter:
direct source children become independent rendered pixel layers with their
outer metadata retained. Nested groups, vector/text structure, masks, image
effects and photo parameters are baked with a report. Rendering does not mutate
the original document.

Where an ordinary frame is the sole source, its background and direct children
can become separate layers. Hidden source layers retain their hidden flag while
their pixels are rendered for future editing. The adapter removes each source's
outer opacity/blend while rendering, then stores those properties once on the
exported layer. It preserves required group isolation during that operation.

If a nonisolated group contains blending that depends on its external backdrop,
or a selected object has an isolating ancestor, independent rendered layers
cannot reproduce that relationship. The adapter exports the actual combined
appearance as one layer and reports `backdrop-flattened`. Export bounds follow
the renderer's page/selection bounds; this is not an arbitrary Photoshop canvas,
artboard or PDF page-box round trip.

## Shared API and editor boundary

The portable interface is
[`interchange-types.ts`](../../packages/file-format/src/interchange-types.ts).
`ExchangeImage` carries canvas dimensions, bottom-to-top `ExchangeLayer` arrays,
optional rendered composite/PNG/thumbnail and original ICC bytes. A layer
contains names, geometry, visibility, opacity and blend mode, with either
children or raster data. Groups can declare `isolation: 'isolate' | 'auto'`.
`ExchangeResult<T>` contains the value and structured warnings with a code,
message and optional layer name.

| Entry point | Result and role |
|---|---|
| `readPsd(bytes, name?)` | Synchronous `ExchangeResult<ExchangeImage>` |
| `writePsd(image)` | Synchronous `ExchangeResult<Uint8Array>`; requires rendered composite pixels |
| `readOra(bytes, name?)` | Asynchronous `ExchangeResult<ExchangeImage>`; returns validated PNG resources |
| `writeOra(image)` | Synchronous `ExchangeResult<Uint8Array>`; requires PNG layer data and a merged PNG |
| `readPdfPages(bytes, options)` | Desktop PDF.js adapter; returns rendered pages with separate pixel and logical dimensions |
| `writeRasterPdf(pages, srgbProfile)` | Portable image-page writer with explicit dimensions in PDF points |
| `importInterchange` / `exportInterchange` | Desktop integration, color conversion, document assets and conversion report |

The portable codecs have no DOM, Tauri or filesystem dependency at module
import. Browser image decoding, PDF.js canvas rendering and scene rendering
belong to the desktop adapter. Imported pixels become content-addressed,
canonical 256 × 256 PNG tiles; fully transparent tiles need no asset. The
document and resources are validated before they become authoritative editor
state. Editable pixels are 8-bit sRGB RGBA.

## PSD contract

### Editable subset

The reader accepts the PSD v1 RGB8 subset of the
[Adobe Photoshop File Formats Specification](https://www.adobe.com/devnet-apps/photoshop/fileformatashtml/).
It preserves layer order, Unicode names, integer offsets, visibility, 8-bit
opacity and these blend mappings: normal, multiply, screen, overlay, darken,
lighten, color dodge, color burn, hard light, soft light, difference, exclusion,
hue, saturation, color and luminosity. This mapping is a bounded rendering
contract, not a guarantee that all applications composite every blend in the
same working color space.

Section-divider records become groups. Ordinary mapped groups are isolated;
full-opacity pass-through groups become `isolation: 'auto'` with normal outer
blend. Fractional-opacity pass-through groups require the saved composite.
PSD layer positions are absolute, so imported group offsets are zero and
children retain document positions. The portable writer accumulates supplied
group offsets into PSD layer positions. Its group support is broader than the
application's rendered direct-child export described above.

An enabled simple raster mask is applied to the layer's alpha, including its
bounds, default coverage, density, relative position and supported inversion.
The result is editable pixels and a `psd-mask-baked` report; the mask does not
remain independently editable. Disabled masks do not alter pixels. Text and
placed/smart objects use their saved RGB raster preview with a
`psd-layer-rasterized` report. A genuine empty raster layer becomes a transparent
1 × 1 layer. A generated object without usable saved pixels cannot take that
empty-layer shortcut.

### Composite fallback and rejection

Clipping layers, Blend If, adjustment/fill layers, layer effects, vector masks
or strokes, enabled group masks, feathered masks, combined real/vector masks,
unsupported blend modes, nondefault fill opacity/knockout/transparency-shape
blending and unmapped rendering features require the saved whole composite.
They produce a feature warning and `psd-merged-image`; the imported result is
one editable raster layer. Files with merged pixels but no layer records also
become a single raster layer.

Fallback requires actual, decodable merged bytes. Resource 1057 explicitly
marking the merged image as unavailable forbids it. Missing or unusable required
preview data fails with a request to save with Maximize Compatibility. A saved
preview can be stale; the codec cannot prove that it matches every source layer.
Fallback therefore preserves the supplied preview, not an independently
recomputed Photoshop rendering.

PSB, CMYK, Lab, grayscale/indexed/other modes and 16/32-bit channels are rejected
before pixel decoding. They are not silently interpreted as RGB8. Extra
spot/alpha channels are reported as unretained and do not become editable
channels. Auxiliary Photoshop metadata is outside the exchange representation.
In particular, the fourth composite channel is transparency only when the
layer-count sign identifies it as such.

The writer emits a negative layer count when its actual composite contains
transparency, includes the corresponding alpha plane and writes the required
white-matted compatibility RGB. An opaque composite has a positive count and
three RGB planes. Layer RGBA remains straight alpha. The reader removes the
white matte for the composite path and does not mistake an arbitrary extra
spot channel for alpha. An empty export layer list receives a real merged
layer so this alpha convention remains representable.

## OpenRaster contract

The writer follows the OpenRaster 0.0.6
[file layout](https://www.openraster.org/baseline/file-layout-spec.html) and
[layer stack](https://www.openraster.org/baseline/layer-stack-spec.html) contracts.
The first uncompressed entry is `mimetype` containing `image/openraster`.
`stack.xml` refers to PNG layers; output also includes the merged image and a
thumbnail no larger than 256 px in either dimension, without upscaling.
The XML's top-first ordering is converted to the editor's bottom-first arrays.

Groups default to isolation. For `isolation="auto"`, the reader multiplies
group opacity into child opacity, retains pass-through behavior and normalizes
the group to opacity 1/normal blend. A nonnormal pass-through group blend is
ignored according to ORA semantics and reported. Modern stack offsets are
ignored; legacy versions through 0.0.5 retain their group offsets. The writer
places accumulated offsets on individual layer elements. Nondefault nominal
print resolution produces a report: pixel geometry is preserved, source
`xres`/`yres` is not retained as document metadata.

PNG resources may use valid grayscale, palette, RGB or RGBA encodings and
interlace. Browser decoding produces 8-bit RGBA; 16-bit samples generate a
depth-reduction warning. PNG validation checks dimensions, legal format fields,
chunk bounds, CRCs and termination, and rejects unknown critical chunks.
Canvas decoding can quantize transparent RGB/alpha, so arbitrary PNG source
bytes are not promised to survive unchanged in imported editable tiles.

Unsupported composite operations, non-PNG layers, animation and recognized
rendering extensions such as masks, filters or transforms use the valid merged
PNG when present. Without it, the reader returns recoverable supported layers
with `ora-approximate-layers`; the report explicitly states that appearance may
differ. Missing preview/thumbnail data is reported without discarding
otherwise supported editable layers. No arbitrary SVG layer execution or
external XML resource loading occurs.

## PDF contract

### Import and physical dimensions

The desktop pins **`pdfjs-dist` 6.5.438** and uses its rendering API. The import
dialog accepts a password when needed, comma-separated page numbers/inclusive
ranges such as `1, 3-5`, and 72, 96, 144, 192 or 300 DPI; the default is 144 DPI.
Ranges are deduplicated and sorted. An empty range selects all pages when the
selection fits the 100-page limit.

Each chosen page is rendered on white, with static annotation appearances.
PDF.js viewport sizing accounts for page rotation/crop. The raster dimensions
use the selected DPI, while the containing frame uses 96 document units per
inch. For example, a 72 × 144 point page becomes a 96 × 192 unit frame and, at
144 DPI, a 144 × 288 pixel raster. Changing import resolution changes pixel
density without changing the logical physical size.

Scripts, attachment opening and link actions have no host in this adapter.
Interactive fields and links become only their rendered static appearance;
pure XFA documents without static pages are rejected. Source PDF objects,
accessibility structure, signatures and interactive behavior are not retained.
Rendering fidelity is limited to PDF.js and the bundled resources, including
the usual uncertainty when a source refers to a missing nonstandard font.

The worker, CMaps, standard fonts, WASM and ICC resources are bundled under
`/pdfjs/` by [`prepare-assets.mjs`](../../scripts/prepare-assets.mjs).
Input is supplied as bytes, automatic/range/stream fetching is disabled, and
resource URLs point to the local app. `useSystemFonts: false` and
`disableFontFace: true` use the bundled font data and PDF.js glyph-path renderer
instead of relying on host font installation. See the
[PDF.js API](https://mozilla.github.io/pdf.js/api/draft/module-pdfjsLib.html) and
[source repository](https://github.com/mozilla/pdf.js/).

### Export

The portable writer creates PDF 1.7 page objects, Flate-compressed RGB image
XObjects, an ICCBased sRGB color space and a grayscale soft mask where alpha is
needed. Page dimensions are explicit PDF points; the application uses
`points = document units × 72 / 96`. Export scale 1×, 2× or 3× changes raster
density to 96, 192 or 288 DPI for that geometry, while page size stays fixed.
Current page/selection or all pages can be exported. Page dimensions must be
positive and no larger than 14,400 points per side.

The format reference is
[ISO 32000-1:2008 / PDF 1.7, Adobe's published copy](https://opensource.adobe.com/dc-acrobat-sdk-docs/pdfstandards/PDF32000_2008.pdf).
The output contains image pages, not editable vectors or embedded text. It has
no active content, attachments or links. PDF/A, PDF/X, PDF/UA, print separations
and print-proofing conformance are outside this writer's contract.

## Color conversion and provenance

The document's canonical working encoding is sRGB. Schema 10's optional
`colorSettings` records `workingSpace: 'srgb'`,
`renderingIntent: 'relative-colorimetric'`, an untagged-source preference, and
at most one source description. The preference is undoable and applies to
future explicit PSD/ORA imports; changing it leaves current pixels unchanged.

| Input/output | Color behavior | Retained provenance |
|---|---|---|
| PSD with supported RGB ICC | Convert document pixels using its ICC matrix/TRC | Original ICC bytes and description, with `converted` treatment |
| ORA PNG with ICC | Convert that PNG using its own profile | A single common profile can be retained; mixed profiles receive a summary and warning |
| ORA PNG with `sRGB`, without ICC | Assign sRGB regardless of the untagged preference | Source summary |
| Untagged PSD/ORA RGB | Assign selected sRGB, Display P3 or Adobe RGB (1998), then convert to sRGB | Assignment name and treatment |
| Valid unsupported ICC | Default rejection; explicit import option can assume sRGB with a warning | Original profile when one document source record can represent it; treatment `assumed-srgb` |
| Malformed ICC | Reject | No imported document |
| PDF | PDF.js color-space rendering into page pixels | `PDF color spaces (PDF.js)` summary, without per-object original profiles |
| PSD/PDF export | Generated compact sRGB matrix ICC | Working sRGB declaration, not reattached source ICC |
| ORA/PNG export | sRGB-tagged PNG pixels | Working sRGB declaration |

The supported ICC subset is v2/v4 RGB with XYZ PCS, profile class `mntr`, `scnr`
or `spac`, complete `rXYZ/gXYZ/bXYZ` matrix columns and `rTRC/gTRC/bTRC` curves.
Curves may be identity, gamma, monotonic sampled tables or supported parametric
types 0–4. Matrices must be nonsingular and normalized to the D50 connection
space. LUT transforms, other classes/spaces and unsupported curve types do not
silently enter this path. Bounds and malformed transform data are validated
before conversion. The primary reference is
[ICC.1:2022](https://www.color.org/specifications/ICC.1-2022-05.pdf).

Conversion evaluates the matrix/TRC transform, encodes sRGB and clips values
outside its range; alpha is unchanged. There is no perceptual gamut mapping,
black-point compensation, CMYK separation, HDR working space, printer soft
proofing or monitor calibration. Layer-by-layer conversion followed by sRGB
blending can differ from compositing in a source application's working space.

For ORA, embedded PNG ICC takes precedence. PNG color metadata is stripped
before browser pixel decoding so the explicit transform is not applied twice.
Legacy `gAMA`/`cHRM` without ICC or `sRGB` uses the selected untagged profile and
produces a warning. The PNG chunk reference is the
[W3C PNG specification](https://www.w3.org/TR/png-3/).

Source ICC bytes are provenance only: the working pixels have already been
converted or explicitly assumed to be sRGB. Mixed ORA files keep the resulting
layer pixels plus a document summary; their original per-layer profile
collection remains in the external source. Conversion reports are UI state,
not a serialized reconstruction of all original metadata. The existing normal
PNG/JPEG image-import path continues to retain encoded image assets; the new
explicit source-assignment/report contract applies to PSD/ORA interchange.

## Limits and malformed input

| Resource | Enforced limit/scope |
|---|---|
| Input/output file | 256 MiB for interchange; native bounded read/write uses the same file ceiling |
| Image dimension/area | Positive integer dimensions up to 16,384 px per side; at most 64 × 1,024 × 1,024 pixels per image |
| Imported/exported layer pixels | Application aggregate area at most 64 × 1,024 × 1,024 pixels, in addition to the separately bounded merged surface |
| Layer graph | At most 512 editable layers/groups; bounded nesting depth 64 |
| ORA archive | At most 4,128 entries, 256 MiB per entry and 512 MiB aggregate expanded data |
| ORA XML | 2 MiB, bounded element/attribute counts and nesting; no DTD/external entity evaluation |
| PSD records/channels | At most 1,024 raw records including group dividers; at most 56 channels; bounded resource/additional-block counts |
| PSD decoded planes | Layer RGBA plus channel scratch/masks checked against 512 MiB; merged planar data plus RGBA checked separately against 512 MiB |
| ICC | 4 MiB per profile, at most 256 tags, checked offsets/overlap and bounded curve/description tables |
| PDF selection | At most 100 pages and 64 × 1,024 × 1,024 rendered pixels in aggregate; selected surface dimensions checked before page rendering |

ORA validates central/local ZIP consistency, paths, duplicates, resource ranges,
overlap, compression flags, expanded sizes and CRCs. Inflation checks actual
output while receiving bounded compressed chunks. XML and PNG validation runs
before constructing editable nodes. PSD validates section lengths, channel
ranges, layer areas and nesting, and checks exact RAW/RLE/ZIP output sizes;
decompression cannot simply trust a declared dimensions field.

PDF.js has an image-size limit and a canvas-area setting, and the adapter
destroys a loading task after 120 seconds. This timeout is not a general CPU or
memory sandbox. All listed budgets constrain particular inputs, decoded
surfaces or buffers; input copies, native IPC, PDF.js parsing, browser decoding,
renderer resources and encoded tile assets consume additional memory. They
must not be interpreted as a 512 MiB process-resident-memory ceiling.

## Source files, save paths and failure behavior

Import reads the source without modifying it, performs conversion in a detached
document, then enters the existing unsaved-work flow before replacement. A
parse/validation failure leaves the active document intact. A successful
replacement is marked unsaved and clears the EXDESIGN native save path; Save
therefore chooses an EXDESIGN destination. Importing a native external path
does not add it to the direct-write grants used by EXDESIGN Save.

Export finishes producing bytes before the native save chooser. The native
boundary checks the format/header and size, then uses the existing atomic
writer at the explicitly chosen destination. It does not silently reuse the
import source path and does not mark the original document clean. An explicit
Save dialog can choose an existing destination through the normal overwrite
flow. Browser export downloads the separate result. The existing EXDESIGN
conflict, recovery and atomic-write contract is documented in
[FILE_FORMAT.md](FILE_FORMAT.md).

## Implementation and verification references

The implementation is in [PSD](../../packages/file-format/src/psd.ts),
[OpenRaster](../../packages/file-format/src/openraster.ts),
[PDF writer](../../packages/file-format/src/pdf.ts),
[color profiles](../../packages/file-format/src/color-profile.ts),
[desktop interchange](../../apps/desktop/src/interchange.ts) and
[PDF import](../../apps/desktop/src/pdf-exchange.ts).

Focused tests cover [PSD](../../packages/file-format/src/psd.test.ts),
[ORA](../../packages/file-format/src/openraster.test.ts),
[independent PDF parsing](../../packages/file-format/src/pdf.test.ts),
[PNG resources](../../packages/file-format/src/raster-png.test.ts),
[profiles](../../packages/file-format/src/color-profile.test.ts),
[color history](../../packages/editor-core/src/m10-color.test.ts),
[browser interchange](../../tests/m10-interchange.spec.ts) and
[group isolation](../../tests/m10-isolation.spec.ts).

The committed [PSD fixture provenance](../../tests/fixtures/m10-gimp-photoshop.md)
and [ORA fixture provenance](../../tests/fixtures/m10-gimp-openraster.md) document
original synthetic artwork independently exported by GIMP 3.0.4. They establish
specific interoperability cases without copying GIMP code or third-party art.
The PSD evidence also records independent decoding of Design EX output. These
are GIMP/ImageMagick checks, not Adobe Photoshop application validation.
Executed gate results and platform qualifications are maintained separately in
[M10_ACCEPTANCE.md](../milestones/M10_ACCEPTANCE.md).
