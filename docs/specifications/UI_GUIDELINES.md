# Workbench and interaction guidelines

## Layout

The desktop workbench uses a compact title/menu area, left tool rail and layer
list, central canvas and right inspector. The user can adjust panel widths.
Canvas space should remain the dominant area. Panels have distinct surface tones,
consistent separators and clear selection/focus states. A status area reports
zoom and document state; renderer diagnostics belong in developer views, not in
normal editing decisions.

The native titlebar is integrated with the workbench. Window controls remain
available, drag regions exclude buttons/inputs, and platform shortcuts use
Command on macOS and Control elsewhere. Closing a dirty document requires a real
save/discard/cancel decision. A failed/cancelled save must not close the window.

## Editing

- One completed gesture creates one undo entry; Escape cancels the gesture.
- Selection overlays are transient UI and never appear in exports.
- Shift modifies selection where applicable; hit tests respect locked and hidden
  ancestors. Frame clipping must match what is visible.
- Numeric inspector edits validate finite dimensions/transforms before commands.
- Editable text and inputs remain selectable; panel labels and drag controls do not.
- Actions unavailable in the current selection are disabled, not silently ignored.
- Empty states explain the next action without providing a separate promotional
  welcome page.

## Themes and accessibility

The themes are black, gray, white and soft white. Use semantic CSS variables for
canvas/panels/borders/text/selection/focus. Preserve legibility and clear regions
in every theme. Theme changes must not change document colors or exports.

Use semantic buttons, labels and keyboard focus. Icon-only actions need accessible
names/tooltips. Keyboard operation must not intercept typing inside text fields.
The canvas model does not replace native input fields for property/text editing.

## Branding

Use neutral “Design EX” typography until the approved EX series source asset is
imported. Existing approved EX corner marks and logo proportions must not be
redrawn by guesswork. Development packaging assets are not a new logo decision.
