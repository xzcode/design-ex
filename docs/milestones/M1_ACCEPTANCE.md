# M1 acceptance record

Date: 2026-11-30 (Asia/Taipei). Branch: `milestone/m1-vector`.
Version: `0.2.0-alpha.1`; Windows MSI `0.2.0.1`.

M1 implements the [everyday vector editing contract](M1_PLAN.md). The complete
local checks passed on the source prepared for the M1 implementation commit.
Native packaging/runtime evidence is tracked separately; pending native checks
below are not implied passes.

## Implemented workflow

Create shape/text/image artwork → multi-select, resize/rotate and cancel a gesture
→ align/distribute/flip → add page guides and snap to objects/guides/grid → organize
layers and pages → copy editable hierarchy and original images into another
document → save/reopen → export artwork without editing overlays.

The clipboard envelope uses the existing bounded, checksummed archive. It is not
a rendered image substitute. Cut preserves originals if the system clipboard
write fails. Browser local-copy fallback is disclosed. Text controls retain
native copy/cut/paste, and no clipboard reads run at startup or in the background.

## Local evidence

| Area | Verification | Status |
|---|---|---|
| Graph/model/commands/archive | Original cases plus M1 migration, guides, page history, world transforms, clipboard remapping/assets and async invalidation | 40 cases passed |
| Actual CanvasKit rendering | Existing offline rendering, image lifecycle, export and backend behavior | 8 cases passed |
| Pure shape and snap geometry | Reversed/centered geometry, thin lines, six-pixel tolerance, target priority/visibility | 8 cases passed |
| Clipboard adapters | Native write/read errors; browser explicit-local-copy behavior | 2 cases passed |
| Canvas interaction | Actual-pointer scenarios: shape modifiers, multi-transform, Alt-drag, snapping, ruler guides, nested selection | 6 cases passed in the final combined run |
| Workbench interaction | Arrangement, numeric/bulk edits, cross-window system clipboard, denied/corrupt clipboard, page/layer operations, M0 migration, guide export/save roundtrip, preferences/1024px layout | 6 cases passed in the final combined run |
| Input and integration regressions | Pending numeric drafts, Save with focus, affine rotation, focused Space activation and canvas panning | 3 cases passed in the final combined run |
| Original browser regression | Existing document/recovery/render/image/presentation workflows | 14 cases passed in the final combined run |
| Native persistence | Atomic replacement, bounded reads, recovery, exact-path/conflict checks and Unix symlink preservation | 5 Rust cases passed locally |
| TypeScript/build | Full workspace type checking and offline production bundle | Passed against the completed runtime implementation |
| Production CSP | Built production frontend with desktop CSP, no test hook or external runtime requests | 1 production-browser case passed |
| Locale coverage | 13 explicit M1 catalogs × 86 keys; placeholder equality | Passed; human linguistic review remains open |

Totals: **58 portable tests, 29 browser interaction/regression tests, 1 production
CSP test and 5 Rust persistence tests**. The final 29-case browser run passed in
1.4 minutes. Tests target behavior and data preservation; repeated platform
executions are not counted as additional unique cases. Rust formatting, native
smoke Python syntax and `git diff --check` also passed.

The numeric-input regression reproduced a real draft-loss bug: an unrelated
renderer status update replaced focused, uncommitted text with the old model
value. `CommitInput.vue` now lets the native control own its pending draft and
commits only through the existing command boundary. The regression also verifies
that Save first commits the focused value into the actual downloaded archive.

The strict GPU screenshot check isolates the displayed Skia canvas from editing
overlays. A failing capture was traced to 84 SVG ruler pixels with a maximum
one-channel-level difference; no artwork pixel differed outside the ruler. The
test keeps exact PNG-byte undo/redo assertions and does not manually redraw the
renderer or add pixel tolerance. See [the forensic record](M1_RENDERER_REGRESSION.json).

## Compatibility

Document schema 2 adds page guides. ZIP container version stays 1. The loader
checks the original document-byte hash, strictly validates the original schema-1
graph, then upgrades in memory. Every original resource is also verified before
live state is replaced. The fixture at
`tests/fixtures/m0-native-recovery.exdesign` is an unmodified M0 native recovery
archive with recorded provenance, image bytes, Unicode text and editable nodes.

M0 files remain loadable. Newly saved schema-2 files require M1; M0 rejects them
instead of silently dropping guide state. Page duplication creates fresh node
and guide IDs. Copy/Paste remaps node IDs and preserves resources.

## Native platform matrix

| Platform | Package build | Runtime evidence for M1 |
|---|---|---|
| Linux x64 | Pending fresh DEB/AppImage build | Extended production WebKit workflow pending: actual native clipboard, alignment, guide/page persistence, image bytes, process recovery and Cancel/Discard |
| macOS ARM64 | Pending fresh APP/DMG build | Bounded CPU startup/screenshot pending; menu/clipboard/dialog interaction remains manual |
| macOS Intel | Pending fresh DMG cross-build | Target-machine interaction remains unverified |
| Windows x64 | Pending fresh NSIS/MSI build | Target WebView2 interaction remains unverified |

The native smoke uses the production binary without the development test hook.
The Linux job requests software GL; browser WebGL uses SwiftShader. A GPU surface
or successful package does not establish physical-GPU performance.

## Retained findings and manual gates

- Native macOS Automatic remains CanvasKit CPU. Explicit GPU needs new runtime
  evidence before changing that policy.
- Linux's bounded final GPU presentation frame remains in place and is checked
  by the existing idle/pixel regressions.
- Native system-file dialogs, Windows and Intel Mac interactions, Mac clipboard
  and app-menu quit interaction, and the direct Cocoa Dock Quit prompt gap remain
  visible manual gates.
- Clean-machine installation, signing/notarization and approved EX branding are
  release work. The neutral development icon remains.
- M0's renderer benchmark and 30-minute soak remain historical measurements; M1
  did not rerun or relabel them as new stability evidence.
- The application has one active document/recovery slot. Browser development
  tabs share origin storage; production multi-document window/storage support is
  a later milestone.

## Scope boundaries

The curve tool creates a preset; professional pen/node editing and boolean
operations belong to M2. Rich typography, gradients and SVG interchange belong
to M3. Automatic layout, components, professional painting, PSD interchange and
collaboration retain their later phases. Existing rasterization remains limited
to supported adjacent page-root objects or a complete frame/group, preserving
the original compositing guardrails.
