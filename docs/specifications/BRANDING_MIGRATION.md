# EX Design naming migration

Repository: https://github.com/xzcode/ex-design
Display name: **EX Design** (formerly Design EX).
First renamed candidate: 0.16.0-rc.2.

## New public names

The desktop title, packaged application/product name, browser page and PWA
manifest, all 13 locale titles, onboarding/sample text, export notices,
generated ICC profile label, automation descriptions, collaboration startup
message, README, active documentation and future CI artifact names use
EX Design / ex-design. The title bar and settings show the real candidate
version; shortcut hints follow the current platform.

## Compatibility decisions

This is a display-brand change, not a data migration. Keep .exdesign,
schema 11, ZIP format marker "design-ex", the clipboard envelope,
com.ex-zone.design-ex application identifier, native executable basename,
private crate/workspace package identifiers, local preference and IndexedDB
keys, service-worker cache prefix, MCP tool names, protocol endpoints and
existing environment variables. No existing document names or user artwork
are rewritten. Existing ICC profiles retain their original bytes.

The approved EX Brand V1.0 artwork was preserved during RC2 renaming. The
subsequent approved EX Brand V2.4 update is pinned at ex-brand commit
d323d9f81769b0c82ec561887cd49130a57c15c4. Its catalog entry is icons/ex-design. A Git attribute preserves the exact
approved SVG even on
Windows checkout (without CRLF conversion). Historical test artifacts and
raw evidence retain their original names, recorded byte hashes and provenance.

Do not interpret retaining an internal identifier as an incomplete public
rename. Changing these identifiers without migration would risk hiding
existing recovery, preferences or project data. RC3 preserves the current
EX Design MSI upgrade family. The older Design EX
Windows family has a different GUID, and is not silently uninstalled.
Explicitly back up documents, uninstall the old Design EX preview, then install
EX Design. RC2 to RC3 is covered by a new Windows runner gate using real prior packages.
Linux DEB declares the old package replaced/conflicting/provided, and its
migration gate uses RC1. On macOS, replace the old named application
explicitly; keep the shared bundle identifier and do not delete application
data. Actual upgrade gate results must be checked separately; implementation does not
establish a passing test. M15 installers remain
candidate builds.
