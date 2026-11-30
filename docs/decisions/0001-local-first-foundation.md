# ADR 0001: Local-first M0 foundation

Date: 2026-11-30. Status: accepted for M0, platform rendering decision provisional.

## Decision

Use Vue/TypeScript for the workbench and authoritative portable document/command
core; Tauri 2 and a small Rust I/O crate for native integration; CanvasKit behind
a read-only rendering interface; JSON plus byte resources in an EXDESIGN ZIP.

## Why

This permits a real offline editing round trip early, keeps high-frequency
interactions local to the WebView, and gives both vector and raster references a
shared scene graph. Mature Skia rendering avoids implementing rasterization from
scratch. Narrow Rust commands avoid exposing a generic filesystem API to the UI.

## Consequences

WASM/graphics resources need explicit disposal. System WebViews differ across OS.
CanvasKit/WebGL acceptance needs actual Windows WebView2, macOS WKWebView and
Linux WebKitGTK evidence. Browser-only success does not freeze the final backend.
The software renderer must preserve semantics even when it has lower throughput.

JSON/ZIP is inspectable and versioned but full-container saves and TypeScript
serialization can become expensive for large raster documents. Tiled stores,
workers and incremental journals are future measured improvements. CRDT,
components and advanced raster kinds are not reserved opaque fake nodes in v1;
new semantic types require a schema migration.

Alternatives: native Skia/wgpu could remove some WebView constraints but add
platform composition and text integration work. Electron could standardize the
browser runtime at package/memory cost. Revisit these alternatives if documented
native acceptance gates fail; no platform is declared supported by assumption.
