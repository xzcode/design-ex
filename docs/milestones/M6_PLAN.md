# M6 — Interactive prototypes and design handoff

Version 0.7.0-alpha.1; base M5 d9932218. Keep editor-core the only mutable
document authority, retain offline operation and introduce no runtime dependency.

## Implementation contract

| Workstream | Deliverable |
|---|---|
| M6.1 | Strict schema-6 prototype graph, migration, freeze and undo/redo |
| M6.2 | Start screen, selected-layer interaction inspector, connection list |
| M6.3 | Same-page connection wire/handle and pointer drag |
| M6.4 | Separate, read-only presentation session with back/restart |
| M6.5 | Click/tap, hover, frame delay; instant, dissolve and slide |
| M6.6 | Read-only resolved design inspector, CSS and JSON copy |
| M6.7 | Unit, browser and packaging verification; 13 locale catalogs |

A screen is a frame directly under a page. A source is a screen or its
descendant. Only one interaction per source/trigger is permitted. Delay is
restricted to the screen itself. Navigation can target screens on other pages.
Back uses the session's navigation stack. Self-navigation is invalid. Delay
is 100–60,000 ms and transition duration 0–2,000 ms. The author chooses one
document start frame; otherwise the first playable screen is used. Hidden,
zero-size or fully transparent destinations are not playable.

The document graph is validated on load and on edit. Structural edits prune
dangling interactions and invalid start IDs, including source/target deletion,
reparenting and design-system topology reconciliation. Undo restores graph and
geometry together. Duplicated interactions remap references within the same
duplication operation; valid destinations outside it retain their IDs. Clipboard
and SVG carry artwork only; component metadata is not a prototype template.

The right inspector switches Design / Prototype / Inspect. The prototype
panel supports a full configuration form and connection list, including cross-page
navigation. Canvas wires display same-page relationships; drag a selected layer's
connector onto another screen to create/update its click navigation. All commands
go through Editor. Presentation snapshots the graph/assets and renders a clipped
screen-local PNG using the existing renderer, with display resolution bounded at
4096 pixels on the longest side. No external code or network calls. Navigation
state, timers, and hover state live only in the presentation session. Hotspots
use transformed local bounds, clipping, visibility, opacity and stacking, not
pixel alpha or exact arbitrary path hit testing. Presentation respects reduced
motion. Inspect offers resolved geometry and styling and copyable CSS/JSON
snippets, not a complete generated application or website.

## Boundaries

No multiple named flows, Smart Animate/morphing, overlay/scroll/gesture actions,
component-inherited interactions, conditional logic, external link publishing
or real-time collaboration. Transitions are simple entry effects rather than
layer-by-layer interpolation. No native package or manual platform acceptance
is inferred from portable browser tests. Keep large-raster and original release
gates open until separately verified.
