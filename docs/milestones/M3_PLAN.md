# M3 — Typography, gradients and SVG exchange

Version 0.4.0-alpha.1. Build on M2; keep the local-first editor, document commands and offline renderer.

- Schema 3: optional paragraph formatting, character styles and UTF-16 non-overlapping text runs; vector gradients and even-odd path fill. Migrate and validate genuine schema 1/2 files; ZIP container remains version 1. Earlier versions reject schema 3.
- Typography: bundled Noto font families with fallback, selected-range font/size/color/underline/strike, paragraph alignment/direction, line height, letter spacing and word spacing. Rebase styles after contiguous text replacement. CanvasKit Paragraph lays out the real text.
- Vector fills: solid, linear and elliptical radial gradients, 2–32 sorted stops, numeric controls and canvas start/end drag transactions. Coordinates are normalized to the local node bounds. Preserve gradient through save, copy and undo.
- SVG: import a bounded editable subset, groups/transforms, paths and primitives, object-bounds gradients, simple text/tspans, embedded PNG/JPEG; no live DOM insertion or external resources. Export SVG geometry, gradients, frame clipping, editable text using CanvasKit line metrics, embedded image bytes. Design EX metadata preserves its own text/path/gradient geometry for round trips. Page or selection.
- Retain English default/Chinese README, all 13 locale catalogs and four themes.
- M2 native smoke harness must use a fresh-document recovery predicate rather than requiring M1 raster/text fixtures. Add focused M3 native gesture and persistence checks.
