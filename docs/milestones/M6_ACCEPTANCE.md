# M6 acceptance — 0.7.0-alpha.1

Scope: [M6 plan](M6_PLAN.md). Base M5 d9932218. Date: 2026-11-30.

## Local evidence

- Frozen pnpm install succeeded using Node 24.22.3 and pnpm 11.25.0.
- pnpm check: 108 unit tests across 17 files passed, including seven new M6
  tests; TypeScript and production Vite build passed.
- Targeted Playwright Chromium: two M6 browser scenarios passed (17.9 s),
  covering real pointer connection creation, transition editing, navigation,
  back without document mutation, delay, configured start, restart, CSS/JSON
  inspect, and persisted archive reload.
- Unit scenarios also exercise cross-page navigation, strict schema migration,
  immutable history, duplicate/reference remap, invalid graph rejection,
  transformed/clipped hotspot behavior, and deletion/reparent cleanup.
- First browser launch was blocked by missing OpenCloudOS shared libraries.
  Extracted the required RPMs into an isolated tool directory and reran
  successfully; no system package installation was needed.

## Open verification

Full browser regression, production CSP test and native platform builds are
tracked separately via CI. The local result is portable/browser evidence,
not M6-native manual acceptance. No release or master merge is implied.
Previous 8192 px transparent raster regression, hardware GPU stability,
native dialogs, Windows/Intel Mac interaction, Dock Quit, clean installation,
signing/notarization and approved artwork gates remain open.

M6 deliberately implements a local frame-navigation prototype, not full Figma
behavior. Refer to the plan for hotspot bounds, transition, flow and export limits.
