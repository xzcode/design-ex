# OpenRaster interoperability fixture

`m10-gimp-openraster.ora` was exported by GIMP 3.0.4 on 2026-12-01.
The source artwork was generated for Design EX's M10 validation, contains no
third-party artwork, and is covered by the repository's license.

The 8 × 8 pixel canvas contains two layers, bottom to top:

- `Bottom blue`: RGBA (30, 80, 200, 255), normal, visible, opacity 1, offset (0, 0).
- `Hidden red`: RGBA (200, 30, 60, 128), multiply, hidden, opacity 0.5, offset (2, -1).

GIMP opened Design EX's ORA export and independently verified the dimensions,
layer order, names, offsets, visibility, and opacity. GIMP then exported this
fixture using `file-openraster-export`. Design EX re-imported the GIMP output
with the same metadata and no conversion warnings. This is an executed
application interoperability check, not a claim of exhaustive GIMP or Krita
compatibility. GIMP's source code is not included in this repository.
