# Coordinate system

All document geometry uses logical pixels; device pixel ratio affects only the
render surface, never stored geometry. Axes start at the top-left with +x right
and +y down. Angles shown by the UI are degrees; matrix functions use numeric
sin/cos as needed.

A node's sole affine transform is `[a, b, c, d, e, f]`:

```
x_parent = a * x_local + c * y_local + e
y_parent = b * x_local + d * y_local + f
```

Matrix multiplication is ordered `parentWorld * childLocal`. Width and height
are local geometry dimensions, not a second world transform. A page/world point
is transformed into screen CSS pixels by:

```
x_screen = viewport.x + viewport.zoom * x_world
y_screen = viewport.y + viewport.zoom * y_world
```

The inverse applies to pointer hit testing. The framebuffer applies DPR after
this transformation. Pointer coordinates must first subtract the canvas DOM
bounding rectangle; CSS sizing and framebuffer sizing are different quantities.

Zoom about a cursor preserves its world point by adjusting viewport translation
at the same time as zoom. Hit testing walks back-to-front, honors inherited
visibility/locking and frame clipping, and transforms the point to node-local
space. Ellipses use elliptical containment; paths use curve flattening for
picking. Flattened picking is approximate and is not a pixel-perfect alpha test.

Bounds are transformed corner AABBs. Grouping reparents selected siblings while
preserving world transforms. Ungrouping composes the group's transform into the
children. A singular or non-finite transform is rejected at the data boundary.
Bounds and clipping tests must not be confused with full constructive geometry.

M0/M1 SVG path coordinates use a normalized 0–100 box; width/height scale the path.
M1 shape presets use this same convention; it is not an SVG file importer. Any later change
requires migration rather than interpreting old paths differently.
