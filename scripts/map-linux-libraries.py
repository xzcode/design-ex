"""Read-only provenance matching against original Ubuntu .deb candidates.

Exact SHA-256 matches and retained ELF Build IDs are kept separate. Neither
establishes complete corresponding-source compliance. No installer executes.
"""
import argparse
import concurrent.futures
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
from collections import defaultdict
from pathlib import Path
from importlib.machinery import SourceFileLoader

inspect = SourceFileLoader("inspect_distribution", str(Path(__file__).with_name("inspect-linux-distribution.py"))).load_module()
def run(args, **kw):
    return subprocess.run(args, capture_output=True, text=True, check=True, timeout=kw.pop("timeout",60), **kw).stdout
def hashfile(p):
    return inspect.digest(p)
def buildid(p):
    result = re.search(r"Build ID:\s+([a-f0-9]+)", run(["readelf","-n",str(p)],timeout=20))
    return result.group(1) if result else None
def elf(p):
    if p.is_symlink() or not p.is_file(): return False
    with p.open("rb") as f: return f.read(4)==b"\x7fELF"
def control(text):
    rows={}
    for line in text.splitlines():
        if line and not line[0].isspace() and ":" in line:
            k,v=line.split(":",1);rows[k]=v.strip()
    return rows

def download_package(name,versions,work):
    assert re.fullmatch(r"[a-z0-9][a-z0-9.+-]+",name)
    base=work/name;base.mkdir()
    logged=versions.get(name)
    choices=[]
    if logged:choices.append(logged)
    try:
        policy=run(["apt-cache","policy",name])
        m=re.search(r"Candidate:\s*(\S+)",policy)
        if m and m.group(1)!="(none)" and m.group(1) not in choices:choices.append(m.group(1))
    except Exception:pass
    errors=[]
    for version in choices:
        try:
            for p in base.glob("*.deb"):p.unlink()
            # Validate the archive against authenticated apt metadata, even
            # when apt-get download already does its own hash verification.
            stanzas=run(["apt-cache","show",name+"="+version]).split("\n\n")
            metadata=[control(s) for s in stanzas]
            metadata=[m for m in metadata if m.get("Version")==version and m.get("Package")==name and m.get("Architecture") in ("amd64","all") and m.get("SHA256")]
            if not metadata:raise ValueError("no authenticated candidate SHA256")
            run(["apt-get","download",name+"="+version],cwd=base,timeout=100)
            debs=list(base.glob("*.deb"));assert len(debs)==1
            h=hashfile(debs[0]);assert h in {m["SHA256"] for m in metadata},"apt archive SHA mismatch"
            actual=control(run(["dpkg-deb","-f",str(debs[0])]))
            assert actual["Package"]==name and actual["Version"]==version
            src=actual.get("Source",name)
            source_match=re.fullmatch(r"([^ ]+)(?: \(([^)]+)\))?",src)
            assert source_match
            source=source_match.group(1);source_version=source_match.group(2) or version
            dest=base/"root";dest.mkdir(exist_ok=True)
            run(["dpkg-deb","-x",str(debs[0]),str(dest)],timeout=100)
            files=[]
            for p in dest.rglob("*"):
                if elf(p):
                    files.append({"path":p.relative_to(dest).as_posix(),"sha256":hashfile(p),"buildId":buildid(p)})
            return {"package":name,"version":version,"sourcePackage":source,"sourceVersion":source_version,"loggedVersion":logged,"loggedVersionMatches":logged==version if logged else None,"archiveSha256":h,"archiveFilename":next(m.get("Filename") for m in metadata if m["SHA256"]==h),"files":files}
        except Exception as ex:
            errors.append({"version":version,"error":str(ex)[-250:]})
            if (base/"root").exists():shutil.rmtree(base/"root")
    return {"package":name,"loggedVersion":logged,"errors":errors or ["no apt candidate"],"files":[]}

def main(a):
    manifest=json.loads(a.checksums.read_text())
    previous=json.loads(a.prior.read_text())
    assert manifest["commit"]=="6a6592d1284b33230646104f63082c867db7d46b"==previous["commit"]
    assert manifest["target"]=="x86_64-unknown-linux-gnu" and manifest["version"]=="0.16.0-rc.3"
    assert manifest==previous["installerManifest"]
    record=next(x for x in manifest["files"] if x["path"].endswith(".AppImage"))
    matches=list(a.bundle.rglob(Path(record["path"]).name))
    assert len(matches)==1 and hashfile(matches[0])==record["sha256"] and matches[0].stat().st_size==record["bytes"]
    app=matches[0]
    logged=json.loads(a.versions.read_text());assert logged["commit"]==manifest["commit"]
    a.output.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="rc3-map-") as temp:
        work=Path(temp);root=work/"appimage"
        run(["unsquashfs","-no-progress","-processors","2","-o",str(inspect.squashfs_offset(app)),"-d",str(root),str(app)],timeout=180)
        shipped=[]
        for row in previous["appimage"]["elfFiles"]:
            p=root/row["path"]
            assert elf(p) and hashfile(p)==row["sha256"]
            shipped.append({**row,"buildId":buildid(p)})
        assert len(shipped)==177
        notice_records=[]
        names=set()
        for name in previous["appimage"]["noticePaths"]:
            p=root/name
            if p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(root):
                out=a.output/"bundled-notices"/name
                out.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,out)
                notice_records.append({"path":name,"sha256":hashfile(out),"bytes":out.stat().st_size})
            match=re.fullmatch(r"usr/share/doc/([a-z0-9.+-]+)/copyright",name)
            if match:names.add(match[1])
        names.update(["libgtk-3-0t64","libgtk-3-bin","libgdk-pixbuf-2.0-0","libgdk-pixbuf2.0-bin","libproxy1v5","libproxy1-plugin-gsettings","glib-networking","dconf-gsettings-backend","libwebkit2gtk-4.1-0"])
        pool=work/"packages";pool.mkdir()
        candidates=[]
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
            for result in ex.map(lambda n:download_package(n,logged["packages"],pool),sorted(names)):
                candidates.append(result)
                print(result["package"],result.get("version","unavailable"),len(result["files"]),flush=True)
        hashes=defaultdict(list);ids=defaultdict(list)
        for pkg in candidates:
            for file in pkg["files"]:
                item={k:pkg[k] for k in ("package","version","sourcePackage","sourceVersion","archiveSha256","loggedVersionMatches")}
                item["originalPath"]=file["path"];item["originalSha256"]=file["sha256"]
                hashes[file["sha256"]].append(item)
                if file["buildId"]:ids[file["buildId"]].append(item)
        for row in shipped:
            exact=hashes[row["sha256"]]
            byid=ids[row["buildId"]] if row["buildId"] else []
            row["matchingMethod"]="sha256" if exact else "elf-build-id" if byid else "unmatched"
            row["candidates"]=exact or byid
            row["note"]="Build ID match is provenance evidence only; the packaged object may have been patched." if not exact and byid else ""
        counts={method:sum(r["matchingMethod"]==method for r in shipped) for method in ("sha256","elf-build-id","unmatched")}
        source_pairs=sorted({(m["sourcePackage"],m["sourceVersion"]) for r in shipped for m in r["candidates"]})
        output={"commit":manifest["commit"],"installerSha256":record["sha256"],"originalJob":logged["job"],"counts":counts,"files":shipped,"noticeRecords":notice_records,"candidatePackages":[{k:v for k,v in p.items() if k!="files"} for p in candidates],"identifiedSourceCandidates":[{"sourcePackage":x,"sourceVersion":y} for x,y in source_pairs],"scope":"Exact SHA256 or retained ELF build ID matched against authenticated Ubuntu binary package archive. Package version from original runner log when available, otherwise current apt candidate. No corresponding source/relink proof. AppImage runtime and non-ELF content not mapped.","publicationAuthorized":False,"legalClearance":False}
        (a.output/"linux-library-provenance.json").write_text(json.dumps(output,indent=2)+"\n",encoding="utf-8")
        md=["# RC3 AppImage provenance review","","Only matched library candidates are identified; this does not certify distribution.","","| Match | Files |","|---|---:|"]+[f"| {k} | {v} |" for k,v in counts.items()]+["","| Bundled ELF path | Evidence | Package / version |","|---|---|---|"]
        for row in shipped:
            pkgs=", ".join(sorted({x["package"]+" "+x["version"] for x in row["candidates"]})) or "Unresolved"
            md.append(f"| `{row['path']}` | {row['matchingMethod']} | {pkgs} |")
        md+=["","Hold public AppImage distribution until exact required sources, notices and applicable relinking/replacement obligations have been resolved. The DEB is a separate package and does not bundle these 173 library files.",""]
        (a.output/"REVIEW.md").write_text("\n".join(md),encoding="utf-8")
        print(json.dumps({"counts":counts,"sourceCandidates":len(source_pairs),"candidateArchives":sum("version" in p for p in candidates),"noticesPreserved":len(notice_records)}),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    for n in ("bundle","checksums","prior","versions","output"):p.add_argument("--"+n,type=Path,required=True)
    main(p.parse_args())
