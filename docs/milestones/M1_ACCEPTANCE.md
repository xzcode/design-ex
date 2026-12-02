# M1 acceptance record

Date: 2026-11-30 (Asia/Taipei). Branch: `milestone/m1-vector`.
Version: `0.2.0-alpha.1`; Windows MSI `0.2.0.1`.

M1 implements the [everyday vector editing contract](M1_PLAN.md). Implementation
commit: `b3a329cd2e142e71623b11c846890f3586ed6270`. Verification revision:
`653248e8b55ec33a8f9bd3a4b35f8cd5677cd7e9`, which changes only two test harnesses
and has identical application/package code. The [draft PR](https://github.com/xzcode/ex-design/pull/2)
is stacked on the open M0 branch. Automated checks are complete for the declared
scope; platform interaction and release limits remain explicit below.

## Source-matched CI

[Push CI 46365623845](https://github.com/xzcode/ex-design/actions/runs/46365623845)
and [PR CI 46365630565](https://github.com/xzcode/ex-design/actions/runs/46365630565)
passed on verification revision `653248e`: **58 portable, 29 browser and 1
production CSP cases**, plus **5 Rust persistence cases**, TypeScript, production
build and Rust formatting. Both browser runs passed without retries.

The earlier push run `46364469437` exposed an asynchronous test-read race after
file selection: it compared the new empty document before archive/hash validation
had finished; the retry and independent PR run passed. The corrected test waits
for exact full-document equality before comparing original asset bytes and export
pixels. No arbitrary sleep or weaker data assertion was added.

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
| Linux x64 | DEB/AppImage passed | Production WebKit workflow passed in 17.208 s: actual system clipboard, alignment, guide/page persistence, original image bytes, new-process recovery and Cancel/Discard |
| macOS ARM64 | APP/DMG passed | Process remained alive for 20.65 s; fresh screenshot visibly shows the CPU grid/rulers and a fully fitted window. Menu/clipboard/dialog interaction remains manual |
| macOS Intel | DMG cross-build passed | Target-machine interaction remains unverified; its 5 Rust cases ran on the ARM build host |
| Windows x64 | NSIS/MSI passed | 4 applicable Rust cases passed; target WebView2 interaction remains unverified |

All four jobs in [Desktop/native run 46365623899](https://github.com/xzcode/ex-design/actions/runs/46365623899)
passed for verification revision `653248e`. Detailed source/artifact provenance,
runtime assertions and platform limits are in [native validation](M1_NATIVE_VALIDATION.json).
The unchanged raw reports are [Linux](M1_NATIVE_LINUX.json) and
[Mac ARM64](M1_NATIVE_MACOS_ARM64.json); actual screenshots show
[Linux M1 editing](../screenshots/m1-native-linux.png),
[new-process restoration](../screenshots/m1-native-linux-restored.png) and
[Mac CPU startup](../screenshots/m1-native-macos-arm64.png).

The first Linux run reached a text control below the inspector's first viewport,
where WebKit Element Click did not scroll the nested panel. The harness now
scrolls the control into view before real WebDriver click/key input. The original
failure and successful rerun have the **same native binary SHA-256**. No direct
input-value assignment or synthetic typing event bypasses the workbench.

The native smoke uses the production binary without the development test hook.
The Linux job requests software GL; browser WebGL uses SwiftShader. A GPU surface
or successful package does not establish physical-GPU performance.

## Preview installers

Six files were downloaded from the same verified build, checked against GitHub's
artifact ZIP SHA-256 values, checked for ZIP CRC errors and hashed individually.
The [installer manifest](M1_INSTALLERS.json) records original archive names,
normalized download filenames, exact sizes and SHA-256 values; a plain
[checksum list](M1_INSTALLERS.sha256) is also available.

| Target | Verified GitHub artifact | Contents |
|---|---|---|
| macOS Apple Silicon | [ARM64 build](https://github.com/xzcode/ex-design/actions/runs/46365623899/artifacts/15352826679) | DMG |
| macOS Intel | [x64 build](https://github.com/xzcode/ex-design/actions/runs/46365623899/artifacts/15352581486) | DMG |
| Windows x64 | [Windows build](https://github.com/xzcode/ex-design/actions/runs/46365623899/artifacts/15351973214) | NSIS EXE and MSI |
| Linux x64 | [Linux build](https://github.com/xzcode/ex-design/actions/runs/46365623899/artifacts/15351898633) | DEB and AppImage |

These are preview artifacts retained by the workflow for 14 days. No public
release was created. Developer ID/Windows release signing and notarization remain
unconfigured; this statement does not assess an ad-hoc Mac signature.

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
