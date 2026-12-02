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

The centrally approved EX Brand V1.0 assets and their recorded checksums are
unchanged. The upstream asset catalog continues to call this entry
icons/design-ex. A Git attribute preserves the exact approved SVG even on
Windows checkout (without CRLF conversion). Historical test artifacts and
raw evidence retain their original names, recorded byte hashes and provenance.

Do not interpret retaining an internal identifier as an incomplete public
rename. Changing these identifiers without migration would risk hiding
existing recovery, preferences or project data. Existing installer upgrade
behavior under the new product display name must be tested separately;
no claim of seamless upgrade is made. M15 installers remain candidate builds.
