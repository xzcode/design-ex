# RC3 distribution boundary and signing readiness

Fixed candidate: 6a6592d1284b33230646104f63082c867db7d46b.
All original application bytes remain unchanged. These are review-only
workflows and evidence, not a public release authorization.

## Microsoft WebView2 Loader

The locked webview2-com-sys 0.39.1 crate's upstream VCS commit
edc2caf886175ccaebe86078c9cfe1ae2a187328 pins Microsoft.Web.WebView2 SDK
1.0.3800.47 in crates/update-bindings/src/main.rs. The exact official NuGet
package was fetched and SHA-256 recorded. All nine loader DLL, import
library and static library files (x86, x64, ARM64) match the corresponding
crate files byte-for-byte. The actual RC3 target uses MSVC static linking.
The Microsoft copyright and redistribution license from that package is
retained in assets/licenses/webview2-sdk-1.0.3800.47/LICENSE.txt, with
exact hashes and provenance in sdk-review.json. This notice must accompany
the Windows binaries. No Microsoft SDK binary or SDK archive is copied
into this repository. This resolves loader provenance and provides the
original notice; it is not a review of every Microsoft runtime/installer
component or a legal opinion.

References:
- https://github.com/wravery/webview2-rs/blob/edc2caf886175ccaebe86078c9cfe1ae2a187328/crates/update-bindings/src/main.rs
- https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3800.47
- https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution

## macOS

Apple's Xcode and SDK agreement distinguishes macOS application distribution
from distribution of the SDK itself. Section 2.4 allows macOS applications
to be distributed subject to that agreement; sections 2.5/2.7 restrict
copying and redistribution of Apple software and require preserving notices.
The objc2 upstream declarations explicitly flag Apple SDK-derived bindings.
Normal use of macOS system frameworks is not equivalent to redistributing
the SDK. Retain the Rust notices and confirm applicability of Apple's terms
to the actual dependency-derived code and distribution. No Apple SDK is
included in the companion. A legal conclusion is not claimed.

Inspect the verified DMGs using read-only mounts, codesign, Gatekeeper
assessment and stapler validation. Distinguish a valid ad-hoc signature from
a trusted Developer ID Application signature. An unstapled file may have
an online notarization record; the inspection records the observed status.

References:
- https://developer.apple.com/support/terms/
- https://v2.tauri.app/distribute/sign/macos/

## Linux

The verified RC3 DEB has one ELF executable and no bundled shared-library
files. It declares dependencies on libwebkit2gtk-4.1-0 and libgtk-3-0,
installed via the system package manager. RC3 AppImage has 173 shared
library files in its embedded filesystem. The new mapping job compares
their SHA-256 and retained Build IDs with authenticated Ubuntu packages.
A Build ID match is a provenance candidate, not proof of byte identity
or full corresponding source. Current apt candidate versions may differ
from the original build; original logged versions are preferred when
available. All matches and unresolved cases must remain explicit.

For AppImage, preserve upstream notices, exact relevant source packages
and applicable license/relinking obligations, including system libraries,
the runtime outside squashfs, and non-ELF bundled components. LGPL
obligations depend on the actual license/version and linking/distribution
method. Public AppImage distribution remains on hold pending review.
The DEB's smaller native distribution scope is preferable for an initial
Linux preview, but the EX Design binary and its own linked dependencies
still require notice/source and trust review.

Reference: https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html

## Signing and release scope

Windows: inspect the existing MSI/EXE Authenticode status; do not sign.
Signing requires an authorized code-signing identity or supported signing
service, not an SSL certificate. macOS: Developer ID signing and Apple
notarization require authorized credentials and verified resulting bytes.
Ad-hoc signing is not Developer ID notarization. Any newly signed packages
have different hashes and need updated manifests and acceptance evidence.
No private keys or account credentials are obtained here.

References:
- https://v2.tauri.app/distribute/sign/windows/
- https://v2.tauri.app/distribute/sign/macos/

Recommended initial scope, subject to explicit owner approval and remaining
checks: consider Web and collaboration separately; for Linux prefer DEB
over AppImage. Keep Windows/macOS artifacts internal until the relevant
notice, SDK and signing/release conditions have been reviewed. Do not
remove the original staged artifacts or claim that a completed review-only
workflow authorizes publication.
