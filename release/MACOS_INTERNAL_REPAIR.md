# macOS RC3 internal resource-seal repair

The original RC3 DMG builds from commit
6a6592d1284b33230646104f63082c867db7d46b passed native launch checks, but
the later signature inspection found an invalid resource seal on ARM64,
and no signature on Intel. Neither passed Gatekeeper assessment.

This preparation branch preserves the accepted source commit and original
installers. It verifies each input DMG against its original installer
manifest, mounts it read-only, copies the app, validates the bundle ID
and CPU architecture, and seals the whole app with an explicit ad-hoc
signature. No signing identity, account, private key or paid signing
service is used. No system security settings or quarantine attributes
are removed. Nested code is rejected unless an explicit signing plan
is implemented. The original application plist, non-executable resource
bytes and original entitlements must remain unchanged.

The new internal DMG has a standard app/Applications layout and an
internal-test notice. The new file is separately named and hashed:
`ex-design-0.16.0-rc.3-macos-{arm64,x64}-internal-r1.dmg`.
The workflow verifies the whole app's resource seal after signing,
after mounting the new DMG, and after copying it from the DMG. It also
verifies the DMG's integrity, repeats native launch on the matching
architecture, and records observed Gatekeeper/staple results. It uploads
a test installer only if integrity and launch checks pass. New hashes
must never replace RC3's existing staging manifest without a separate
release decision.

Future desktop CI on this branch uses an explicit internal macOS
signing overlay and requires strict verification before running launch
smoke. The full Tauri build integration is not validated merely by
the repair-only workflow; it will need its own build evidence when merged.
The preparation branch does not change the application source or version.
It does not assert Developer ID signing, notarization or public acceptance.
Actual Developer ID signing/notarization remains dependent on the
owner's authorized signing identity and account.

References:
- https://developer.apple.com/documentation/xcode/creating-distribution-signed-code-for-the-mac/
- https://developer.apple.com/library/archive/technotes/tn2206/
- https://v2.tauri.app/distribute/sign/macos/
