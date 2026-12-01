# Game asset contract (M11)

Game assets are non-destructive references to committed design objects.
Use File > Game assets to register selected nodes, or split an evenly
divisible rectangular grid. Crop regions are integer logical pixels relative
to the source's rendered bounds. If editing the source invalidates a crop or
nine-slice center, export reports the problem rather than stretching or
silently dropping it. Independent sprite rendering respects ancestor clipping
and opacity; compositing with external artwork is not necessarily preserved
for backdrop-dependent blends. Inspect warnings in the exported manifest.
Presets generate editable ordinary scene nodes (not linked components).

## Document metadata

Optional schema-11 `game` includes sprites, animations and atlas settings.
Each sprite has a stable ID, source node ID, safe export name, category,
optional region and optional nine-slice insets. Each clip has a stable ID,
name, integer FPS (1–120), loop flag and ordered sprite IDs. Names are
case-insensitively unique within their collections, use safe ASCII filename
characters, and reject reserved names. Editor transactions preserve undo/redo;
deleting a source prunes its references and empty clips. Clipboard fragments
do not carry this document-level metadata. The editable ZIP stores no derived
atlas or preview images.

## Output

Export one power-of-two atlas for each chosen 1×/2×/3× scale. Each scale
directory contains PNG texture, manifest, engine files and optional loose
PNG sprites. Packing is deterministic MaxRects best-short-side-fit, with
padding, edge extrusion and optional byte-confirmed deduplication. Trim
metadata preserves offsets and logical source dimensions. Generic rotation
is clockwise. Nine-slice sources are always untrimmed and unrotated;
the editor preview independently stretches the nine regions and shows
guides. Coordinates and insets in the manifest are scaled output pixels.
Texture pixels are straight RGBA sRGB. Generated files have safe paths;
a native chooser exports a single ZIP via the existing atomic writer.

| Adapter | Output |
|---|---|
| Generic | Atlas PNG and manifest |
| Phaser | JSON hash atlas, animation JSON and generic manifest |
| Godot 4 | AtlasTexture and SpriteFrames resources, for res://design-ex-assets/ |
| Unity | Sprite metadata and runtime C# Sprite.Create import helper, including nine-slice borders |
| Cocos Creator | Cocos2d-x format-3 plist and texture |
| Unreal Paper2D | paper2dsprites JSON descriptor and texture |

Phaser preserves trim offsets; Godot, Unity, Cocos and Unreal output full
source rectangles. Rotation is supported only for Generic output. The
generic manifest carries frame order and nine-slice metadata across all
adapters; not every engine-native animation/UI resource is generated.
No Unity editor asset pipeline, live connection, skeletal animation,
arbitrary per-frame duration, or automatic engine project modification.
The actual export destination is chosen per export.

## Bounded work

Up to 512 sprites, 128 clips, 4096 total clip frames. Maximum atlas side
configurable from 512 to 4096 pixels. Aggregate source pixel budget 64 Mi
pixels; bounded ZIP size 256 MiB. Packing failure is explicit. One atlas
per scale, not automatic multi-page packing. Independent previews do not
change the saved document. All editing and exporting runs offline.
