"""Target-resolved Cargo dependency and notice evidence, not legal clearance."""
import argparse
import hashlib
import json
import re
import subprocess
from collections import defaultdict, deque
from pathlib import Path

TARGETS = ("x86_64-unknown-linux-gnu", "x86_64-pc-windows-msvc", "aarch64-apple-darwin", "x86_64-apple-darwin")
COMMON = set("MIT MIT-0 Apache-2.0 BSD-2-Clause BSD-3-Clause 0BSD ISC Zlib BSL-1.0 Unlicense Unicode-3.0 Unicode-DFS-2016 CC0-1.0".split())
NOTICE = re.compile(r"^(license|licence|copying|copyright|notice|unlicense)([._-].*)?$", re.I)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

def scopes(meta):
    # Normal dependencies are conservatively possible runtime inputs; build
    # deps and proc macros are compile-time. Never traverse dev-only edges.
    nodes = {n["id"]: n for n in meta["resolve"]["nodes"]}
    pkgs = {p["id"]: p for p in meta["packages"]}
    roots = [p["id"] for p in pkgs.values() if p["name"] == "design-ex-desktop" and p["id"] in meta["workspace_members"]]
    assert len(roots) == 1, "Expected one desktop workspace root"
    result = defaultdict(set)
    todo = deque([(roots[0], "normal")])
    while todo:
        pid, scope = todo.popleft()
        if any("proc-macro" in t["kind"] for t in pkgs[pid]["targets"]):
            scope = "build"
        if scope in result[pid]:
            continue
        result[pid].add(scope)
        for dep in nodes[pid]["deps"]:
            for kind in dep["dep_kinds"]:
                k = kind.get("kind")
                if k in (None, "normal", "build"):
                    todo.append((dep["pkg"], "build" if scope == "build" or k == "build" else "normal"))
    return result

def gather(root, out):
    out.mkdir(parents=True, exist_ok=False)
    notice_dir = out / "notices"
    notice_dir.mkdir()
    versions = {}
    for target in TARGETS:
        print("Resolving", target, flush=True)
        raw = subprocess.check_output(["cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", target], cwd=root)
        meta = json.loads(raw)
        selected = scopes(meta)
        for p in meta["packages"]:
            if p["id"] not in selected:
                continue
            # Path IDs differ between runners. Registry package identity is
            # source/name/version, workspace package identity is local.
            key = (p["source"] or "workspace", p["name"], p["version"])
            rec = versions.setdefault(key, {"name": p["name"], "version": p["version"], "source": p["source"] or "workspace", "license": p.get("license"), "licenseFile": p.get("license_file"), "repository": p.get("repository"), "targets": {}, "features": {}, "notices": [], "review": []})
            rec["targets"][target] = sorted(selected[p["id"]])
            rec["features"][target] = next(n["features"] for n in meta["resolve"]["nodes"] if n["id"] == p["id"])
            if rec.get("collected"):
                continue
            rec["collected"] = True
            directory = Path(p["manifest_path"]).resolve().parent
            candidates = {f for f in directory.iterdir() if f.is_file() and NOTICE.fullmatch(f.name)}
            lf = p.get("license_file")
            if lf:
                declared = Path(lf)
                candidate = declared if declared.is_absolute() else directory / declared
                if candidate.is_file():
                    candidates.add(candidate)
                else:
                    rec["review"].append("declared-license-file-missing")
            ident = re.sub(r"[^A-Za-z0-9_.-]", "_", p["name"] + "-" + p["version"]) + "-" + sha(key[0].encode())[:10]
            for file in sorted(candidates):
                # Workspace license-file may be at the workspace root; do
                # not read arbitrary paths or follow symlinks outside a crate.
                real = file.resolve()
                scope_root = root if p["source"] is None else directory
                if not real.is_relative_to(scope_root) or file.is_symlink() or real.stat().st_size > 2*1024*1024:
                    rec["review"].append("notice-outside-crate-or-budget")
                    continue
                data = real.read_bytes()
                dest = notice_dir / ident / (sha(data)[:12] + "-" + file.name)
                dest.parent.mkdir(exist_ok=True)
                dest.write_bytes(data)
                rec["notices"].append({"path":dest.relative_to(out).as_posix(),"sha256":sha(data),"bytes":len(data)})
            if p["source"] is None and p.get("license")=="Apache-2.0" and (root/"LICENSE").is_file():
                data=(root/"LICENSE").read_bytes()
                dest=notice_dir/ident/(sha(data)[:12]+"-WORKSPACE-LICENSE")
                dest.parent.mkdir(exist_ok=True)
                dest.write_bytes(data)
                rec["notices"].append({"path":dest.relative_to(out).as_posix(),"sha256":sha(data),"bytes":len(data)})
            if p["source"] and not rec["notices"]:
                rec["review"].append("notice-not-found")
            expr = p.get("license")
            if not expr:
                rec["review"].append("missing-license-expression")
            else:
                terms = set(re.findall(r"[A-Za-z0-9.+-]+", expr)) - {"AND", "OR", "WITH"}
                if terms - COMMON:
                    rec["review"].append("license-expression-review")
            if p["source"] and not p["source"].startswith("registry+"):
                rec["review"].append("non-registry-source-review")
    records = sorted(versions.values(), key=lambda r:(r["name"],r["version"],r["source"]))
    for rec in records:
        rec.pop("collected", None)
        rec["review"] = sorted(set(rec["review"]))
    report = {"commit":subprocess.check_output(["git","rev-parse","HEAD"],cwd=root,text=True).strip(),"lockSha256":sha((root/"Cargo.lock").read_bytes()),"targets":list(TARGETS),"scope":"Cargo locked target-filtered normal/build graph; proc macros build-only; conservative, not binary SBOM or legal clearance","packages":records,"summary":{"packages":len(records),"possibleRuntime":sum(any("normal" in v for v in r["targets"].values()) for r in records),"buildOnly":sum(all("normal" not in v for v in r["targets"].values()) for r in records),"reviewItems":sum(bool(r["review"]) for r in records)},"unassessed":["native/system dynamic libraries and actual linked code","license obligations and alternative license selection","Skia/font/PDF bundled resources outside Cargo graph","signing and notarization"]}
    write_json(out/"native-license-inventory.json",report)
    review = ["# Native dependency review", "", "This inventory records exact resolved dependencies and available notices. It is not legal clearance.", "", "| Package | Scope | License expression | Review |", "|---|---|---|---|"]
    for r in records:
        if r["review"]:
            scope = "possible runtime" if any("normal" in v for v in r["targets"].values()) else "build-only"
            review.append(f"| {r['name']} {r['version']} | {scope} | {r['license'] or 'Unspecified'} | {', '.join(r['review'])} |")
    (out/"REVIEW.md").write_text("\n".join(review)+"\n",encoding="utf-8")
    print(json.dumps(report["summary"]),flush=True)

if __name__ == "__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--candidate",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    args=p.parse_args()
    gather(args.candidate.resolve(),args.output.resolve())
