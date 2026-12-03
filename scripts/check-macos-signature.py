"""Inspect exact RC3 DMG and app code-signature/staple state. No app launch."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

def call(argv,timeout=45):
    try:
        p=subprocess.run(argv,capture_output=True,text=True,timeout=timeout)
        return {"exitCode":p.returncode,"output":(p.stdout+p.stderr)[-12000:]}
    except subprocess.TimeoutExpired:
        return {"exitCode":None,"output":"Inspection timed out; trust state remains unverified."}

def inspect(bundle,manifest_path,out):
    m=json.loads(manifest_path.read_text())
    assert m["commit"]=="6a6592d1284b33230646104f63082c867db7d46b" and m["version"]=="0.16.0-rc.3" and m["target"] in ("aarch64-apple-darwin","x86_64-apple-darwin")
    assert len(m["files"])==1
    r=m["files"][0]
    found=list(bundle.rglob(Path(r["path"]).name))
    assert len(found)==1 and found[0].stat().st_size==r["bytes"]
    dmg=found[0].resolve()
    with dmg.open("rb") as f:assert hashlib.file_digest(f,"sha256").hexdigest()==r["sha256"]
    with tempfile.TemporaryDirectory(prefix="ex-design-dmg-audit-") as tmp:
        mount=Path(tmp)/"mount";mount.mkdir()
        attached=call(["hdiutil","attach",str(dmg),"-readonly","-nobrowse","-mountpoint",str(mount)],90)
        assert attached["exitCode"]==0,attached
        try:
            app=mount/"EX Design.app";assert app.is_dir()
            desc=call(["codesign","-dv","--verbose=4",str(app)])
            report={"commit":m["commit"],"target":m["target"],"file":dmg.name,"sha256":r["sha256"],"appDescription":desc,"appCodeSignVerification":call(["codesign","--verify","--deep","--strict","--verbose=2",str(app)]),"gatekeeperAssessment":call(["spctl","--assess","--type","execute","--verbose=4",str(app)],60),"dmgStapleValidation":call(["xcrun","stapler","validate",str(dmg)],60),"appStapleValidation":call(["xcrun","stapler","validate",str(app)],60),"scope":"Existing package inspection; no executable launch, signing or notarization performed. A missing staple does not prove absence of an online notarization record.","publicationAuthorized":False}
            report["adHoc"]="Signature=adhoc" in desc["output"]
            report["developerIdAuthority"]="Authority=Developer ID Application:" in desc["output"]
            out.write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
            print(json.dumps({k:report[k] for k in ("target","adHoc","developerIdAuthority")}),flush=True)
            for k in ("appCodeSignVerification","gatekeeperAssessment","dmgStapleValidation","appStapleValidation"):print(k,report[k]["exitCode"],report[k]["output"][-400:],flush=True)
        finally:
            detached=call(["hdiutil","detach",str(mount)],30)
            assert detached["exitCode"]==0,detached

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--bundle",required=True,type=Path)
    p.add_argument("--manifest",required=True,type=Path)
    p.add_argument("--output",required=True,type=Path)
    a=p.parse_args()
    inspect(a.bundle.resolve(),a.manifest.resolve(),a.output.resolve())
