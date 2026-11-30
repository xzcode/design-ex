# M0 rendering architecture

## Boundary

`@design-ex/render-engine` renders the serializable document read-only. It has no Vue,
Tauri, filesystem, command-history or document mutation dependency. The UI owns
pointer interactions and selection-control overlays. Those overlays never appear in
PNG export. Scene state is the TypeScript editor's single authority.

The renderer uses **CanvasKit 0.42.0**. JavaScript/WASM are bundled at build time and
fonts load from local packaged files. It uses explicit GPU construction
(`GetWebGLContext` → `MakeWebGLContext` → `MakeOnScreenGLSurface`) instead of
`MakeWebGLCanvasSurface`, whose internal fallback can replace the supplied DOM node.
The actual surface is checked with `reportBackendTypeIsGPU()`.

This proves which Skia backend is active, **not** whether the platform uses physical
hardware. Chromium may provide WebGL through SwiftShader. Diagnostics expose the
WebGL renderer string when available; native WebView runtime validation is separate
from headless browser validation.

## Public interface

```ts
const renderer = await initRenderer(canvas, {
  wasmUrl: '/wasm/canvaskit.wasm',
  fontUrls: ['/fonts/NotoSans-Regular.ttf', '/fonts/NotoSansCJKsc-Regular.otf', '/fonts/NotoSansArabic-Regular.ttf'],
  backend: 'auto', // or 'gpu' / 'cpu' for validation
  onStatus: status => { /* backend / state / message */ },
});
renderer.resize(cssWidth, cssHeight, devicePixelRatio);
renderer.render(document, assets, {x: 0, y: 0, zoom: 1}, {
  pageId, background: '#202328', grid: true,
});
const png = renderer.exportPNG(document, assets, {pageId, nodeIds: selectedIds, scale: 1});
renderer.dispose();
```

`render` and `exportPNG` are synchronous after initialization. Output is a PNG
`Uint8Array`. `diagnostics` includes backend, frame time, drawn/culled nodes, cache
sizes, surface pixels, WebGL renderer, context-loss count and WASM heap capacity.
WASM capacity can remain allocated after frees; it is not the same as live allocation.

## Features and semantics

- Page/frame/group hierarchy, local affine transforms, inherited visibility and
  compositing opacity; frame clipping is rectangular.
- Rectangle/rounded rectangle, ellipse, normalized SVG path, text, image/raster nodes.
- Normal, multiply and screen composite modes use Skia layer isolation. A group with
  opacity 0.5 applies opacity once to its composited result, including overlapping
  children; it does not multiply opacity independently on each child.
- M0 path strings use a fixed **0–100 local coordinate space**, then scale to node
  width/height by transforming cached geometry before painting. UI resize and hit
  testing share this convention. Stroke width remains constant in local node units
  after nonuniform resizing; M0 uses round joins/caps so export bounds include it.
  Advanced per-path join/cap controls and stroke expansion are deferred.
- Text uses SkParagraph and bundled Noto Latin/CJK/Arabic fallback; line wrapping is
  constrained by width and text is clipped at the document node's height. The first
  strong Arabic character selects RTL paragraph direction. Rich text, interactive
  caret metrics, user font loading, vertical text and color emoji are later work.
- Image decoding uses original PNG/JPEG bytes. Both image and raster nodes currently
  display a bitmap asset; editable brush pixels/tiled raster storage are later work.
- Viewport culling skips offscreen leaves and clipped frames. Groups without clipping
  traverse children because children may extend outside group width/height.
- Selection-only export preserves ancestor transforms, opacity and clipping, while
  omitting unselected ancestor backgrounds. Whole-page export excludes canvas grid.
- Export bounds conservatively intersect ancestor clipping AABBs; a rotated clip can
  therefore leave extra transparent border. Export itself applies the exact clip.

## Resource ownership and failure behavior

The renderer owns one surface, one optional Skia GPU context, one font manager, and
caches for parsed paths, shaped paragraphs and decoded images. Cached entries are
deleted when their content changes or leaves the document. Temporary paints,
builders, PNG snapshots and export surfaces are deleted/disposed deterministically.
Skia GPU resource cache is budgeted at 128 MiB. Decoded image cache has a 256 MiB
LRU budget, evicts before decode, verifies decoded dimensions against the document,
and never eagerly decodes offscreen assets. Parsed-path and shaped-paragraph caches
are capped at 2,048 and 1,024 entries respectively; eviction does not limit document
size. The WASM module and raw font buffers are reused across editor views/backend
switches to avoid duplicating the module heap. Export is currently bounded at
16,384 px per side and 64 megapixels total to prevent unchecked synchronous allocation.
These are explicit implementation memory budgets, not claims of 16K editing support.

Software rendering uses **CanvasKit MakeSWCanvasSurface**. If GL already claimed the
provided canvas, software pixels use a renderer-owned sibling canvas placed directly
over it with `pointer-events:none`; viewport pointer listeners stay on the wrapper.
The wrapper must be positioned and sized by the UI. This avoids replacing Vue's DOM
reference. A lost WebGL context prevents default destruction, releases affected
resources, switches to software, and redraws the last document; restoration attempts
GPU reconstruction. Dispose removes event handlers and any software overlay.

## UI presentation scheduling

`EditorCanvas.vue` coalesces invalidations into one pending animation-frame callback.
Each invalidation advances a generation counter. After drawing the latest generation
on a GPU surface, the UI submits one matching frame on the next animation frame and
then stops if no newer change arrived. Continuous gestures still draw at most once
per animation frame, followed by one final submission; an isolated GPU edit costs
two draws. Software surfaces use a single draw. Surface-ready notifications also
invalidate the view, and unmount cancels the pending callback.

This bounded final submission fixes the stale presentation observed in the native
Linux WebKitGTK smoke test: document state and animation frames advanced, but the
GPU canvas displayed the previous edit or viewport. At commit `c141c747`, actual
canvas pixels changed after text editing/undo/redo and the fit-view artwork matched
the current 150% selection geometry without switching to software. Browser tests
also check presented pixels, invalidation coalescing and zero additional idle draws.
See [native validation](../milestones/M0_NATIVE_VALIDATION.json) and
[renderer validation](../milestones/M0_RENDERER_VALIDATION.json) for evidence and
platform limits. This result does not establish macOS presentation correctness or
physical GPU performance; those remain separate validation gates. The change is in
the UI scheduler and leaves the renderer/model sources used by the 30-minute engine
soak unchanged.

### macOS preview policy

Native macOS Automatic mode resolves to CanvasKit CPU. The `c141c747` macOS
capture initialized a GPU surface but did not visibly present its first grid;
the `6ee797ac` software capture visibly rendered that grid and the complete
workbench. Explicit GPU mode remains available for target-machine validation.
This is a scoped preview policy, not a claim that macOS hardware GPU rendering is
fixed. Browser/Linux/Windows automatic backend selection is unchanged.

## Validation

Geometry tests cover matrix layout, rotated stroke bounds, inherited clip bounds and
selection export bounds. Actual CanvasKit CPU/GPU rendering, image/Unicode output,
context loss/recovery and resource measurements require runtime tests; the M0
acceptance record is the source of truth for results. A successful web build alone
does not verify native Windows WebView2, macOS WKWebView, Linux WebKitGTK or hardware GPU.

Primary reference: https://skia.org/docs/user/modules/canvaskit/ and the pinned package's
TypeScript API declarations.
