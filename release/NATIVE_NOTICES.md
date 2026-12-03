# EX Design RC3 — native third-party notices and source companion

Candidate: 6a6592d1284b33230646104f63082c867db7d46b.
This archive supplements the exact, previously staged RC3 products. It does
not change the installers, confer legal clearance, or authorize publication.

The original target-resolved Cargo inventory and every recorded original
notice are preserved under original/. supplemental/ contains notices from
the exact upstream revisions identified by the checksum-verified crates'
.cargo_vcs_info.json metadata, plus provenance and hashes. For selectors,
the standard MPL-2.0 text is supplied separately because its crate has MPL
source headers but omits the full license text. The selector repository's
license declaration and exact source package are retained.

## MPL-covered code

The exact unmodified Cargo registry source archives for cssparser 0.37.0,
cssparser-macros 0.7.1, dtoa-short 0.3.5, option-ext 0.2.0 and selectors
0.38.0 are included under mpl-source/. Their SHA-256 values match Cargo.lock.
They remain governed by MPL-2.0, not by a new EX Design license. Recipients
may obtain those sources directly in this companion or via the URLs in
mpl-source/source-manifest.json. Preserve the accompanying MPL text and
source notices. If distributing the candidate, distribute this companion
and inform recipients how to obtain it alongside the executable products.
See https://www.mozilla.org/en-US/MPL/2.0/ and sections 3.1–3.2.

## Boundaries

The recovered objc2 family upstream LICENSE.md files contain licensing
declarations and explicitly raise Apple SDK-derived binding questions.
Retain them exactly; do not imply that they establish Apple SDK
redistribution permission. The WebView2 Rust bindings' upstream MIT
notices are distinct from Microsoft WebView2 Loader binaries/SDK terms.
The three LLVM-exception expressions retain the original package notices.
The actual linked code and Linux AppImage's bundled system libraries
require a separate distribution review, including applicable notices
and source/relinking obligations. This is technical compliance evidence,
not a legal opinion or a statement that all release obligations are met.

No signing/notarization, public release, deployment or master merge.
