# Roadmap

Stages are deliverable-based, not calendar promises. M0 establishes the editable
file round trip and tests architecture risks before feature breadth.

| Stage | Outcome | Exit evidence |
|---|---|---|
| M0 | Foundation and working graphics prototype | Editable document round trip, renderer evidence, native persistence and platform matrix |
| M1 | Everyday vector editor | Complete basic tools, guides, reliable interactions |
| M2 | Professional paths | Pen/node editing, path boolean operations |
| M3 | Text and styles | Rich text/paragraph behavior, gradients, SVG exchange |
| M4 | UI layout | Constraints and automatic layout |
| M5 | Design systems | Components, instances, variants and variables |
| M6 | Prototypes | Navigation, triggers, transitions and inspect mode |
| M7 | Raster editing | Tiled raster storage, brushes and selections |
| M8 | Image processing | Masks, filters, color adjustments and compositing |
| M9 | Nondestructive photo editing | Adjustment layers, embedded editable objects, repair tools |
| M10 | Interchange and color | Explicit PSD/PDF/ORA capability matrix, color profiles |
| M11 | Game workflow | Atlases, nine-slice, animation and engine adapters |
| M12 | Automation ecosystem | Plugin/MCP commands, bounded AI-assisted operations |
| M13 | Collaboration | Conflict semantics, shared operations, permissions/history |
| M14 | Web product | Browser storage/capabilities, deployment and support matrix |
| M15 | Stable release | Performance, migration, accessibility and compatibility gates |

## M0 work streams

1. Product/engineering contract and architecture decisions.
2. Document graph, transforms, commands and bounded history.
3. CanvasKit rendering, offline fonts, GPU/software fallback and diagnostics.
4. Workbench, editing gestures, properties, themes and locale.
5. Versioned ZIP container, native atomic saving and recovery.
6. Focused tests, browser end-to-end flow, performance measurement and native CI.

Features move to the next stage when they need more specification; an incomplete
cross-platform runtime gate remains visible on M0 rather than being renamed
“done” because a portable test passed.
