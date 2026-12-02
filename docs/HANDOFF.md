# Design EX handoff

Milestone: M14 web product. Branch: milestone/m14-web-product.
Version: 0.15.0-alpha.1. Date: 2026-12-02.
See [M14 plan](milestones/M14_PLAN.md), [web product contract](specifications/WEB_PRODUCT.md)
and [M14 acceptance](milestones/M14_ACCEPTANCE.md). No master merge or public release.

## M14 contract

Schema 11 is unchanged. A dedicated Vite web mode and separate static build
enable the origin-scoped IndexedDB project library with atomic metadata/archive
transactions and revision compare-and-swap. Independent session drafts prevent
cross-tab recovery overwrites. Download does not clear dirty state; local
save is independent of shared publication. Recovery opens an unsaved copy.
Project storage can be evicted; request persistence and download backups.
The offline shell caches only a verified list of packaged static resources,
not user documents/API responses. New versions wait for old tabs to close.
Desktop and ordinary browser preview retain existing save/recovery behavior.

Key paths: apps/desktop/src/{WebProjectsDialog.vue,web-workspace.ts,web-runtime.ts},
scripts/{prepare-web,serve-web}.mjs, playwright.web.config.ts, and
tests/m14-web-product.spec.ts. Run pnpm web:build, pnpm web:serve and
pnpm web:test. Artifact apps/web/dist/ is deployable at an HTTPS origin root;
no public deployment performed. M13 completed all cloud CI and desktop jobs.

## M13 contract

Schema 11 is unchanged. The optional Node collaboration service validates
EXDESIGN uploads and stores immutable revision archives plus actor/parent/hash
and change summaries. Owner/editor/viewer keys are random; persist hashes only.
All writes are serialized with role and expected-head checks. The client
explicitly creates/joins, fetches, reviews, reconciles and publishes. Three-way
merges are conservative for independent ordinary leaf edits; complex or
concurrent same-node/structural changes are rejected. Applying a reviewed copy
resets local history and creates an unsaved document; local files are not
overwritten. Tokens and shared session state are memory-only. The service
binds loopback and requires a trusted HTTPS reverse proxy for remote access.

Key paths: apps/collaboration/src/{store,http,main}.ts,
packages/document-model/src/collaboration.ts, apps/desktop/src/{CollaborationDialog.vue,collaboration.ts}.
Build with pnpm collab:build and run with pnpm collab:serve. The core
desktop still works offline. M12 completed all cloud CI and desktop jobs.

## M12 contract

Document schema remains 11. Automation plans and manifests use an independent
version-1 JSON protocol. The portable model validates strict bounded commands
and manifests; a detached Editor executes them using ordinary validated commands.
An immutable, single-use review is tied to the original editor, document,
revision, page and selection. Only an explicit permission grant publishes
the exact reviewed snapshot in one history entry. Protected/cross-page objects
and over-budget edits are rejected. Game and prototype dependency removal is
reported. Installed manifests live in local preferences; each execution is
authorized independently. The stdio MCP server returns import-ready JSON
only; the user transfers plans into the editor. No live MCP control, arbitrary
script runtime, hosted model, or networking is introduced.

Key files: packages/document-model/src/automation.ts,
packages/editor-core/src/automation.ts, apps/desktop/src/AutomationDialog.vue,
scripts/design-ex-mcp.mjs and scripts/check-mcp.mjs. Native M12 smoke uses
the production UI without adding IPC commands. M11 formatting follow-up
passed all CI and desktop jobs.

## M11 contract

Schema 11 adds optional document game metadata. Sprite sources reference
editable scene nodes; frame clips reference sprite IDs. All mutations use the
editor history and deletion prunes dependent frames atomically. Whole-source
or bounded integer crop regions resolve against committed render bounds.
GameAssetDialog handles registration, grid slicing, nine-slice guides and
stretch preview, frame playback and engine export configuration.
Game workflow rendering uses committed RGBA tiles with existing renderer
effects and clipping. Deterministic MaxRects packing and exact-byte
deduplication live in portable file-format code. Engine-specific adapters
emit ZIP artifacts, not live engine editor projects. Phaser 3.90 runtime
verification uses an independently obtained engine build, not a shipped
dependency. Remaining native/engine validation is recorded separately.

## M10 contract

Schema 10 adds optional document color settings/provenance and group/frame
isolation. Working RGB values remain sRGB. Bounded RGB matrix/TRC ICC conversion
is explicit; source policy is metadata-only and undoable. Imported PSD/ORA/PDF
files become a new unsaved document only after validation/conversion succeeds
and the existing unsaved-work choice is resolved. Original paths gain no direct
save grant. Renderer isolation also survives components and SVG.

Portable PSD/ORA adapters exchange bounded RGBA or PNG layers through typed
intermediate structures. The desktop adapter builds canonical editable tiles;
exports use the same renderer and report rasterization/merged fallbacks when
backdrop semantics cannot survive independent pixel layers. PDF uses bundled
PDF.js 6.5.438 rendering resources; PDF export writes ICCBased raster pages with
soft alpha and 96 CSS px/in physical sizing. No PDF scripts or link actions
are connected to the workbench. PDF text/vector editing, PSD smart internals,
CMYK/high-bit-depth editing and soft proofing remain outside the matrix.

Main new paths: packages/file-format/src/{psd,openraster,pdf,color-profile}.ts,
packages/document-model/src/color.ts, apps/desktop/src/{interchange,pdf-exchange}.ts,
the import/report/color dialogs, tests/m10-*.spec.ts and generated GIMP fixtures.
New PDF assets are copied by scripts/prepare-assets.mjs; never add a runtime CDN.

## M9 contract

Schema 9 adds optional photo metadata to an editable raster node. Independent
named repair layers use matching sparse grids; independent adjustment layers
carry full M8 effect parameters, visibility and opacity. Rendering composites
raw pixels and repairs, evaluates base effects and ordered adjustments, then
applies the owner mask and outer scene blend/opacity. Source snapshots are
embedded matching grids; editing, restoring and replacing the source preserve
outer scene geometry and the other photo layers. Clone/heal sample the
immutable pre-stroke raw composite when painting a repair layer. The editor
remains the single history authority. All grids participate in reference
validation, remapping, pruning, history, archive and scene clipboard.
See M9 plan for scoped-layer, memory and source-object limitations.

## M8 contract

Schema 8 adds optional imageEffects and mask to editable raster layers.
Adjustments are fixed-order per-layer sRGB parameters. The processor evaluates
color transforms, input/output levels, gamma, master curve, grayscale/inversion,
Gaussian blur, sharpen, then mask coverage. Neighbor halos are sampled from
source tiles; blur uses premultiplied RGBA. Source PNGs are immutable.
Masks use sparse alpha hidden coverage with inversion/density/enable and
independent paint drafts. Asset reference discovery, clipboard remap, crop,
archive validation and component asset overrides include mask resources.
The Adjustments subpanel uses a transient preview; Apply commits one undo
operation, Cancel drops it, and export/save use committed state. Sixteen Skia
blend modes are available across scene layers. Processed images and decoded
tile buffers have bounded caches. SVG flattens the committed effects/mask
to embedded PNG tiles; EXDESIGN keeps editable parameters.

## M7 contract

Schema 7 stores optional raster grid metadata on raster nodes. Tiles are 256px
straight-RGBA, content-addressed lossless PNG resources; missing tiles are
transparent. Legacy raster nodes retain their assetId until converted. All
asset reference traversal (validation, pruning, clipboard, duplication and
component asset override groups) includes tile references. Drafts contain only
changed tiles; renderer previews them without mutation. Pointer-up encodes and
publishes one history entry after revision checks. The pixel workspace has
brush/pencil/eraser, rectangular/elliptical/lasso masks, move, clear, copy, crop,
and clipboard selection transport. Rasterization exports bounded RGBA tiles
from Skia; image conversion decodes the source once and streams tile regions.
M7 tests reproduced a correct 8192 px thumbnail and sparse transparent
layer/painted edge. Native acceptance remains independently tracked.

## M6 contract

Schema 6 adds an optional document-local prototype graph. Top-level frames are
screens; source layers are within a screen. Click/tap, hover and frame delay
trigger navigation/back; instant, dissolve and slide transitions use bounded
durations. Editor commands validate and freeze the graph, preserve it in history,
prune invalid references after structural changes and remap duplicated links.
Clipboard/SVG remain detached artwork. Preview uses a separate session and
a clipped rendering snapshot; never changes editor selection, design or undo.
Inspect exposes resolved geometry and CSS/JSON snippets, not a website generator.
See M6 plan for detailed scope and limits. Prior native and raster gates remain.

## M5 contract

Schema 5 adds optional designSystem catalog, component definitions, instanceOf,
componentLink (source identity and override groups) and property bindings.
Source trees are editable frames; linked instances are materialized scene trees.
Editor.change captures explicit overrides, resolves library values, measures and
arranges layout, reconciles source topology with instances, and reflows again.
Validate the complete graph before committing; undo/redo restore exact snapshots.
Metadata-only catalog changes also enter history. Root transform/placement and
visibility/lock remain independent; reset removes explicit override groups.
No nested instances in masters or cross-document library dependencies. Clipboard
exports detached resolved artwork, while duplicate instance stays linked.
Variant switches match unique sibling name/type paths, never ambiguous matches.
M4 portable and desktop/native CI succeeded. Keep prior large-raster reliability
and historical manual platform gates visible.

## M4 contract

Schema 4 adds optional layout, layoutItem, constraints to nodes. A pure TypeScript
bottom-up measure / top-down arrange solver in document-model/layout.ts is invoked
by Editor.change before the immutable document revision is committed. Resolved
geometry is stored and rendered normally; undo/redo/replace use exact snapshots.
Auto layout supports horizontal/vertical flow and fixed/hug/fill, min/max, padding,
gap, align/distribution, absolute children and free/absolute frame constraints.
Layout metadata is not represented in SVG. See the M4 contract for precedence,
limits, and cycle-breaking. M3 cloud portable and native build jobs succeeded,
but prior local 8192 px regression and historical manual platform gates remain.

## M3 contract

Schema 3 stores normalized fill gradients, paragraph format, sparse UTF-16 character runs
and optional path fill rule. Deep-freeze nested style objects. All modifications remain
editor commands; gradient drags are one transaction. Font selection is limited to bundled
families with fallback. SVG is a safe editable subset, not universal interchange; import
uses detached XML parsing/strict whitelists, with no network or code execution.
Native SVG file dialogs use bounded reads and atomic writes. Keep M2's native smoke
recovery predicate independent of M1 fixtures. Retain unresolved platform gates.

## M2 contract

The transient editable contour model lives in document-model/editable-path.ts;
the persistent representation remains normalized SVG path data, schema 2.
Editor commands perform conversion, anchor editing and atomic boolean replacement.
CanvasKit PathOps operate in the common parent coordinate system; winding holes
remain editable. Pen drafts and node handles are workbench overlays, not document
nodes. M2 has single-anchor editing and destructive same-parent adjacent closed
vector booleans; arcs/ellipse conversion uses cubic approximations. See the M2
contract for keyboard behavior, style policy and rejection rules.

## Architecture

TypeScript owns document schema 11 and all command/history state. Vue presents
that editor; CanvasKit reads it. Rust manages native dialogs, exact-path grants,
conflict-aware atomic saves and recovery. The EXDESIGN ZIP container remains
version 1. Files and clipboard fragments share strict archive/resource validation.
Core editing needs no account, server or runtime CDN.

## M1 implemented contract

- New shape tools serialize normalized path nodes; polygon/star counts are creation
  settings. The curve tool is explicitly a preset. Professional pen/node editing
  and booleans are implemented in M2.
- Multi-selection resize/rotation uses original world transforms and top-level
  selected roots. A gesture is one undo; Escape restores geometry and selection.
  Alt-drag duplicates at the first actual movement and joins that transaction.
- Alignment uses the world AABB union for multiple roots, or the parent frame AABB
  for one direct frame child. Distribution equalizes edge-to-edge gaps and anchors
  the outer objects. Flips preserve the selection center.
- Guides belong to pages, use world-axis coordinates and participate in history,
  duplication, save and recovery. Rulers, guide handles and snap indicators are
  UI overlays excluded from exports. Guide visibility/locking are view preferences.
- Smart snapping uses six CSS pixels regardless of zoom. Object edges/centers,
  guides and a 20-unit grid are separately selectable. Visible locked objects are
  targets; hidden content and selected subtrees are excluded. Ctrl/Meta bypasses.
- Clipboard fragments preserve hierarchy and original image resources. Paste
  remaps IDs and checks async document/revision/page/transaction stability. Cut
  deletes only after an OS write succeeds and its source selection is unchanged.
  Browser memory fallback is disclosed and preserves Cut originals.
- Pages can be renamed, duplicated, reordered and deleted (minimum one). Layer
  search includes matching descendants and ancestor context. Reparenting and
  ordering are commands, preserving world transforms and rejecting cycles/locks.
- Native WebKit clipboard menu availability is handled through beforecopy/cut/paste
  and actual clipboard events. Text inputs keep native behavior. Actual macOS
  menu interaction remains a separate manual gate.

## Main paths

| Path | Responsibility |
|---|---|
| `packages/document-model` | Schema, graph validation, geometry, shape creation, pure snapping |
| `packages/editor-core` | Immutable command authority, history, selection/page/guide commands |
| `packages/file-format` | Bounded ZIP and original-byte checksums, strict legacy migration |
| `packages/render-engine` | Read-only CanvasKit backend, PNG export, offline resource lifecycle |
| `apps/desktop/src` | Vue workbench, interaction overlays, clipboard envelope, adapters |
| `apps/desktop/src-tauri` | Native host and restricted clipboard/plugin capabilities |
| `crates/native-services` | Atomic filesystem primitives and recovery |
| `tests/fixtures/m0-native-recovery.exdesign` | Genuine original M0 archive and resource fixture |
| `docs/milestones/M1_ACCEPTANCE.md` | Executed M1 evidence and remaining platform gates |

## Compatibility and persistence

Validate the original document-byte hash before parsing/migrating schema 1.
Validate the original graph before adding guide defaults and verify every
original resource before replacing live state. New saves use
schema 11; M0–M10 reject these documents rather than silently dropping new data. The
container version stays 1. Transport details are in
[the file format](specifications/FILE_FORMAT.md) and
[decision 0004](decisions/0004-m1-guides-and-clipboard.md).

The native single-instance plugin protects one active document/recovery slot.
Browser development tabs share an origin-level recovery slot; multi-document
windows and a production web persistence model are later milestones. Native
clipboard text survives document replacement independently of recovery.

Only an opened/saved exact path is granted for direct subsequent document save.
A remembered path from another process requires a dialog. External changes require
Save As/reload handling without discarding current work. Native handlers perform
signature/size checks; the frontend validates the complete archive before replacing
the document. Handle dialog cancellation distinctly from success. Save/recovery
jobs remain serialized and guarded by revision/epoch.

## Rendering and exit carryover

Automatic rendering on native macOS resolves to CanvasKit CPU. Explicit GPU mode
remains available for target-machine investigation; M0 observed a GPU surface
initialize without visibly presenting its first grid. Other platforms retain GPU
selection with software fallback. Do not remove this policy without new evidence.

On-demand GPU rendering coalesces continuous edits to one draw per frame and
submits one final identical frame after the latest invalidation. It then stops.
This fixes the observed Linux WebKit stale-presentation issue without an idle
render loop. M1 retains this mechanism and its regression checks.

Main-window Close preserves work on Cancel and awaits recovery deletion before
Discard destroys the window. macOS app-menu Quit/Cmd+Q route through that request.
Direct Cocoa Dock Quit and OS termination remain outside the prompt path; a
debounced recovery snapshot does not guarantee the final in-flight edit. Manual
quit-menu interaction, native system-file dialogs, clean installation,
signing/notarization and platform installation with the approved EX artwork remain open release gates.

The M0 30-minute renderer soak and 1K/10K measurements remain historical evidence.
They have not been relabelled as an M1 stability or hardware-performance result.

## Verification and packaging

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
pnpm test:production
cargo test --locked -p design-ex-native-services
cargo fmt --all -- --check
pnpm desktop:dev
```

The Desktop build workflow runs on M0/M1/M2/M3/M4/M5/M6/M7/M8/M9/M10/M11/M12/M13/M14 feature-branch pushes or manual dispatch.
It creates Windows x64 EXE/MSI, macOS ARM64/Intel DMG and Linux x64 DEB/AppImage
artifacts, plus native Linux and Mac ARM64 evidence. No public release is created.
MSI numeric version `0.15.0.1` maps to application version `0.15.0-alpha.1`.
Keep exact JS/Rust clipboard-manager versions aligned at 2.5.0 and preserve the
existing Tauri 2.12 framework line; the clipboard capability grants only text read
and text write.

## Next phase

M15: stable release. Review performance, file compatibility, schema migration,
accessibility, native install and signing/notarization, browser support matrix,
error/recovery UX, distribution and release evidence. Preserve optional
collaboration, local-first operation and explicit automation authorization.
