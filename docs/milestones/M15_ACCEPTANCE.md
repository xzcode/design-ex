# M15 acceptance — 0.16.0-rc.1

Date: 2026-12-02. Scope: [M15 plan](M15_PLAN.md),
[release gates](../specifications/RELEASE_GATES.md).

M14 commit `83a29f4` completed [all CI jobs](https://github.com/xzcode/ex-design/actions/runs/46831057451)
and [all four desktop jobs](https://github.com/xzcode/ex-design/actions/runs/46831057460).

## Executed local candidate verification

- All 193 unit tests across 33 files passed (two new viewport tests).
- TypeScript, desktop frontend, standalone collaboration service and
  independent static Web product builds passed.
- Four M15 Chromium browser tests passed: pixel-identical ordinary-leaf
  fast/general rendering paths in a transformed, clipped, isolated frame;
  actual 10,000-layer list with fewer than 80 mounted rows, distant selection,
  rename/search/undo; obsolete recovery removed on undo to the saved state,
  invalid archive rejected without replacing artwork; dialog Tab scope and
  focus restoration.
- All five existing production tests passed (offline resources, PDF,
  game export, automation, collaboration). All three independent Web
  product tests passed (project library, cross-tab CAS and recovery drafts,
  actual offline reload/edit/save/download).
- MCP stdio lifecycle/regression passed.
- Release audit passed: candidate version alignment, pinned brand hashes,
  all 261 Web precache assets and their integrity, required local resources,
  actual product SHA-256 inventories, JavaScript notice files and Rust lock
  package inventory. Local inventory has 38 installed JS packages and
  513 Rust lock entries. Two JS packages declare MIT but lack separate
  notice files in the installed package: `@napi-rs/canvas-linux-x64-gnu@1.2.1`
  (optional Node-side dependency), `@vue/devtools-api@6.6.4`.
  They require review; this is not a completed legal review or bundle SBOM.
- Added native Linux clean-undo recovery smoke; Python syntax check passed.
  Added runner DEB install/uninstall and installed native WebKit exercise,
  Windows MSI install/launch/uninstall, DMG copy/launch on both Mac targets,
  and installer checksums. Bash syntax checked locally. These are CI gates,
  not locally executed native install evidence.
- Added Firefox and WebKit engine jobs using the production Web scenarios.
  Neither browser engine was installed on the local verification server;
  actual results must be taken from CI.

## Measured rendering

Same Tokyo 2-vCPU AMD EPYC 9754 Linux VM, 3.5 GiB RAM, headless Chromium
159, 1,000 × 700 surface, DPR 1, 60 measured frames per case.
The baseline and final runs use the same scene and harness. Every tested
object is visible; no draw is skipped to improve this benchmark.
GPU denotes ANGLE SwiftShader software emulation, not physical GPU.

| Backend / objects | M14 mean / p95 (ms) | Final candidate mean / p95 (ms) |
|---|---:|---:|
| CPU / 1,000 | 15.80 / 26.50 | 9.10 / 16.60 |
| CPU / 10,000 | 80.88 / 87.00 | 55.27 / 97.60 |
| SwiftShader / 1,000 | 12.90 / 19.90 | 5.46 / 10.50 |
| SwiftShader / 10,000 | 96.01 / 166.00 | 52.33 / 69.10 |

10k mean render time fell approximately 31.7% on CPU and 45.5% on
SwiftShader. CPU 10k p95 increased; this run does not establish smooth
60 Hz interaction. The initial optimized run (before large-coordinate
precision guard) also showed 57.81 ms CPU and 48.98 ms SwiftShader mean
at 10k. Run-to-run variability is retained rather than hidden.
See [baseline](evidence/m15/renderer-before.json),
[initial optimized](evidence/m15/renderer-initial-optimized.json),
[final](evidence/m15/renderer-final.json), and
[comparison with source hashes](evidence/m15/comparison.json).

## Candidate boundary

All M0–M14 feature-stage acceptance is complete. M15 candidate code and
local verification are complete within this plan; full candidate CI,
browser compatibility jobs and native package/runtime verification still
require exact cloud evidence. Real target-device editing/install checks,
OS file dialogs and associations, signing/notarization, physical GPU
performance, sustained release-candidate soak, license review, actual Safari
and PWA installation, and prior bounded format/engine compatibility limits
remain separate. No stable 1.0 claim, public deployment, master merge,
tag or Release has been authorized or performed.

## RC2 — EX Design naming and Windows checkout fix

The canonical repository is now `xzcode/ex-design`. The public product name,
application titles, installer identity text, Web manifest, localized text,
export metadata, documentation and new artifact prefixes use EX Design.
Compatibility identifiers, EXDESIGN file data, stored preferences, MCP tool
names and the approved logo are retained. See
[branding migration](../specifications/BRANDING_MIGRATION.md).

RC1 CI evidence: [portable and browser matrix](https://github.com/xzcode/ex-design/actions/runs/46835736348)
completed successfully; [desktop build](https://github.com/xzcode/ex-design/actions/runs/46835736327)
completed on Linux and both macOS architectures. Windows built the packages
but failed the byte-exact brand checksum check because Git converted the
approved SVG's LF line endings to CRLF. RC2 marks that SVG `-text` to preserve
its pinned bytes across checkouts. Installer upgrades across the display-name
change and RC2 native installation still require cloud evidence.

RC2 local acceptance: 193/193 unit tests, 5/5 M15 stability scenarios (including
the renamed UI, all 13 locale titles, legacy preferences, old EXDESIGN input,
and narrow title-bar layout), 5/5 production regression scenarios, 3/3 Web
product scenarios, typecheck, desktop/Web/collaboration builds, MCP stdio
and release audit passed. The Web shell contains 261 verified precache assets.
The previous license, physical GPU, signing, notarization and target-device
gates remain open. No stable Release or feature merge into master.

## RC2 completed; RC3 — installation compatibility and publication preparation

Date: 2026-12-03.

RC2 rename commit `a35cd8f` passed [complete CI](https://github.com/xzcode/ex-design/actions/runs/46838311692)
and [all four desktop installation jobs](https://github.com/xzcode/ex-design/actions/runs/46838311586).
The subsequent approved EX Brand V2.4 commit `6161cd2` passed
[complete CI](https://github.com/xzcode/ex-design/actions/runs/47063433967) and
[all four desktop jobs](https://github.com/xzcode/ex-design/actions/runs/47063434043).
These are exact RC2 clean-run evidence, not RC3 upgrade evidence.

RC3 (`0.16.0-rc.3`) preserves the V2.4 icon bytes and derives Web manifest
image sizes from PNG headers, correcting the native source's 384-pixel
size. The release audit verifies actual icon files and manifest entries.
Windows pins the current RC2 EX Design MSI family GUID, disables downgrades
and uses MSI ProductVersion 0.16.1 (Windows ignores the fourth version
field). The earlier Design EX RC1 Windows family requires an explicit
uninstall/reinstall, rather than automatic removal. The Linux DEB declares
Conflicts/Replaces/Provides for the obsolete design-ex package.

The desktop workflow downloads the real RC2 Windows installer and RC1
Linux installer from the retained, pinned workflow runs above, verifies
their commit, target, file length and SHA-256 against the original manifests,
then tests MSI upgrade/recovery archive retention and DEB package replacement,
respectively. The macOS DMG gate remains copy and launch, not an in-place
upgrade. These newly configured native upgrade gates have not yet executed
on RC3. Artifacts expire according to the original runs' retention policy.

The missing Vue DevTools API 6.6.4 notice is restored from the verified
upstream version commit; its exact license and provenance are vendored.
The installed optional Node Canvas platform package's notice gap remains
recorded and distinguished from distributed artifacts. The audit confirms
no native addon files occur in the portable desktop frontend, static web
or collaboration service output. The local JavaScript notice review count
is now zero; this does not establish complete native licensing compliance.

Executed RC3 local verification:
- 193/193 unit tests, typecheck and all three product builds passed.
- MCP stdio regression and release audit passed; 262 verified precache
  assets, real PWA sizes 384x384 and 1024x1024, zero unresolved JavaScript
  notice checks under the above distribution boundary.
- The brand/locale/legacy-preferences/old-document/narrow-window browser
  scenario passed. All three Web product tests passed, including offline
  reload, editing, saving and download.
- Exact installed Tauri config schema includes the added packaging fields.
  Baseline checksum script Python syntax checked. No local PowerShell or
  native target installation test is claimed.

Remaining gates: RC3 cloud regression and upgrade tests, native dependency
license review, actual target-device interaction/installation and signing
or notarization, long soak and hardware performance. No feature merge,
public Release or public deployment.
