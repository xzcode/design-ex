# Architecture

## Ownership

`packages/document-model` defines the serializable scene graph and geometry.
`packages/editor-core` owns document mutations, selection, transactions and
history. `packages/render-engine` reads immutable document snapshots and caches
Skia objects. `packages/file-format` validates and serializes document/resources.
`apps/desktop` presents the editor through Vue. `src-tauri` mediates dialogs and
native operations; `crates/native-services` performs bounded durable file I/O.

There is one authoritative TypeScript document. Rust owns no duplicate scene tree.
The renderer owns no mutable design state. Vue subscribes to the editor rather
than making the document deeply reactive. Selection, viewport, drag previews and
saved-file paths are editor/session state, not document fields.

```mermaid
flowchart TD
  UI["Vue workbench"] --> E["Editor commands and transactions"]
  E --> D["Document graph and asset descriptors"]
  D --> R["CanvasKit rendering adapter"]
  D --> F["Validated EXDESIGN codec"]
  F --> IO["Native dialogs and atomic I/O"]
  UI --> V["Viewport and selection overlays"]
  V --> R
```

## Data and event flow

A tool creates one editor transaction. Pointer moves update the current snapshot;
commit records only changed nodes/metadata, and cancellation restores the initial
snapshot. Render invalidation schedules a frame independently of Vue layout.
Panel edits call the same editor API. Later plugin/MCP operations should use this
command boundary instead of mutating arbitrary object fields.

During save, encode a consistent snapshot and its assets. Do not mark a document
clean until the write succeeds; if edits continue during asynchronous encoding or
dialogs, mark only the exact saved revision. A cancelled dialog leaves dirty state
unchanged. Loading validates the complete incoming graph and resources before
replacing the live document. Failed loading preserves current work.

## Thread and process model

The M0/M1 TypeScript document and interaction/render scheduling run in the WebView.
WASM rendering does not imply a separate worker. No per-pointer Tauri IPC is used.
Native dialogs and filesystem work run in Tauri blocking tasks, preserving the
main UI thread. Large ZIP encoding/decoding and image processing are future worker
candidates; measurements should determine that split rather than premature IPC.

## Resource lifecycle

A document close/replacement invalidates its caches. Renderer disposal releases
surfaces, contexts, paints, images, paths, paragraphs and font managers it owns.
Asset bytes remain separate from JSON; commands reference immutable resources.
Undo history has a byte budget instead of an arbitrary operation count. Browser
object URLs must be revoked and event subscriptions removed on teardown.

## Native boundary

No general filesystem, shell or network plugin is granted to the frontend.
Documents are opened through a native dialog. Exactly that path becomes writable
for the current process; a save to any other path requires a Save dialog. Native
save detects changed disk content by SHA-256 and returns a conflict rather than
silently overwriting it. This check reduces ordinary external-edit conflicts; it
is not a filesystem-level compare-and-swap against a concurrent writer.

The native single-instance plugin focuses the existing window on a second launch.
M0/M1 deliberately has one active native document and recovery slot; multiple open
windows/documents need a later recovery-index design.

Recovery files contain the same encoded document format in the app's local data
directory. They are not silently opened over user work. The frontend offers
recovery and serializes autosaves so old asynchronous writes cannot overwrite
newer revisions.

## Extension boundaries

- Raster tiling and adjustment graphs will add versioned node/resource contracts.
- Components/instances need identity and override semantics before schema adoption.
- Collaboration needs ordering/conflict semantics, local undo policy and resource
  transport; local undo records are not yet a distributed CRDT protocol.
- Alternative renderers implement the read-only adapter. Rendering semantics and
  export must be compared using the same fixtures before replacement.

## References

- [Tauri process model](https://v2.tauri.app/concept/process-model/)
- [Tauri capabilities](https://v2.tauri.app/security/capabilities/)
- [Skia CanvasKit](https://skia.org/docs/user/modules/canvaskit/)
