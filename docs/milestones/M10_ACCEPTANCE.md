# M10 acceptance — 0.11.0-alpha.1

Date: 2026-12-01. Functional scope:
[M10 plan](M10_PLAN.md) and [interchange specification](../specifications/INTERCHANGE.md).
Document schema 10; EXDESIGN ZIP container version 1.

This record distinguishes executed local checks, independent format checks and
remaining native/CI gates. It does not promote a successful build
into an application runtime result. Cloud verification targets code commit
[`efdd913043188bd1395d38e0d40549b4556b3cc6`](https://github.com/xzcode/design-ex/commit/efdd913043188bd1395d38e0d40549b4556b3cc6),
whose Git tree exactly matches the reviewed local source snapshot.
The [CI run](https://github.com/xzcode/design-ex/actions/runs/46469802060) and
[desktop run](https://github.com/xzcode/design-ex/actions/runs/46469802321)
are the canonical cloud evidence for this implementation.

## Executed local evidence

| Gate | Recorded result | Scope |
|---|---|---|
| Portable unit suite | **175 tests across 28 files passed** | Document/editor invariants, format validation, raster/color behavior and existing milestone regression coverage |
| TypeScript | **Passed** | Workspace type check, including desktop adapters and schema-10 integration |
| Production frontend | **Passed** | Vite production build with bundled renderer and PDF.js resources |
| Rust unit tests | **6 passed** | Native services: bounded reads, file kinds, interchange headers, atomic replacement, recovery, authorized paths and symlink handling |
| Rust formatting | **Passed** | Workspace formatting check |
| Local Linux desktop | **Compiled** | Debug 0.11.0-alpha.1 binary; native M10 UI execution is not established |

The portable additions exercise supported PSD/ORA layer metadata and groups,
actual pixel buffers, transparency, malformed/truncated sections, unsupported
appearance fallback, archive/resource bounds, ICC transforms and malformed
profiles. The PDF writer is decoded through an independent PDF implementation
in its focused tests rather than validated only by matching its own byte layout.
Color settings and isolation participate in schema validation and editor state.
The exact capability limits are contractual; a passing suite is not exhaustive
coverage of arbitrary external files.

Relevant focused sources are [PSD tests](../../packages/file-format/src/psd.test.ts),
[ORA tests](../../packages/file-format/src/openraster.test.ts),
[PDF tests](../../packages/file-format/src/pdf.test.ts),
[PNG tests](../../packages/file-format/src/raster-png.test.ts),
[profile tests](../../packages/file-format/src/color-profile.test.ts),
[color/editor tests](../../packages/editor-core/src/m10-color.test.ts) and
[native services](../../crates/native-services/src/lib.rs).

## Independent file interoperability

These checks used original synthetic artwork. The committed fixtures contain
no third-party image assets or GIMP source code.

| Independent implementation | Executed observation |
|---|---|
| GIMP 3.0.4, OpenRaster | Opened Design EX output and verified canvas dimensions, bottom/top order, names, offsets, visibility and opacity. GIMP exported the committed ORA fixture, which Design EX read back with the same layer metadata |
| GIMP 3.0.4, PSD | Exported the committed RGB8 fixture with an isolated normal group and hidden multiply child. Design EX recovered editable layers/group metadata and the source layer pixels without composite fallback |
| GIMP 3.0.4, Design EX PSD output | Independently opened a separate 2 × 2 export and recovered all 16 source RGBA bytes, including semitransparent and transparent samples |
| ImageMagick 7.1.1-43 | Independently decoded that exported PSD layer with the same RGBA bytes |
| PyMuPDF 1.26.6 | Parsed and rendered the generated two-page PDF, verifying 144 × 72 and 72 × 144 point page dimensions, RGB content and soft alpha; the document had no link actions |
| Pillow | Decoded generated PNG resources and verified RGBA values and the sRGB declaration |

See the durable [PSD fixture provenance](../../tests/fixtures/m10-gimp-photoshop.md)
and [ORA fixture provenance](../../tests/fixtures/m10-gimp-openraster.md) for the
synthetic input structure and generation details. These are specific
GIMP/ImageMagick/PDF/PNG interoperability observations. **No Adobe Photoshop
application round trip was executed**, and no claim of exhaustive GIMP, Krita,
Photoshop or PDF-reader compatibility follows from these samples.

## Local Linux compilation and runtime blocker

The local 0.11.0-alpha.1 desktop compiled with:

```sh
cargo build --locked -p design-ex-desktop --features tauri/custom-protocol
```

The environment used Rust/Cargo 1.100.1, GTK 3.24.49 and WebKitGTK 2.54.3 from
the available local sysroot. It was a debug build with debug symbols and
incremental compilation disabled, using a freshly built production frontend.
This is a compilation result, not an installer or native interaction result.

The attempted native WebDriver launch failed before the workbench loaded:

```text
Unable to spawn a new child process:
Failed to spawn child process
“/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/WebKitNetworkProcess”
(No such file or directory)
```

The production WebKit library expected its installed helper path; the local
helpers were present only inside the sysroot. No system path was modified to
hide the blocker. That launch attempt preceded the final version-update
rebuild, so it establishes the environment limitation and does not constitute
execution of the final 0.11 binary. **No local native M10 UI smoke is recorded
as passed.** Workspace evidence is in
`test-results/native-linux-local/build.log` and
`test-results/native-linux-local/driver-1.log`.

The updated [native smoke script](../../scripts/native-smoke.py) executed on
a CI system with WebKit dependencies installed. The exact-code Linux release
binary smoke passed M10 import, editing, profile-history and recovery assertions
(see the cloud evidence below). Native chooser interaction remains a separate
manual gate; file-input transport does not exercise operating-system dialogs.

## Browser evidence and CI gates

| Gate | Status in this record |
|---|---|
| M10 Chromium/Playwright interchange | **5 passed**, including the final two-page PDF round trip |
| SVG/group isolation browser regression | **2 passed** |
| Clipping and inherited visibility | **3 passed**; independent PSD layer pixels and reimport appearance |
| Production CSP/offline PDF rendering | **2 passed**; local worker/fonts, text pixels, no external requests or CSP violations, inert PDF actions |
| Full portable CI on the integration commit | **Passed**: 175 unit tests, typecheck/build, all 69 E2E tests (5.6 minutes), 2 production tests (13.0 seconds), Rust tests/format |
| Linux x86_64 | **Passed**: DEB/AppImage packaging and release-binary WebKit smoke |
| Windows x86_64 | **Passed**: NSIS/MSI packaging; native interaction is not asserted |
| macOS ARM64 | **Passed**: APP/DMG build, Launch Services startup, 20.3-second process observation and screenshot review |
| macOS Intel | **Pending native-runner validation**: switched to the supported `macos-26-intel` runner after queue-only cancellation/delay |

The browser suites are
[interchange](../../tests/m10-interchange.spec.ts),
[isolation](../../tests/m10-isolation.spec.ts),
[clipping/visibility](../../tests/m10-clipping.spec.ts) and
[production](../../tests/production.spec.ts). They target the actual import and
export flows, editable pixel changes, source-policy undo, schema-10 save/reopen,
failed-import preservation, explicit unsupported-profile assumptions,
backdrop-dependent flattening, physical PDF dimensions and local worker/font
loading. The 10 M10 browser cases passed in focused batches and again within
the complete 69-case CI regression. The final PDF
regression completed in 11.5 seconds with unchanged test timeouts. Debug phase
logging isolated a long synchronous canvas readback when the PDF parsing worker
transferred OffscreenCanvas-backed image bitmaps. The importer now requests
typed pixel buffers and explicitly creates a CPU-readable sRGB canvas before
rendering; PDF.js still performs color conversion and worker parsing.
The production suite also passed (23.8 seconds overall), including standard-font
text rasterization under native CSP without development hooks. CI rows remain
distinct from these executed browser results. The desktop pipeline is defined in
[desktop-build.yml](../../.github/workflows/desktop-build.yml).

### Native Linux M10 assertions

The exact-code Linux smoke recorded all nine M10 checks as true: ORA layer
order/isolation; hidden layer/blend; editable imported pixels; pixel undo/redo;
source-policy undo/redo; unchanged pixel content after policy changes; PDF
rendering; ICCBased PDF appearance; and PDF resolution/physical size. It ran
against the built release executable with installed system WebKit dependencies,
not a clean DEB/AppImage installation. Schema 10 was read back from recovery.
Native file dialogs were explicitly excluded from this automated UI run.

The runtime evidence artifact is `design-ex-native-linux-evidence`
(ID `15403067042`, SHA-256
`6277b858e25b9103000a1e874c6ceeca4a844dd1fb4209759f6135d9d1b4c4a5`).
It contains screenshots, recovery documents and the assertion report.
The Linux package artifact is `15402393600`; the Windows package artifact is
`15401449744`. All three refer to code commit `efdd913`.

### Intel runner scheduling follow-up

The first Intel-target job used `macos-latest` for cross-compilation. It was
cancelled after approximately 15 minutes without any runner assignment or
executed step; a targeted retry also remained queued. The follow-up changes
only the Intel matrix runner to `macos-26-intel`, which GitHub documents as a
standard Intel runner. Application source, tests and dependency locks are
identical to `efdd913`; the earlier Linux, Windows and ARM64 evidence remains
valid for that application source. This scheduling change does not turn the
unexecuted Intel attempt into a successful build.
See [GitHub runner labels](https://docs.github.com/en/actions/reference/runners/github-hosted-runners).

### macOS ARM64 launch scope

The ARM64 job built the application/DMG, opened the actual bundle through
Launch Services on macOS 26.7.2 arm64, observed its process for 20.3 seconds
and captured a screenshot. Open returned exit code 0; the process remained
alive through the observation period. The downloaded evidence ZIP matched its
recorded SHA-256. Visual inspection of `desktop.png` showed the rendered toolbar,
Pages/Layers sidebar, canvas grid/rulers, empty-document prompt, property panels
and `sRGB / Skia · Software` status, with no visible error or loading overlay.
This establishes launch and workbench rendering; native M10 interaction,
operating-system dialogs and hardware GPU remain outside this macOS check.
The evidence artifact is `15404501455` (SHA-256
`17d8552cf05eecdeb3e989b1449793c5abe7ea799aba6a4c7c454cabd9e86903`);
the ARM64 DMG artifact is `15404556502`.

## Accepted functional boundaries

PSD supports v1 RGB8 raster layers and supported isolated/full-opacity
pass-through groups. Text and smart objects use saved pixel previews. Simple
raster masks are baked with a report. Effects, clipping, adjustment/fill layers,
complex masks, unsupported blending and other unsupported rendering features
require a usable saved composite, with explicit loss reporting. A composite
can be stale; it is not independently recomputed from unsupported Photoshop
objects. Missing required merged data fails. PSB, CMYK/Lab/other PSD color modes
and 16/32-bit PSD are not accepted as if they were RGB8.

OpenRaster imports validated PNG layers and supported groups. Pass-through
opacity is distributed into children. Unsupported rendering extensions use the
merged image when available; recovered layers without such an image carry an
explicit approximation report. PNG samples become 8-bit editable pixels.

PDF imports static page appearances as editable raster images, with chosen
resolution and stable logical physical size. Export writes PDF 1.7 image pages
with sRGB ICC and soft alpha. Original text, vectors, form structures, links,
signatures and layers do not remain independently editable PDF objects.
The pinned dependency is `pdfjs-dist` **6.5.438**; its worker, CMaps, standard
fonts, WASM and ICC resources are bundled locally. The production browser gate
separately verifies this path under the native content security policy.

The working document remains sRGB. Source assignment applies to subsequent
**PSD/ORA** imports; PDF uses PDF.js color rendering. Supported RGB matrix/TRC
profiles are converted with relative colorimetric clipping. A valid unsupported
profile needs an explicit sRGB assumption. Mixed ORA layer pixels are converted
or explicitly assumed to be sRGB; only summary source provenance is retained
when a single profile cannot represent the document. This is not a universal
ICC engine, wide-gamut working space, CMYK workflow or print-proofing system.

Layered export renders direct source children and preserves their outer
metadata; nested scene semantics are baked. Backdrop-dependent content and ancestor clipping that cannot fit the output
canvas export as a reported merged layer. Hidden ancestor visibility remains
hidden while its exported layer pixels stay editable. The complete editable design remains in EXDESIGN.
Import creates a new unsaved document with no native save path; the original
external file is not made an EXDESIGN overwrite target. Native export uses an
explicit chooser and the existing bounded atomic writer.

The shared input/output ceiling is 256 MiB; image sides are limited to 16,384 px,
with per-image and aggregate layer/selected-page budgets of
64 × 1,024 × 1,024 pixels. Layers, nesting, archive expansion, channel decoding,
profiles and PDF pages have additional limits described in the specification.
These are specific resource limits, not a total process-memory guarantee.

## Release and manual gates

Clean installation, native file chooser interactions, macOS/Windows manual
behavior, hardware GPU behavior, signing/notarization and a public release
remain separate gates. Large dense
documents and varied external corpora need broader performance and fidelity
measurement. Adobe application round trips, CMYK separations and print-proofing
validation are not claimed.

The approved pinned EX brand assets are retained. **No master merge or public
Release is recorded by this acceptance document.**
