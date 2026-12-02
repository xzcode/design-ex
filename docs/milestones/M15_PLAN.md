# M15 — Release candidate

Stabilize the M0–M14 product rather than add unrelated feature families.
Preserve the approved EX branding, schema 11 and previous editing contracts.

- Measure the 1,000/10,000-node rendering baseline and improve proven hot
  paths. Keep general renderer semantics for gradients, stroke, masks,
  complex compositing and large coordinates. Verify actual pixels.
- Virtualize large layer lists while retaining hierarchy, selection, search,
  rename, drag and undo.
- Harden clean-state recovery, document replacement and modal keyboard focus.
- Build a version-aligned candidate with exact asset, brand and installer
  checksums, JavaScript runtime notices and native lock inventory.
- Verify local and cloud regression suites and add Firefox/WebKit browser
  jobs. Separate actual native runtime from package-only evidence.
- Track clean installs, target-device compatibility, physical GPU results,
  signing/notarization, long soak, license review and release authorization.

Version 0.16.0-rc.1 is an explicitly provisional release candidate. Do not
publish a stable version, merge master or expose a public service without
separate authorization and acceptance.
