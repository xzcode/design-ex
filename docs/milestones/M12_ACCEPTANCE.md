# M12 acceptance — 0.13.0-alpha.1

Date: 2026-12-02. Scope: [M12 plan](M12_PLAN.md),
[automation protocol](../specifications/AUTOMATION.md).

M11 formatting follow-up `d9c5421` has completed successfully:
[portable/Rust CI](https://github.com/xzcode/ex-design/actions/runs/46585169410)
and [desktop build](https://github.com/xzcode/ex-design/actions/runs/46585169438).

## Executed M12 verification

- 187 unit tests across 31 files passed (six new automation tests).
- TypeScript and production frontend build passed.
- MCP stdio self-check passed: initialization, tool discovery, valid plan
  and manifest handoff, permission and executable-field rejection,
  oversized/malformed input rejection and subsequent request recovery.
- Independent `@modelcontextprotocol/sdk@1.25.1` stdio client connected to
  the source server, listed all three tools, fetched a five-command sample,
  validated the returned import-ready plan, and received an error for an
  executable command. The SDK was installed only in a separate verification
  directory, not added as an application dependency.
- Three focused M12 Playwright scenarios passed: immutable preview and
  user permission, exact artwork with single undo/redo and editable save;
  plugin import/install/reload/action loading with no granted permissions
  and rejection of stale/invalid plans; selected-object update and separate
  destructive permission with cancellation.
- Four production browser tests passed, including the new automation
  workbench test under native CSP with no test hook or external request.
- Native Linux automation smoke added to the existing script and Python
  syntax checked. Actual native smoke and cross-platform build are CI gates.

## Scope and remaining gates

Schema 11 and the approved EX branding are unchanged. This is a bounded
declarative plugin system, not arbitrary third-party JavaScript execution
or a plugin marketplace. MCP validates and returns plans, not live control
of a running editor. No external model API, image generation, automatic
export or unrestricted filesystem/network access is implemented. Native
system-file chooser behavior, macOS/Windows manual interaction, signing,
notarization and clean installs remain separate release gates. No master
merge or public release.

The implementation commit `87aa7a2` subsequently passed [all CI jobs](https://github.com/xzcode/ex-design/actions/runs/46805733152) and [all four desktop jobs](https://github.com/xzcode/ex-design/actions/runs/46805733117), including Linux native automation smoke.
