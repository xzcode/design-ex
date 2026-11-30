# Dependency policy

Use established rendering/native libraries behind small project-owned adapters.
Avoid coupling the document schema to Vue, Skia object handles or Tauri IPC types.
Lock exact dependency resolutions in pnpm-lock.yaml and Cargo.lock and install
with frozen/locked flags in CI. Update dependencies in a reviewable change with
relevant compatibility evidence.

Prefer MIT, Apache-2.0, BSD and ISC libraries for new direct dependencies. License
compatibility, notices and transitive native requirements still need inspection.
Do not import GPL implementation code simply because a graphics editor uses it.
Record code, font and asset provenance in THIRD_PARTY_NOTICES.md and accompanying
license files. Design EX's own license is Apache-2.0.

Bundle runtime WASM/fonts with the desktop/frontend build. Runtime CDN fetches,
mandatory analytics and login services are outside the core product contract.
WebView runtime availability is an OS/installer concern and must be tested on a
clean target machine.

Minimums for this implementation: Node >=22.12 (CI uses 24), pnpm pinned by
packageManager, Rust >=1.90 (matched Tauri 2.12/dialog dependency set). The local validation
used Rust 1.100.1; stable CI must still obey the lockfile. If a toolchain/runner is
missing, record the blocked check rather than bypassing it or weakening tests.

References: [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/),
[CanvasKit package](https://skia.org/docs/user/modules/canvaskit/),
[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0).
