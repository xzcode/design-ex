"""Reseal an exact accepted RC3 app for internal testing, without Developer ID.

No policy changes, quarantine removal, credential access or public publishing.
Never use this utility on a production-signed package. Repaired bytes have
new artifact names and hashes, and must not replace the original manifest.
"""
import argparse
import hashlib
import json
import os
import platform
import plistlib
import shutil
import stat
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path

COMMIT = "6a6592d1284b33230646104f63082c867db7d46b"
VERSION = "0.16.0-rc.3"
IDENTIFIER = "com.ex-zone.design-ex"
MACHO_MAGICS = {b"\xfe\xed\xfa\xce", b"\xce\xfa\xed\xfe", b"\xfe\xed\xfa\xcf", b"\xcf\xfa\xed\xfe", b"\xca\xfe\xba\xbe", b"\xbe\xba\xfe\xca", b"\xca\xfe\xba\xbf", b"\xbf\xba\xfe\xca"}

def require(ok, msg):
    if not ok:
        raise RuntimeError(msg)

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def observe(args, timeout=60):
    try:
        p = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
        return {"exitCode": p.returncode, "output": (p.stdout+p.stderr)[-16000:]}
    except subprocess.TimeoutExpired:
        return {"exitCode": None, "output": "Timed out; state not verified"}

def checked(args, timeout=60):
    result = observe(args, timeout)
    require(result["exitCode"] == 0, f"{args[0]} failed: {result}")
    return result["output"]

@contextmanager
def mounted(dmg, mount):
    mount.mkdir()
    checked(["hdiutil", "attach", str(dmg), "-readonly", "-nobrowse", "-mountpoint", str(mount)], 120)
    try:
        yield mount
    finally:
        checked(["hdiutil", "detach", str(mount)], 60)

def app_info(app, arch):
    require(app.is_dir() and not app.is_symlink(), "Expected real EX Design.app")
    info_path = app/"Contents/Info.plist"
    info = plistlib.loads(info_path.read_bytes())
    require(info["CFBundleIdentifier"] == IDENTIFIER, "Bundle ID changed")
    # Tauri may normalize CFBundleShortVersionString; preserve and record the
    # exact original plist rather than assume prerelease suffix handling.
    exe = info["CFBundleExecutable"]
    require(Path(exe).name == exe, "Unsafe bundle executable")
    binary = app/"Contents/MacOS"/exe
    require(binary.is_file() and not binary.is_symlink(), "Missing Mach-O executable")
    arches = checked(["lipo","-archs",str(binary)]).strip().split()
    require(arches == [arch], f"Unexpected architecture: {arches}")
    return binary, {"identifier": info["CFBundleIdentifier"], "bundleVersion": info.get("CFBundleVersion"), "shortVersion": info.get("CFBundleShortVersionString"), "executable": exe, "architectures": arches, "infoPlistSha256": digest(info_path)}

def inventory(app, binary):
    files = {}
    for path in sorted(app.rglob("*")):
        rel = path.relative_to(app).as_posix()
        if rel == "Contents/_CodeSignature" or rel.startswith("Contents/_CodeSignature/"):
            continue
        if path.is_symlink():
            require(path.resolve().is_relative_to(app.resolve()), "External app symlink: "+rel)
            files[rel] = {"symlink": os.readlink(path)}
            continue
        if path.is_dir():
            # Current RC3 has a single Mach-O. Fail closed if future builds
            # add frameworks, helpers, extensions or nested app bundles.
            require(path.suffix.lower() not in (".framework", ".app", ".appex", ".xpc", ".bundle", ".plugin"), "Nested code requires an explicit inside-out signing plan: "+rel)
            continue
        require(path.is_file(), "Nonregular bundle file: "+rel)
        if path == binary:
            continue
        with path.open("rb") as f:
            magic = f.read(4)
        require(magic not in MACHO_MAGICS, "Unexpected nested Mach-O: "+rel)
        files[rel] = {"sha256":digest(path),"bytes":path.stat().st_size,"mode":stat.S_IMODE(path.stat().st_mode)}
    return files

def verify_seal(app):
    result = observe(["codesign","--verify","--deep","--strict","--verbose=2",str(app)],90)
    require(result["exitCode"] == 0, "App resource seal invalid: "+result["output"])
    require((app/"Contents/_CodeSignature/CodeResources").is_file(), "No complete bundle resource seal")
    return result

def entitlements(app):
    p = subprocess.run(["codesign","-d","--entitlements",":-",str(app)],capture_output=True,timeout=30)
    if p.returncode != 0 or not p.stdout.strip():
        return b""
    data = p.stdout.strip()
    # Only reuse a valid plist; never invent entitlements or silently drop
    # capabilities from a previously signed bundle.
    require(isinstance(plistlib.loads(data),dict),"Invalid original entitlements")
    return data

def repair(bundle, manifest_path, out, arch):
    require(platform.system()=="Darwin" and platform.machine()==arch,"Use native target runner")
    m = json.loads(manifest_path.read_text(encoding="utf-8"))
    target = "aarch64-apple-darwin" if arch=="arm64" else "x86_64-apple-darwin"
    require((m["commit"],m["version"],m["target"])==(COMMIT,VERSION,target),"Wrong source package")
    require(len(m["files"])==1,"Expected one original DMG")
    record=m["files"][0]
    found=list(bundle.rglob(Path(record["path"]).name))
    require(len(found)==1 and found[0].is_file() and not found[0].is_symlink(),"Missing original DMG")
    source=found[0].resolve()
    require(source.stat().st_size==record["bytes"] and digest(source)==record["sha256"],"Original DMG hash mismatch")
    out.mkdir(parents=True,exist_ok=False)
    name=f"ex-design-{VERSION}-macos-{'arm64' if arch=='arm64' else 'x64'}-internal-r1.dmg"
    new_dmg=out/name
    report={"commit":COMMIT,"version":VERSION,"target":target,"originalDmg":record,"mode":"internal ad-hoc resource sealing","publicationAuthorized":False,"notarized":False,"developerIdSigned":False,"status":"started"}
    try:
        with tempfile.TemporaryDirectory(prefix="ex-design-macos-repair-") as tmp:
            work=Path(tmp);payload=work/"payload";payload.mkdir()
            app=payload/"EX Design.app"
            with mounted(source,work/"source-mount") as mount:
                orig=mount/"EX Design.app"
                binary,identity=app_info(orig,arch)
                original_resources=inventory(orig,binary)
                original_executable_sha=digest(binary)
                original_sign=observe(["codesign","-dv","--verbose=4",str(orig)])
                require("Authority=" not in original_sign["output"],"Refusing to replace a signing identity")
                original_entitlements=entitlements(orig)
                checked(["ditto",str(orig),str(app)],120)
            binary,new_identity=app_info(app,arch)
            require(identity==new_identity and original_resources==inventory(app,binary),"Copy changed app resources or identity")
            require(digest(binary)==original_executable_sha,"Copy changed executable")
            args=["codesign","--force","--sign","-","--timestamp=none"]
            if original_entitlements:
                ep=work/"original-entitlements.plist";ep.write_bytes(original_entitlements)
                args += ["--entitlements",str(ep)]
            # Sign the outer bundle only. Unexpected nested code is rejected.
            args += [str(app)]
            report["sealCommandOutput"]=checked(args,120)
            report["copiedAppVerification"]=verify_seal(app)
            desc=observe(["codesign","-dv","--verbose=4",str(app)])
            require(desc["exitCode"]==0 and "Signature=adhoc" in desc["output"] and "Authority=" not in desc["output"],"Expected internal ad-hoc signature")
            require(app_info(app,arch)[1]==identity and inventory(app,binary)==original_resources,"Signing changed non-signature resources")
            sealed_entitlements=entitlements(app)
            require((plistlib.loads(sealed_entitlements) if sealed_entitlements else {})==(plistlib.loads(original_entitlements) if original_entitlements else {}),"Entitlements changed")
            report.update({"identity":identity,"originalSignature":original_sign,"repairedSignature":desc,"unchangedResources":len(original_resources),"originalExecutableSha256":original_executable_sha,"repairedExecutableSha256":digest(binary),"resourceSealSha256":digest(app/"Contents/_CodeSignature/CodeResources"),"originalEntitlementsPreserved":True})
            (payload/"Applications").symlink_to("/Applications")
            (payload/"INTERNAL-TEST-ONLY.txt").write_text("EX Design RC3 internal test build. Application resource seal repaired using an ad-hoc signature. Not Developer ID signed or notarized. Not a public distribution package. Do not disable system security protections.\n",encoding="utf-8")
            checked(["hdiutil","create","-volname","EX Design","-srcfolder",str(payload),"-fs","HFS+","-format","UDZO",str(new_dmg)],240)
            require(new_dmg.is_file(),"No repacked DMG")
            report["dmgIntegrity"]=observe(["hdiutil","verify",str(new_dmg)],120)
            require(report["dmgIntegrity"]["exitCode"]==0,"Repacked DMG integrity failure")
            installed=work/"installed"/"EX Design.app";installed.parent.mkdir()
            with mounted(new_dmg,work/"repaired-mount") as mount:
                actual=mount/"EX Design.app"
                actual_binary,actual_identity=app_info(actual,arch)
                require(actual_identity==identity and inventory(actual,actual_binary)==original_resources,"DMG changed application resources")
                require(digest(actual_binary)==report["repairedExecutableSha256"],"DMG changed repaired executable")
                report["mountedAppVerification"]=verify_seal(actual)
                checked(["ditto",str(actual),str(installed)],120)
            report["installedAppVerification"]=verify_seal(installed)
            require(digest(installed/"Contents/MacOS"/identity["executable"])==report["repairedExecutableSha256"],"Installed executable differs")
            report["gatekeeperAssessment"]=observe(["spctl","--assess","--type","execute","--verbose=4",str(installed)],60)
            report["dmgStapleValidation"]=observe(["xcrun","stapler","validate",str(new_dmg)],60)
            # Actual native launch on matching architecture; do not remove
            # quarantine or change any trust/security setting.
            smoke=observe(["bash","scripts/macos-smoke.sh",str(installed),str(out/"native-smoke"),arch],120)
            report["launch"]=smoke
            require(smoke["exitCode"]==0,"Native launch smoke failed: "+smoke["output"])
            launch=json.loads((out/"native-smoke/report.json").read_text())
            require(launch["processObserved"] and launch["aliveAfterObservation"],"No actual launch evidence")
            report["nativeLaunchPassed"]=True
            report["file"]={"name":name,"bytes":new_dmg.stat().st_size,"sha256":digest(new_dmg)}
            report["status"]="passed"
            (out/"SHA256SUMS").write_text(report["file"]["sha256"]+"  "+name+"\n",encoding="utf-8")
            print(json.dumps({k:report[k] for k in ("target","status","unchangedResources","nativeLaunchPassed","file","gatekeeperAssessment","dmgStapleValidation")}),flush=True)
    except Exception as e:
        report["status"]="failed";report["error"]=str(e)
        raise
    finally:
        (out/"repair-report.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--bundle",type=Path,required=True)
    p.add_argument("--manifest",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("--arch",choices=["arm64","x86_64"],required=True)
    a=p.parse_args();repair(a.bundle.resolve(),a.manifest.resolve(),a.output.resolve(),a.arch)
