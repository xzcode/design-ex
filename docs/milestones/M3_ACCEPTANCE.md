# M3 acceptance — 0.4.0-alpha.1

Base: M2 ed2b471. Branch milestone/m3-styles.

## Implemented

[Scope](M3_PLAN.md): rich text and paragraph styling, linear/radial fills, editable SVG import/export, even-odd paths and schema-3 migration. Native SVG file commands use explicit OS dialogs and bounded reads/atomic writes. No additional runtime dependency.

## Local evidence

- 78 unit tests pass, including actual CanvasKit software-rendered gradient and rich text pixels, line metrics, Unicode ranges, migrations and undo/serialization.
- Four M3 browser scenarios passed: gradient stop editing/handle drag/undo, rich text styling/editing/save, editable SVG import/export/reimport, and rejection of malicious SVG without document changes.
- TypeScript type checking and production build passed; five Rust persistence tests passed; cargo fmt and Python native harness syntax checked.
- M2 cloud CI passed. Its three Windows/macOS target builds passed; Linux native smoke failed because the fresh-document M2 recovery predicate still required M1's raster/text fixture. The predicate is corrected in M3, and the extended native runtime harness still needs a successful run.
- Full M3 cloud CI, desktop installer and native runtime gates are tracked on the PR/Actions; do not interpret compile checks as native dialog validation.

## Explicit scope boundaries

- Font selection uses the three bundled Noto families and fallback, not arbitrary OS font enumeration/import or embedded fonts. Bold/italic variants, advanced OpenType controls, direct canvas text editing and multiple paragraph formats within one layer are not implemented.
- Character ranges support UTF-16 code-point boundaries (not grapheme cluster segmentation). Styling existing runs is retained across a contiguous edit inferred from prefix/suffix. Paragraph properties apply to a text layer.
- SVG import is a strict, bounded subset (16 MiB, 20k elements, 100 levels); arbitrary CSS stylesheets, scripts, external references, filter/mask/pattern/use, complex text positioning, arbitrary clipping, and generic transformed/user-space gradients are rejected. Embedded PNG/JPEG only. External text is approximated to a text box using available fonts; path arcs are converted to cubics and external path bounding-box gradients use conservative geometry bounds. SVG text rendering is viewer/font-dependent; EXDESIGN is the authoritative format.
- Schema 3 is required for new saves; old files migrate from 1/2. No promise of reverse compatibility with M0–M2. Boolean operations remain destructive and use the top shape's paint, including gradient mapped to the new bounds.
- Historical Mac automatic CPU policy, Dock Quit confirmation gap, clean-install/signing/notarization and real hardware GPU, Windows/Intel Mac interactive tests, native file dialogs remain manual gates.
