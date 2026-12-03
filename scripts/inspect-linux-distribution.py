"""Inventory the actual RC3 Linux packages without executing their contents."""
import argparse
import hashlib
import json
import mmap
import re
import struct
import subprocess
import tempfile
from pathlib import Path

def require(ok,msg):
    if not ok: raise ValueError(msg)

def digest(path):
    with path.open("rb") as stream:return hashlib.file_digest(stream,"sha256").hexdigest()

def squashfs_offset(path):
    # Locate a structurally valid v4 squashfs superblock in the verified
    # AppImage. Do not execute its ELF runtime to determine the offset.
    with path.open("rb") as stream,mmap.mmap(stream.fileno(),0,access=mmap.ACCESS_READ) as data:
        require(data[:4]==b"\x7fELF" and data[8:11]==b"AI\x02","Not an AppImage type 2")
        offsets=[];pos=0
        while True:
            pos=data.find(b"hsqs",pos+1)
            if pos<0:break
            if pos+96>len(data):continue
            inode_count=struct.unpack_from("<I",data,pos+4)[0]
            block_size=struct.unpack_from("<I",data,pos+12)[0]
            major,minor=struct.unpack_from("<HH",data,pos+28)
            used=struct.unpack_from("<Q",data,pos+40)[0]
            if major==4 and minor==0 and inode_count>0 and block_size in (4096,8192,16384,32768,65536,131072,262144,524288,1048576) and 96<=used<=len(data)-pos:
                offsets.append(pos)
        require(len(offsets)==1,"Expected one valid embedded squashfs")
        return offsets[0]

def inspect(root):
    files=[];links=[];notices=[]
    for path in sorted(root.rglob("*")):
        name=path.relative_to(root).as_posix()
        if path.is_symlink():
            if ".so" in path.name:links.append({"path":name,"target":str(path.readlink())})
            continue
        if not path.is_file():continue
        with path.open("rb") as f:magic=f.read(4)
        if magic==b"\x7fELF":
            info=subprocess.run(["readelf","-d",str(path)],capture_output=True,text=True,check=True,timeout=15).stdout
            needed=re.findall(r"\(NEEDED\).*?\[([^\]]+)\]",info)
            soname=re.findall(r"\(SONAME\).*?\[([^\]]+)\]",info)
            files.append({"path":name,"sha256":digest(path),"bytes":path.stat().st_size,"needed":needed,"soname":soname[0] if soname else None})
        if re.search(r"(?:^|/)(?:copyright|licen[cs]e|copying|notice)(?:[._-][^/]*)?$",name,re.I):
            notices.append(name)
    return {"elfFiles":files,"libraryLinks":links,"noticePaths":notices,"sharedLibraries":sum(".so" in Path(p["path"]).name or bool(p["soname"]) for p in files)}

def main(bundle,checksums,output):
    manifest=json.loads(checksums.read_text())
    require(manifest["commit"]=="6a6592d1284b33230646104f63082c867db7d46b" and manifest["target"]=="x86_64-unknown-linux-gnu" and manifest["version"]=="0.16.0-rc.3","Wrong package manifest")
    files={}
    for row in manifest["files"]:
        name=Path(row["path"]).name
        paths=[p for p in bundle.rglob(name) if p.is_file() and not p.is_symlink()]
        require(len(paths)==1 and paths[0].stat().st_size==row["bytes"] and digest(paths[0])==row["sha256"],"Linux package hash mismatch")
        files[paths[0].suffix]=paths[0]
    require(set(files)=={".AppImage",".deb"},"Unexpected Linux packages")
    with tempfile.TemporaryDirectory(prefix="rc3-inspect-") as tmp:
        base=Path(tmp)
        deb=files[".deb"];app=files[".AppImage"]
        subprocess.run(["dpkg-deb","-x",str(deb),str(base/"deb")],check=True,timeout=90)
        off=squashfs_offset(app)
        subprocess.run(["unsquashfs","-no-progress","-processors","2","-o",str(off),"-d",str(base/"appimage"),str(app)],check=True,timeout=180)
        report={"commit":manifest["commit"],"version":manifest["version"],"installerManifest":manifest,"deb":{"control":subprocess.check_output(["dpkg-deb","-f",str(deb)],text=True),**inspect(base/"deb")},"appimage":{"squashfsOffset":off,**inspect(base/"appimage")},"scope":"Read-only inspection of the verified package contents; not a legal/license or source-package match","remainingReview":["Map each bundled shared library to exact originating system package and license/notice/source obligations; inspect linked static code separately.","AppImage runtime itself is outside the embedded squashfs; review its redistribution terms separately."],"legalClearance":False}
        output.mkdir(parents=True,exist_ok=False)
        (output/"linux-distribution-inventory.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")
        rows=["# RC3 Linux native distribution inventory","","Exact accepted package bytes verified. No package executable ran.","","| Package | ELF files | Shared-library entries | Notice paths |","|---|---:|---:|---:|"]
        for k in ("deb","appimage"):
            r=report[k];rows.append(f"| {k} | {len(r['elfFiles'])} | {r['sharedLibraries']} | {len(r['noticePaths'])} |")
        rows+=["","System library SONAME, NEEDED entries and hashes are in the JSON. Exact originating package, license and corresponding-source review remains open.",""]
        (output/"REVIEW.md").write_text("\n".join(rows),encoding="utf-8")
        print(json.dumps({k:{"elfFiles":len(report[k]["elfFiles"]),"sharedLibraries":report[k]["sharedLibraries"],"noticePaths":len(report[k]["noticePaths"])} for k in ("deb","appimage")}),flush=True)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--bundle",type=Path,required=True)
    p.add_argument("--checksums",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();main(a.bundle.resolve(),a.checksums.resolve(),a.output.resolve())
