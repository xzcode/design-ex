# EX Design 0.16.0-rc.3 — public preview candidate

**Release preparation only. This candidate is not yet published.** A public
preview requires explicit approval and completed review of the release gates.
The tested source is commit
[6a6592d](https://github.com/xzcode/ex-design/commit/6a6592d1284b33230646104f63082c867db7d46b).
This version is not a stable 1.0 release.

## Included capabilities

EX Design is a local-first design and image-editing studio with an editable
vector and raster document model, paths and shapes, text, fills and strokes,
components and variables, automatic layout, prototype previews, image
adjustments, masks and retouching. The editor includes game sprite/atlas
export, explicit interchange conversion, reviewed JSON automation and
declarative plugins, an optional revision-based collaboration service and
a standalone Web product with IndexedDB projects and offline caching.

The EX Design name and centrally approved EX Brand V2.4 icons are used.
The RC3 candidate corrects PWA icon sizes, Windows installer identity and
version ordering, and Linux legacy package replacement. Existing
EXDESIGN schema 11, application identifier, local data keys and protocol
markers are retained.

## Distribution plan

| Asset | Target |
|---|---|
| ex-design-0.16.0-rc.3-windows-x64.msi | Windows x64 MSI |
| ex-design-0.16.0-rc.3-windows-x64-setup.exe | Windows x64 NSIS installer |
| ex-design-0.16.0-rc.3-linux-x64.deb | Debian/Ubuntu-family Linux x64 |
| ex-design-0.16.0-rc.3-linux-x64.AppImage | Linux x64 AppImage |
| ex-design-0.16.0-rc.3-macos-arm64.dmg | Apple Silicon |
| ex-design-0.16.0-rc.3-macos-x64.dmg | Intel Mac |
| ex-design-0.16.0-rc.3-web.zip | Static Web application |
| ex-design-0.16.0-rc.3-collaboration.zip | Optional Node.js 24 collaboration service |

These names describe the prepared distribution layout, not existing GitHub
Release assets. `SHA256SUMS` and `release-manifest.json` are generated only
after both pinned source CI runs pass and actual installer bytes match their
recorded manifests.

## Installation and data

Back up important EXDESIGN files. For Windows, use the installer matching
your architecture. The older pre-rename Design EX RC1 MSI belongs to a
different product family; uninstall that preview explicitly before using EX
Design. RC2 to RC3 uses the retained EX Design upgrade identity. Prefer MSI
if an earlier MSI installation is present; NSIS cross-installer migration
is not certified. RC3's Windows Installer ProductVersion is 0.16.1.
Linux DEB replaces the obsolete design-ex package. On macOS, use the DMG
matching the processor architecture; replace the old application explicitly
and preserve its application-data directory. Clean installs and in-place
upgrades are separate gates.

Web files must be served from a dedicated HTTPS origin root. Follow the
Web product deployment specification, including CSP, MIME types and cache
policy. The collaboration bundle runs on Node.js 24 with a private data
directory; a trusted HTTPS reverse proxy is required for remote use.
Browser storage and recovery are not backups. Download important work.

## Preview limitations

Native installer code signing, macOS notarization, full native dependency
license review and physical-device interactive/GPU acceptance remain
release-review gates. An installer checksum is not a signature. This
preview does not claim full Photoshop/Figma parity, unrestricted PSD/PDF
round trips, CMYK editing, real-time CRDT or live MCP desktop control.
Game exporters other than the separately verified Phaser runtime require
engine-specific acceptance. See the project capability contracts.

CI: [portable/browser](https://github.com/xzcode/ex-design/actions/runs/47085574072),
[desktop and upgrade](https://github.com/xzcode/ex-design/actions/runs/47085573930).
Actual status and exact artifacts are recorded by the release staging tool.
