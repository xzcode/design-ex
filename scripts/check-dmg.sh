#!/usr/bin/env bash
# Copy the actual DMG app to a fresh runner-local directory, then launch it.
set -euo pipefail
bundle=$1; output=$2; arch=$3
mkdir -p "$output"
dmg=$(find "$bundle" -type f -name '*.dmg' -print -quit)
test -n "$dmg"
work=$(mktemp -d "${RUNNER_TEMP:-/tmp}/design-ex-dmg.XXXXXX")
mounted=0
cleanup(){ if [[ "$mounted" == 1 ]]; then hdiutil detach "$work/mount" >/dev/null || true; fi; rm -rf "$work"; }
trap cleanup EXIT
mkdir -p "$work/mount" "$work/Applications"
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$work/mount" > "$output/dmg-mount.log"
mounted=1
test -d "$work/mount/Design EX.app"
ditto "$work/mount/Design EX.app" "$work/Applications/Design EX.app"
hdiutil detach "$work/mount" >> "$output/dmg-mount.log"
mounted=0
bash scripts/macos-smoke.sh "$work/Applications/Design EX.app" "$output" "$arch"
