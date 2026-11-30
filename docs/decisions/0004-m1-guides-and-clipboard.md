# 0004 — Page guides and interoperable selection transport

Date: 2026-11-30. Status: accepted for M1.

## Context

M1 requires persistent, undoable guides and selection copy between documents.
The M0 document validator rejects unknown properties by design. Silently adding
guides to schema 1 would misrepresent compatibility and risk losing them in an
older application. Copying only rendered pixels would lose editable hierarchy;
copying only JSON would lose original image bytes.

## Decision

Document schema 2 adds optional `guides` on page nodes. Each guide has a bounded
identifier, axis `x` or `y`, and finite world-axis coordinate. New pages have an
empty list. Guide arrays and entries are immutable editor state and use the same
difference history as other node edits. The renderer ignores this editing aid.

The ZIP container version remains 1. Loaders verify the original document bytes
against the manifest hash, validate an original schema-1 graph with schema-1
rules, then migrate in memory. They never insert guide defaults before original
validation. Saving writes schema 2. M0 rejects schema 2 safely; there is no lossy
backward-save mode in this milestone.

A selection becomes a fresh one-page document with its selected roots in world
coordinates, every descendant and only used image resources. The existing
bounded, SHA-256-checked EXDESIGN archive is Base64-encoded behind the text prefix
`DESIGN_EX_CLIPBOARD_V1\n`. The native clipboard plugin reads/writes text only.
Native permissions are restricted to those two commands. This uses the same
resource and archive validation at the file and clipboard boundaries.

Paste remaps IDs and resources atomically in one undo transaction. Async hashing
checks document generation, revision, page and transaction before mutation. Cut
waits for a successful system clipboard write and rechecks its original document
and selection before deletion. Browser-only memory copy is disclosed and keeps
Cut originals. Clipboard reads occur only for Paste.

Line, arrow, triangle, polygon and star tools generate existing normalized path
nodes. The selected creation parameters are not a second editable authority in
the document. This preserves one rendering/picking/serialization path until the
M2 professional path model is specified.

## Consequences

- Guides participate in save, recovery, page duplication and undo without adding
  renderer or native document state.
- Existing M0 files load with original resources intact; new files require M1.
- System text clipboards can carry fairly large archives; existing file budgets
  still apply. Binary clipboard formats and worker serialization remain later
  optimization work.
- Native Cocoa Edit actions can dispatch clipboard events independently of DOM
  keydown. The workbench handles `beforecopy`/`beforecut`/`beforepaste` availability
  and actual object events while preserving input/textarea defaults. Actual Mac
  menu interaction still needs target-machine validation.
