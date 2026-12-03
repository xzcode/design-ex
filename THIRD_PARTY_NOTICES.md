# Third-party notices

EX Design is distributed under Apache-2.0. Dependencies retain their own licenses.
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
| PDF.js / pdfjs-dist 6.5.438 | Offline PDF page rendering; worker and bundled decoding resources | Apache-2.0, with bundled component notices | https://github.com/mozilla/pdf.js |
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

PDF.js assets are copied from the pinned package, including the upstream LICENSE,
font notices (Foxit and Liberation), CMap and ICC notices, and WASM notices for
OpenJPEG, qcms, PDFium JBIG2, QuickJS and PDF.js wrappers. The PDF scripting viewer
is not used; PDF import uses only the document/page rendering APIs. Keep every
license file from the copied directories with shipped resources. PDF.js's
optional Node canvas dependency is used only by Node-side tooling/tests and is
not bundled into the browser workbench.

The M10 GIMP PSD/ORA fixtures contain synthetic artwork authored for this project
and are covered by this repository's Apache-2.0 license. GIMP, ImageMagick,
LittleCMS/Pillow and PyMuPDF were used for independent validation; their code is
not incorporated into EX Design. Provenance files accompany the fixtures.

M15 generates `legal/runtime-dependencies.json` and copies available license/notice
files for the installed JavaScript runtime dependency closure into both product
builds. This inventory includes installed optional dependencies; it is not a
binary-derived SBOM. The release audit reports missing license metadata or
notice files. The Rust dependency lock inventory is also recorded; native
transitive licensing and distribution review remain explicit release gates.

RC3 preserves the exact upstream MIT license for @vue/devtools-api 6.6.4
from the verified v6.6.4 source commit; its provenance is in
assets/licenses/vue-devtools-api-6.6.4/source.json. The optional
@napi-rs/canvas platform addon remains in the installed dependency inventory
with its notice gap explicitly recorded, but is classified as Node-only
and excluded from the shipped portable products. The release audit checks
that desktop/web/collaboration outputs contain no native-addon files. This
is not a legal determination of all native transitive licenses.
