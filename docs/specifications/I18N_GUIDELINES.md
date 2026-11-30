# Internationalization

Locale preference is `system` or an explicit supported locale. Detect system
languages in order, normalize aliases, then fall back to English. Persist explicit
user preference. Do not overwrite it on each launch.

Available locale choices: en, zh-CN, zh-TW, ja, ko, de, fr, es, pt-BR, ru, ms, id, ar.
The initial catalogs contain all 159 current message keys in each of the 13
locales, including recovery, export, help and diagnostics. An integrated coverage
check found zero missing/unknown keys or interpolation-placeholder mismatches.
This establishes message coverage, not a completed professional linguistic
review. Native speakers should still review phrasing, typography, truncation and
locale-specific conventions before a polished localization release.

User-visible workbench strings come through message keys. User-created text,
object names, source filenames and code/format tokens are document data and must
not be translated automatically. Dynamic messages interpolate values; they do
not concatenate translated fragments. Keyboard modifier labels follow platform.

The overall chrome supports direction from locale. Canvas/world geometry and
export are never mirrored just because the application uses RTL. Inspector
numeric fields and file paths remain left-to-right where useful. Full Arabic
bidirectional text composition and locale-specific typographic behavior require
a separate text-engine acceptance set.

Bundled fonts must support accepted fixtures offline. A font missing glyphs must
not be called Unicode-complete. The renderer reports its available font families;
font loading failure is visible and does not silently invoke an external CDN.
