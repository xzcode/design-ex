# M0 acceptance record

Date: 2026-11-30 (Asia/Kuala_Lumpur). Branch: `milestone/m0-foundation`.
Version: `0.1.0-alpha.1`. [Review PR](https://github.com/xzcode/design-ex/pull/1).

**M0 is available as a working technical preview. Remaining manual platform gates stay open.**
The portable editing and persistence workflow has been executed; native desktop
builds and native WebView behavior are recorded separately below.

## Demonstrated user workflow

Create a document → draw frame/vector/text → import an original PNG → edit
properties and layer order → drag, cancel, undo and redo → save EXDESIGN → open
the saved archive → continue editing → export PNG. Automated browser validation
compares the reopened graph and image bytes, not just whether buttons exist.

Additional cases cover a second page, converting a top-level vector selection
into a raster layer and undoing back to editable objects, cancelling a focused
text edit, saving with focus inside the text editor, corrupt-file rejection,
and recovering a prior session. Renderer/export output is checked with pixels.

## Evidence matrix

| Area | Observed evidence | Result |
|---|---|---|
| Graph, coordinates, commands, archive | 24 focused portable core tests | Passed |
| Actual CanvasKit CPU rasterization | 8 geometry/render tests using shipped WASM | Passed |
| Native atomic save/grants/recovery | 5 Rust cases; also executed by OS build jobs | Passed |
| Rust formatting | `cargo fmt --all -- --check` | Passed |
| Vue/TypeScript | `pnpm typecheck` | Passed |
| Production assets | `pnpm build` | Passed; offline WASM/fonts bundled |
| Main browser workflow | 8 UI cases, rerun together with the 6 renderer/image/presentation cases | Passed |
| Rendering/browser context lifecycle | 2 actual Chromium cases | Passed; SwiftShader WebGL |
| 4K/8K mixed image/vector scenes | 2 browser cases, each CPU + WebGL | Passed |
| Displayed GPU pixels and idle behavior | 2 browser regressions for text edit/undo/redo and bounded final-frame scheduling | Passed; no idle render loop |
| Production desktop CSP | Real built bundle served with native CSP | Passed; no CSP violations, runtime external requests or test hooks |
| Four themes/panel persistence | Browser interactions and screenshots | Passed |
| 13 language catalogs | 159 keys each; missing/unknown/placeholder errors = 0 | Passed coverage; human linguistic review remains separate |
| 1K/10K renderer baseline | `M0_RENDERER_BENCHMARK.json` | Recorded; see qualifications below |
| 30-minute renderer stability | `M0_BROWSER_SOAK.json`; 17,994 frames and 6 renderer lifecycles | Passed this workload; source hashes unchanged; qualifications below |
| Linux native WebKit workflow | Production release binary; editing/pixels, recovery and three process lifecycles | Passed, including Close → Cancel/Discard |

The portable test count is **32** across five files. The Rust count is **5**;
running these on several OSes does not create additional unique tests. On source
`6ee797acfca21fd5f9706ef7e173b86a14af9f18`, [CI run
46355471311](https://github.com/xzcode/design-ex/actions/runs/46355471311)
passed all **14** browser cases together, the additional **1** production-CSP
case, portable tests, type checking, production build and Rust checks.

## Performance and image evidence

The baseline uses 1,000 × 700 CSS pixels, DPR 1, all objects visible, 20 warmup
frames and 60 measured pan frames in headless Chromium 158 on a Linux container.
It measures renderer/frame-loop behavior, not a guarantee of physical display
refresh, native desktop input latency or performance on the user's computer.

| Objects | Backend | Mean render time | P95 render time | Observed loop FPS |
|---|---|---:|---:|---:|
| 1,000 | CanvasKit CPU | 7.96 ms | 11.30 ms | 59.48 |
| 1,000 | WebGL / SwiftShader | 6.73 ms | 14.50 ms | 58.07 |
| 10,000 | CanvasKit CPU | 69.18 ms | 104.00 ms | 14.37 |
| 10,000 | WebGL / SwiftShader | 49.59 ms | 63.10 ms | 19.90 |

10K remains a stress baseline requiring optimization. The renderer includes
viewport culling and bounded caches but this scene deliberately keeps all objects
visible. Do not describe the 1K result as a 10K/100K performance guarantee.

4,096² and 8,192² PNG fixtures were lazily decoded, combined with vectors and
exported as a bounded thumbnail, with pixel checks and memory diagnostics on both
backends. This proves large image ingestion/composition, not a professional tile
painting engine or a full-size 8K export stress test.

Raw reports:

- [Renderer baseline](M0_RENDERER_BENCHMARK.json)
- [Image and context validation](M0_RENDERER_VALIDATION.json)
- [Browser stability run](M0_BROWSER_SOAK.json)

### Continuous renderer run

The 30-minute run completed in 1,800,035.1 ms with 17,994 frames and no uncaught
errors. Its 1,000-object scene mixes 800 shapes, 100 paths, 99 text nodes and one
bitmap. It pans/zooms at 10 Hz, edits text every 10 seconds and paths every 30
seconds, and creates a fresh renderer/canvas with alternating CPU/WebGL backends
every five minutes. The four recorded renderer/model source hashes were unchanged
throughout the run.

Path/paragraph/image cache counts stayed at 100/99/1. All test canvases and fallback
canvases were removed on final disposal. Post-GC JavaScript heap samples ranged
from 20.234 to 20.783 MiB. WASM heap **capacity** stayed at 128 MiB through minute 24,
grew once to 153.625 MiB at the minute-25 CPU reconstruction and stayed there to
completion. This is a bounded-workload stability result, not proof that every
workload is leak-free or that native hardware GPU behavior is validated.

## Platform matrix

Final runtime source: `6ee797acfca21fd5f9706ef7e173b86a14af9f18`.
[Desktop build and native validation run 46355471292](https://github.com/xzcode/design-ex/actions/runs/46355471292)
passed all four platform jobs. Full job/artifact identifiers, raw reports, screenshot
observations and the ARM64 DMG checksum are in
[M0_NATIVE_VALIDATION.json](M0_NATIVE_VALIDATION.json).

| Platform | Package build | Native launch/render | Native open/save/recovery |
|---|---|---|---|
| macOS Apple Silicon | APP/DMG built; DMG downloaded and verified | Passed 20.06-second launch; fitted window, software-backend badge and actual grid visually verified | Rust I/O passed; interactive editing/dialogs/manual quit review pending |
| macOS Intel | DMG built by cross-compilation | Pending target-machine check; automatic mode uses CPU | Rust cases ran on ARM build host; target runtime/dialogs pending |
| Linux x64 | DEB and AppImage built | Passed actual WebKit drawing, rasterization, Unicode edit/undo/redo pixels and fit geometry on a GPU surface | Recovery IPC, actual file bytes, corrupt-write preservation, process restart, Cancel/Discard and next empty launch passed; system file dialogs pending |
| Windows x64 | NSIS EXE and MSI built | Pending actual WebView2 interaction | 4 applicable Rust cases passed; system dialogs/manual runtime pending |

The Rust suite has five unique cases; its symlink case applies to Unix only.
Windows MSI uses numeric installer version `0.1.0.1`, preserving application
version `0.1.0-alpha.1`.

### Native findings and resulting behavior

Linux WebKit initially presented GPU edits one frame late. A bounded final GPU
submission resolved the observed stale text and geometry; continuous interaction
still coalesces to one draw per animation frame and idle stops. Native pixel and
window-lifecycle checks passed in 14.32 seconds on the final runtime source.

The macOS CI GPU surface initialized without visibly drawing the grid. **Native
macOS Automatic mode therefore uses CanvasKit CPU for this preview.** The final
software-rendered workbench and grid were visually checked. Explicit GPU mode
remains available for target-machine validation; macOS hardware-GPU correctness
and performance remain open. Earlier GPU evidence is preserved in the native
validation record rather than silently reclassified as a pass.

The startup window now fits the monitor work area. Explicit Discard clears the
recovery file before closing, while Cancel preserves both the document and its
recovery. The macOS app-menu Quit/Cmd+Q implementation routes through the same
close decision; direct menu interaction still needs manual confirmation.

Local native persistence was tested on Debian 13 x64, Rust 1.100.1. Full local
GUI compile cannot run without GTK/WebKit development packages; installing them
requires unavailable host privileges. CI supplies supported native build hosts.
This environmental limitation is distinct from an application build failure.

## Known M0 boundaries

- One active document and recovery slot; native single-instance startup prevents
  competing desktop processes. Multiple-document windows/tabs are later work.
- Path tool creates the initial normalized path primitive. A full pen/node editor,
  boolean operations, guides, snapping and advanced typography are later phases.
- Rasterization is reversible through undo and supports adjacent top-level objects
  with normal blending. It rejects unsupported nesting/blends instead of silently
  changing appearance. Raster layers are image-backed, without a professional brush.
- Archive v1 uses JSON and original resources, with explicit memory/file budgets.
  Worker serialization, incremental storage and preview thumbnails are later work.
- Browser WebGL validation uses **SwiftShader**. The Linux native smoke requests
  software GL separately. Neither establishes physical-GPU performance.
- macOS Dock Quit remains a direct Cocoa termination path outside the save prompt.
  Recovery is debounced; it is not a guarantee that the final in-flight edit was
  written. This exit-path gap remains a stable-release gate alongside native
  dialog and clean-machine installation checks.
- Development icon is explicitly temporary; the agreed EX brand asset is not
  replaced by a guessed design. There is no public signed/notarized release yet.

## Completion rule

A compile result is not a native launch result. A native launch alone does not
prove all tools/dialogs. A WebGL surface alone does not prove physical GPU use.
Keep the draft and rendering decision provisional until remaining platform gates
are reconciled, and carry each unresolved item into HANDOFF rather than silently
marking M0 fully accepted.
