# M8 — Image processing and layer compositing

Version 0.9.0-alpha.1; base M7 98c1e6d. Source pixels remain immutable.

| Workstream | Deliverable |
|---|---|
| M8.1 | Sparse, editable layer masks; reveal/hide, invert, density, enable, selection and brush editing |
| M8.2 | Brightness, contrast, exposure |
| M8.3 | Hue/saturation and RGB balance |
| M8.4 | Input/output levels, gamma and editable master tone curve |
| M8.5 | Gaussian blur and sharpen with cross-tile halo |
| M8.6 | Grayscale and inversion |
| M8.7 | Sixteen blend modes using Skia compositing |
| M8.8 | Live preview, compare/apply/cancel, culling, bounded tile caches, persistence/exports |

## Processing contract

Editable raster layers own one fixed-order, non-destructive parameter set.
Imported or legacy image-backed layers use M7's explicit editable conversion.
The pipeline adjusts exposure/contrast/brightness and RGB offsets, rotates
hue and changes saturation, applies levels/gamma and a master piecewise-linear
curve, grayscale/inversion, Gaussian blur, sharpening, then mask coverage.
Color operations are in sRGB sample space, not a color-managed RAW workflow.
Curves are master RGB, not per-channel splines. RGB balance uses offsets, not
separate shadows/midtones/highlights. Gaussian blur uses separable kernels
with sigma 0–12 px and three-sigma halo on premultiplied RGBA; sharpen uses
cross-neighbor unsharp color differences while preserving alpha. Outside
the pixel layer is transparent; halo never extends the layer's dimensions.
All neighboring source tiles used by a filter are included in cache identity.
Source pixels and mask coverage have independent sparse grids.

The mask alpha stores hidden coverage. Missing data means fully revealed
unless inverted. Density scales hidden coverage; disabling preserves data.
Brush/pencil hides, eraser reveals even on inverted masks. Masks from
selection replace the prior mask and support reveal/hide. Crop remaps mask
pixels into the new grid; whole-layer copy and EXDESIGN clipboard keep editable
effects and mask. Pixel region copy crops raw pixels/mask and retains effect
parameters; filters are evaluated against the copied region's new boundary.
Mask editing disables pixel copy/move/crop actions; switch back to pixel
content to perform them.

Adjustments subpanel keeps a transient draft with compare-without-adjustments,
reset, cancel, apply. Apply commits one immutable history entry. Saved archive,
PNG and SVG exports and prototype presentation read committed effects only,
not pending preview. SVG flattens processed raster tiles to embedded PNGs.
All 16 blend modes are Skia enumerations; CSS-style SVG rendering is limited
by viewer support. EXDESIGN retains all metadata.

Decoded tile cache is bounded at 24 MiB and processed image cache at 48 MiB
in addition to existing image cache. Visible tiles are culled, unchanged
tiles reuse cache, and brush previews invalidate touched tiles and neighbors.
Processing is CPU tile evaluation with Skia CPU/GPU composition. Large dense
layers and high sigma can still be slow; no physical-GPU real-time guarantee.
No new external dependency. M9 owns standalone adjustment layers, embedded
editable objects, arbitrary filter stacks, and repair tools.
