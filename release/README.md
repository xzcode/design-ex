# M15 public-preview preparation

This is a separate preparation branch, based on the exact RC3 candidate
commit named in rc3.json. It does not modify application source, the
candidate branch, or master. The prepared release version remains
0.16.0-rc.3 so the public preview, if later authorized, uses precisely
the verified bits (no version-only rebuild and no downgrade from rc to beta).

The GitHub workflow has read-only repository/Actions permissions. It
does not tag, create a Release (including draft), sign, deploy or publish.
It first checks exact workflow identity, candidate SHA/branch, all expected
jobs, and availability of the required artifacts. Staging is blocked
unless both source runs are successful. It verifies every installer
manifest, byte length and SHA-256, the entire Web file set and each hash,
and the collaboration bundle and candidate guide. The resulting eight
product files, bilingual release notes, source-run manifest and checksums
are only workflow artifacts. The preflight is repeated just before staging
to reject a changed run or replaced artifacts. Artifacts have finite
retention; re-run against the same accepted inputs before expiry or
choose a newly reviewed candidate/run explicitly.

A separate runner resolves the Cargo lockfile for four target triples,
classifies conservative normal and build-only/proc-macro dependency
scopes, records features, license declarations, hashes and original
notice files and flags review items. The inventory is not a binary
SBOM and does not establish legal clearance. System libraries,
embedded native code, alternative-license selections and actual
distribution obligations need separate review.

After the source runs finish, re-run this preparation workflow if the
preflight was blocked. Review the native license evidence and the
release-staging manifest, then obtain authorization for any public
prerelease, signing, deployment or master merge. No signing material
is assumed or required by this workflow.
