# Third-party notices

Design EX is distributed under Apache-2.0. Dependencies retain their own licenses.
This inventory covers direct architectural dependencies; lockfiles record exact
resolved versions. Release packaging must include applicable license files and a
resolved dependency/SBOM review, including native transitive dependencies.

| Dependency | Use | Declared license | Upstream |
|---|---|---|---|
| Vue | Workbench UI | MIT | https://github.com/vuejs/core |
| Vite | Development and bundling | MIT | https://github.com/vitejs/vite |
| TypeScript | Type checking | Apache-2.0 | https://github.com/microsoft/TypeScript |
| Tauri, dialog and single-instance plugins | Desktop shell and native dialogs | MIT OR Apache-2.0 | https://github.com/tauri-apps/tauri ; https://github.com/tauri-apps/plugins-workspace |
| Tauri clipboard-manager 2.5.0 (Rust and JavaScript) | User-invoked system text clipboard | MIT OR Apache-2.0 | https://github.com/tauri-apps/plugins-workspace/tree/v2/plugins/clipboard-manager |
| CanvasKit / Skia | Graphics rendering | BSD-3-Clause (plus bundled notices) | https://skia.org/docs/user/modules/canvaskit/ |
| fflate | ZIP container | MIT | https://github.com/101arrowz/fflate |
| Lucide | UI action icons | ISC | https://github.com/lucide-icons/lucide |
| Vitest | Portable tests | MIT | https://github.com/vitest-dev/vitest |
| Playwright | Browser integration validation | Apache-2.0 | https://github.com/microsoft/playwright |
| serde | Native IPC serialization | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| sha2 | Native save conflict fingerprint | MIT OR Apache-2.0 | https://github.com/RustCrypto/hashes |
| tempfile | Sibling temporary file and atomic replace | MIT OR Apache-2.0 | https://github.com/Stebalien/tempfile |
| thiserror | Native persistence errors | MIT OR Apache-2.0 | https://github.com/dtolnay/thiserror |

Font source and license files accompany the bundled fonts in `assets/fonts/`.
A font-family name is not a grant to redistribute arbitrary system fonts. M0
uses the included fonts for portable rendering; system font embedding is deferred.

Skia/CanvasKit includes additional third-party code. Keep the package's LICENSE
and NOTICE material with shipped resources when assembling public releases.
System WebViews are supplied by the target OS; Linux packaging relies on distro
WebKitGTK libraries rather than embedding the whole browser engine.
