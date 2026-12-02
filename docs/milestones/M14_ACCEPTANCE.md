# M14 acceptance — 0.15.0-alpha.1

Date: 2026-12-02. Scope: [M14 plan](M14_PLAN.md),
[web product specification](../specifications/WEB_PRODUCT.md).

M13 commit `6c036fb` completed
[full CI](https://github.com/xzcode/design-ex/actions/runs/46826062967)
and [all four desktop jobs](https://github.com/xzcode/design-ex/actions/runs/46826062977).

## Local verification

- All 191 existing unit tests across 32 files passed.
- TypeScript checks, desktop frontend, collaboration server and separate
  static web product builds passed. Web shell inventory: 221 assets,
  32,010,750 bytes, build identifier `9377c729cb9a19a621ddecc1`.
- Three real Chromium production web tests passed:
  1. Project save, decoded EXDESIGN backup, explicit download leaving dirty
     state unchanged, import, save as another project, confirmed deletion.
  2. Two independent tabs writing the same local project: stale write
     rejected, Save As preserves both versions, independent recovery drafts
     survive reload and recovery opens an unsaved copy.
  3. Service worker installation, actual offline reload, project opening,
     editing, local save and decoded download while the browser context is
     offline; no page errors, CSP violations or external requests.
- All five existing desktop-preview production tests passed, covering offline
  resources, PDF, game export, automation and collaboration. MCP stdio
  regression passed.
- Product mode is separate from the desktop build and ordinary browser
  preview; native and existing preview save/recovery semantics are retained.

## Remaining gates

The PWA manifest and installation flow are implemented, not a claim of
actual OS-level installation on every browser. Browser data is subject
to permission, quota and eviction; a downloaded backup is necessary for
durable portability. No public web deployment has been requested or
performed. Browser matrix beyond Chromium, mobile editing, public TLS
deployment and native builds remain separate acceptance gates. No master
merge or public release.

The implementation commit `83a29f4` subsequently passed [all CI jobs](https://github.com/xzcode/design-ex/actions/runs/46831057451) and [all four desktop jobs](https://github.com/xzcode/design-ex/actions/runs/46831057460).
