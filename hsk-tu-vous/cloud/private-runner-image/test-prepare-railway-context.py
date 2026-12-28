import importlib.util, io, json, os, subprocess, tarfile, tempfile, unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("railway_pack", Path(__file__).with_name("prepare-railway-context.py"))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)

def fixture(tmp):
    repo = tmp / "repo"
    repo.mkdir()
    subprocess.run(["git", "init", "-q", str(repo)],check=True)
    src = repo / "hsk-tu-vous"
    for f in ("package.json", "package-lock.json", "remotion.config.ts", "tsconfig.json", "content/test.json", "scripts/core.mjs", "src/index.ts", ".agents/skills/test/SKILL.md", "cloud/private-executor/railway-serve.mjs", "public/excluded.mp4"):
        q=src/f;q.parent.mkdir(parents=True,exist_ok=True);q.write_text("synthetic\n")
    r=src/p.IMAGE_DIR;r.mkdir(parents=True)
    (src/p.BASE).write_text("FROM node AS runner-base\nFROM runner-base AS smoke\n" + "\n".join(p._CI_ONLY_RUNS) + "\nFROM smoke AS private-runtime\nARG KANTENT_BUILD_COMMIT\n" + p._BUILD_DESCRIPTOR_RUN + "\nFROM private-runtime AS historical\n")
    (src/p.IGNORE).write_text("# Default deny\n**\n!content/test.json\n")
    subprocess.run(["git","-C",str(repo),"add","."],check=True)
    subprocess.run(["git","-C",str(repo),"-c","user.name=fixture","-c","user.email=fixture@example.invalid","commit","-qm","fixture"],check=True)
    commit=subprocess.check_output(["git","-C",str(repo),"rev-parse","HEAD"],text=True).strip()
    (src/"scripts/core.mjs").write_text("dirty")
    (src/"scripts/untracked.mjs").write_text("local only")
    (src/".env").write_text("synthetic-secret-not-real")
    sample=b"export const history=1\n"
    man=json.dumps({"version":1,"sourceRevision":"7a594c92e4e16d5ad056b58297da35a607328e49","archiveRevision":"ec6afce3cc5255449b31fd53db58bdc82e830613","files":[{"path":"src/index.ts","sha256":p.build.digest(sample),"bytes":len(sample)}]}).encode()
    out=io.BytesIO()
    with tarfile.open(fileobj=out,mode="w:gz") as t:
        for n,data in (("reference-input/approved-files.json",man),("reference-input/hsk-tu-vous/src/index.ts",sample)):
            m=tarfile.TarInfo(n);m.size=len(data);t.addfile(m,io.BytesIO(data))
    raw=out.getvalue();capsule=tmp/"capsule.tar.gz";capsule.write_bytes(raw)
    return repo,commit,capsule,p.build.digest(raw),len(raw),p.build.digest(man)
class RailwayContext(unittest.TestCase):
    def test_pinned_build_fresh_only_and_unprivileged_copy(self):
        with tempfile.TemporaryDirectory() as d:
            tmp=Path(d).resolve();a=fixture(tmp);output=tmp/"output";os.umask(0o077)
            receipt=p.pack(*a,output,expected_count=1)
            c=output/"context"
            self.assertEqual((c/"scripts/core.mjs").read_text(),"synthetic\n")
            self.assertFalse((c/"scripts/untracked.mjs").exists())
            self.assertFalse((c/"public/excluded.mp4").exists())
            self.assertFalse((c/".env").exists())
            self.assertFalse((c/"capsule.tar.gz").exists())
            self.assertEqual((c/p.IMAGE_DIR/"reference-input/hsk-tu-vous/src/index.ts").stat().st_mode & 0o777,0o644)
            self.assertEqual((c/p.IMAGE_DIR/"reference-input/hsk-tu-vous/src").stat().st_mode & 0o777,0o755)
            docker=(c/"Dockerfile").read_text()
            self.assertIn("ARG KANTENT_BUILD_COMMIT="+a[1],docker)
            self.assertIn("FROM historical AS railway",docker)
            self.assertIn("verifyCurrentRelease()",docker)
            self.assertIn("verifyBuild()",docker)
            self.assertIn("RUN node cloud/private-runner-image/current-release.mjs --build-current",docker)
            self.assertNotIn("--network",docker)
            for line in p._CI_ONLY_RUNS:
                self.assertNotIn(line.replace(" --network=none",""),docker)
                self.assertIn(line,(c/p.BASE).read_text())
            self.assertIn(p.WRAPPER,docker)
            self.assertFalse(receipt["uploaded"])
            self.assertEqual(receipt,p.verify(output,a[1],a[3],a[5],1,receipt["receiptSha256"]))
            with self.assertRaises(p.build.BuildError):p.verify(output,a[1],a[3],a[5],1,"0"*64)
            (c/"scripts/core.mjs").write_text("forged")
            with self.assertRaises(p.build.BuildError):p.verify(output,a[1],a[3],a[5],1)
    def test_network_translation_fails_closed(self):
        d="FROM node AS runner-base\nFROM runner-base AS smoke\n" + "\n".join(p._CI_ONLY_RUNS) + "\nFROM smoke AS private-runtime\n" + p._BUILD_DESCRIPTOR_RUN + "\nFROM private-runtime AS historical\n"
        self.assertNotIn("--network",p.railway_compatible_dockerfile(d))
        for altered in (d+"RUN --network=none curl example.invalid\n",
                        d.replace(p._CI_ONLY_RUNS[0],p._CI_ONLY_RUNS[0]+" --changed"),
                        d.replace(p._BUILD_DESCRIPTOR_RUN,p._BUILD_DESCRIPTOR_RUN+" --changed"),
                        d.replace(p._CI_ONLY_RUNS[1]+"\n",""),
                        d.replace(p._CI_ONLY_RUNS[1],p._CI_ONLY_RUNS[1]+"\n"+p._CI_ONLY_RUNS[1])):
            with self.assertRaises(p.build.BuildError):p.railway_compatible_dockerfile(altered)
    def test_wrong_sha_and_count_never_prepare(self):
        with tempfile.TemporaryDirectory() as d:
            tmp=Path(d).resolve();a=fixture(tmp);output=tmp/"output"
            for x in [(a[0],a[1],a[2],"a"*64,a[4],a[5]),(a[0],"a"*40,*a[2:]),a]:
                with self.assertRaises(p.build.BuildError):p.pack(*x,output,expected_count=137)
                self.assertFalse(output.exists())
    def test_added_key_or_credential_refused(self):
        with tempfile.TemporaryDirectory() as d:
            tmp=Path(d).resolve();a=fixture(tmp);output=tmp/"output"
            p.pack(*a,output,expected_count=1)
            for rel in ("x.pem",".env","public/generated/something.wav"):
                x=output/"context"/rel;x.parent.mkdir(parents=True,exist_ok=True);x.write_text("synthetic")
                p.normalize_modes(output/"context")
                with self.assertRaises(p.build.BuildError):p.verify(output,a[1],a[3],a[5],1)
                x.unlink()
    def test_link_refused(self):
        with tempfile.TemporaryDirectory() as d:
            tmp=Path(d).resolve();a=fixture(tmp);output=tmp/"output"
            p.pack(*a,output,expected_count=1)
            (output/"context"/"link").symlink_to(a[2])
            with self.assertRaises(p.build.BuildError):p.verify(output,a[1],a[3],a[5],1)
if __name__=="__main__":unittest.main()
