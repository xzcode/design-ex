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

## M1 work streams

See [M1 plan](M1_PLAN.md) for the complete implementation contract and
[M1 acceptance](M1_ACCEPTANCE.md) for executed evidence. The phase adds shape
presets, combined transforms, arrangement, guide persistence, snapping, system
clipboard transport and page/layer organization. It does not absorb M2 path/node
editing or M3 typography/SVG scope.

Features move to the next stage when they need more specification; an incomplete
cross-platform runtime gate remains visible on M0 rather than being renamed
“done” because a portable test passed.

## M2 work streams

See [M2 plan](M2_PLAN.md) and [M2 acceptance](M2_ACCEPTANCE.md) for the
implemented pen, node and boolean contracts, test evidence and limits.

## M3 work streams

See [M3 plan](M3_PLAN.md) and [M3 acceptance](M3_ACCEPTANCE.md) for typography,
gradients, safe SVG exchange, migration and verification boundaries.

## M4 work streams

See [M4 plan](M4_PLAN.md) and [M4 acceptance](M4_ACCEPTANCE.md) for layout,
constraints, frame presets and verification boundaries.

## M5 work streams

See [M5 plan](M5_PLAN.md) and [M5 acceptance](M5_ACCEPTANCE.md) for linked
components, variants, local design variables and shared typography.


## M6 work streams

See [M6 plan](M6_PLAN.md) and [M6 acceptance](M6_ACCEPTANCE.md) for the prototype
graph, on-canvas connections, presentation, inspection and verification limits.


## M7 work streams

See [M7 plan](M7_PLAN.md) and [M7 acceptance](M7_ACCEPTANCE.md) for sparse
RGBA tiles, pixel workspace, selection operations and 8K verification.


## M8 work streams

See [M8 plan](M8_PLAN.md) and [M8 acceptance](M8_ACCEPTANCE.md) for per-layer
adjustments, sparse masks, neighboring-tile filters and expanded compositing.

## M9 work streams

See [M9 plan](M9_PLAN.md) and [M9 acceptance](M9_ACCEPTANCE.md) for the photo
stack, embedded raster source objects, sampled healing, repair layers,
schema 9 and the portable/native acceptance boundary. M10 follows with
explicit interchange and color-profile semantics.

## M10 work streams

See [M10 plan](M10_PLAN.md), [M10 acceptance](M10_ACCEPTANCE.md) and the
[interchange matrix](../specifications/INTERCHANGE.md) for PSD/OpenRaster/PDF
capabilities, explicit conversion reports, source profiles, canonical sRGB and
schema 10. M11 follows with game asset workflows.

## M11 work streams

See [M11 plan](M11_PLAN.md), [M11 acceptance](M11_ACCEPTANCE.md) and
[game asset contract](../specifications/GAME_ASSETS.md). M12 follows with
the automation ecosystem.

## M12 work streams

See [M12 plan](M12_PLAN.md), [M12 acceptance](M12_ACCEPTANCE.md) and
[automation protocol](../specifications/AUTOMATION.md). M13 follows with
collaboration semantics.

## M13 work streams

See [M13 plan](M13_PLAN.md), [M13 acceptance](M13_ACCEPTANCE.md) and
[collaboration protocol](../specifications/COLLABORATION.md). M14 follows
with the web product.

## M14 work streams

See [M14 plan](M14_PLAN.md), [M14 acceptance](M14_ACCEPTANCE.md) and
[web product contract](../specifications/WEB_PRODUCT.md). M15 follows with
stable release gates.

## M15 work streams

See [M15 plan](M15_PLAN.md), [M15 acceptance](M15_ACCEPTANCE.md) and
[release gates](../specifications/RELEASE_GATES.md). The milestone ends
in candidate evaluation; stable publication requires remaining gates and
explicit approval.
