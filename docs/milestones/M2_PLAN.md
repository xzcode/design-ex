# M2 — Professional paths

Version 0.3.0-alpha.1; based on the independently reviewable M1 branch.

- Pen: click corner anchors, drag cubic handles, close at the first anchor or finish an open path; cancel the transient draft without document mutations. P selects pen; the M1 curve preset remains separate.
- Node mode: N, double-click a path or use the inspector. Convert rectangles and ellipses explicitly. Select an anchor, move it and its handles, edit controls, convert smooth/corner, insert on a segment, delete, nudge and open/close a contour.
- Geometry: parse normalized SVG path data into transient contours; preserve affine transforms; serialize compatible M/L/C/Z geometry. Quadratics convert exactly; arcs and ellipses use cubic approximations. Bounds are conservative control hulls.
- Boolean operations: union, difference, intersection and exclusion (XOR) through CanvasKit PathOps, in parent coordinates. Adjacent closed vector siblings only; bottom object is minuend, top object supplies paint. Results replace operands atomically with one editable path. Invalid or empty results leave the original document untouched. Undo restores originals. This is not a live/nondestructive boolean group; painted stroke outlines are not operands.
- Keep document schema 2 and EXDESIGN container 1. Do not add SVG interchange, text/styles, or layout features in this phase. Maintain all locale catalogs and existing M0/M1 behavior.
- Verify geometry, commands, real WASM, browser gestures, save/reopen and native Linux recovery/undo. Build desktop targets without claiming unexecuted platform validation.
