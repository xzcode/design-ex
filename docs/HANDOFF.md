# Design EX handoff

Milestone: M0 foundation. Branch: `milestone/m0-foundation`.
Version: `0.1.0-alpha.1`. Date: 2026-11-30.

## Architecture established

TypeScript owns the version-1 document and command/history state. Vue presents
that editor; CanvasKit reads it. Rust manages native dialogs, exact-path grants,
conflict-aware atomic saves and an app-owned recovery snapshot. ZIP serialization
and semantic validation are portable. There is no account/server/CDN requirement.

## Main paths

- `packages/document-model`: schema, graph validation, coordinates and picking.
- `packages/editor-core`: commands, transactions, undo/redo and save revisions.
- `packages/file-format`: strict versioned ZIP and resource verification.
- `packages/render-engine`: CanvasKit backend and offline resource lifecycle.
- `apps/desktop/src`: Vue workbench and portable/native adapters.
- `apps/desktop/src-tauri`: Tauri entrypoint and bounded native command surface.
- `crates/native-services`: testable filesystem primitives.
- `docs/milestones/M0_ACCEPTANCE.md`: current evidence and remaining gates.

## Native API

All calls use `invoke` from `@tauri-apps/api/core`:

| Command | Arguments | Result |
|---|---|---|
| native_open_document | none | `{path,name,bytes}` or null on cancel |
| native_save_document | `{path: string|null, bytes: number[], suggestedName?: string}` | saved path or null |
| native_import_image | none | `{path,name,bytes}` or null |
| native_export_png | `{bytes: number[], suggestedName?: string}` | saved path or null |
| recovery_save | `{bytes: number[]}` | void |
| recovery_load | none | byte array or null |
| recovery_clear | none | void |

The native single-instance plugin prevents two workbench processes from writing
the same recovery slot; second launch focuses the existing window. M0 has one
active document.

Only an opened/saved exact path is granted for direct subsequent document save.
A remembered path from another process requires a dialog. `FILE_CHANGED_EXTERNALLY`
requires Save As/reload handling without discarding current work. Native handlers
perform signature/size checks; the frontend must still perform full ZIP/model
validation before replacing the document. Always handle dialog null distinctly
from success. Serialize save/recovery jobs and use saved-revision checks.

## Verification commands

```
pnpm install --frozen-lockfile
pnpm check
pnpm exec playwright install chromium
pnpm test:e2e
cargo test --locked -p design-ex-native-services
cargo fmt --all -- --check
pnpm desktop:dev
```

For packaging use the Desktop build workflow (feature-branch pushes or manual
dispatch). MSI uses the explicit numeric installer version `0.1.0.1`, mapping to
application version `0.1.0-alpha.1`; keep the MSI version mapping current when
advancing preview versions. MSI cannot use the `alpha.1` identifier directly. It creates
workflow artifacts, not a public release. Windows/macOS installation, native
WebView rendering, clean-machine dependencies and signing remain separate gates.

## Next work after M0 evidence review

Resolve any remaining native acceptance issues first; then M1 adds everyday tool
completeness and snapping/guides. Do not jump to PSD parity, advanced painting,
components or CRDT before their schema and behavior are specified. Render-backend
choice stays provisional until each target's native evidence is recorded.
