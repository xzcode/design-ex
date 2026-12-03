"""Read-only release preparation. No tag, release, publication or deployment."""
import argparse
import hashlib
import json
import os
import re
import shutil
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath

def load(path):
    return json.loads(path.read_text(encoding="utf-8"))

def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest()

def safe_rel(value):
    assert isinstance(value,str) and "\\" not in value and not value.startswith("/") and ":" not in value
    parts=value.split("/")
    assert all(p and p not in (".","..") for p in parts)
    return Path(*parts)

def regular_files(root):
    assert root.is_dir() and not root.is_symlink()
    result={}
    for p in sorted(root.rglob("*")):
        assert not p.is_symlink(), f"Unexpected symlink {p}"
        if p.is_file():
            result[p.relative_to(root).as_posix()]=p
    return result

def verify_file(path, record):
    assert path.is_file() and not path.is_symlink()
    assert path.stat().st_size == record["bytes"], f"Size mismatch: {path.name}"
    assert digest(path) == record["sha256"], f"SHA256 mismatch: {path.name}"

def one(root, name):
    files=[p for p in regular_files(root).values() if p.name==name]
    assert len(files)==1, f"Expected exactly one {name} in {root.name}"
    return files[0]

def api(plan, path):
    token=os.environ.get("GH_TOKEN")
    headers={"Accept":"application/vnd.github+json","User-Agent":"EX-Design-release-prep","X-GitHub-Api-Version":"2022-11-28"}
    if token: headers["Authorization"]="Bearer "+token
    req=urllib.request.Request("https://api.github.com/repos/"+plan["repository"]+path,headers=headers)
    with urllib.request.urlopen(req,timeout=25) as res:
        return json.load(res)

def required_artifacts(plan):
    ci=["ex-design-release-audit","ex-design-web","ex-design-collaboration-server"]
    desktop=[]
    for t in plan["targets"]:
        desktop += ["ex-design-"+t["target"],"ex-design-"+t["target"]+"-checksums"]
    return {"ci":ci,"desktop":desktop}

def preflight(plan):
    assert plan["repository"]=="xzcode/ex-design"
    artifacts=required_artifacts(plan)
    checks=[]
    ready=True
    for kind,key,workflow in [("ci","ciRun","CI"),("desktop","desktopRun","Desktop build")]:
        run=api(plan,f"/actions/runs/{plan[key]}")
        assert run["head_sha"]==plan["commit"] and run["head_branch"]==plan["candidateRef"], "CI source mismatch"
        assert run["name"]==workflow
        jobs=api(plan,f"/actions/runs/{plan[key]}/jobs?filter=latest&per_page=100")
        assert jobs["total_count"]==len(jobs["jobs"])
        if kind=="ci":
            required=set(plan["ciJobs"])
            actual={j["name"] for j in jobs["jobs"]}
            assert required==actual,"Unexpected CI jobs"
        else:
            assert len(jobs["jobs"])==len(plan["targets"])
            for t in plan["targets"]:
                assert sum(t["target"] in j["name"] for j in jobs["jobs"])==1,"Missing desktop target"
        job_ok=all(j["status"]=="completed" and j["conclusion"]=="success" for j in jobs["jobs"])
        run_ok=run["status"]=="completed" and run["conclusion"]=="success" and job_ok
        found=api(plan,f"/actions/runs/{plan[key]}/artifacts?per_page=100")
        assert found["total_count"]==len(found["artifacts"])
        selected=[]
        for name in artifacts[kind]:
            matches=[a for a in found["artifacts"] if a["name"]==name and not a["expired"]]
            assert len(matches)<=1,"Ambiguous artifact"
            if matches:
                a=matches[0]
                selected.append({k:a.get(k) for k in ("id","name","size_in_bytes","digest","expires_at")})
        complete=len(selected)==len(artifacts[kind])
        ready=ready and run_ok and complete
        checks.append({"kind":kind,"id":run["id"],"url":run["html_url"],"status":run["status"],"conclusion":run["conclusion"],"attempt":run["run_attempt"],"jobs":[{"name":j["name"],"status":j["status"],"conclusion":j["conclusion"]} for j in jobs["jobs"]],"artifacts":selected,"missingArtifacts":sorted(set(artifacts[kind])-{a["name"] for a in selected})})
    return {"commit":plan["commit"],"tree":plan["tree"],"version":plan["version"],"eligible":ready,"runs":checks,"publicationAuthorized":False}

def deterministic_zip(dest, files):
    with zipfile.ZipFile(dest,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for name,path in sorted(files.items()):
            safe_rel(name)
            info=zipfile.ZipInfo(name,date_time=(1980,1,1,0,0,0))
            info.compress_type=zipfile.ZIP_DEFLATED
            info.external_attr=0o100644<<16
            z.writestr(info,path.read_bytes())

def stage(plan, evidence, downloads, out, notes):
    assert evidence["eligible"] is True and evidence["commit"]==plan["commit"] and evidence["version"]==plan["version"],"Exact candidate CI not accepted"
    assert evidence["tree"]==plan["tree"]
    out.mkdir(parents=True,exist_ok=False)
    audit=load(one(downloads/"ci"/"ex-design-release-audit","release-audit.json"))
    assert audit["commit"]==plan["commit"] and audit["version"]==plan["version"] and audit["brandCommit"]==plan["brandCommit"]
    assert audit["jsRuntimeDependencies"]["manualReview"]==[]
    provenance={}
    for t in plan["targets"]:
        name="ex-design-"+t["target"]
        manifest=load(one(downloads/"desktop"/(name+"-checksums"),"installer-checksums.json"))
        assert (manifest["commit"],manifest["version"],manifest["target"],manifest["msiVersion"])==(plan["commit"],plan["version"],t["target"],plan["msiVersion"])
        found=regular_files(downloads/"desktop"/name)
        entries=manifest["files"]
        assert len(entries)==len(t["extensions"])
        assert sorted(Path(f["path"]).suffix for f in entries)==sorted(t["extensions"])
        assert len(found)==len(entries), "Unexpected installer artifact entries"
        for record in entries:
            rel=safe_rel(record["path"])
            matched=[p for p in found.values() if p.name==rel.name]
            assert len(matched)==1
            verify_file(matched[0],record)
            suffix=rel.suffix
            final="ex-design-"+plan["version"]+"-"+t["label"]+("-setup" if suffix==".exe" else "")+suffix
            shutil.copyfile(matched[0],out/final)
            provenance[final]={"artifact":name,"source":record["path"],"target":t["target"]}
    web=regular_files(downloads/"ci"/"ex-design-web")
    expected={f["path"]:f for f in audit["webFiles"]}
    assert len(expected)==len(audit["webFiles"]) and set(web)==set(expected),"Web bundle file set differs"
    for name,p in web.items():
        safe_rel(name)
        verify_file(p,expected[name])
    final="ex-design-"+plan["version"]+"-web.zip"
    deterministic_zip(out/final,web)
    provenance[final]={"artifact":"ex-design-web","source":"verified complete static build"}
    service_dir=downloads/"ci"/"ex-design-collaboration-server"
    service=one(service_dir,"server.mjs")
    verify_file(service,audit["collaboration"])
    spec=one(service_dir,"COLLABORATION.md")
    assert digest(spec)==plan["collaborationDocSha256"],"Collaboration guide differs from pinned candidate"
    final="ex-design-"+plan["version"]+"-collaboration.zip"
    deterministic_zip(out/final,{"server.mjs":service,"COLLABORATION.md":spec})
    provenance[final]={"artifact":"ex-design-collaboration-server","source":"verified server.mjs plus CI deployment guide"}
    for name in ["RELEASE_NOTES.md","RELEASE_NOTES.zh-CN.md"]:
        shutil.copyfile(notes/name,out/name)
    # Installer/Web/Service artifacts are byte-checked; all staged files
    # are named deterministically and hashed after staging.
    files=[{"name":p.name,"bytes":p.stat().st_size,"sha256":digest(p),"provenance":provenance.get(p.name,{"source":"release preparation documentation"})} for p in sorted(out.iterdir())]
    (out/"release-manifest.json").write_text(json.dumps({"version":plan["version"],"sourceCommit":plan["commit"],"brandCommit":plan["brandCommit"],"msiVersion":plan["msiVersion"],"ciRuns":evidence["runs"],"files":files,"status":"internal release staging only","signing":"not verified","publicationAuthorized":False},indent=2)+"\n",encoding="utf-8")
    (out/"SHA256SUMS").write_text("".join(digest(p)+"  "+p.name+"\n" for p in sorted(out.iterdir())),encoding="utf-8")
    print(f"Verified and staged {len(provenance)} distributable assets, no public release",flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--plan",type=Path,default=Path("release/rc3.json"))
    sub=p.add_subparsers(dest="command",required=True)
    pre=sub.add_parser("preflight");pre.add_argument("--output",type=Path,required=True)
    st=sub.add_parser("stage");st.add_argument("--evidence",type=Path,required=True);st.add_argument("--downloads",type=Path,required=True);st.add_argument("--output",type=Path,required=True);st.add_argument("--notes",type=Path,default=Path("release"))
    args=p.parse_args();plan=load(args.plan)
    if args.command=="preflight":
        evidence=preflight(plan)
        args.output.parent.mkdir(parents=True,exist_ok=True)
        args.output.write_text(json.dumps(evidence,indent=2)+"\n",encoding="utf-8")
        print(json.dumps({"eligible":evidence["eligible"],"runs":[{"id":r["id"],"status":r["status"],"conclusion":r["conclusion"],"missingArtifacts":r["missingArtifacts"]} for r in evidence["runs"]]}),flush=True)
        if os.environ.get("GITHUB_OUTPUT"):
            with open(os.environ["GITHUB_OUTPUT"],"a",encoding="utf-8") as f:
                f.write("eligible="+str(evidence["eligible"]).lower()+"\n")
    else:
        # Recheck source-run status and matching artifact IDs immediately
        # before staging; don't trust a hand-authored eligible flag.
        previous=load(args.evidence);current=preflight(plan)
        assert previous==current,"CI evidence or artifact IDs changed since preflight"
        stage(plan,current,args.downloads,args.output,args.notes)
