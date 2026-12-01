# M11 — Game asset workflow

Implement the document-level sprite catalog, crop/grid slicing, deterministic
texture packing, nine-slice inset editing and preview, frame clips,
multi-resolution ZIP export, and simple editable game UI presets.
Use the existing renderer and document history; preserve all earlier
editing contracts. See [game asset contract](../specifications/GAME_ASSETS.md).

Deliver engine-specific output for Phaser, Godot, Unity, Cocos Creator and
Unreal Paper2D, and distinguish descriptor generation from real engine
import validation. Test atlas geometry, pixel reconstruction, extrusion,
rotation/trim restrictions, deduplication, source deletion and history,
schema migrations, and production browser export. Verify Phaser loading
using an independent engine build. Keep native CI and signing gates separate.
