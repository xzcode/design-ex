# ADR 0002: Pin a coherent Tauri 2.12 set

Date: 2026-11-30. Status: accepted for the M0 lockfiles.

The registry offers Tauri Rust 2.13.0 and JS/CLI 2.13.0, but an actual Cargo
resolution of the desktop plus current `tauri-plugin-dialog` failed:

- Tauri 2.13 uses gtk 0.19 / gtk-sys 0.19.
- Available dialog 2.8.4 pulls rfd 0.17.2 using gtk-sys 0.18.
- Cargo rejects two dependencies with the same native `links = gtk-3` identity.

This is distinct from absent local OS development libraries. Do not “fix” it
with a version-mismatch override or by claiming a platform was tested.

Use Rust `tauri ~2.12.7`, `tauri-build ~2.7.6` and the matching JS API 2.12.5 /
CLI 2.12.6. The lockfile resolves dialog 2.8.4 and a consistent GTK 0.18 set.
The workspace minimum is Rust 1.90. Re-evaluate the newer Tauri line when a
compatible dialog/native dependency set is released and verified on target OSes.

Evidence: local `cargo info tauri@2.13.0`, `cargo update` resolution errors,
resolved Cargo.lock, and registry versions inspected during M0 implementation.
The native persistence crate tests and `cargo fmt --all -- --check` pass with
this lockfile. Complete desktop compilation is separately gated by system libs.
