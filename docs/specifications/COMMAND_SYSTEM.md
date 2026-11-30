# Editor commands and history

`Editor` owns an immutable document snapshot and exposes operations for node
creation/property updates, selection, grouping/ungrouping, world transforms,
alignment/distribution, ordering/reparenting, duplication, deletion, page/guide
editing, clipboard fragments, document renaming and image import. The renderer and Vue
never mutate that snapshot directly. Stable IDs survive property edits.

## Transactions

`beginTransaction(label)` captures a starting snapshot, selection, page and state
identity. Intermediate edits replace immutable nodes and emit invalidation. On
`commitTransaction()` the editor creates one diff record of changed nodes, asset
descriptors and relevant document metadata. Returning to the initial values is
not a meaningful edit and does not add history. `cancelTransaction()` restores
the exact starting document and selection. Nested transactions are rejected.

Each standalone command starts/commits its own transaction. A pointer gesture
begins once, applies many updates, then commits once; Escape cancels it. Undo or
redo must resolve/cancel a still-active gesture before traversing history.

## Undo and dirty state

History stores before/after values for touched nodes/descriptors, not the whole
serialized document for every pointer event. The default combined undo/redo byte budget is
64 MiB and the oldest records are removed when it is exceeded. This budget
is not a fixed edit-count limit. Source image bytes are retained separately while
history can refer to them, capped at 512 MiB and garbage-collected once neither
current nodes nor history need them. Unused assets are omitted from saves.

Each committed document edit also stores the before/after active page and
selection. Undoing deletion, page duplication, cross-page reparenting or paste
therefore returns to a meaningful editing context; redo selects the resulting
objects. Selection/page navigation alone does not create document history or
make a document dirty. `documentRevision` increases for document replacement,
mutations and history traversal, including cancellation that restores a changed
snapshot; selection-only notifications do not increment it.

Saved state uses history identity, not merely a boolean or an undo-stack length.
Undoing back to the saved identity is clean; branching edits after undo are a new
identity. `markSavedRevision(revision)` is the safe asynchronous-save completion
path: later edits remain dirty. `markSaved()` is only for a confirmed current
snapshot and cannot complete an active transaction. `markUnsaved()` explicitly
marks restored recovery or a new sample as unsaved without fabricating an edit.

## Structural correctness

Select top-level nodes to avoid applying a command twice to a selected ancestor
and child. Structural edits update parent lists and child pointers together.
Invalid reparenting/cycles and attempts to edit inherited locked objects fail.
Grouping preserves world transforms and requires adjacent siblings so unselected
stacking order is not silently changed. Ungrouping refuses nonneutral group
opacity/blend/clipping because flattening those effects would change appearance. Missing or incompatible assets
fail before document replacement. Updates cannot use a property patch to rewrite
identity, type or parent/child topology.

## World-space selection commands

All commands below operate on top-level selected roots, inherit lock/visibility
checks and join an existing transaction or create one undo step themselves.
Invalid operations are checked before mutation. A group root carries its whole
subtree; selecting a child as well never transforms it twice.

| Command | Contract |
| --- | --- |
| `transformSelection(delta, {nodeIds?, initialTransforms?})` | Apply an invertible world-space affine delta. Optional initial matrices are the roots' **local** transforms captured at gesture start; each update derives from those snapshots rather than accumulating error. Parents must remain stable during that gesture. |
| `alignSelection(left / center / right / top / middle / bottom)` | For two or more roots, align their world geometric AABBs to their union. A single direct frame child aligns to that frame's world AABB. A single page/group child has no target and is unchanged. |
| `distributeSelection(horizontal / vertical)` | Require at least three roots; sort by world minimum coordinate, keep the first and last fixed, and give all adjacent objects equal edge-to-edge gaps, including negative gaps when overlapping. |
| `flipSelection(horizontal / vertical)` | Reflect around the world selection-bounds center, preserving affine information and local object dimensions. |
| `reorderSelection(front / back / forward / backward)` | Reorder each parent independently, preserving the selected roots' relative stacking order; forward/backward move across one unselected neighbor. |
| `moveSelectionToParent(parentId, index?)` | Preserve world geometry, reject cycles, hidden/locked targets and depth overflow. `index` is a slot in the destination's **original** child array, before selected siblings are removed; omission appends. Insert roots in scene paint order and retain their selection order. Moving across pages activates the destination page. |
| `duplicateSelection(offset = {x:20,y:20})` | Clone roots/descendants with fresh node IDs and shared original image resources. Offset is in world coordinates. `{x:0,y:0}` joins an Alt-drag transaction, so copy plus drag is one undo. |

These operations preserve local node styles. Reparenting into another container
can change inherited opacity, blending or clipping; it preserves world geometry,
not an arbitrary container's visual effects. Geometric AABBs exclude strokes and
clip effects. Runtime rendering is not imported into the command core.

## Pages and guides

`addPage(name?)`, `renamePage(id,name)`, `duplicatePage(id?)`, `deletePage(id?)`
and `reorderPage(id,index)` are undoable. Duplicate/delete default to the active
page. Page duplication remaps every node and guide ID while sharing exact image
resources. The active page/selection follows the copied content. Deletion
retains at least one page and activates an adjacent page when necessary.
`reorderPage` accepts the desired final zero-based index; the original page count
also means append.

`addGuide(axis,position,pageId?)` returns its new guide ID.
`updateGuide(id,position,pageId?)`, `removeGuide(id,pageId?)` and
`clearGuides(pageId?)` update the page node through ordinary diffs. The optional
page defaults to the active page. Guides use world coordinates, and page locks,
global guide ID uniqueness, finite positions and the combined 10,000-guide limit
are enforced. A guide drag uses one transaction; repeated moves coalesce, Escape
restores its initial position, and undo/redo restore immutable guide arrays.

## Clipboard and asynchronous resource validation

`exportSelection(): {document,assets} | null` produces a fresh single-page
document containing selected roots in paint order, their complete subtrees and
only referenced image resources. Root transforms are expressed in world space;
styles on copied nodes are retained. An unselected ancestor's clipping/opacity
is not flattened into the fragment. The transport page has no source guides or
appearance. Returned resources are independent byte copies.

`pasteDocument(fragment, assets, {parentId?,offset?,at?} = {})` returns
`Promise<string[]>` with the newly selected root IDs. It validates a single-page
current-schema graph, copies and checks original image bytes/headers/dimensions/
SHA-256, remaps every node ID and asset reference, and checks the complete result
before mutation. Resources with matching metadata **and** byte content can be
reused; unrelated resource IDs and undo-retained bytes are never overwritten.
The 512 MiB retained-image budget includes existing history resources.

The parent defaults to the active page. Default paste translates the fragment
by world `{x:20,y:20}`; an explicit zero offset pastes in place. `at` centers the
fragment's world geometric bounds at that point, defaulting to zero offset;
an explicit offset is then added. Root transforms are converted through the
destination parent's inverse world matrix. The transport page is not inserted.

Before asynchronous image verification, the command captures the current
document generation/ID, revision, active page and transaction identity. Any
change rejects the pending paste before content is inserted. An unchanged
external transaction is supported. A successful paste and its resulting
selection are one history step; failures leave the current document untouched.

The UI's asynchronous Copy/Cut additionally captures document/revision/selection
before writing the system clipboard. Cut deletes only after a successful system
write and only if that context is still unchanged. If a browser cannot write the
system clipboard, the explicit local clipboard fallback preserves the original
objects; native clipboard success permits one undoable deletion. Clipboard
transport still uses the normal bounded, checksummed EXDESIGN codec.

## Later automation/collaboration

A future plugin or MCP call should invoke explicit commands with a transaction
scope and return a resulting revision. A network operation protocol will need
ordering, permissions and conflict resolution; these local diff records are not
a ready-made CRDT wire format. Do not promise collaborative undo semantics yet.
