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
