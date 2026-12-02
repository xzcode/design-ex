# EX Design product specification

Status: M0 implementation contract. Version: 0.1.0-alpha.1.

## Purpose

EX Design is a local-first professional graphics and UI design application. It
starts with a useful vector editor and shares its document, commands, assets and
renderer with later raster, component, prototype and collaboration capabilities.
Core editing must work offline without an account, server or CDN.

## M0 user outcome

A user can launch the workbench, create a document and frame, draw basic vector
objects, add text and images, change properties and stacking order, undo/redo,
save an `.exdesign` file, reopen it, and export the design as PNG. An experimental
raster layer proves vector/pixel coexistence; it is not a professional brush engine.

The primary product is a Tauri desktop application. The Vite browser build is a
portable implementation and validation surface. It is not a separately completed
Web product milestone and cannot establish native WebView compatibility.

## Principles

- One authoritative serializable document; derived render caches and transient UI
  state are not alternate editable documents.
- All document changes go through commands/transactions.
- User-controlled, open versioned files preserve source image bytes.
- Nondestructive vector editing. Raster source replacement is distinct from future
  adjustment layers and smart objects.
- Full offline resources: WASM, UI icons and bundled fonts ship with the app.
- Four themes: black, gray, white and soft white; locale follows the system unless
  explicitly selected; preferences persist.
- Actual implemented controls only. Photoshop/Figma parity is a long-term roadmap,
  not an M0 claim.

## Workspace boundaries

| Workspace | Intended responsibility | M0 |
|---|---|---|
| Design | Geometry, text, frames, layout and components | Basic geometry/text/frames |
| Photo | Raster layers, selections, painting and adjustments | Coexistence experiment |
| Prototype | Navigation and interactive flows | Deferred |
| Assets | Reusable design assets and systems | Document-local image resources |

M0 does not publish empty workspace tabs pretending that later functionality is
available. The shared document can already mix node kinds without conversion.

## Release scope

Target platforms are Windows x64, macOS Apple Silicon/Intel and Linux x64. Builds,
native launch, GPU/CPU rendering, save dialogs and installation are separate
acceptance gates. Packaging is not a promise of signing/notarization or a public
release. M0 ships as a technical preview only after its evidence is reviewed.
