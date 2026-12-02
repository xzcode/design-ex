# M13 acceptance — 0.14.0-alpha.1

Date: 2026-12-02. Scope: [M13 plan](M13_PLAN.md),
[collaboration protocol](../specifications/COLLABORATION.md).

M12 implementation `87aa7a2` completed
[full CI](https://github.com/xzcode/design-ex/actions/runs/46805733152)
and [all four desktop jobs](https://github.com/xzcode/design-ex/actions/runs/46805733117).

## Executed M13 local verification

- 191 unit tests across 32 files passed, including four M13 cases.
- TypeScript, production desktop frontend and standalone Node collaboration
  service bundle built successfully.
- Real HTTP integration tested creator authorization, invalid archives,
  owner/editor/viewer roles, member revocation, simultaneous CAS submissions
  with one accepted and one rejected, operation replay, history retrieval,
  CORS restrictions, stored key hashes and restart recovery. Invalid/missing
  stored archives fail closed. Existing EXDESIGN decoding is unchanged.
- Two independent browser-client cases passed. The first created a room,
  invited an editor, published separate changes, rejected stale publication,
  merged and reconciled the resulting shared document on both clients,
  downloaded the original history archive, and preserved a same-layer
  conflict until an explicit local backup/replacement. The second verified
  viewer publication is disabled, owner revocation is enforced and keys
  are not persisted in browser preferences.
- Five production browser cases passed, including actual explicit creation
  of a shared archive under the native CSP, decoded by an independent HTTP
  request. Prior offline, PDF, game and automation cases passed.
- MCP stdio regression check passed.
- Added native Linux production-UI service create/publish smoke; Python
  syntax check passed. Actual execution and four-platform desktop builds
  are CI gates, not yet asserted here.

## Decisions and limitations

The service is optional, binds loopback only, and is not deployed publicly.
Remote access requires a trusted HTTPS reverse proxy. This milestone uses
explicit revision-based collaboration instead of live CRDT synchronization.
Concurrent structural, complex and same-node changes are conservative
conflicts. Full snapshots are retained with revision/storage caps; no
automatic history compaction or remote account system. Keys and connection
state are in memory on the client, so process restart does not restore a
shared session or automatically rebase offline work. Shared-copy apply
resets local undo history, creates an unsaved local copy, and does not
overwrite the original disk file. See the contract for security, deployment,
quota and recovery details.

No master merge or public release.

The implementation commit `6c036fb` subsequently passed [all CI jobs](https://github.com/xzcode/design-ex/actions/runs/46826062967) and [all four desktop jobs](https://github.com/xzcode/design-ex/actions/runs/46826062977), including Linux native collaboration smoke.
