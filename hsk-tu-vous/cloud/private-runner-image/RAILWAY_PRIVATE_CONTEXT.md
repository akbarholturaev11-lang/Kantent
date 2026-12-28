# Native Railway private historical source context (preparation only)

Use an isolated, owner-reviewed Railway service with Dockerfile builder, 2 CPU / 8 GB, one replica and sleeping enabled. The prepared context has no source linkage, no credentials, no private parity input, no review/publication state, and no provider keys. Historical source/asset capsule must be the separately approved exact 137-file archive, not an arbitrary directory or a re-export. The operator provides its exact verified local tar.gz. Do not place a URL, token or key here or in build arguments.

1. Check out the final reviewed exact commit including the Railway wrapper (not an uncommitted overlay). In a fresh canonical private parent outside all existing Git repositories, set independently recorded nonsecret hashes and byte count. On macOS use canonical /private paths.
2. Run the offline preparer with an absent output directory:

    umask 077
    python3 hsk-tu-vous/cloud/private-runner-image/prepare-railway-context.py --repo "$EXACT_CHECKOUT" --commit "$EXACT_COMMIT" --capsule "$LOCAL_APPROVED_CAPSULE" --capsule-bytes "$CAPSULE_BYTES" --capsule-sha256 "$CAPSULE_SHA256" --manifest-sha256 "$APPROVED_MANIFEST_SHA256" --output "$PRIVATE_PREPARED_PARENT"

Record returned receipt SHA256 independently. This is source preparation, not an image build. It uses exact Git export, existing verified historical capsule parser, pinned Dockerfile. Adds root Dockerfile and root .dockerignore for Railway, pins its nonsecret commit ARG and fails conflicting override, retains exact historical build, selects Railway wrapper as final entrypoint. Members readable by unprivileged image user inside locally private parent. Railway V3 rejects Dockerfile network-isolation flags. The derived Dockerfile omits only the three audited synthetic/probe checks already gated by actual network-isolated Docker CI; those tests are not run on Railway, and the original Dockerfile/CI remain unchanged. Railway runs the local source/runtime descriptor creation and final current/historical byte-fingerprint verification with supported plain RUN syntax and emits hashes only. No physical build-network isolation is claimed for Railway; no provider credentials or test calls are introduced. Wrapper is in pinned current release descriptor.

3. Immediately before authorized upload, recheck the same independent receipt and projection:

    python3 hsk-tu-vous/cloud/private-runner-image/prepare-railway-context.py --verify-only --commit "$EXACT_COMMIT" --capsule-sha256 "$CAPSULE_SHA256" --manifest-sha256 "$APPROVED_MANIFEST_SHA256" --output "$PRIVATE_PREPARED_PARENT" --receipt-sha256 "$RECEIPT_SHA256"

**Do not upload the parent.** Separate receipt is there. Only its context/ child is the deployment path. No .git, original archive, generated artifacts, private sample, or keys are uploaded. No public source repo integration, public registry, or automatic deployment. Operator must independently verify actual Railway project, environment, service IDs, Dockerfile builder using root Dockerfile, service resource caps and no custom start command. Helper never accesses Railway. Only when explicitly authorized for that exact existing service, use the already authenticated CLI (verify exact local CLI flags first):

    railway up "$PRIVATE_PREPARED_PARENT/context" --path-as-root --project "$ISOLATED_PROJECT_ID" --environment "$ISOLATED_ENVIRONMENT_ID" --service "$ISOLATED_SERVICE_ID" --detach -m "Kantent private historical source"

No new resource, spend, deployment or external exposure is authorized by these instructions. No provider keys should be passed as build args or build environment. Runtime-only shared authentication must be configured using Railway's verified protected mechanism, never logs or source. Use actual terminal deployment status and exact returned current/historical digests for acceptance, not just upload acknowledgement. Limit runtime testing to explicitly approved jobs and cost cap. No production switch, scheduling or publishing during this stage.

Synthetic source-only tests: run PYTHONDONTWRITEBYTECODE=1 python3 hsk-tu-vous/cloud/private-runner-image/test-prepare-railway-context.py.
