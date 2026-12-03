# EX Design

<img src="assets/ex-brand/icon.png" width="80" height="80" alt="EX Design logo" />

**Local-first graphics and UI design studio.**

Formerly Design EX; the canonical repository is [xzcode/ex-design](https://github.com/xzcode/ex-design). Existing EXDESIGN documents remain compatible.

English · [简体中文](README.zh-CN.md)

EX Design is an independent desktop editor built with Vue, TypeScript, Rust,
Tauri and Skia CanvasKit. M1 adds everyday vector composition and organization
to the shared document and command foundation. Core work does not require an
account, server or runtime CDN.

> **M15 release candidate · 0.16.0-rc.3.** See [M15 acceptance](docs/milestones/M15_ACCEPTANCE.md) and the [release gates](docs/specifications/RELEASE_GATES.md). Not a stable public release.
> Earlier [M14](docs/milestones/M14_ACCEPTANCE.md) and the [web product specification](docs/specifications/WEB_PRODUCT.md) remain available.
> Earlier [M13](docs/milestones/M13_ACCEPTANCE.md) and the [collaboration contract](docs/specifications/COLLABORATION.md) remain available.
> Earlier [M12](docs/milestones/M12_ACCEPTANCE.md) and the [automation contract](docs/specifications/AUTOMATION.md) remain available.
> Earlier [M11](docs/milestones/M11_ACCEPTANCE.md) and the [game asset contract](docs/specifications/GAME_ASSETS.md) remain available.
> Earlier [M10](docs/milestones/M10_ACCEPTANCE.md) evidence and the [interchange capability matrix](docs/specifications/INTERCHANGE.md) remain available.
> Earlier [M9](docs/milestones/M9_ACCEPTANCE.md) and [M8](docs/milestones/M8_ACCEPTANCE.md) evidence is also available.
> Earlier [M7](docs/milestones/M7_ACCEPTANCE.md), [M6](docs/milestones/M6_ACCEPTANCE.md), [M5](docs/milestones/M5_ACCEPTANCE.md), [M4](docs/milestones/M4_ACCEPTANCE.md), [M3](docs/milestones/M3_ACCEPTANCE.md),
> [M2](docs/milestones/M2_ACCEPTANCE.md), [M1](docs/milestones/M1_ACCEPTANCE.md)
> and [M0](docs/milestones/M0_ACCEPTANCE.md) evidence remains available.

## What M15 adds

- Conservative fast rendering for ordinary solid vector leaves and fewer
  geometry allocations. Complex compositing stays on the general path.
- Viewport-virtualized large layer lists, with preserved search, selection,
  rename, drag source and undo behavior.
- Recovery cleanup when undo returns to a saved state, safer document
  replacement, and keyboard focus scopes for editor dialogs.
- Separate release audits, runtime notice inventory, installer checksums
  and Firefox/WebKit browser compatibility jobs.

See [M15 acceptance](docs/milestones/M15_ACCEPTANCE.md) for measured
performance, exact evidence and remaining platform/release gates.

## What M14 adds

- Separate browser product with a local project library, transactional
  revision-checked IndexedDB saves, independent recovery drafts, and
  portable EXDESIGN import/download.
- Installable web manifest, versioned offline application shell, storage
  usage/permission controls, and offline reload/edit/save.
- Same editor, schema 11, optional collaboration and 13 interface languages.
  No login or mandatory network service for local editing.

Build and run with `pnpm web:build` and `pnpm web:serve` (loopback port
1424). Deploy the complete `apps/web/dist/` at a dedicated HTTPS origin.
See [web deployment, support and storage boundaries](docs/specifications/WEB_PRODUCT.md).
Browser storage is not a backup; download important documents.

## What M13 adds

- Optional self-hosted collaboration service and desktop shared-document workbench.
- Owner/editor/viewer roles, revocable member keys, immutable version history,
  optimistic revision checks and explicit conflict reconciliation.
- Conservative three-way merge of independent ordinary leaf edits, with
  local-copy protection and downloadable historical versions.
- Core editing remains offline. Shared publication is explicit and independent
  of local saving; the service is not required for local documents.

See the [service setup and limits](docs/specifications/COLLABORATION.md).
This is revision-based collaboration, not live CRDT editing or managed hosting.

## What M12 adds

- Local automation workbench: import JSON command plans, preview exact artwork
  and changes, grant requested permissions, then apply in one undoable action.
- Install and reuse declarative plugin manifests without executable scripts.
- Local stdio MCP plan-preparation server and import-ready JSON responses.
  See the [connection guide](docs/specifications/AUTOMATION.md#mcp-connection-source-checkout).
- Explicit copy of visible-page context for external AI clients. No network,
  model account or unrestricted filesystem access is added to the editor.
- Retains schema 11 and all earlier document capabilities.

MCP does not control a running desktop process directly. Preview and approval
remain in the editor; the source server requires Node.js. No provider API
or plugin script runtime is bundled.

## What M11 adds

- Game asset workbench: select editable scene objects, register named sprites,
  slice equal grids, set crop regions and nine-slice insets, and preview stretching.
- Deterministic atlas packing with transparency trimming, padding, extrusion,
  exact pixel deduplication and optional generic rotation. Export 1×/2×/3× PNG
  atlases, manifests and optional loose sprites in a ZIP.
- Frame clips with ordering, frame rate, looping and playback; editable button,
  health bar and inventory grid presets.
- Phaser atlas and animation JSON, Godot 4 resources, Unity runtime import
  helper, Cocos plist and Unreal Paper2D descriptors. Phaser 3.90 runtime
  loading and animation playback were independently verified; other engine
  import/runtime verification remains separate.
- Schema 11 stores sprite and animation metadata with undo/redo, validation,
  source reference pruning and migration from schemas 1–10.

See [the game asset contract](docs/specifications/GAME_ASSETS.md) for limits.

## What M10 adds

- PSD v1 RGB8 and OpenRaster import/export with editable pixel layers, names,
  position, visibility, opacity, supported blends and explicit conversion reports.
  PSD imports preserve supported groups; complex Photoshop appearances use the
  file's saved composite when available. Exports rasterize vector/photo effects.
- PDF page-range import at a chosen resolution and single/multi-page image PDF
  export, with stable physical page sizes. PDF text and vectors become pixels.
  PDF.js workers, fonts, character maps, color profiles and image decoders are bundled.
- sRGB working/export colors, bounded ICC v2/v4 RGB matrix/TRC conversion,
  Display P3/Adobe RGB interpretation for untagged PSD/ORA pixels, source-profile
  provenance and an explicit opt-in for unsupported profile assumptions.
- Isolated group/frame compositing across native documents, components and SVG;
  schema 10 strictly migrates schemas 1–9, preserving existing M9 photo stacks.
- Native bounded file dialogs/atomic exports; imports open a new unsaved document
  and preserve the source file. PSD/ORA/PDF are exchange formats; save EXDESIGN
  to keep the complete editable EX Design document.

See the [M10 contract](docs/milestones/M10_PLAN.md) for format and color limits.
The supplied GIMP-generated fixtures exercise real application interchange;
Adobe Photoshop application runtime compatibility is a separate validation gate.
CMYK/high-bit-depth editing, print soft proofing, editable PDF text/vector objects
and preservation of Photoshop smart-object/adjustment internals are outside M10.

## What M9 adds

- Photo stack with independent, named adjustment layers: visibility, opacity,
  reordering, live preview, commit/cancel and full M8 effect controls per layer.
- Embedded editable raster sources with restore, release and PNG/JPEG source
  replacement while preserving scene placement, effects, masks and repair layers.
- Clone stamp and sampled healing brush, with separate sparse repair layers
  and merged sampling of source pixels and visible repairs.
- Shared tiled processing for committed PNG, SVG and preview, premultiplied
  opacity mixing, and schema 9 strict migration of schemas 1–8.
- Photo layers are scoped to the owning raster object. Original encoded-file
  retention, vector/nested smart documents, global backdrop adjustments,
  automatic content-aware filling and Photoshop smart-object compatibility are not implied.

## What M8 adds

- Non-destructive raster adjustments: brightness, contrast, exposure,
  hue/saturation, RGB balance, input/output levels, gamma and editable curves.
- Grayscale, inversion, Gaussian blur and sharpen with cross-tile sampling.
- Separate editable layer masks with reveal/hide, selection-based masks,
  inversion, density, visibility and brush/eraser editing.
- Sixteen layer blend modes, a live adjustment draft with compare/apply/cancel,
  bounded processed-tile caches, and consistent committed PNG/SVG output.
- Schema 8 strictly migrates versions 1–7. Source tiles remain unchanged.
  Photo adjustments are available after conversion to editable pixels.

## What M7 adds

- Editable sparse pixel layers (256 × 256 PNG tiles), direct vector rasterization,
  and conversion of imported images and legacy raster layers.
- Brush, pencil and eraser with color, size, hardness and opacity, with
  live previews and one undo step per stroke.
- Rectangle, ellipse and freehand lasso selection; move, clear, copy to layer,
  crop, and system clipboard copy/cut/paste as a pixel layer.
- Content-addressed tile resources, tile-aware rendering/culling, history,
  duplication, clipboard, archive persistence and recovery.
- Schema 7 strictly migrates versions 1–6. No new runtime dependency.
  See the acceptance record for verified 8K workflows and memory limits.

## What M6 adds

- Drag a prototype connection from a selected layer to another top-level frame.
- Configure click/tap, hover and frame delay triggers, navigation/back and instant,
  dissolve or slide transitions.
- Present a document-local flow from its start screen or a chosen frame;
  play, return and restart without modifying the design or its history.
- Inspect resolved geometry and styling, with copyable CSS snippets and JSON.
- Schema 6 with strict migration from versions 1–5; graph-aware duplicate,
  deletion and undo/redo. No new runtime dependency.

## What M5 adds

- Editable main components and linked instances with automatic source synchronization.
- Local property overrides, individual/all reset, detach and named variant switching.
- Searchable design library with color/number variables and shared text styles.
- Bind and update properties across the current document; all propagation is undoable.
- Schema 5 with strict migration from versions 1–4. Clipboard/SVG carry resolved artwork.

## What M4 adds

- Eight frame presets and custom/nested frame drawing.
- Horizontal/vertical auto layout, gap, four-sided padding, alignment and distribution.
- Fixed, hug and fill sizing, min/max, absolute positioning, and nested responsive constraints.
- Wrap adjacent selections in auto layout (Shift+A); drag to reorder flow children.
- Schema 4 with validated migration from versions 1–3. Layout and resolved geometry share undo history.

## What M3 adds

- Rich character ranges, bundled font selection, alignment, direction, line height and spacing.
- Linear and radial gradient fills with editable stops and canvas handles.
- Editable SVG exchange for a bounded, safe subset of vector artwork and embedded images.
- Schema 3 with validated migration from versions 1 and 2; older apps reject new files.

## What M2 adds

- Free-form pen with corner/cubic anchors, open and closed paths, and cancellable drafts.
- Editable anchors and control handles, smooth/corner conversion, segment insertion,
  deletion, keyboard nudging and contour opening/closing.
- Rectangle/ellipse conversion and CanvasKit union, subtract, intersect and exclude
  for adjacent closed vector siblings, with atomic undo.
- Compatible schema-2 save/reopen, with no additional runtime dependency.

## What M1 adds

- Line, arrow, triangle, polygon and star tools, plus a curve preset.
  Shift constrains geometry; Alt draws from the center. Polygon/star counts are
  creation settings. Free-form pen and node editing are now provided by M2.
- Combined selection resize/rotation, Alt-drag duplication, six alignments,
  equal-gap distribution, flips and batch layer ordering, with one-step undo.
- Rulers and page-owned guides, numeric guide positions, guide locking and
  object/guide/grid snapping. Ctrl/Meta temporarily bypasses snapping.
- Copy/Cut/Paste/Paste in place, preserving hierarchy and original image bytes.
  Native clipboard access occurs only on user commands. Browser fallback is
  disclosed; Cut preserves the source if the system clipboard write fails.
- Page rename/duplicate/reorder/delete; layer search, inline rename and drag/drop
  between containers without changing world geometry.
- Edit/View/context menus, multi-selection geometry/appearance fields, persisted
  view settings, and 13 complete locale catalogs with system-language selection.
- Document schema 2 with strict migration from genuine M0 files. The EXDESIGN ZIP
  container remains version 1. M0 cannot open newly saved schema-2 documents.

## Foundation retained

- A workbench with layers, inspector, tools, zoom/pan and selectable objects.
- Frames, groups, rectangles, ellipses, paths, text, PNG/JPEG images and a minimal
  raster-resource node in one document.
- Affine transforms, visibility, locking, fills/strokes, opacity and basic blends.
- Commands and gesture transactions with undo/redo and saved-revision tracking.
- Versioned `.exdesign` ZIP files, resource hashes and validated reopening.
- PNG export through the same scene renderer, without editor overlays.
- Bundled CanvasKit WASM and fonts, a software-rendering path and diagnostics.
- Native exact-path file dialogs, atomic saving, external-change detection and
  recovery snapshots; a portable browser adapter for development and testing.
- Black, gray, white and soft-white themes; persisted locale and panel preferences.

Implementation and validation are distinct. Consult the acceptance record for
what has actually been executed, on which platform and with which backend.

In this preview, **Automatic rendering on native macOS uses CanvasKit CPU**.
Explicit GPU mode remains available for target-machine investigation. The native
software-rendered Mac workbench and Linux GPU-surface editing flow have separate
evidence in the acceptance record.

## Workbench preview

![Editable M1 workbench](docs/screenshots/m1-workbench-gray.png)

The screenshot is the running editor with editable objects, not a design mockup.

## Run

Use Node 24 (minimum 22.13), the pnpm version pinned in `package.json`, and Rust
stable >=1.90 for desktop work. Install the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

The portable workbench opens at `http://127.0.0.1:1420`. For the native desktop:

```sh
pnpm desktop:dev
```

Dependencies are downloaded at install time. The built app bundles its runtime
WASM/fonts for offline use. Font packages and their redistribution licenses live
in `assets/fonts/`.

## Validate and package

```sh
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
cargo test --locked -p design-ex-native-services
cargo fmt --all -- --check
pnpm desktop:build
```

The **CI** workflow runs portable and native-persistence checks. A milestone
branch push or a manual dispatch starts
**Desktop build** for Windows x64, macOS ARM64/Intel and Linux x64 installer
artifacts. It does not publish a release. A successful build is not evidence of
native launch, physical GPU acceleration, signing/notarization or installation on
a clean machine.

## Architecture

| Area | Responsibility |
|---|---|
| `packages/document-model` | Serializable graph, validation and geometry |
| `packages/editor-core` | Commands, transactions and history |
| `packages/file-format` | EXDESIGN ZIP and resource validation |
| `packages/render-engine` | Read-only CanvasKit rendering/export |
| `apps/desktop` | Vue workbench and Tauri host |
| `crates/native-services` | Bounded atomic I/O and recovery |

The TypeScript editor is the only document authority. Vue owns presentation;
Rust owns native file operations. High-frequency interaction does not round-trip
through native IPC.

## Scope and next steps

M2 delivered pen/node editing and boolean operations; M3 adds rich typography,
gradients and SVG interchange. M4 adds responsive layout and M5 adds document-local design systems. M6 adds prototypes; M7–M9 add professional raster and photo editing; M10 adds bounded format interchange and color profiles. Later
milestones add interchange, game-asset workflows, plugins/MCP and collaboration. PSD support,
CMYK/high-bit-depth editing and real-time collaboration remain future work.

See [roadmap](docs/milestones/ROADMAP.md),
[product contract](docs/specifications/PRODUCT_SPEC.md),
[architecture](docs/architecture/ARCHITECTURE.md),
[file format](docs/specifications/FILE_FORMAT.md),
[handoff](docs/HANDOFF.md) and [contribution guide](CONTRIBUTING.md).

## License and branding

[Apache-2.0](LICENSE). Dependencies retain their own licenses; see
[third-party notices](THIRD_PARTY_NOTICES.md). Packaging uses the approved pinned EX Brand V2.4 assets recorded in
[assets/ex-brand/source.json](assets/ex-brand/source.json). Native package validation remains separate.
