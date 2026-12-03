# Release candidate and distribution gates

EX Design 0.16.0-rc.3 is the current M15 candidate, not a stable 1.0 release.
The original roadmap's feature scope is implemented with the explicit
limitations in each milestone acceptance and capability matrix.

## Build and validate

```sh
pnpm install --frozen-lockfile
pnpm check
node scripts/check-mcp.mjs
pnpm release:check
pnpm exec playwright install chromium firefox webkit
pnpm test:e2e
pnpm exec playwright test -c playwright.production.config.ts
pnpm web:test
DESIGN_EX_WEB_BROWSER=firefox pnpm web:test
DESIGN_EX_WEB_BROWSER=webkit pnpm web:test
cargo test --locked -p design-ex-native-services
cargo fmt --all -- --check
```

The default build creates the desktop frontend, a standalone Node
collaboration bundle, and the independent static web application.
For desktop packages, use the four-platform Desktop build workflow
(or equivalent target-system builds). The workflow computes per-target
installer SHA-256 manifests after bundling. CI uploads the release audit,
web and collaboration outputs. A checksum validates bytes; it is not a
code signature or runtime test.

## Release audit

`pnpm release:check` checks application/Cargo/MSI version alignment, all
six approved branding files against the recorded ex-brand commit, required
local assets, every precache asset's byte length and SHA-256 integrity,
manifest icons, no web source maps, JavaScript license/notice inventory
and standalone collaboration service. The generated
`test-results/release/release-audit.json` records the source commit,
product files and SHA-256 digests, installed JS runtime dependency closure,
notice-review items and Rust lock inventory. It is not a binary-derived
SBOM or a completed legal review.

`scripts/prepare-notices.mjs` preserves installed package-level LICENSE,
COPYING and NOTICE files, including installed optional dependencies.
The product's Apache license, project third-party notice, bundled font
licenses and PDF.js component notices are included. Missing package
notice files are surfaced rather than invented. Native transitive
licensing requires separate review.

## Acceptance checklist

| Gate | Evidence required |
|---|---|
| Source integrity | Exact branch/commit/tree; clean worktree |
| Regression | All unit, browser, production and Web matrix tests |
| Native persistence | Rust tests and format check |
| Package matrix | Windows x64 NSIS/MSI, Linux x64 DEB/AppImage, macOS ARM64/Intel DMG, per-file hashes |
| Native runtime | Linux WebKit full exercise; macOS ARM64 launch; actual Windows and Intel Mac editing tests |
| Clean installs | Fresh target OS install/uninstall, file chooser, OS associations if provided, permissions and startup |
| Hardware performance | Physical GPU and CPU measurements, named target devices, large scenes and sustained editing |
| File compatibility | Actual target applications where claimed; explicit PSD/ORA/PDF and engine limitations |
| Browser matrix | Chromium, Firefox and WebKit engine smoke; actual Safari/OS PWA and mobile support as separately claimed |
| Legal | Review JS notice flags, native transitive licenses, bundled resources and distribution notices |
| Signing | Windows Authenticode, macOS signing/notarization and appropriate Linux distribution verification |
| Public deployment | Explicit HTTPS origin and TLS/security configuration, only if requested |
| Release approval | User review, separate approval to merge and publish |

For candidate acceptance, track each completed gate with exact run and
artifact URLs. Never reinterpret package generation as a clean installation,
a software WebGL adapter as physical GPU, or Linux Playwright WebKit as
Safari on macOS. No public release is created by either CI workflow.

## Existing limits

See INTERCHANGE.md, GAME_ASSETS.md, AUTOMATION.md, COLLABORATION.md and
WEB_PRODUCT.md. Photoshop/PDF/native editor format compatibility is
explicitly bounded; Photoshop smart-object internals and CMYK editing
are not implemented. Phaser was tested with an independent runtime;
other engine importers need actual runtime verification. M12 MCP prepares
plans rather than controls a live editor. M13 collaboration is explicit
revision synchronization, not real-time CRDT. M14 browser storage is
not guaranteed durable backup.

## RC3 upgrade and packaging gates

Pin the EX Design RC2 MSI upgrade GUID 5b450980-90f9-5c61-aa76-9f1aecd63b46.
Windows Installer compares only three ProductVersion fields, so RC3 uses
0.16.1 rather than a fourth-field-only increment. This numeric version is
independent of the application version 0.16.0-rc.3; choose a strictly higher
MSI ProductVersion for the next candidate. Downgrades are disabled. The
older Design EX RC1 MSI uses a different upgrade GUID; it must be explicitly
uninstalled before installing RC3. No silent removal of a second family.
The Linux DEB replaces the obsolete design-ex package.

Real upgrade baselines are immutable workflow-run artifacts:
Windows RC2: run 47063434043, commit 6161cd25a0844741ab6555bcc0b413c6812829d3;
Linux RC1: run 46835736327, commit 3f6a0a05457b17824f071951d3efee5ab33ef459.
CI verifies the matching retained checksum manifest and installer bytes.
These artifacts are subject to retention expiry; replace the reviewed baseline
explicitly when advancing the release. See branding migration for manual paths.

References: Tauri [WixConfig](https://v2.tauri.app/reference/config/#wixconfig)
and Microsoft [ProductVersion](https://learn.microsoft.com/windows/win32/msi/productversion).
