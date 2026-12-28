# Private historical reference preview controller (source-only, no deployment)
 
Stacked on the reviewed lifecycle/OAuth Worker and the private executor supervisor.
This stage is a deliberately small real-reference rehearsal path, distinct from
V2 synthetic source/profile/assets claims. It reuses D1 grant/lease/fence and
R2 immutable byte-verification mechanics without pretending the historical
approved reference contains a complete voice profile or current source asset manifest.
 
The only accepted command is the internal typed historical reference-render-v1
operation. Owner-selected private bindings specify an immutable reference key,
manifest SHA, verified runtime-manifest SHA, and verified runtime-assets-manifest
SHA. No actual reference key, sample hash, media or credentials in public source.
The historical source revision is pinned in public code. The actual production build
must separately prove source and installed assets. A missing or mismatched pin
blocks execution. Legacy read-only OAuth grants cannot read or queue private receipts.
 
`KantentPrivatePreview` is an internal Durable Object RPC class, not a public HTTP
route. A future isolated staging deployment may export it and bind
`PRIVATE_PREVIEW_STAGE` to a dedicated container-backed DO, with a default-policy
digest-pinned private image and no outbound Internet. Its fixed `ctx.container`
port8080 protocol accepts only manifest + six logical file uploads, idempotent
start/poll and exact two result reads. No general shell/HTTP execution, external
provider, social publishing, duplicate scheduler or direct container R2/DB key.
 
D1 migration0005 is separate and not applied live. One owner active job (partial
unique index), exact immutable request and originating redeemed manage grant,
at most three attempts, max 4 minutes attempt/10 minutes job, actual 90-second
lease renewed against D1 clock, fences stale outputs, D1 cursor checkpoints,
same digest idempotency, expiry/revocation checks. The DO alarm is bounded by
these states, stops the container on attempt/terminal and does not remain idle.
A new fence starts a fresh clean container, retransmits immutable inputs.
Input logical files are read one per alarm, each constituent private R2 object and
whole logical bytes SHA-verified; bounded in-memory spool per logical file
(max16MiB). No multipart bytes or keys in MCP results. Output preview ≤16MiB,
QA ≤256KiB, exact length/hash and R2 create-only readback before fenced terminal
receipt; one output key per fence/name bounds orphan allocation at most
3*(16MiB+256KiB) per staged job. Byte verification does not mean semantic/visual QA.
Actual receipts read again from R2 before returning the private summary.
 
Actual Worker source wiring disabled-by-default (not deployed):
- `KANTENT_PRIVATE_PREVIEW_STAGE=1`, `KANTENT_PRIVATE_REFERENCE_KEY` (private pinned key),
  `KANTENT_PRIVATE_REFERENCE_MANIFEST_SHA256`, `KANTENT_PRIVATE_PREVIEW_RUNTIME_DIGEST`,
  `KANTENT_PRIVATE_PREVIEW_ASSETS_SHA256`; private JOBS and ARTIFACTS and PRIVATE_PREVIEW_STAGE.
- The same canonical owner Worker now exports the actual DO class and registers
  `registerReferencePreview` when private stage config is valid. One coherent
  `kantent.manage` opt-in works without synthetic HMAC flag/secret; legacy grants
  never receive private receipts. No separate public origin or second login.
  `auth-worker/wrangler.private-stage.example.jsonc` remains entirely disabled,
  placeholder bindings, no routes, one standard-3 instance and digest-pinned image.
  Preserve current live OAuth host and bindings when separately approved to deploy.
- Apply migration0005 to staging, not live production. Validate image, runtime and
  assets hashes, no Internet, actual private service binding and render result.
  Container billing activation/deployment must wait for owner-authorized readiness.
- Current tests exercise actual Worker OAuth/Passkey, real local Workerd DO RPC/alarm, D1 and R2 and synthetic internal Container responses; they
  DO NOT start a real Cloudflare Container, render private original or prove quality.
 
Relevant current public API docs: https://developers.cloudflare.com/containers/api/durable-object-container/ and https://developers.cloudflare.com/durable-objects/api/alarms/.
