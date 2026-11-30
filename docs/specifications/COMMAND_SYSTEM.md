# Editor commands and history

`Editor` owns an immutable document snapshot and exposes operations for node
creation/property updates, selection, grouping/ungrouping, ordering, duplication,
deleting, page creation, document renaming and image import. The renderer and Vue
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

Saved state uses history identity, not merely a boolean or an undo-stack length.
Undoing back to the saved identity is clean; branching edits after undo are a new
identity. `markSavedRevision(revision)` is the safe asynchronous-save completion
path: later edits remain dirty. `markSaved()` is only for a confirmed current
snapshot and cannot complete an active transaction.

## Structural correctness

Select top-level nodes to avoid applying a command twice to a selected ancestor
and child. Structural edits update parent lists and child pointers together.
Invalid reparenting/cycles and attempts to edit inherited locked objects fail.
Grouping preserves world transforms and requires adjacent siblings so unselected
stacking order is not silently changed. Ungrouping refuses nonneutral group
opacity/blend/clipping because flattening those effects would change appearance. Missing or incompatible assets
fail before document replacement. Updates cannot use a property patch to rewrite
identity, type or parent/child topology.

## Later automation/collaboration

A future plugin or MCP call should invoke explicit commands with a transaction
scope and return a resulting revision. A network operation protocol will need
ordering, permissions and conflict resolution; these local diff records are not
a ready-made CRDT wire format. Do not promise collaborative undo semantics yet.
