# Design EX contributor instructions

- Work toward the milestones in docs/milestones; never call a build result a native runtime or hardware GPU validation.
- Document model and editor state have one authority in TypeScript. Vue is presentation; the renderer is read-only. Rust owns native persistence.
- All user document mutations pass through editor commands/transactions. A drag creates one undo step and Escape restores its initial state.
- Keep portable packages free from Vue, Tauri, DOM globals at module import, and filesystem access.
- Bundle WASM and fonts locally. No runtime CDN, telemetry, login or backend for core editing.
- English default README plus README.zh-CN.md. UI strings use i18n; theme/locale/panel preferences persist.
- Do not invent a new EX logo; use the approved pinned asset in assets/ex-brand and the existing packaging icons.
- Avoid fake controls or claimed features without implementations. Distinguish deferred scope and unverified platforms.
- Test substantive risks: graph invariants, transactions, file validation/recovery, transforms, and rendering. Do not inflate test counts.
- Preserve user work. Save atomically and validate external documents/resources before use.
- Keep THIRD_PARTY_NOTICES.md and versioned file-format docs current. No copyleft code without a separate decision.
- Do not change remote default branches or force-push shared history.
