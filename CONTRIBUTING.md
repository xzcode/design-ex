# Contributing

Use a topic branch and a pull request. The current milestone branch is
`milestone/m1-vector`, stacked on `milestone/m0-foundation`; `master` remains the integration branch.

1. Read [AGENTS.md](AGENTS.md), [architecture](docs/architecture/ARCHITECTURE.md), and
   [M1 acceptance](docs/milestones/M1_ACCEPTANCE.md). M0 evidence and manual gates
   remain available in its separate historical record.
2. Install Node 24, the pinned pnpm version, and Rust stable (at least 1.90).
   Desktop development also needs the OS dependencies listed by
   [Tauri](https://v2.tauri.app/start/prerequisites/).
3. Run `pnpm install --frozen-lockfile`, `pnpm check`,
   `cargo test --locked -p design-ex-native-services`, and `cargo fmt --all -- --check`.
4. Exercise the affected user flow. For editor/persistence work, save, reopen and
   export a real document. Browser success is not native desktop evidence.
5. Describe the problem, resulting behavior, validation and remaining limitations
   in the PR. Include platform, CPU/GPU, driver/WebView version, and backend for
   rendering measurements.

Keep changes scoped. No automatic release, telemetry, broad filesystem plugin,
placeholder feature controls, or unreviewed license changes. New dependencies
must be recorded in THIRD_PARTY_NOTICES.md. Assets require provenance and rights
compatible with distribution. Approved EX branding is maintained separately;
neutral development assets are not official brand decisions.
