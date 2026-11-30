# M0 acceptance record

Date: 2026-11-30. Branch: `milestone/m0-foundation`.
Status: implementation and verification in progress; native platform acceptance
must be updated from observed results, never inferred from build configuration.

## User workflow

Create a document → add frame, vectors, text and an image → change geometry/style
and layer order → undo/redo → save EXDESIGN → close/reopen → continue editing →
export PNG. The saved/reopened document must retain editability and original
image resources. Export excludes grid, selection handles and editor chrome.

## Evidence matrix

| Area | Evidence | Status |
|---|---|---|
| Document graph and commands | Focused portable unit tests | Pending integrated run |
| ZIP/resource round trip and rejection paths | Portable codec tests | Pending integrated run |
| Rust atomic save/grants/recovery | `cargo test -p design-ex-native-services` | Passed locally, 5 tests |
| Rust formatting | `cargo fmt --all -- --check` | Passed locally |
| Vue/TypeScript integration | `pnpm typecheck` | Pending |
| Production browser build | `pnpm build` | Pending |
| Browser editing/save/reopen/export | Playwright | Pending |
| CanvasKit forced CPU | Actual rendered fixture/export | Pending |
| CanvasKit WebGL | Actual context/renderer string and output | Pending |
| Context loss and recovery | Forced loss plus observable recovery | Pending |
| Resource disposal | Repeated lifecycle and memory/caches | Pending |
| Four themes and language preference | UI integration test | Pending |
| 1K/10K scene benchmark | Recorded machine/result | Pending |
| 4K/8K bitmap scenario | Recorded image/render result | Pending |
| 30-minute stability | Native target session | Pending |

## Platform matrix

| Platform | Package build | Native launch | GPU/CPU rendering | Native open/save/recovery |
|---|---|---|---|---|
| Linux x64 | Pending; local GTK/WebKit dev libraries unavailable | Pending | Pending | Rust I/O tests only |
| Windows x64 | Pending CI run | Pending | Pending | Pending |
| macOS Apple Silicon | Pending CI run | Pending | Pending | Pending |
| macOS Intel | Pending CI run | Pending | Pending | Pending |

Local native persistence validation: Debian 13 x64; Rust 1.100.1. `cargo check --locked -p design-ex-desktop` reached native dependency builds and
failed because `glib-2.0.pc`/GTK/WebKit development libraries are missing. Standard local
installation of GTK/WebKit dev libraries failed because this runtime has no root
or sudo access. This limits full native GUI compilation here; it is not a graphics
engine failure. Desktop-build workflow is ready to run on OS-specific CI runners.

## Acceptance rules

- Unit tests do not establish GUI behavior; browser tests do not establish native
  WebView behavior; WebGL context existence does not prove physical GPU use.
- The branch remains a technical preview until essential native results are known.
- M0 proves a raster resource node, not professional painting/color management.
- Main-language coverage can pass while additional translations still need human
  review; record both dimensions.
- Official EX brand asset and public signing/release are separate outstanding
  delivery decisions, not substituted by a guessed logo.
