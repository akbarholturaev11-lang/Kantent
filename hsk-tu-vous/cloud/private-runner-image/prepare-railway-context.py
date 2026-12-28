#!/usr/bin/env python3
"""Prepare and verify only isolated Railway Dockerfile source. Never deploy."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile

spec = importlib.util.spec_from_file_location("private_image", Path(__file__).with_name("prepare-private-image.py"))
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
need = build.need
SHA256 = re.compile(r"[a-f0-9]{64}")
COMMIT = re.compile(r"[a-f0-9]{40}")
WRAPPER = "cloud/private-executor/railway-serve.mjs"
IMAGE_DIR = "cloud/private-runner-image"
BASE = IMAGE_DIR + "/Dockerfile"
IGNORE = BASE + ".dockerignore"
RECEIPT = "upload-receipt.json"

def file_sha(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def normalize_modes(ctx):
    # Docker COPY preserves modes. The outer 0700 root protects local data,
    # while image members must be readable by the unprivileged node user.
    for p in ctx.rglob('*'):
        st = p.lstat()
        need(not p.is_symlink() and (stat.S_ISDIR(st.st_mode) or stat.S_ISREG(st.st_mode)), 'unsafe source mode')
        p.chmod(0o755 if stat.S_ISDIR(st.st_mode) or st.st_mode & 0o111 else 0o644)

def inventory(ctx):
    need(ctx.is_dir() and not ctx.is_symlink(), "unsafe context directory")
    rows = []
    total = 0
    for p in sorted(ctx.rglob("*")):
        rel = p.relative_to(ctx).as_posix()
        st = p.lstat()
        need(not p.is_symlink() and p.resolve() == p.absolute(), "linked input refused")
        if stat.S_ISDIR(st.st_mode):
            need(stat.S_IMODE(st.st_mode) == 0o755, 'image directory mode mismatch')
            continue
        need(stat.S_ISREG(st.st_mode) and st.st_nlink == 1, "nonregular or shared input refused")
        need(stat.S_IMODE(st.st_mode) in (0o644, 0o755), 'image file mode mismatch')
        parts = rel.split("/")
        need(not any(x in (".git", ".ssh", ".npmrc", ".railway", "node_modules", "review", "out") or x.startswith(".env") for x in parts), "private local file refused")
        need(not re.search(r"\.(pem|key|p12|mp4|mov|webm|mkv|avi|mp3|m4a|ogg|opus|flac|aac|aiff|wma)$", rel, re.I), "unapproved media/key refused")
        if rel.lower().endswith(".wav"):
            need(rel.startswith(IMAGE_DIR + "/reference-input/hsk-tu-vous/public/sfx/"), "nonhistorical audio refused")
        need("public/generated/" not in rel, "generated media refused")
        need(not rel.startswith("public/"), "mutable public assets refused")
        total += st.st_size
        need(total <= 512 * 1024**2 and len(rows) < 30000, "upload context limit exceeded")
        rows.append({"path": rel, "bytes": st.st_size, "mode": stat.S_IMODE(st.st_mode), "sha256": file_sha(p)})
    return rows

# Railway V3 rejects Dockerfile RUN --network=none. Do not emulate offline
# isolation by simply dropping the flag from the synthetic runtime/render tests.
# Those three exact checks remain mandatory in the unchanged Docker CI stage.
_CI_ONLY_RUNS = (
    "RUN --network=none node cloud/private-runner-image/smoke.mjs --require-runtime",
    "RUN --network=none sh cloud/private-runner-image/smoke-media.sh",
    "RUN --network=none node cloud/private-runner-image/current-release.mjs --probe-dependencies",
)
_BUILD_DESCRIPTOR_RUN = "RUN --network=none node cloud/private-runner-image/current-release.mjs --build-current"

def railway_compatible_dockerfile(docker):
    # Fixed transformations only on the exact audited command shapes and stages.
    # Unknown networking flags or changed commands require a new source review.
    smoke = docker.split("FROM runner-base AS smoke\n")
    need(len(smoke) == 2, "unexpected smoke stage")
    stages = smoke[1].split("FROM smoke AS private-runtime\n")
    need(len(stages) == 2, "unexpected private runtime stage")
    for line in _CI_ONLY_RUNS:
        need(docker.count(line + "\n") == 1 and stages[0].count(line + "\n") == 1, "unexpected offline CI command")
    need(docker.count(_BUILD_DESCRIPTOR_RUN + "\n") == 1 and stages[1].count(_BUILD_DESCRIPTOR_RUN + "\n") == 1, "unexpected local descriptor command")
    for line in _CI_ONLY_RUNS:
        docker = docker.replace(line + "\n", "# Railway: verified in network-isolated Docker CI, not run here.\n", 1)
    # This command only reads local files, compares hashes, and writes the
    # installed descriptor. It is not an online/provider action.
    docker = docker.replace(_BUILD_DESCRIPTOR_RUN + "\n",
                            _BUILD_DESCRIPTOR_RUN.replace("RUN --network=none ", "RUN ", 1) + "\n", 1)
    need("--network" not in docker, "unsupported or unreviewed Docker network flag")
    return docker

def add_railway_files(ctx, commit):
    need((ctx / WRAPPER).is_file(), "reviewed Railway wrapper absent")
    docker = railway_compatible_dockerfile((ctx / BASE).read_text("utf8"))
    ignore = (ctx / IGNORE).read_text("utf8")
    need(docker.count("ARG KANTENT_BUILD_COMMIT\n") == 1, "unexpected build commit argument")
    need("FROM private-runtime AS historical\n" in docker, "historical stage absent")
    need(not re.search(r"^FROM .*\bAS railway\b", docker, re.M | re.I), "existing Railway stage unexpected")
    # Bake an independent public source pin. Builder env overrides must not
    # change the selected commit or silently mislabel the release descriptor.
    docker = docker.replace("ARG KANTENT_BUILD_COMMIT\n",
        "ARG KANTENT_BUILD_COMMIT=" + commit + "\nRUN test \"$KANTENT_BUILD_COMMIT\" = " + commit + "\n", 1)
    docker = docker.rstrip() + """
 
# Final isolated native Railway target, retaining historical build and proofs.
FROM historical AS railway
USER root
RUN node --check cloud/private-executor/railway-serve.mjs
USER node
# Local byte-fingerprint verification only; Railway does not provide build network isolation.
RUN node --input-type=module -e "import{verifyBuild}from'./cloud/private-executor/build-proof.mjs';import{verifyCurrentRelease}from'./cloud/private-runner-image/current-release.mjs';const a=await verifyBuild(),c=await verifyCurrentRelease();if(!a.ready||c.releaseCommit!=='""" + commit + """')throw Error('release mismatch');console.log(JSON.stringify({releaseCommit:c.releaseCommit,currentReleaseDigest:c.sourceRevision,referenceRuntimeDigest:a.runtimeDigest,referenceAssetsDigest:a.assetsManifestSha256}));"
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["node","/app/hsk-tu-vous/cloud/private-executor/railway-serve.mjs"]
"""
    need(ignore.startswith("# Default deny") and "**\n" in ignore, "unexpected Docker input policy")
    (ctx / "Dockerfile").write_text(docker, encoding="utf8")
    (ctx / ".dockerignore").write_text(ignore + "\n!Dockerfile\n!.dockerignore\n", encoding="utf8")

def pack(repo, commit, capsule, capsule_sha, capsule_bytes, manifest_sha, output, expected_count=137):
    need(COMMIT.fullmatch(commit) and SHA256.fullmatch(capsule_sha) and SHA256.fullmatch(manifest_sha), "invalid release pins")
    need(0 < capsule_bytes <= 16*1024**2, "invalid capsule size")
    need(capsule.is_file() and not capsule.is_symlink() and capsule.stat().st_size == capsule_bytes, "capsule length mismatch")
    need(output.parent.resolve(strict=True) == output.parent.absolute() and not output.exists() and not output.is_symlink(), "fresh private output required")
    raw = capsule.read_bytes()
    need(len(raw) == capsule_bytes and hashlib.sha256(raw).hexdigest() == capsule_sha, "capsule integrity mismatch")
    # Private output is not the repo; build export uses only exact tracked
    # Git objects. The staged capsule archive is never in the upload root.
    with tempfile.TemporaryDirectory(prefix=".kantent-railway-", dir=output.parent) as td:
        tmp = Path(td)
        ctx = build.export_commit(repo.resolve(strict=True), commit, tmp)
        count = build.stage(raw, capsule_sha, manifest_sha, ctx / IMAGE_DIR)
        need(count == expected_count, "historical approved file count mismatch")
        add_railway_files(ctx, commit)
        normalize_modes(ctx)
        rows = inventory(ctx)
        need(any(x["path"] == WRAPPER for x in rows), "wrapper missing")
        receipt = {"version": 1, "kind": "kantent-railway-source",
            "releaseCommit": commit, "capsuleSha256": capsule_sha,
            "capsuleBytes": capsule_bytes, "approvedManifestSha256": manifest_sha,
            "historicalApprovedFiles": count, "contextFiles": len(rows),
            "contextBytes": sum(x["bytes"] for x in rows), "files": rows}
        out = tmp / "ready"
        out.mkdir(mode=0o700)
        ctx.rename(out / "context")
        (out / RECEIPT).write_text(json.dumps(receipt, sort_keys=True, separators=(",", ":"))+"\n", encoding="utf8")
        out.rename(output)
    return verify(output, commit, capsule_sha, manifest_sha, expected_count)

def verify(output, commit, capsule_sha, manifest_sha, expected_count=137, receipt_sha=None):
    need(COMMIT.fullmatch(commit) and SHA256.fullmatch(capsule_sha) and SHA256.fullmatch(manifest_sha), "invalid release pins")
    need(output.is_dir() and not output.is_symlink() and output.resolve() == output.absolute(), "unsafe prepared parent")
    need({p.name for p in output.iterdir()} == {"context", RECEIPT}, "unexpected prepared parent contents")
    path = output / RECEIPT
    need(path.is_file() and not path.is_symlink() and path.stat().st_size < 8 * 1024**2, "unsafe context receipt")
    if receipt_sha is not None:
        need(SHA256.fullmatch(receipt_sha) and file_sha(path) == receipt_sha, "independent receipt integrity mismatch")
    r = json.loads(path.read_text("utf8"))
    ctx = output / "context"
    need(r["version"] == 1 and r["kind"] == "kantent-railway-source" and
         r["releaseCommit"] == commit and r["capsuleSha256"] == capsule_sha and
         r["approvedManifestSha256"] == manifest_sha and r["historicalApprovedFiles"] == expected_count, "context provenance mismatch")
    rows = inventory(ctx)
    need(rows == r["files"] and r["contextFiles"] == len(rows) and r["contextBytes"] == sum(x["bytes"] for x in rows), "context content changed")
    need(file_sha(ctx / IMAGE_DIR / "reference-input/approved-files.json") == manifest_sha, "historical manifest changed")
    need((ctx / "Dockerfile").read_text("utf8").count("ARG KANTENT_BUILD_COMMIT="+commit+"\n") == 1, "build pin changed")
    return {**{k:v for k,v in r.items() if k != "files"}, "receiptSha256": file_sha(path), "uploaded": False}

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--commit", required=True)
    p.add_argument("--capsule-sha256", required=True)
    p.add_argument("--manifest-sha256", required=True)
    p.add_argument("--output", required=True, type=Path)
    p.add_argument("--verify-only", action="store_true")
    p.add_argument("--receipt-sha256")
    p.add_argument("--repo", type=Path)
    p.add_argument("--capsule", type=Path)
    p.add_argument("--capsule-bytes", type=int)
    a = p.parse_args()
    os.umask(0o077)
    if a.verify_only:
        need(a.receipt_sha256, "independent preparation receipt pin required")
        result = verify(a.output, a.commit, a.capsule_sha256, a.manifest_sha256, receipt_sha=a.receipt_sha256)
    else:
        need(a.repo and a.capsule and a.capsule_bytes, "missing local reviewed input")
        result = pack(a.repo, a.commit, a.capsule, a.capsule_sha256, a.capsule_bytes, a.manifest_sha256, a.output)
    print(json.dumps(result, sort_keys=True))

if __name__ == "__main__":
    try:
        main()
    except (build.BuildError, OSError, ValueError, KeyError, TypeError) as exc:
        print(str(exc) if isinstance(exc, build.BuildError) else "Railway source preparation stopped (" + type(exc).__name__ + ").", file=sys.stderr)
        sys.exit(1)
