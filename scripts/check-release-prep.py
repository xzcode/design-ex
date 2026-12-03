"""Local guard/assembly regression, using disposable synthetic installer bytes."""
import hashlib
import importlib.util
import json
import tempfile
from pathlib import Path

def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).parent/file)
    value=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value

st=module("stage_release","stage-release.py")
nl=module("native_inventory","native-license-inventory.py")

def put(root,name,data):
    p=root/name
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_bytes(data)
    return {"path":name,"bytes":len(data),"sha256":hashlib.sha256(data).hexdigest()}

def put_json(root,name,data):
    return put(root,name,json.dumps(data).encode())

def expect_reject(fn):
    try:
        fn()
    except AssertionError:
        return
    raise AssertionError("Guard unexpectedly accepted invalid input")

def test_stage():
    plan=st.load(Path("release/rc3.json"))
    # This fixture is deliberately not an installer or release artifact.
    with tempfile.TemporaryDirectory(prefix="ex-design-prep-test-") as tmp:
        base=Path(tmp)
        downloads=base/"downloads"
        audit={"commit":plan["commit"],"version":plan["version"],"brandCommit":plan["brandCommit"],"jsRuntimeDependencies":{"manualReview":[]},"webFiles":[put(downloads/"ci/ex-design-web","index.html",b"test only"),put(downloads/"ci/ex-design-web","assets/demo.js",b"test only")],"collaboration":put(downloads/"ci/ex-design-collaboration-server","apps/collaboration/dist/server.mjs",b"test only")}
        guide=Path("docs/specifications/COLLABORATION.md").read_bytes()
        put(downloads/"ci/ex-design-collaboration-server","docs/specifications/COLLABORATION.md",guide)
        put_json(downloads/"ci/ex-design-release-audit","release-audit.json",audit)
        for target in plan["targets"]:
            name="ex-design-"+target["target"]
            records=[put(downloads/"desktop"/name,"bundle/demo"+ext,b"fixture "+ext.encode()) for ext in target["extensions"]]
            put_json(downloads/"desktop"/(name+"-checksums"),"installer-checksums.json",{"commit":plan["commit"],"version":plan["version"],"target":target["target"],"msiVersion":plan["msiVersion"],"files":records})
        evidence={"eligible":True,"commit":plan["commit"],"version":plan["version"],"tree":plan["tree"],"runs":[]}
        st.stage(plan,evidence,downloads,base/"valid",Path("release"))
        files=list((base/"valid").iterdir())
        assert len(files)==12, [f.name for f in files]
        manifest=st.load(base/"valid/release-manifest.json")
        assert len(manifest["files"])==10 and not manifest["publicationAuthorized"]
        for line in (base/"valid/SHA256SUMS").read_text().splitlines():
            checksum,name=line.split("  ",1)
            assert st.digest(base/"valid"/name)==checksum
        expect_reject(lambda:st.stage(plan,{**evidence,"eligible":False},downloads,base/"blocked",Path("release")))
        expect_reject(lambda:st.stage(plan,{**evidence,"commit":"0"*40},downloads,base/"wrong-commit",Path("release")))
        # Alter one installer byte with the original hash retained.
        tampered=downloads/"desktop/ex-design-x86_64-pc-windows-msvc/bundle/demo.msi"
        data=tampered.read_bytes();tampered.write_bytes(b"x"+data[1:])
        expect_reject(lambda:st.stage(plan,evidence,downloads,base/"tampered",Path("release")))
        tampered.write_bytes(data)
        put(downloads/"ci/ex-design-web","unexpected.txt",b"extra")
        expect_reject(lambda:st.stage(plan,evidence,downloads,base/"extra-web-file",Path("release")))
        expect_reject(lambda:st.safe_rel("../outside"))
        expect_reject(lambda:st.safe_rel("C:/outside"))

def test_scopes():
    def pkg(id,name,kind="lib"):
        return {"id":id,"name":name,"targets":[{"kind":[kind]}]}
    def edge(id,kind=None):
        return {"pkg":id,"dep_kinds":[{"kind":kind}]}
    meta={"packages":[pkg("app","design-ex-desktop"),pkg("normal","normal"),pkg("dev","dev"),pkg("macro","macro","proc-macro"),pkg("shared","shared"),pkg("build","build")],"workspace_members":["app"],"resolve":{"nodes":[{"id":"app","deps":[edge("normal"),edge("dev","dev"),edge("macro"),edge("build","build")]},{"id":"normal","deps":[edge("shared")]},{"id":"macro","deps":[edge("shared")]},{"id":"build","deps":[edge("shared")]},{"id":"dev","deps":[]},{"id":"shared","deps":[]}]}}
    result=nl.scopes(meta)
    assert result["app"]=={"normal"}
    assert result["macro"]=={"build"} and result["build"]=={"build"}
    assert result["shared"]=={"normal","build"}
    assert "dev" not in result

test_stage()
test_scopes()
print("Release-prep guard checks passed; only synthetic installer fixtures were staged.")
