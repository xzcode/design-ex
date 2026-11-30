# M1 — Everyday vector editing

Date: 2026-11-30. Branch: milestone/m1-vector. Version: 0.2.0-alpha.1.
The user's instruction to continue M1 authorizes this implementation alongside
the explicitly carried M0 manual platform gates. M0 evidence remains historical.

## User outcome

Compose a two-page layout with editable shapes, text and original images; arrange
and resize several objects together; align them with object edges, page guides
and a grid; organize layers and pages; copy content between documents; save,
reopen and export without losing resources, geometry or guides.

## Deliverables

| Work stream | Required behavior |
|---|---|
| M1.1 Basic tools | Rectangle, ellipse, frame, text, line, arrow, triangle, polygon, star and an explicitly labelled curve preset. Polygon/star counts are creation settings. Shift constrains dimensions or angle; centered shape creation uses Alt. |
| M1.2 Selection | Combined world-bounds handles resize/rotate a multi-selection, respecting parent transforms. Alt-drag duplicates in one history entry. Direct-child picking and deeper group selection are intentional. |
| M1.3 Arrangement | Six alignments; equal-gap distribution on either axis; horizontal/vertical flip; forward/back/front/back ordering. Two or more roots align to their union; a single frame child aligns to its parent frame. |
| M1.4 Rulers and guides | Page-owned horizontal/vertical guides can be created from rulers, moved, positioned numerically, deleted, cleared and undone. Guide positions are document/world-axis coordinates. |
| M1.5 Snapping | Edge/center object targets, guides and a 20-unit grid; six CSS-pixel tolerance independent of zoom. Visible locked objects remain targets; selected roots/descendants and hidden content are excluded. Ctrl/Meta temporarily bypasses snapping. |
| M1.6 Clipboard | Copy/Cut/Paste/Paste in place remap IDs, preserve hierarchy and original image bytes, support document/page changes, and make one undo entry. Native OS clipboard uses explicit read/write text permissions; browser fallback is disclosed. Cut deletes only after a successful copy and an unchanged source revision. |
| M1.7 Organization | Rename, duplicate, reorder and delete pages while retaining at least one. Search/rename layers and drag them before, after or into eligible containers without changing world placement. Cycles and locked changes are rejected. |
| M1.8 Workbench | Localized Edit/View/context menus, arrangement controls, multi-selection geometry/appearance fields, persisted view/snap settings, coherent keyboard focus and existing four themes. |
| M1.9 Compatibility | Document schema 2 adds page guides; ZIP container version remains 1. Verify original checksums, strictly validate a schema-1 document, then migrate in memory. A genuine M0 native archive fixture proves migration/resource preservation. |
| M1.10 Verification | Focused model/command/geometry tests, combined browser document round trip, production CSP, extended native Linux interaction, and fresh macOS CPU startup evidence. Four platform preview builds, current handoff and actual screenshots. |

## Interaction contract

All durable mutations go through editor commands and immutable snapshots. A drag,
bulk arrangement or paste has one undo entry. Escape restores the complete gesture
start state. Merely changing view preferences or showing guides does not dirty a
document. A guide drag outside the canvas deletes it; locked guides cannot be
dragged. Hidden guides do not attract snapping in the workbench.

Text inputs retain normal text selection, clipboard and undo behavior. Global
object shortcuts run only outside editable controls. Clipboard reads occur only
in response to Paste. PNG export uses the scene renderer and excludes rulers,
guides, snap indicators and selection controls.

## Acceptance scenario

Build a layout with three cards, a transformed frame, text and an imported image.
Align/distribute the cards, add and move guides, snap at two zoom levels, perform
a multi-selection transform and cancel one gesture. Copy a group to another page,
reorder/rename content, save/reopen, and compare geometry plus original resource
bytes. Export artwork and check that editing overlays are absent. Exercise native
clipboard/recovery and close decisions on supported CI hosts.

## Boundaries and carryover

Professional pen/node editing and boolean operations stay in M2; rich typography,
gradients and SVG exchange stay in M3. Automatic layout, components, tiled painting,
PSD compatibility and collaboration remain later milestones.

M0 Mac GPU, Windows/Intel Mac interaction, system-file dialogs, Dock Quit prompt
coverage, signing/notarization, clean-machine installation and approved branding
remain visible acceptance items. Native Mac Automatic rendering stays on CPU.
No new release or merge is implied by this milestone. Tests run to establish the
new behavior; the old 30-minute renderer report is not relabelled as an M1 result.
