# Independent PSD fixture

`m10-gimp-photoshop.psd` was generated on 2026-12-01 by **GIMP 3.0.4**, using
new synthetic artwork authored for Design EX. It contains no third-party image
assets. The fixture is covered by this repository's Apache-2.0 license.

- Size: 3,646 bytes.
- SHA-256: `72d159f7186e1576d45f310d63b3efd723adf334cf01928570d7984f1274f751`.
- Canvas: 8 × 8 pixels, 8-bit RGB.
- Bottom layer: `Bottom blue`, opaque RGBA `(30, 80, 200, 255)`, position `(0, 0)`.
- Top group: `Normal group`, isolated normal blend, full opacity.
- Group child: `Hidden red`, RGBA `(200, 30, 60, 128)`, hidden, 50% opacity,
  position `(2, -1)`, multiply blend. PSD quantizes the layer opacity to `128/255`.

The starting artwork is the same synthetic two-layer document described in
[the OpenRaster fixture provenance](m10-gimp-openraster.md). A GIMP batch script
loaded that document, created `Gimp.GroupLayer.new(image, 'Normal group')`, set
its mode to `Gimp.LayerMode.NORMAL`, and moved the hidden red layer into it.
It exported using the `file-psd-export` procedure in noninteractive mode with
default exporter settings. The Design EX PSD reader then recovered the group,
layer metadata and exact source pixel values without merged-image fallback.

For the opposite direction, the same GIMP installation opened a separate
2 × 2 PSD written by Design EX. Its layer buffer matched all 16 source RGBA bytes,
including semitransparent and transparent pixels. ImageMagick independently
decoded the same layer with identical bytes. This is GIMP/ImageMagick format
interoperability evidence; it is not a Photoshop application runtime test.
