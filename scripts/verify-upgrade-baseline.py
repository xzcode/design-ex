"""Verify prior CI package bytes against the pinned run's manifest."""
import argparse
import hashlib
import json
from pathlib import Path

p = argparse.ArgumentParser()
p.add_argument("bundle", type=Path)
p.add_argument("manifest", type=Path)
p.add_argument("commit")
p.add_argument("target")
p.add_argument("extension")
args = p.parse_args()
report = json.loads(args.manifest.read_text(encoding="utf-8"))
assert report["commit"] == args.commit and report["target"] == args.target
items = [f for f in report["files"] if Path(f["path"]).suffix == args.extension]
packages = list(args.bundle.rglob("*" + args.extension))
assert len(items) == len(packages) == 1, "Expected one baseline installer"
entry, package = items[0], packages[0]
assert package.name == Path(entry["path"]).name
assert package.stat().st_size == entry["bytes"]
with package.open("rb") as stream:
    digest = hashlib.file_digest(stream, "sha256").hexdigest()
assert digest == entry["sha256"], "Baseline installer checksum mismatch"
print(f"Verified {report['commit']} {report['target']} {package.name}: {digest}")
