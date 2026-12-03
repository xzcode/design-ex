# Signing prerequisites — owner-controlled

No signing identity has been provisioned or used. Existing RC3 package
hashes must not be changed silently. The distribution inspection workflow
observes actual signatures on those exact bytes.

For macOS direct download, obtain a Developer ID Application identity
through the authorized Apple Developer account. Configure Tauri's supported
Apple certificate import and notarization authentication (certificate
material and passwords or supported App Store Connect API credentials)
using a protected GitHub environment or an authorized isolated signing
machine. Never commit private keys. Do not disable Gatekeeper. Do not
equate ad-hoc codesigning or a successful CI launch with notarization.

For Windows use a trusted code-signing certificate or the authorized
hardware/cloud signing service supported by the selected certificate
provider. Do not substitute an SSL/TLS certificate or assume that a PFX
can be exported from a hardware-protected signing identity. Establish
publisher identity, SHA-256 signatures and trusted timestamping. Tauri's
signCommand can invoke the authorized provider as documented; do not
embed credentials or shell fragments from untrusted data.

Once an owner supplies a signing route and explicitly approves signed
build preparation, pin the source commit, sign the native binary and
installers as applicable, verify signatures, notarization/stapling and
package identities, then regenerate SHA256 manifests. Re-run actual
installation and upgrade checks against the signed artifacts. The signed
outputs are new bytes; the accepted unsigned/ad-hoc RC3 hash manifests
cannot attest to them.

References:
- https://v2.tauri.app/distribute/sign/macos/
- https://v2.tauri.app/distribute/sign/windows/
- https://developer.apple.com/support/terms/

No new account, paid service, certificate purchase or public distribution
is authorized by this document. Keep all credential values outside chat
and source control.
