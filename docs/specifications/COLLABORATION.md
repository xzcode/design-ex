# Collaboration protocol — M13

EX Design 0.14.0-alpha.1 adds an optional, revision-based collaboration
service. The local EXDESIGN format remains schema 11. Offline editing,
local save/recovery, automation and export continue without a service.

## Start a private service

Node.js 24 is recommended. From the source checkout:

```sh
pnpm install --frozen-lockfile
pnpm collab:build
export DESIGN_EX_COLLAB_CREATE_TOKEN="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))")"
export DESIGN_EX_COLLAB_DATA="$HOME/design-ex-shared"
pnpm collab:serve
```

The creation key must be exactly 64 lowercase hex characters. Keep a copy
in a secure password manager, not in source control or a shell history
containing its literal value. The service listens only on loopback
(default `127.0.0.1:18473`). The standalone generated
`apps/collaboration/dist/server.mjs` runs with Node 24; it is not a hosted
service or part of the desktop installer.

For remote members, deploy the service behind a TLS reverse proxy on a
trusted HTTPS origin. Preserve Authorization and the request headers,
limit request bodies to 32 MiB, enforce rate limits and timeouts, and
never log credentials or request bodies. Keep the backend port private.
Configure `DESIGN_EX_COLLAB_ORIGINS` with a comma-separated exact list of
approved client origins if the default list is insufficient; never
enable wildcard origins. For local testing the desktop accepts only
`http://127.0.0.1:18473`; remote service URLs must be HTTPS origins
without a path, credentials, query or fragment. Remote TLS proxy deployment
and WAN performance are separate deployment gates.

## Desktop workflow

Open **File > Collaboration**.

- Create a room by providing the trusted server origin, creation key,
  room name and owner name. The current document and all referenced
  asset bytes are explicitly uploaded as revision 1.
- Save the returned owner key securely. Only an owner can issue a
  separate editor/viewer member key and revoke non-owner members.
- Join using the room ID and member key. Downloaded archives are
  checksum-verified and fully decoded before the user applies a reviewed copy.
- Edit locally, then publish explicitly. Local file saving and shared
  publication are independent; publishing does not mark the local file saved.
- Refresh the room to check its current head, and fetch/reconcile before
  publishing from a stale base. Independent ordinary leaf edits can merge.
- On conflict, the server and local document are unchanged. Download
  either copy, or explicitly choose the server version after confirming
  replacement. Opening a reviewed shared copy resets the local undo stack
  and creates an unsaved local document; an existing saved file is not overwritten.
- Viewers can read versions and edit a private local copy, but server-side
  authorization forbids publishing or managing members.
- Disconnecting clears the in-memory connection. Tokens are not stored
  in EXDESIGN, local preferences or history. Save local work and retain
  the key/base information before exiting. Automatic reconnect/rebase of
  offline edits after a process restart is not yet implemented.

## Revision semantics

Each room has a stable document ID and monotonically increasing revision
number. The server validates the uploaded EXDESIGN with the existing
archive decoder, verifies asset hashes and records an immutable archive,
SHA-256, actor, timestamp, parent revision, operation ID and a bounded
node/asset/metadata change summary. The server serializes mutations,
checks roles at commit time and rejects stale bases with HTTP 409.
Successful operation IDs can be retried with identical actor, base and
archive hash; reuse with different content is rejected. Publication of a
semantically unchanged document does not add a revision.

The client performs a conservative three-way comparison of last accepted
base, local snapshot and the downloaded head. Identical and one-sided
changes can fast-forward. Concurrent disjoint ordinary leaf edits can
merge when structure, assets, layout/component graphs and dependent
metadata are unchanged. Concurrent changes to a single node, structural
changes, protected or complex scene changes, and invalid merged graphs
are explicit conflicts, not last-writer-wins. The merged document must
still pass the normal document validator; applying it does not publish
it automatically. The next publish uses the reconciled remote revision
as its expected base.

This is asynchronous, revision-based collaboration, not live
cursor/presence sharing, CRDT text editing, a distributed cluster,
or a full per-field merge of arbitrary concurrent edits.

## HTTP API v1

All room routes require an Authorization: Bearer header carrying a
member key, except room creation which requires the server creation key.
Creation/publish bodies are binary EXDESIGN archives.

| Method and path | Permission / behavior |
|---|---|
| GET /health | Readiness only |
| POST /v1/rooms | Creation key; X-Design-Room-Name and X-Design-Member-Name percent-encoded headers |
| GET /v1/rooms/:id | Active member; head, role, revision history |
| GET /v1/rooms/:id/revisions/:rev | Active member; exact archive bytes |
| POST /v1/rooms/:id/revisions | Owner/editor; X-Design-Base-Revision, UUID X-Design-Operation |
| GET /v1/rooms/:id/members | Owner; member metadata, never keys |
| POST /v1/rooms/:id/members | Owner; JSON name and editor/viewer role, new key returned once |
| DELETE /v1/rooms/:id/members/:memberId | Owner; revoke non-owner member |

Errors return JSON codes and 409 includes the current head for stale
commits. Keys are random 256-bit values; only SHA-256 digests are persisted
by the server. Revocation is checked on subsequent requests, not retroactive
removal of already downloaded files. There is no public signup, identity
provider, cross-room access or recovery of lost owner keys.

## Storage and operational boundaries

The service stores revision archives and a private metadata index in its
data directory. File writes use synced temporary files and atomic rename.
The index is replaced only after its new archive is written. A process
lock prohibits concurrent writers to the same data directory. A clean
shutdown removes the lock; after an unclean shutdown, an operator must
verify no service is running before removing a stale lock. Back up the
entire data directory while the service is stopped. This does not establish
power-loss durability or multi-host storage coordination. Keep files
private; encryption at rest must be provided by the host.

Preview limits: 16 rooms, 32 members per room (including revoked members),
128 revisions per room, 32 MiB compressed / 96 MiB expanded per archive,
12 MiB document JSON, 10,000 document nodes, 1 GiB aggregate indexed archive
storage and four concurrent request handlers. Limits fail explicitly;
history is not silently deleted. Crash-orphan cleanup, compaction, database
storage, distributed scale-out and managed deployment remain future work.
