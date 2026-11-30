# Design EX

**Local-first graphics and UI design studio.**

English · [简体中文](README.zh-CN.md)

Design EX is an independent desktop editor built with Vue, TypeScript, Rust,
Tauri and Skia CanvasKit. M0 establishes a shared document and command foundation
for vector design and future raster editing. Core work does not require an
account, server or runtime CDN.

> **M0 technical preview.** This is the foundation milestone, not a Photoshop or
> Figma compatibility claim. Native platform verification and release packaging
> are tracked explicitly in [M0 acceptance](docs/milestones/M0_ACCEPTANCE.md).

## What the foundation implements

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

![Editable M0 workbench](docs/screenshots/m0-workbench-gray.png)

The screenshot is the running editor with editable objects, not a design mockup.

## Run

Use Node 24 (minimum 22.12), the pnpm version pinned in `package.json`, and Rust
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

The **CI** workflow runs portable and native-persistence checks. The M0 branch push or a manual dispatch starts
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

M1–M3 expand vector tools, path editing, typography and SVG interchange. Later
milestones add layout/components, prototypes, professional raster operations,
interchange, game-asset workflows, plugins/MCP and collaboration. PSD support,
CMYK/high-bit-depth editing and real-time collaboration are not M0 features.

See [roadmap](docs/milestones/ROADMAP.md),
[product contract](docs/specifications/PRODUCT_SPEC.md),
[architecture](docs/architecture/ARCHITECTURE.md),
[file format](docs/specifications/FILE_FORMAT.md),
[handoff](docs/HANDOFF.md) and [contribution guide](CONTRIBUTING.md).

## License and branding

[Apache-2.0](LICENSE). Dependencies retain their own licenses; see
[third-party notices](THIRD_PARTY_NOTICES.md). Packaging currently uses a neutral
development icon. The approved EX brand asset must replace it before public
release; no new EX logo is implied by this preview.
