import datetime, hashlib, importlib.util, io, json, os, subprocess, tarfile, tempfile, unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location("private_build",Path(__file__).with_name("prepare-private-image.py"))
b=importlib.util.module_from_spec(spec);spec.loader.exec_module(b)
H=lambda x:hashlib.sha256(x).hexdigest()
def capsule(name="src/index.ts", wrong=False,extra=False,duplicate=False,symlink=False):
    sample=b"export const version=1\n"
    man=json.dumps({"version":1,"sourceRevision":"7a594c92e4e16d5ad056b58297da35a607328e49","archiveRevision":"ec6afce3cc5255449b31fd53db58bdc82e830613","files":[{"path":name,"bytes":len(sample),"sha256":H(b"other" if wrong else sample)}]}).encode()
    items=[(b.PREFIX+"approved-files.json",man),(b.PREFIX+"hsk-tu-vous/"+name,sample)]
    if extra:items.append((b.PREFIX+"hsk-tu-vous/public/extra.png",b"x"))
    if duplicate:items.append(items[-1])
    out=io.BytesIO()
    with tarfile.open(fileobj=out,mode="w:gz") as t:
        for i,(n,data) in enumerate(items):
            m=tarfile.TarInfo(n);m.size=len(data)
            if symlink and i==1:m.type=tarfile.SYMTYPE;m.linkname="/unused";m.size=0
            t.addfile(m,io.BytesIO(data))
    return out.getvalue(),H(man)
class PrivateBuild(unittest.TestCase):
    def test_stage_exact(self):
        data,raw=capsule()
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp);self.assertEqual(b.stage(data,H(data),raw,p),1);self.assertEqual((p/"reference-input/hsk-tu-vous/src/index.ts").read_bytes(),b"export const version=1\n")
            with self.assertRaises(FileExistsError):b.stage(data,H(data),raw,p)
    def test_bad_inputs_create_no_stage(self):
        for args in [dict(name="../away"),dict(name="public/generated/file.wav"),dict(name="public/original.mp4"),dict(wrong=True),dict(extra=True),dict(duplicate=True),dict(symlink=True)]:
            with self.subTest(args=args),tempfile.TemporaryDirectory() as tmp:
                data,raw=capsule(**args)
                with self.assertRaises(b.BuildError):b.stage(data,H(data),raw,Path(tmp))
                self.assertEqual(list(Path(tmp).iterdir()),[])
    def test_download_never_redirect_or_share_url(self):
        account="a"*32;sha="b"*64;tn=int(datetime.datetime(2026,1,1,tzinfo=datetime.timezone.utc).timestamp())
        url=("https://"+account+".r2.cloudflarestorage.com/private-test/build-input/v1/historical/"+sha+"/reference-input.tar.gz?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=fixture%2F20260101%2Fauto%2Fs3%2Faws4_request&X-Amz-Date=20260101T000000Z&X-Amz-Expires=300&X-Amz-SignedHeaders=host&X-Amz-Signature="+"c"*64)
        self.assertEqual(b.check_url(url,account,"private-test",sha,tn+30),url)
        for candidate in [url.replace("private-test/build","other/build"),url.replace("r2.cloudflarestorage.com","example.com"),url+"&X-Amz-Expires=300",url.replace("Expires=300","Expires=9999"),url+"#x"]:
            with self.assertRaises(b.BuildError):b.check_url(candidate,account,"private-test",sha,tn+30)
        with self.assertRaises(b.BuildError):b.check_url(url,account,"private-test",sha,tn+301)
        with self.assertRaises(b.BuildError):b.NoRedirect().redirect_request(None,None,302,None,None,"https://example.com/")
    def test_exact_source_export_excludes_owner_untracked_and_historical(self):
        with tempfile.TemporaryDirectory() as td:
            t=Path(td);repo=t/"repo";src=repo/"hsk-tu-vous";repo.mkdir()
            subprocess.run(["git","init","-q",str(repo)],check=True)
            files=["package.json","package-lock.json","remotion.config.ts","tsconfig.json","scripts/core.mjs","src/index.ts",".agents/skills/local/SKILL.md","cloud/private-executor/serve.mjs","cloud/private-runner-image/Dockerfile","content/test.json","public/not-in-build.mp4"]
            for f in files:
                p=src/f;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b"synthetic fixture\n")
            (src/"cloud/private-runner-image/Dockerfile.dockerignore").write_text("**\n!content/test.json\n")
            subprocess.run(["git","-C",str(repo),"add","."],check=True)
            subprocess.run(["git","-C",str(repo),"-c","user.name=fixture","-c","user.email=fixture@example.invalid","commit","-qm","fixture"],check=True)
            sha=subprocess.check_output(["git","-C",str(repo),"rev-parse","HEAD"],text=True).strip()
            (src/"scripts/untracked.mjs").write_text("not transferred")
            (src/"scripts/core.mjs").write_text("uncommitted data")
            build=t/"build";build.mkdir()
            ctx=b.export_commit(repo,sha,build);self.assertEqual((ctx/"scripts/core.mjs").read_bytes(),b"synthetic fixture\n")
            self.assertFalse((ctx/"scripts/untracked.mjs").exists());self.assertFalse((ctx/"public/not-in-build.mp4").exists())
            with self.assertRaises(b.BuildError):b.export_commit(repo,"f"*40,build)
    def test_no_provider_secrets_in_subprocess(self):
        os.environ["KANTENT_CAPSULE_SIGNED_URL"]="not-a-real-url";os.environ["OPENROUTER_API_KEY"]="not-a-real-key"
        self.assertNotIn("KANTENT_CAPSULE_SIGNED_URL",b.clean_env());self.assertNotIn("OPENROUTER_API_KEY",b.clean_env())
if __name__=="__main__":unittest.main()
