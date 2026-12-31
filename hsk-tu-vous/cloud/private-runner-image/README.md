# Private Kantent executor image (source-only)

The outer Worker/DO owns authentication, D1 leases/epochs/fences, bounded accounting and verified R2 receipts. This image is **not** a public MCP or shell endpoint. The fixed `cloud/private-executor/serve.mjs` is supplied by the authenticated private transport lane, listens internally on 8080, and may launch only the trusted canonical producer; image packaging does not expose the raw stdio server to remote callers. No credentials, generated content or owner review state are baked in. No deployment, paid toggle, secret, provider access, publish or production mutation is authorized by this package.

## Runtime pins
- Linux amd64, official Node 22.24.0 trixie-slim manifest SHA. Current JS runtime exact repo lock: Remotion/renderer 4.0.529, MCP server 2.1.0, Zod 4.5.4.
- Remotion browser install at build only; Chrome Headless Shell 149.0.7790.0 binary exact SHA256 47e823e3a14b431ffa8dc88f97db6a854cd92e04800c01fc765c16a18d393d72 (historical Linux parity). The known FFmpeg 7.1.6 line is enforced, Noto Sans CJK SC present; apt dependency patch versions are not claimed byte-reproducible, so final image digest and measured runtime fingerprints still matter.
- Whisper.cpp CPU v1.9.2 source commit 306c88f4d1286aec1bf96e544632897886af5501; official large-v3-turbo-q5_0 model revision 0b364b566045a405be7225ee1e415a073e04da77 size 574041195 and exact SHA256. Local STT only. No paid fallback.
- Standalone HyperFrames 0.8.107 and 0.8.148 (existing manifests), independent npm locks, each with the repository skill's exact GSAP 3.14.2 so standalone compositions can use a local script rather than a network CDN. Invoke only the version the trusted composition manifest selects at `/opt/kantent/hyperframes/<exact version>/node_modules/.bin/hyperframes`, explicitly local; never run unpinned npx, cloud render, publish, skills downloads, or telemetry from a job.

From repository root:
```sh
docker build --platform linux/amd64 --target smoke -f hsk-tu-vous/cloud/private-runner-image/Dockerfile hsk-tu-vous
```
The smoke build disables network during tests, performs an actual silent 30-frame Remotion encode/decode, exact local Whisper synthetic speech token decode, both standalone HyperFrames actual silent animated encode/decode checks (30 frames at 320x180), and uses the genuine stdio entrypoint to validate the exact canonical tool names from `scripts/cloud-lifecycle-registry.mjs` with initialize/tools/list, then only `recommend_skills` and `check_voice_environment`; no provider calls or mutations. The actual renderer/model parity is separately proven only by approved historical reference acceptance. This smoke is not a successful paid Container deployment.

## Integration / historical proof
The smoke stage has an empty synthetic publication map solely to initialize the canonical registry; release targets remove it and restore the exact authorized destinations only at job scope. The Dockerfile's final/default target is `historical` for the first locked acceptance; it must fail without the approved staged reference. Build target `private-runtime` is intentionally unavailable until the private supervisor files exist on the stacked integration branch. Use the historical target only with privately staged build context `cloud/private-runner-image/reference-input` (git ignored). It must contain exactly the independently approved archived source/assets, not the six-file acceptance input (which is transported privately on demand), any generated voice, review outputs, unrelated media, or secrets. The approved manifest is:
```json
{"version":1,"sourceRevision":"7a594c92e4e16d5ad056b58297da35a607328e49","archiveRevision":"ec6afce3cc5255449b31fd53db58bdc82e830613","files":[{"path":"package.json","bytes":123,"sha256":"<actual 64 hex SHA>"}]}
```
To stage from an already authorized local archive checkout, first independently verify the exact selected archive Git tree entries (do not infer approval by scanning or downloading all assets). Use a JSON object with the same exact source/archive revisions and file entries `{path,bytes,gitBlobSha1}` from that verified tree. Then invoke the fixed offline helper:
```sh
node hsk-tu-vous/cloud/private-runner-image/stage-reference-input.mjs approved-git-tree.json /absolute/existing/authorized/archive/hsk-tu-vous
```
It neither fetches assets nor recursively copies the checkout; it hashes only the approved regular files, checks actual Git blob SHA1/size, stages to a new ignored directory, and produces the SHA256 manifest. Existing stages are never overwritten. The independently approved Git tree list is still the trust input, not a claim that every matching repo file was approved. No music/private sample; only explicitly approved existing SFX WAV within `public/sfx/`.

No example manifest is accepted as proof: every staged regular file and hash must match approved inputs, no symlinks or extra files, canonical source/lock present. Historical lock differs by exact fonts; build its own node_modules (shared immutable browser and model). Build-time generated `/opt/kantent/reference/assets.json` and `release.json` bind all approved files and actual runtime fingerprints, including private supervisor and driver. They are verified by the supervisor. No fake digest; no raw authorization or production source content in manifest.

The real release targets also build `/opt/kantent/current/release.json` after the fixed private supervisor and exact static policy code are present. It binds actual source file hashes, the pinned runtime files and deterministic installed dependency tree hashes (internal symlinks checked, escape links denied). `verifyCurrentRelease()` from `/app/hsk-tu-vous/cloud/private-runner-image/current-release.mjs` recomputes the exact descriptor and returns the raw SHA256 `sourceRevision`, fixed root and three checked runtime environment paths. This is distinct from historical proof and does not authorize or embed mutable owner content; native execution must restore a separately verified snapshot of calendar, draft, voice/CTA/publication state and media.

Cloudflare configuration belongs to the authenticated Worker integration lane, not an enabled Wrangler configuration here: use the fixed image `hsk-tu-vous/cloud/private-runner-image/Dockerfile` with context `hsk-tu-vous` and correct target/image digest, internal port 8080, standard-3 (2 vCPU / 8 GiB / 16 GB), one maximum instance, scale to zero on idle; the Worker must enforce one active job, authenticated service binding, bounded input/output and job/wall-time/retry limits. Before activation, verify complete image size and measured peak disk/RSS, direct binding health and no unauthorized network access. **Not** a hard monetary cap. Owner-approved activation and actual real media parity remain separate gates.




### Restore already sealed build context without the authoring Mac

The private builder receives a temporary **read for the one immutable capsule**
under the dedicated private bucket's `build-input/v1/historical` prefix. Keep the
one-use download credential out of process logs, repository and Docker context;
never pass account/bucket credentials to the image. Retrieve the expected bundle
and original approved-files SHA-256 values from the protected release record,
not the downloaded file. In a fresh isolated workspace run:

    python3 cloud/private-runner-image/restore-private-build-capsule.py /private/temporary/capsule.tar.gz cloud/private-runner-image/reference-input "$BUNDLE_SHA256" "$APPROVED_FILES_SHA256"
    docker build --platform linux/amd64 --target historical --build-arg "KANTENT_BUILD_COMMIT=$(git rev-parse --verify HEAD)" -f cloud/private-runner-image/Dockerfile .

The restored files remain subject to the image's existing fixed source/asset
allowlist and fingerprint checks. The six owner media files never enter the build.
Do not deploy from this command. Export the instance's verified current and
historical release digests and private registry image digest before staging.
