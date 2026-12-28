# Isolated historical image preparation (no release)

Run only on the owner's **private, ephemeral or dedicated Linux/amd64 Docker builder** using the exact reviewed commit. Do not configure a public PR/action to use owner data. Do not put an asset URL or token in this repository, Docker arguments, a shell command, a build log, or the image. The authorized source capsule contains a versioned renderer and its approved build assets, not the owner's episode/voice/video; the separate private parity pack is streamed to the private runtime only during acceptance.

The private job's independent configuration must supply:

- `KANTENT_BUILD_COMMIT`: full reviewed Git commit present as HEAD.
- `KANTENT_R2_ACCOUNT`, `KANTENT_R2_BUCKET`: the intended owner account and isolated bucket.
- `KANTENT_CAPSULE_SHA256`, `KANTENT_CAPSULE_BYTES`: recorded compressed capsule digest and size.
- `KANTENT_CAPSULE_MANIFEST_SHA256`: independent approved-files.json digest.
- `KANTENT_CAPSULE_SIGNED_URL`: a secret-store one-object, read-only R2 presigned GET expiring in **at most 1 hour**. No bucket token goes to the builder. Never store this URL as a build argument.

Launch from the reviewed repository:

```sh
python3 hsk-tu-vous/cloud/private-runner-image/prepare-private-image.py
```

The command exports exact tracked runtime source (not local changes, private state or unrelated media), checks the exact private R2 location, compressed capsule and every manifest entry, refuses redirects/extra files/links, then builds only the historical image. It verifies both historical and current descriptors inside a network-disabled read-only container. It prints the local image ID and integrity fingerprints; the **local image ID is not a registry manifest digest**. No Worker, route, registry, billing, queue, job, publisher or account change is performed.

On a persistent private builder keep the resulting image for the next approved stage. On a disposable build host, inspect the proof and supply an independently authorized private-registry push in **the same build**, after proof passes, or it will be lost when the host exits. Do not use an automatic Wrangler Worker deploy as the build command. Only the owner's exact private registry is an eligible destination. Resolve the pushed OCI manifest digest, pin it in disabled staging, then verify private real-media parity, restart and actual MCP operation before any production switch.

The credential-free synthetic test exercises filtering, exact hash/length, authorization window, no redirects, traversal/extra/duplicate/link refusal, no secret inheritance and Git export versus dirty working copies:

```sh
PYTHONDONTWRITEBYTECODE=1 python3 hsk-tu-vous/cloud/private-runner-image/test-prepare-private-image.py
```
