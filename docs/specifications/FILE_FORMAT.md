# EXDESIGN file format, version 1

Extension: `.exdesign`. Container: ZIP. Semantic codec:
`packages/file-format/src/index.ts`. Files are self-contained and require no
remote URL to open.

## Entries

```
manifest.json
document.json
assets/images/<assetId>.png
assets/images/<assetId>.jpg
```

Only assets actually enumerated by the manifest are accepted. V1 does not yet
include thumbnail, metadata extension directories or arbitrary attachments.
Unrecognized entries/fields or a newer version fail explicitly. Do not discard
unknown data and resave a misleading partial document.

The manifest has this shape:

```json
{
  "format": "design-ex",
  "version": 1,
  "document": "document.json",
  "documentSha256": "<64 lowercase hexadecimal characters>",
  "assets": [{"id": "<asset ID>", "path": "assets/images/<asset ID>.png"}]
}
```

`document.json` contains schema-v1 scene data. The manifest digest verifies those
exact bytes; each asset descriptor's SHA-256 verifies its original bytes. Image
headers/dimensions must match descriptors. These hashes detect corruption and
identity changes; they are not a signature proving trusted authorship.

## Load pipeline

1. Bound the archive and parse ZIP metadata before inflation.
2. Reject unsafe paths, repeated filenames, overlapping entries, unsupported
   compression, encrypted or multi-disk archives and incompatible versions.
3. Enforce entry and aggregate budgets before decoding, then inflate in bounded
   4 KiB compressed chunks while checking actual output against declared sizes.
4. Decode and validate manifest/document JSON, complete graph and resource refs.
5. Verify document/asset digests and image metadata.
6. Replace the live editor only after every validation succeeds.

Limits: archive 256 MiB; total uncompressed contents 512 MiB; any entry 128 MiB;
JSON 32 MiB; entries 10,004. Native reads have the same 256 MiB archive limit;
new image imports are restricted to 64 MiB. Original PNG/JPEG bytes are preserved
rather than recompressed by each document save.

## Saving

Take a consistent document/resource snapshot. Produce the complete ZIP in memory.
The native layer writes a temporary sibling, flushes file contents, atomically
replaces the exact authorized destination and synchronizes the parent directory
on Unix. A failure before replacement preserves the prior file. A post-replacement
sync failure is reported even though the replacement may already be visible.
Windows uses tempfile's platform replacement behavior; sharing/AV/file-lock cases
still require native Windows validation. Full-disk/network filesystem/power-loss
semantics need additional tests before stronger durability claims.

The frontend marks only the saved revision clean. A cancelled Save dialog is not
a save. If the last known on-disk content changed, native Save returns
`FILE_CHANGED_EXTERNALLY` and preserves that version; use Save As to choose an
explicit destination. This is an ordinary conflict check, not an exclusive file
lock or atomic compare-and-swap with external applications.

## Recovery

The desktop recovery snapshot is a full valid `.exdesign` under
`app_local_data_dir/recovery/recovery.exdesign`. It uses the same bounded atomic
writer and codec. Recovery loading must be offered to the user, not silently
replace an active document. Serialize autosave jobs and skip active pointer
transactions. Browser development uses its browser persistence adapter and is
validated independently from native disk recovery.

A process terminated during a sibling temporary write can leave a temporary file;
it cannot truncate the old destination. Automatic cleanup of unknown sibling
files is deliberately avoided. Only the application-owned recovery path is
removed by recovery_clear.

## Migration policy

M0 writes version 1 only. Future versions must define a deterministic migration
and fixture for each supported old schema. A reader that does not understand a
new version rejects it. No forward-compatibility claim is inferred from JSON.
