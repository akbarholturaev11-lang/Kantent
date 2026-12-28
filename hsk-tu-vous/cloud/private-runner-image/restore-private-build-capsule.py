"""Restore a pinned, R2-supplied build capsule into a new private build context, offline.

Input is a regular file downloaded by the operator from the dedicated bucket.
The program never reads credentials, downloads anything or deploys a service.
"""
import argparse, hashlib, io, json, os, re, tarfile
from pathlib import Path, PurePosixPath

digest=lambda b:hashlib.sha256(b).hexdigest()
def require(ok):
    if not ok: raise ValueError('private build capsule validation failed')
def name(s):
    return isinstance(s,str) and 0<len(s)<=390 and not s.startswith('/') and '\\' not in s and not any(c in ('','.','..') or c.startswith('.') or not c.isprintable() for c in s.split('/'))
def restore(src,dst,bundle_sha,manifest_sha):
    require(all(isinstance(x,str) and re.fullmatch('[a-f0-9]{64}',x) for x in (bundle_sha,manifest_sha)))
    require(dst.parent.resolve(strict=True)==dst.parent.absolute())
    require(src.is_file() and not src.is_symlink() and src.stat().st_size<=16*1024**2)
    raw=src.read_bytes(); require(digest(raw)==bundle_sha and not dst.exists() and not dst.is_symlink() and dst.parent.is_dir())
    files={};total=0
    with tarfile.open(fileobj=io.BytesIO(raw),mode='r|gz') as t:
        for entry in t:
            n=entry.name
            require(entry.isfile() and not entry.issparse() and not entry.linkname and name(n) and n.startswith('reference-input/') and n not in files and 0<=entry.size<=16*1024**2 and len(files)<4096)
            total+=entry.size;require(total<=32*1024**2)
            data=t.extractfile(entry).read(entry.size+1);require(len(data)==entry.size); files[n]=data
    meta='reference-input/approved-files.json';require(meta in files and digest(files[meta])==manifest_sha)
    m=json.loads(files[meta]);require(m['version']==1 and isinstance(m['files'],list))
    expected={meta}
    for row in m['files']:
        rel=row['path'];require(name(rel)); n='reference-input/hsk-tu-vous/'+rel
        require(n not in expected and n in files and row['bytes']==len(files[n]) and digest(files[n])==row['sha256'])
        expected.add(n)
    require(expected==set(files))
    dst.mkdir(mode=0o700)
    for n,body in files.items():
        path=dst.joinpath(*PurePosixPath(n).parts[1:]);path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        with path.open('xb') as f:f.write(body)
    return len(expected)-1
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('capsule',type=Path);p.add_argument('fresh_reference_input',type=Path);p.add_argument('bundle_sha256');p.add_argument('approved_files_sha256');a=p.parse_args();os.umask(0o077)
    print('Verified release source files:',restore(a.capsule,a.fresh_reference_input,a.bundle_sha256,a.approved_files_sha256))
