"""Assemble a version-bound native license companion; never certify legal clearance."""
import argparse
import hashlib
import json
import re
import shutil
import tarfile
import tomllib
import urllib.request
from pathlib import Path, PurePosixPath

def require(ok,message):
    if not ok: raise ValueError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

def rel(name):
    require(isinstance(name,str) and name and not name.startswith("/") and "\\" not in name and ":" not in name and all(x not in ("",".","..") for x in name.split("/")),"Unsafe evidence path")
    return Path(*name.split("/"))

def checked(root,record):
    p=root/rel(record["file"] if "file" in record else record["path"])
    require(p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(root.resolve()),"Missing notice file")
    data=p.read_bytes()
    require(len(data)==record["bytes"] and sha(data)==record["sha256"],"Notice hash mismatch: "+str(p))
    return p

def get_crate(name,version,checksum,cache):
    require(re.fullmatch(r"[A-Za-z0-9_-]+",name) and re.fullmatch(r"[A-Za-z0-9.+_-]+",version),"Invalid crate identity")
    target=cache/(name+"-"+version+".crate")
    if not target.exists():
        url=f"https://static.crates.io/crates/{name}/{name}-{version}.crate"
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"EX-Design-native-notices"}),timeout=40) as response:
            data=response.read(64*1024*1024+1)
        require(len(data)<=64*1024*1024 and sha(data)==checksum,"Crate download hash/budget mismatch")
        target.write_bytes(data)
    require(sha(target.read_bytes())==checksum,"Crate archive differs from Cargo.lock")
    with tarfile.open(target,mode="r:gz") as archive:
        prefix=name+"-"+version+"/"
        manifest=archive.extractfile(prefix+"Cargo.toml").read()
        pkg=tomllib.loads(manifest.decode())["package"]
        require(pkg["name"]==name and pkg["version"]==version,"Crate metadata identity mismatch")
        try: vcs=json.load(archive.extractfile(prefix+".cargo_vcs_info.json"))
        except KeyError: vcs=None
        return target,pkg,vcs

def assemble(root,inventory,output,cache):
    plan=load(root/"release/native-rc3-review.json")
    raw=(inventory/"native-license-inventory.json").read_bytes()
    require(sha(raw)==plan["inventorySha256"],"Prior native inventory hash mismatch")
    old=json.loads(raw)
    lock_bytes=(root/"Cargo.lock").read_bytes()
    require(old["commit"]==plan["candidateCommit"] and old["lockSha256"]==plan["lockSha256"]==sha(lock_bytes),"Wrong candidate/lockfile")
    packages={(p["name"],p["version"]):p for p in old["packages"]}
    reviews={k:p for k,p in packages.items() if p["review"]}
    require(len(packages)==plan["inventoryPackages"] and len(reviews)==plan["reviewPackages"],"Unexpected inventory scope")
    locked={(p["name"],p["version"]):p for p in tomllib.loads(lock_bytes.decode())["package"]}
    vendor=root/"assets/licenses/native-rc3"
    source=load(vendor/"source.json")
    supplemental={(p["name"],p["version"]):p for p in source}
    missing={k for k,p in reviews.items() if "notice-not-found" in p["review"]}
    require(set(supplemental)==missing and len(source)==len(missing),"Supplemental notices do not cover exact missing package set")
    output.mkdir(parents=True,exist_ok=False);cache.mkdir(parents=True,exist_ok=True)
    (output/"original").mkdir()
    (output/"original/native-license-inventory.json").write_bytes(raw)
    (output/"original/REVIEW.md").write_bytes((inventory/"REVIEW.md").read_bytes())
    # Preserve exact original notice files, verifying every recorded hash.
    used=set()
    for p in packages.values():
        for n in p["notices"]:
            f=checked(inventory,n)
            if n["path"] in used:continue
            used.add(n["path"]);dest=output/"original"/rel(n["path"]);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(f,dest)
    actual={p.relative_to(inventory).as_posix() for p in (inventory/"notices").rglob("*") if p.is_file()}
    require(actual==used,"Unexpected original notice files")
    (output/"supplemental").mkdir()
    shutil.copyfile(vendor/"source.json",output/"supplemental/source.json")
    (output/"mpl-source").mkdir()
    mpl=[]
    decisions=[]
    for key,p in sorted(reviews.items()):
        name,version=key
        entry=locked[key];checksum=entry["checksum"]
        # Validate every flagged package against the registry's original
        # archive and .cargo_vcs_info, not a moving upstream branch.
        crate,pkg,vcs=get_crate(name,version,checksum,cache)
        require(pkg.get("license")==p["license"],"License declaration mismatch")
        extra=supplemental.get(key)
        if extra:
            require(extra["crateSha256"]==checksum and extra["license"]==p["license"] and vcs and vcs["git"]["sha1"]==extra["commit"],"Upstream notice source mismatch")
            require(extra.get("files") or extra.get("licenseText"),"No notice evidence")
            for n in extra["files"]+([extra["licenseText"]] if "licenseText" in extra else []):
                f=checked(vendor,n)
                dest=output/"supplemental"/rel(n["file"]);dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(f,dest)
        if p["license"]=="MPL-2.0":
            dest=output/"mpl-source"/crate.name;shutil.copyfile(crate,dest)
            mpl.append({"name":name,"version":version,"file":"mpl-source/"+crate.name,"sha256":checksum,"bytes":dest.stat().st_size,"license":"MPL-2.0","sourceUrl":f"https://static.crates.io/crates/{name}/{crate.name}"})
            action="Exact unmodified registry source archive and MPL notices supplied; publish companion alongside binaries."
        elif "LLVM-exception" in p["license"]:
            require(p["notices"],"LLVM exception text absent")
            action="Retain the upstream license, exception and copyright files; no license alternative selected on behalf of the owner."
        elif extra:
            action="Restore exact upstream notice from verified registry VCS commit."
        else:
            raise ValueError("Unclassified review item "+name)
        extra_review=[]
        if extra and extra["repository"]=="madsmtm/objc2":
            extra_review.append("Apple SDK-derived bindings: upstream LICENSE.md discloses licensing uncertainty; confirm applicable SDK terms and copyright/license obligations.")
        if name.startswith("webview2-com"):
            extra_review.append("Microsoft WebView2 SDK/Loader redistribution review; Rust MIT notice is not a Microsoft SDK license.")
        decisions.append({"name":name,"version":version,"license":p["license"],"scopes":p["targets"],"originalFlags":p["review"],"noticeEvidence":"upstream-vcs" if extra else "registry-notice","action":action,"remainingReview":extra_review})
        print(name,version,"source hash verified",flush=True)
    require(len(mpl)==5,"Unexpected MPL source set")
    # Preserve the full standard license text next to the source archive set.
    standard=output/"supplemental/selectors-0.38.0/MPL-2.0.txt"
    shutil.copyfile(standard,output/"mpl-source/MPL-2.0.txt")
    (output/"mpl-source/source-manifest.json").write_text(json.dumps(mpl,indent=2)+"\n",encoding="utf-8")
    report={"candidateCommit":plan["candidateCommit"],"originalInventorySha256":plan["inventorySha256"],"cargoLockSha256":plan["lockSha256"],"inventoryPackages":len(packages),"initialReviewPackages":len(reviews),"upstreamNoticePackages":len(missing)-1,"standardMplTextForSelectors":1,"mplSourceArchives":len(mpl),"llvmExpressionReviewPackages":sum("LLVM-exception" in p["license"] for p in reviews.values()),"sdkReviewPackages":sum(bool(p["remainingReview"]) for p in decisions),"reviewed":decisions,"remainingDistributionReview":["Apple SDK-derived binding and platform-library terms","Microsoft WebView2 Loader terms and SDK notice applicability","Linux AppImage bundled native libraries, corresponding source/relinking requirements where applicable","actual distributed native binary inventory and other embedded code","code signing/notarization and target-device testing"],"publicationAuthorized":False,"legalClearance":False}
    (output/"native-notice-review.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
    for name in ("NATIVE_NOTICES.md","NATIVE_NOTICES.zh-CN.md"):
        shutil.copyfile(root/"release"/name,output/name)
    files=[p for p in sorted(output.rglob("*")) if p.is_file()]
    (output/"SHA256SUMS").write_text("".join(sha(p.read_bytes())+"  "+p.relative_to(output).as_posix()+"\n" for p in files),encoding="utf-8")
    print(json.dumps({k:v for k,v in report.items() if k not in ("reviewed","remainingDistributionReview")}),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--inventory",required=True,type=Path)
    p.add_argument("--output",required=True,type=Path)
    p.add_argument("--cache",required=True,type=Path)
    args=p.parse_args()
    assemble(Path(__file__).resolve().parent.parent,args.inventory.resolve(),args.output.resolve(),args.cache.resolve())
