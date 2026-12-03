# RC3 release preparation handoff

Date: 2026-12-03.
Candidate: 6a6592d1284b33230646104f63082c867db7d46b.
This branch adds release tooling/documentation only.

## Verified candidate evidence at preparation time

- RC3 local 193/193 unit tests, typecheck, all product builds, Web 3/3
  and branding compatibility checks passed (candidate acceptance record).
- RC3 Firefox, WebKit, and Rust persistence CI passed.
- Windows MSI RC2-to-RC3 upgrade, recovery archive retention, startup
  and uninstall job passed. RC2 baseline bytes were SHA-256 verified
  in the runner against the original installer manifest.
- Linux RC1 old-name DEB to RC3 new-name replacement, installed native
  WebKit workbench and uninstall job passed.
- Intel macOS DMG copy/launch job passed.
- The ARM64 macOS job is queued and portable Chromium Web regression
  is still running at the time of writing. These are not passing evidence.

Source CI: https://github.com/xzcode/ex-design/actions/runs/47085574072
Desktop CI: https://github.com/xzcode/ex-design/actions/runs/47085573930

## This preparation branch

Local preflight queried the actual GitHub runs and correctly blocked
staging because required jobs/artifacts were pending. Local disposable
fixture checks verified the eight-product staging layout, manifest and
SHA256SUMS generation, rejection of an unaccepted candidate, wrong
commit, modified installer, extra web file and unsafe archive paths.
A small dependency-graph fixture checked normal/build/proc-macro and
dev-only edge classification. These fixtures are not release installers
and are never uploaded as release assets.

The preparation workflow will resolve the native lockfile for the four
desktop targets and export available exact notices and review items.
The stage job must receive successful source-run results and actual
artifact bytes before producing a release-staging artifact. Re-run the
preparation workflow after source-run acceptance if staging was blocked.

No actual signing, notarization, native legal clearance, physical-device
test, public tag, GitHub Release, deployment, or master merge is claimed.
The candidate has not been publicly released.
