#!/usr/bin/env python3
"""One private image on an isolated builder. No deploy, public registry, or provider call."""
import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tarfile
import tempfile
import urllib.parse
import urllib.request

class BuildError(Exception):
    pass

def need(value, why):
    if not value:
        raise BuildError(why)

HEX = r"[0-9a-f]{64}"
PREFIX = "reference-input/"
def digest(data):
    return hashlib.sha256(data).hexdigest()

def check_url(url, account, bucket, sha, now):
    need(re.fullmatch(r"[0-9a-f]{32}", account) and re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", bucket) and re.fullmatch(HEX,sha),"capsule configuration invalid")
    p = urllib.parse.urlsplit(url)
    need(p.scheme == "https" and p.netloc == account+".r2.cloudflarestorage.com" and not p.fragment and p.path == "/"+bucket+"/build-input/v1/historical/"+sha+"/reference-input.tar.gz","capsule location invalid")
    q = urllib.parse.parse_qs(p.query,strict_parsing=True,max_num_fields=16)
    def one(k):
        need(k in q and len(q[k])==1 and q[k][0],"capsule authorization invalid")
        return q[k][0]
    need(one("X-Amz-Algorithm")=="AWS4-HMAC-SHA256" and one("X-Amz-SignedHeaders")=="host" and bool(re.fullmatch(HEX,one("X-Amz-Signature"))),"capsule authorization invalid")
    need(bool(re.fullmatch(r"[^/]+/[0-9]{8}/auto/s3/aws4_request",one("X-Amz-Credential"))),"capsule region invalid")
    date=datetime.datetime.strptime(one("X-Amz-Date"),"%Y%m%dT%H%M%SZ").replace(tzinfo=datetime.timezone.utc).timestamp()
    lifetime=int(one("X-Amz-Expires"))
    need(0<lifetime<=3600 and date-60<=now<date+lifetime,"capsule URL not active")
    return url

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*_):
        raise BuildError("capsule redirect refused")

def download(url, size):
    need(0<size<=16*1024**2,"capsule size out of bounds")
    # Do not let an unrelated HTTP(S) proxy receive a one-object bearer URL.
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
    with opener.open(urllib.request.Request(url,method="GET"),timeout=60) as r:
        need(r.getcode()==200 and int(r.headers["Content-Length"])==size,"capsule response mismatch")
        data=r.read(size+1)
    need(len(data)==size,"capsule response size mismatch")
    return data

def regular_name(s):
    return (isinstance(s,str) and 0<len(s)<=500 and "\\" not in s
            and all(re.fullmatch(r"[A-Za-z0-9_@+. -]+",p) and p not in (".","..") and not p.startswith(".") for p in s.split("/")))

def allowed(rel):
    return (regular_name(rel) and (rel.split("/")[0] in ("src","scripts","content","public") or rel in ("package.json","package-lock.json","remotion.config.ts","tsconfig.json","eslint.config.mjs"))
            and not any(x in rel.split("/") for x in ("node_modules","review","out"))
            and not rel.startswith("public/generated/") and not re.search(r"\.(mp4|mov|webm|mkv|avi|pem|key|p12)$",rel,re.I)
            and (not re.search(r"\.(wav|mp3|m4a|ogg|opus|flac|aac|aiff|wma)$",rel,re.I) or (rel.startswith("public/sfx/") and rel.lower().endswith(".wav"))))

def stage(data,sha,approved_sha,parent):
    need(re.fullmatch(HEX,sha) and re.fullmatch(HEX,approved_sha) and digest(data)==sha,"capsule digest mismatch")
    entries={}; total=0
    with tarfile.open(fileobj=io.BytesIO(data), mode="r|gz") as archive:
        for m in archive:
            name=m.name
            need(m.isfile() and not m.issparse() and not m.linkname and name not in entries and len(entries)<512 and 0<=m.size<=32*1024**2 and total+m.size<=64*1024**2,"capsule member invalid")
            need(name==PREFIX+"approved-files.json" or (name.startswith(PREFIX+"hsk-tu-vous/") and allowed(name[len(PREFIX+"hsk-tu-vous/"):])), "unexpected capsule member")
            total+=m.size
            with archive.extractfile(m) as f:
                b=f.read(m.size+1)
            need(len(b)==m.size,"capsule member truncated")
            entries[name]=b
    raw=entries.get(PREFIX+"approved-files.json",b"")
    need(len(raw)<=1024**2 and digest(raw)==approved_sha,"approved manifest mismatch")
    spec=json.loads(raw)
    need(spec.get("version")==1 and spec.get("sourceRevision")=="7a594c92e4e16d5ad056b58297da35a607328e49" and spec.get("archiveRevision")=="ec6afce3cc5255449b31fd53db58bdc82e830613","archive revision mismatch")
    files=spec["files"]; seen=set()
    need(isinstance(files,list) and 0<len(files)<=511,"invalid manifest")
    for f in files:
        rel=f["path"]
        need(allowed(rel) and rel not in seen and type(f["bytes"]) is int and f["bytes"]>=0 and re.fullmatch(HEX,f["sha256"]),"invalid manifest item")
        seen.add(rel); item=entries.get(PREFIX+"hsk-tu-vous/"+rel)
        need(item is not None and len(item)==f["bytes"] and digest(item)==f["sha256"],"approved file mismatch")
    need(len(entries)==len(files)+1,"unlisted capsule entries")
    target=parent/"reference-input";target.mkdir(mode=0o700,exist_ok=False)
    for name,b in entries.items():
        out=parent/name;out.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        with out.open("xb") as stream:stream.write(b)
    return len(files)

def clean_env():
    # No provider/Cloudflare/GitHub/presign credentials ever enter Docker or git.
    return {k:v for k,v in os.environ.items() if k in ("PATH","LANG","LC_ALL","HOME","DOCKER_HOST","DOCKER_TLS_VERIFY","DOCKER_CERT_PATH","DOCKER_CONFIG","XDG_RUNTIME_DIR","TMPDIR")}

def cmd(args,**kw):
    return subprocess.run(args,check=True,env=clean_env(),**kw)

def export_commit(repo,commit,base):
    need(re.fullmatch(r"[0-9a-f]{40}",commit),"invalid source revision")
    need(cmd(["git","-C",str(repo),"rev-parse","HEAD"],capture_output=True,text=True).stdout.strip()==commit,"build checkout mismatch")
    # Only fixed input roots needed by the private Dockerfile, never real review/public/private data.
    dirs=["scripts","src",".agents/skills","cloud/private-executor","cloud/private-runner-image"]
    roots=["package.json","package-lock.json","remotion.config.ts","tsconfig.json"]
    ignore=cmd(["git","-C",str(repo),"show",commit+":hsk-tu-vous/cloud/private-runner-image/Dockerfile.dockerignore"],capture_output=True,text=True).stdout
    roots+=re.findall(r"^!(content/[a-z0-9/-]+\.json)$",ignore,re.M)
    if "!cloud/integrations/" in ignore:dirs.append("cloud/integrations")
    need(len(roots)>4,"missing static source allowlist")
    listing=cmd(["git","-C",str(repo),"ls-tree","-r","--name-only","-z",commit+":hsk-tu-vous",*dirs,*roots],capture_output=True).stdout.split(b"\0")
    files=[v.decode("utf-8") for v in listing if v]
    need(not any(v.startswith("cloud/private-runner-image/reference-input/") for v in files),"tracked private capsule refused")
    # Resolve wildcard source patterns to tracked paths before Git reads blob bytes.
    # This avoids fetching unrelated media/drafts from sparse checkouts. Never include local files.
    source_ext={"scripts/":{"mjs","js","ts","tsx","json","py","sh","md"},"src/":{"ts","tsx","mjs","js","json","css","svg"},".agents/skills/":{"md","mjs","js","ts","py","sh","html","css","json","svg"},"cloud/private-executor/":{"mjs","json"},"cloud/integrations/":{"mjs","json"}}
    exact=set(roots)|{"cloud/private-runner-image/Dockerfile","cloud/private-runner-image/Dockerfile.dockerignore"}
    for line in ignore.splitlines():
        if line.startswith("!cloud/private-runner-image/") and not line.endswith("/") and "*" not in line and "reference-input/" not in line:
            exact.add(line[1:])
    def keep(p):
        parts=p.split("/"); ext=parts[-1].rsplit(".",1)[-1].lower()
        if any(x in (".git",".ssh","node_modules","out","review") or x.startswith(".env") for x in parts):return False
        if p in exact:return True
        return any(p.startswith(pref) and ext in exts for pref,exts in source_ext.items())
    selected=[f for f in files if keep(f)]
    need(all(f in selected for f in roots) and len(selected)<=30000 and sum(map(len,selected))<1200000,"source export inventory mismatch")
    archive=base/"source.tar"
    cmd(["git","-C",str(repo),"--literal-pathspecs","archive","--format=tar","--output="+str(archive),commit+":hsk-tu-vous",*selected])
    ctx=base/"context";ctx.mkdir(mode=0o700)
    with tarfile.open(archive,"r:") as t:
        members=0;size=0
        for m in t:
            name=m.name
            need(not name.startswith("/") and all(p not in ("",".","..") for p in name.split("/")) and "\\" not in name,"source path invalid")
            out=ctx/name
            if m.isdir():out.mkdir(parents=True,exist_ok=True);continue
            need(m.isfile() and not m.issparse() and not m.linkname,"non-regular source input")
            members+=1;size+=m.size
            need(members<=30000 and size<=512*1024**2,"build context too large")
            out.parent.mkdir(parents=True,exist_ok=True)
            with out.open("xb") as dest,t.extractfile(m) as src:
                import shutil
                shutil.copyfileobj(src,dest)
            os.chmod(out,0o700 if m.mode & 0o111 else 0o600)
    return ctx

PROBE="""import{verifyBuild}from'./cloud/private-executor/build-proof.mjs';import{verifyCurrentRelease}from'./cloud/private-runner-image/current-release.mjs';const a=await verifyBuild(),c=await verifyCurrentRelease();if(!a.ready||c.releaseCommit!==process.argv[1])throw Error('release mismatch');console.log(JSON.stringify({releaseCommit:c.releaseCommit,currentReleaseDigest:c.sourceRevision,referenceRuntimeDigest:a.runtimeDigest,referenceAssetsDigest:a.assetsManifestSha256}));"""
def main():
    env=os.environ
    value=lambda name:env["KANTENT_"+name]
    commit=value("BUILD_COMMIT");sha=value("CAPSULE_SHA256");approved=value("CAPSULE_MANIFEST_SHA256");size=int(value("CAPSULE_BYTES"))
    url=check_url(value("CAPSULE_SIGNED_URL"),value("R2_ACCOUNT"),value("R2_BUCKET"),sha,datetime.datetime.now(datetime.timezone.utc).timestamp())
    os.umask(0o077)
    repo=Path(cmd(["git","rev-parse","--show-toplevel"],capture_output=True,text=True).stdout.strip()).resolve()
    image="kantent-private-staged:"+commit
    with tempfile.TemporaryDirectory(prefix="kantent-build-") as tmp:
        ctx=export_commit(repo,commit,Path(tmp))
        count=stage(download(url,size),sha,approved,ctx/"cloud/private-runner-image")
        # No CLI/DO/workers deploy, registry push, provider call or paid activation in this path.
        cmd(["docker","build","--platform","linux/amd64","--target","historical","--build-arg","KANTENT_BUILD_COMMIT="+commit,"-f",str(ctx/"cloud/private-runner-image/Dockerfile"),"-t",image,str(ctx)],stdout=sys.stderr)
        run=cmd(["docker","run","--rm","--network","none","--read-only","--cap-drop=ALL","--security-opt=no-new-privileges","--entrypoint","node",image,"--input-type=module","-e",PROBE,commit],capture_output=True,text=True)
        evidence=json.loads(run.stdout);need(evidence.get("releaseCommit")==commit and all(re.fullmatch(HEX,evidence[k]) for k in ("currentReleaseDigest","referenceRuntimeDigest","referenceAssetsDigest")),"proof response invalid")
        image_id=cmd(["docker","image","inspect",image,"--format","{{.Id}}"],capture_output=True,text=True).stdout.strip()
        need(re.fullmatch("sha256:"+HEX,image_id),"image ID invalid")
        print(json.dumps({**evidence,"historicalApprovedFiles":count,"localImage":image,"localImageId":image_id,"pushed":False,"deployed":False}))
if __name__=="__main__":
    try:main()
    except (BuildError,OSError,KeyError,ValueError,tarfile.TarError,subprocess.SubprocessError) as exc:
        # urllib/OSError can include the full presigned URL, and subprocess args can include secrets.
        print(str(exc) if isinstance(exc,BuildError) else "Private build stopped ("+type(exc).__name__+"); no URL or credentials logged.",file=sys.stderr)
        sys.exit(1)
