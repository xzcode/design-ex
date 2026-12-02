# Web product — M14

Design EX 0.15.0-alpha.1 ships a separate browser build of the existing
editor. It preserves schema 11, EXDESIGN ZIP compatibility, rendering,
local game exports, automation review and optional revision collaboration.
There is no mandatory account, hosted database, analytics, runtime CDN,
or dependency on the desktop native bridge.

## Build and serve

Use Node.js 24 and the pinned pnpm version:

```sh
pnpm install --frozen-lockfile
pnpm web:build
pnpm web:serve
```

Open http://127.0.0.1:1424. The static deployable output is
`apps/web/dist/`, separate from `apps/desktop/dist/`.
`pnpm build` builds desktop frontend, collaboration server and web product.
`pnpm web:test` exercises the production web output.

Deploy the complete web directory at the root of a dedicated HTTPS origin.
Do not deploy only index.html or rename generated assets. The included
loopback-only server serves correct MIME types, denies traversal and
non-GET/HEAD requests, uses a CSP based on the native application policy,
and does not expose source maps. A reverse proxy may provide TLS.
Use no-cache for HTML, service worker, manifest and other unversioned
assets; immutable caching is appropriate for content-hashed JS/CSS.
Serve `.wasm` as application/wasm, `.mjs` as JavaScript and
`.webmanifest` as application/manifest+json. Deploy releases atomically;
do not delete previous content-hashed assets during a rolling deployment.
Use the same CSP as the included server. The browser needs HTTPS (or a
loopback secure context) for service workers and cryptography.

## Project library

File > Open and the Projects button open the library. Web startup opens
the library. Create/open documents or import an existing EXDESIGN
file. Save writes the complete validated EXDESIGN snapshot to
origin-scoped IndexedDB, not a network service. Save as new project
creates a distinct local project entry. Download copy starts a browser
download and does not mark a dirty document saved.

Project records contain an independent UUID, document identity, revision,
name, updated time, byte size and SHA-256 checksum. Metadata and binary
archives reside in separate stores so listing does not load every
document into memory. Saves and deletes update both stores atomically,
with revision compare-and-swap in the transaction. A stale tab cannot
replace or resurrect a changed/deleted project. Save As or reopen after
conflict; no implicit overwrite. Reading verifies the archive checksum and
identity, then uses the normal bounded EXDESIGN decoder. Deletion requires
explicit confirmation. The currently opened project cannot be deleted by
the same library dialog. Browser downloads provide portable backups.

## Recovery and storage

Committed dirty edits are debounced into independent recovery draft
records per active page session. They never share a single cross-tab
overwrite slot. A saved/discarded document clears its own draft; after
an interrupted session, retained drafts are listed in the library. Opening
a recovery draft opens an unsaved copy, without binding it to a saved
project or overwriting a newer project. Old recovery copies may remain
until the user explicitly deletes them; a new editing session writes its
own draft. Recovery is best effort: abrupt termination before a completed
transaction can lose the last in-flight edits.

The library reports browser-estimated usage and quota, and offers
navigator.storage.persist() when supported. Storage permission is not
guaranteed. Quota, blocked storage, corrupt archives and revision conflicts
surface errors; failed saves do not clear the unsaved state. The archive
limit stays at the existing EXDESIGN file-format limit; project count
depends on browser quota, not an invented application count cap.
Clearing site data, private browsing, origin changes or browser eviction
may remove projects and drafts. Persistent storage is not a backup.
Do not store the only copy of important work in browser storage.

## Offline shell and installation

The web build creates a branded manifest, a service worker and a hashed
inventory of all static assets, including CanvasKit WASM, local fonts,
PDF.js worker/resources and lazy-loaded editor chunks. Source maps are
removed from web output. The service worker precaches the exact build
with SHA-256 integrity requests; installation fails rather than
announcing a partial cache. It serves the known same-origin application
shell and known static assets. It does not cache collaboration requests,
Authorization-bearing requests, user archives, arbitrary URLs or
credentials. New releases wait for old controlled tabs to close;
there is no forced update that mixes versions. First access requires
network availability; subsequent offline reloads work after the shell is
cached, subject to browser storage retention.

The manifest and beforeinstallprompt handling enable installation when
the browser offers it. Installation behavior is browser/OS-specific;
the app is also usable as a normal website. Online/offline indicators
reflect browser network state, not a guaranteed reachable collaboration
server. Optional collaboration still needs a reachable configured server.

## Capability and support matrix

| Capability | Desktop | Web |
|---|---|---|
| Editable design, raster, image and game workflows | Existing renderer | Same renderer |
| EXDESIGN file transfer | Native chooser and atomic write | Import chooser and download |
| Save to local project library | Native disk files | IndexedDB, revision-checked |
| Recovery | Native recovery file | Independent origin-scoped drafts |
| Clipboard | Native system bridge | Browser permission or app-memory fallback |
| Offline startup | Bundled resources | First install caches resources |
| Collaboration | Explicit optional connection | Same protocol; CORS/TLS required |
| MCP | Separate source server | Import prepared JSON; no browser Node runtime |

Chromium desktop browser production flows are tested in this milestone.
Firefox and Safari compatibility, actual browser/OS PWA installation,
private-browser restrictions, quota exhaustion on specific devices,
mobile/phone editing, and public HTTPS deployment require additional
target-environment acceptance. The editor remains desktop/tablet-
landscape oriented; the project library adapts to narrower screens.
No new desktop permission is granted.
