# GitHub Actions: protected HSK AI video-review pipeline

This opt-in pipeline uses the existing locale-aware voice + Remotion lesson renderer. It does not replace Calendar Reserve, multilingual source schema, approved voice profiles, platform CTA registration, analytics or owner approval.

## Branch and rollout

- The `video-review.yml` workflow is on `main`; manual `workflow_dispatch` runs are available there. Push validation is scoped to the implementation branch, while pull requests run secret-free checks including an actual **synthetic-test-audio** MP4 verification. These checks do not prove a real Gemini video was generated.
- Scheduled runs stay disabled unless repository Actions variable `HSK_VIDEO_SCHEDULE_ENABLED=true` is deliberately set after owner review. If enabled, the schedule is Mon/Wed/Fri 08:00 Asia/Shanghai and generates review media only, never social posts.
- Before enabling this schedule, check real-run cost, exact narration/timestamps and delivery to the owner.

## Required configuration

1. GitHub repository Settings → Secrets and variables → Actions: for the **default voice transport**, set encrypted `OPENROUTER_API_KEY` with an approved spending cap. Only if the Actions variable `HSK_AI_VOICE_API_PROVIDER=gemini-direct` is explicitly selected, use `GEMINI_API_KEY` (and permitted backups); to let Direct HTTP 429/5xx fall back to OpenRouter also set the Actions variable `HSK_AI_OPENROUTER_FALLBACK_ENABLED=true` and keep `OPENROUTER_API_KEY` (the job fails before any paid request if the key is missing). The actual workflow defaults to OpenRouter; never put secrets in code, PRs or logs.
2. Confirm GitHub Actions minutes, artifact storage, Node.js 22, FFmpeg and FFprobe.
3. Keep existing approved voice profiles unchanged. UZ requires its own local Whisper host and real owner-approved auditions. The current review workflow's language selector remains RU/TJ only; UZ uses the local production route until its separate render-runner requirements are implemented and verified.
4. After this feature is merged to default branch, open Actions → HSK AI video review automation → Run workflow. Enter episode ID er-vs-liang-cafe-20261026 and choose language ru for an initial independent test. Later use all after the protected Tajik audio issue is resolved; other input forms are today or exact YYYY-MM-DD.

## GitHub Secrets: current OpenRouter default, optional direct Gemini and connection-scoped Zernio keys

The configured voice API secret names (never values) are:
- Default: `OPENROUTER_API_KEY` for OpenRouter transport using the unchanged approved Gemini TTS/STT models.
- Optional explicitly opted-in direct Gemini: `GEMINI_API_KEY`, `GEMINI_API_KEY_BACKUP_1`, `GEMINI_API_KEY_BACKUP_2`, `GEMINI_API_KEY_BACKUP_3`. Direct Gemini quota errors do not cause key rotation.
- ZERNIO_API_KEY is the legacy **Russian Zernio** key. ZERNIO_TG_API_KEY is the separate **Tajik Zernio** key. No renaming is required.
- Optional ZERNIO_RU_API_KEY takes precedence only if equal to the legacy credential. Conflicting RU keys block the routing helper; never silently mix accounts.
- The video-credentials module refuses cross-connection fallback and never displays credential contents.
- Read the primary video routes and connection groups in `content/publication-destinations.json`. RU/TJ routes retain historical connection evidence; the staged UZ Instagram/TikTok credential and exact account IDs were verified in [Actions run 48495210606](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/48495210606) and wired in PR #115. This is connection proof, not successful video publication. **Before every future upload, independently verify the current exact account ID, username and active connection using the selected credential group**; neither a historical readback nor a GitHub Secret name proves current API authorization.

The review workflow passes the configured voice transport and its encrypted secrets **only to the authorized render job**; its default `HSK_AI_VOICE_API_PROVIDER` is `openrouter`, requiring `OPENROUTER_API_KEY`. Direct Gemini variables are optional only for the explicitly selected direct transport. This workflow never consumes Zernio publishing credentials and never initiates Zernio upload, draft, schedule or post. The preview's exact language, platform, account ID, CTA and video hash are still approval prerequisites.

The Gemini helper switches to another candidate only for certain credential rejection errors, at a **standalone TTS or upload request boundary**. It never replaces a successful voice take. **HTTP 429 never rotates to another Google account or project to bypass quota**: Google's API Terms forbid circumventing documented rate limits, including through separate accounts. Respect provider reset/backoff guidance or request authorized quota increases or an appropriate billing tier instead. For transcription failures after an audio file has already been uploaded, the script retains fail-closed matching-audio safeguards. Synthetic CI tests use fake secrets and cannot verify production API availability.

The GitHub UI lists only secret names, not validity; branch/PR CI uses synthetic fake keys and must not consume real Gemini quota. Real API availability will require a separate owner-authorized production run after default-branch workflow activation.

## Active language/social destinations

The canonical destination map defines language-scoped routes, not a live healthy-account count. Read the actual connection before each operation:
- RU: Instagram `@hskai.app`, YouTube `@hskai_app`, TikTok `@hskai.app`, Facebook `HSK AI`, Threads `@hskai.app`.
- TJ: Instagram `@hskai.tj`, YouTube `@hskai.app-tj`, TikTok `@hskai.tj`, Facebook `Akbarholturaev`.
- UZ: Instagram and TikTok `@hskai.uz`, staged exact-preview-only routes. Other UZ platforms are disabled. The existing UZ publishing and timing dispatches accept `uz` after merge; local media/voice QA and owner approval remain mandatory.
- Telegram `@hskaiapp` is a separate TJ news channel: short factual text plus a 4:3 original image every three days, with no per-post approval; it never receives video.

RU Facebook uses HSK AI; TJ stays on Akbarholturaev. Configure optional account ID variables only if they exactly match the canonical IDs. Historical bilingual page receipts stay unchanged. Never store API keys or tokens in these variables. `VIDEO_PLATFORM_TARGETS` is derived from the canonical destination file, while `zernioTargetAccount` uses the verified IDs there; optional Actions account-ID Variables must match them exactly. The actual posting flow independently verifies the live username via the account-specific **Zernio connection group**, not simply RU/TJ language. GitHub Secrets presence and connector readback do not prove the REST key is valid until a future live authenticated GET succeeds.

## Protected audio for 26 October 二 / 两

The owner-approved Tajik sample for er-vs-liang-cafe-20261026 has word-cue evidence and the flag audioMustNotBeRegeneratedForTranscription=true. The original MP3 and VTT are inside a Git-ignored review directory, not versioned in GitHub. The fresh GitHub runner therefore cannot recover them from the repository.

Production must block the Tajik version until the exact approved audio/captions and matching imported working copy are independently restored and checked against the saved hashes. Never create a replacement voice take or invent timestamps simply to make CI green. The Russian version has its own approved voice and may be tested separately.

## Production stages

1. Resolve the exact canonical date or episode ID and requested language(s); do not silently change the date.
2. Refuse duplicate verified publications and prohibited regeneration of approved sample audio.
3. Check the API secret and install frozen dependencies.
4. Run existing `npm run content:make` with the exact episode and language, using approved Gemini speech/transcription models through the **configured OpenRouter or opted-in direct Gemini transport**, real word-level captions and Remotion exports. The first take should meet listening/Chinese-pronunciation QA; do not regenerate a good WAV to fix an STT mismatch.
5. Require rendered-pending-owner-approval per language; check Instagram, YouTube, TikTok and Facebook MP4s, SRT, post copy, embedded audio, portrait dimensions, duration, size and SHA-256. Telegram is not a video destination.
6. Upload only MP4s, SRTs, reviewed cover JPEGs, post copy and a limited hash manifest in a 7-day GitHub Actions artifact. Never upload model request dumps, unfiltered review folders, .env files, transcription diagnostics or approvals.
7. The owner examines the actual video, voice, Mandarin accuracy, pinyin, animations, caption timing, CTA, disclosures, exact account, time and final post preview. Each platform/language needs its own approval.
8. Zernio publication happens separately, only after exact preview approval. This workflow has no Zernio credential and no social-publishing actions.

Local tests from the hsk-tu-vous directory:

    npm ci --no-audit --no-fund
    node --test scripts/github-video-pipeline.test.mjs
    npm run check:consistency

## Limits

- The repository is currently public: do NOT treat GitHub Actions artifacts as confidential storage for unreleased media. Control repository and artifact access separately before generating private content.
- Branch CI green means synthetic technical test success, not successful real Gemini narration.
- MP4 hash and ffprobe checks verify an encoded package, not educational or visual quality. Owner review is still compulsory.
- Merging the feature does not authorize any social post. Keep the calendar reserve automation unchanged.
- Running or repeating real production may incur Gemini/API and Actions costs.


## Zernio upload, owner approval and posting (manual, no automatic posting)

A separate GitHub Actions workflow is on `main`:
`.github/workflows/zernio-approved-publish.yml`.

It is ONLY launched by workflow_dispatch and ONLY by the repository owner akbarholturaev11-lang from main. It cannot run on push, cron, a passing CI job or routine scenario creation. The GitHub Environment hsk-zernio-publishing can optionally have required reviewers configured as an additional human gate.

### Owner procedure for a GitHub-rendered video

1. Run Actions -> HSK AI video review automation -> Run workflow on main, select episode and language. Open the resulting review artifact, watch exact platform MP4, inspect audio, Mandarin, captions, graphics and CTA. Read manifest.json and post.md.
2. The generated post.md has INTERNAL REVIEW-STATUS LABELS and must not be uploaded verbatim. Compose an accurate CLEAN final caption separately.
3. Open Actions -> HSK AI Zernio owner-approved posting -> Run workflow. Enter the exact source review run ID, language, platform, target Account ID, exact sha256 and postSha256 from manifest, posting mode and approved_post_json. Add the exact mode-specific approval_confirmation.
4. Instagram, YouTube and TikTok each require the exact platform settings captured in the preview. Facebook uses the exact reviewed caption and connected page account.
5. JSON for RU Instagram: {"content":"Узнайте разницу между 二 и 两. #HSKAI","shareToFeed":true}
6. JSON for TJ Instagram: {"content":"Фарқи 二 ва 两-ро омӯзед. #HSKAI","shareToFeed":true}
7. JSON for RU YouTube: {"content":"Почему 二 и 两 не взаимозаменяемы? #Shorts","title":"二 vs 两 — HSK 1","visibility":"unlisted","madeForKids":false,"containsSyntheticMedia":true}
8. For scheduled mode also supply a future Asia/Shanghai time in JSON, example "scheduledFor":"2026-11-01T18:30:00+08:00". It must be 20+ minutes in the future.
9. Type one of these EXACT approval confirmations: SAVE_EXACT_VIDEO_AS_DRAFT, APPROVE_EXACT_VIDEO_AND_SCHEDULE or APPROVE_EXACT_VIDEO_AND_PUBLISH_NOW. This action itself is the explicit owner authorization of the selected MP4, final caption, account and mode.

For a review bundle with a cover, the approved_post_json must include coverSha256 from the manifest and coverBytes (the exact JPEG file byte count). The local CLI requires both for every new post, and weekly-autopilot post-json supplies them from the reviewed package. Legacy read-only reconciliation retains the old approval. The platform fields are Instagram platformSpecificData.instagramThumbnail, YouTube/Facebook mediaItems[0].thumbnail, and TikTok tiktokSettings.video_cover_image_url. Zernio documents that standard TikTok connections may stitch an extra cover frame into the MP4, whereas TikTok for Business app connections send a separate cover URL. Both publishers require the live account's metadata.apiFlavor to be business before upload and again before posting (local two-phase route); an unknown or non-business flavor blocks the target, with no silent fallback. The account's personal/business account type is not the API flavor. Facebook can silently fall back. YouTube requires a phone-verified channel; unverified channels may publish without a custom thumbnail. Preserve existing publication idempotency keys when adding covers; never retry a previously created post solely to add one. Treat a receipt as submitted, not proof of a visible custom cover. Confirm visually after publication and never repost just to fix a cover.

The workflow validates that the downloaded artifact came from a successful manual real review run on main and checks both SHA-256 hashes and the selected account. It performs a read-only live Zernio GET /v1/accounts to verify the exact target, then POST /v1/media/presign + unauthenticated PUT to its presigned Cloudflare upload URL, and POST /v1/posts with one stable Idempotency-Key and explicit draft/scheduled/now. It finally reads GET /v1/posts/{id} and saves an audit receipt artifact. GitHub does not announce a live publication without verified readback. Telegram is never part of the video route.

A draft stays unpublished. A scheduled post is not live until its scheduled time and later needs a fresh published readback. A partial/failed/ambiguous result requires owner investigation, not blind re-posting. Never equate a successful upload with a published video.

The current review artifacts expire after 7 days. Zernio pre-signed uploads are created only after owner approval and are immediately followed by post creation. The repo is currently public, so review GitHub artifact access before using this flow for confidential videos. The workflow retains sanitized receipts 90 days and does not guarantee permanent exactly-once protection after Zernio's 24-hour idempotency window. Inspect existing posts/receipts before repeating manual dispatches.

Offline/synthetic CI does not prove Zernio account permissions, live upload success or actual publication. No Zernio publication was authorized or executed as part of building these files.


## Codex-local video handoff (separate source route)

Use this only for a real MP4 already rendered on this machine under the ignored `review/` tree. The GitHub-rendered publisher above still consumes only a successful `video-review.yml` artifact; it must not be pointed at a Codex-local folder.

The local route is `.github/workflows/zernio-codex-local-publish.yml`, started by `scripts/codex-local-video-publish.mjs`. It checks the selected local `episode.json`, `status.json`, registered platform package, video and post hashes, CTA ID, language, canonical account, exact caption, owner approval phrase and requested mode. It verifies the local source code is already on current GitHub `main` before dispatch. The normal agent entry point is the grouped `content:publish` command in `content/WORKFLOW.md` §5. This low-level local script still handles one exact platform/account at a time for controlled diagnostics and reconciliation; never use it to bypass the persistent local pause.

The handoff has two manual Actions phases. `prepare` verifies the selected Zernio connection and returns a one-day artifact containing metadata and an RSA/AES-encrypted, short-lived presigned-upload ticket. The local CLI decrypts it in memory and sends the exact MP4 and approved JPEG bytes directly from this computer to Zernio; GitHub never receives either file. Both URLs and both content hashes are bound by the signed ticket. After both uploads succeed, the CLI places the returned public media URLs in a random one-use repository Actions Secret, dispatches `publish`, waits for exact remote-byte hashing and account/post readback, then deletes the temporary Secret. It saves a sanitized receipt in the local review folder and in a 90-day Actions artifact. If the outcome after post dispatch is ambiguous, the local state blocks a blind retry; reconcile the Zernio post first.

Example command after the video, caption/settings and schedule have been shown and explicitly approved:

    node scripts/codex-local-video-publish.mjs \
      --review-dir /absolute/path/to/hsk-tu-vous/review/<episode-id> \
      --language ru --platform instagram \
      --approved-post-json /absolute/path/to/approved-post.json \
      --mode scheduled --confirmation APPROVE_EXACT_VIDEO_AND_SCHEDULE

The approved JSON shape is the same as the GitHub-rendered publisher: Instagram `{ "content": "...", "shareToFeed": true }`; YouTube additionally requires `title`, `visibility`, `madeForKids` and `containsSyntheticMedia`; TikTok requires the complete current `tiktokSettings`. For scheduled mode include exact `scheduledFor` in Asia/Shanghai (`+08:00`). Every language/platform is independently previewed and confirmed. Telegram is never a video destination.

The repository is public. The temporary workflow artifacts contain no MP4 or cleartext media URL; the local MP4 remains on this machine and Zernio receives its bytes through the presigned destination. This handoff does not publish automatically and a successful upload alone is not proof of a created or published post.


## Separate 3-day HSK AI static photo news distribution (owner 2026-10-28)

Current canonical destination map is authoritative: RU Facebook and RU Threads use the existing exact-preview video routes and owner-authorized primary-video weekly schedule; no static news authorization. Do not revive older bilingual-Facebook routing.

The **single existing ChatGPT Scheduled Task** `6ae1893b53a08191803177bea34d82b5`, on its existing every-three-day external schedule (consult live task settings; see `content/telegram-agent.json#schedule` for recorded evidence), is separately authorized for *fact-checked, real user-facing* HSK AI product-news **PHOTO FEED** posts, without per-post owner approval, on exactly four destinations:

- Telegram TJ: `@hskaiapp`, account `6ae1661bf80a20df8f31158e`, TikTok+Telegram Zernio connection
- Instagram RU: `@hskai.app`, account `6a411e989d9472faae10a430`, `Zernio_RU` connection
- Instagram TJ: `@hskai.tj`, account `6ae0f16205fd6f5357f8503d`, Tajik Instagram+YouTube Zernio connection
- Facebook TJ: `Akbarholturaev`, account `6ae161de384955d3b3ff194b`, TikTok+Facebook Zernio connection

Read `content/telegram-agent.json#socialNewsDistribution` and `content/publication-destinations.json#newsPhotoDestinations` on EVERY run; the older `channel` entry remains the original Telegram destination and has not been removed. Validate user-facing `HSK-AI-Bot/main` changes from the previous 72h and a minimal original 4:3 PNG/JPG hosted on an isolated GitHub media branch with an immutable raw image URL. Independently validate and de-duplicate the exact account/caption/image at each Zernio connection and require per-platform published readback. Use Russian caption ONLY for Instagram RU and Tajik Cyrillic for the other three. A missing image is not permission to publish text alone. If no real release, do not post anywhere.

This narrowly approved static image+caption workflow is NOT an Instagram Reel, video, Story, Facebook RU, TikTok, YouTube or automatic DM publisher. **The separate video approval/CTA/publishing rules in this document remain unchanged.** An enabled scheduled task does not prove posts were delivered, and GitHub Actions does NOT run a second social posting cron.

## Verified account groups and separate Telegram news agent (owner policy 2026-10-28)

RU-language videos: Instagram `@hskai.app` ID `6a411e989d9472faae10a430`, YouTube `@hskai_app` ID `6ac96e053f8f4ffc10b0655f`, TikTok `@hskai.app` ID `6ae16327a2845fbdb07e5ccb`. TJ-language videos: Instagram `@hskai.tj` ID `6ae0f16205fd6f5357f8503d`, YouTube `@hskai.app-tj` ID `6ae160123787e4c71b522d64`, TikTok **`@hskai.tj`** ID `6ae16064ecf91092adba7d68`. RU Facebook HSK AI ID 6b145428ebb2edc0b5789da6 and RU Threads @hskai.app ID 6b0e4c4607c1f06a91c319ed are distinct from TJ Facebook Akbarholturaev ID 6ae161de384955d3b3ff194b. The same TJ TikTok account ID formerly used @hskai.ru; the current username was verified through Zernio on 2026-11-30.

Account credentials are **separate Zernio connections**, not language-based; see the canonical registry. Original groups: `ZERNIO_API_KEY` for RU Instagram/YouTube, `ZERNIO_TG_API_KEY` for TJ Instagram/YouTube, `ZERNIO_TIKTOK_TELEGRAM_API_KEY` for RU TikTok + TJ Telegram, `ZERNIO_TIKTOK_FACEBOOK_API_KEY` for TJ TikTok + TJ Facebook. Keys are encrypted GitHub Actions Secrets, never code or Variables. If account-ID Variables are used they must match the verified ID in `content/publication-destinations.json`. User confirmation of Secret creation does not by itself prove live REST access. Every video requires the applicable owner approval and exact media/account readback before upload: manual/Expert exact preview, or the existing narrow QA-passed weekly primary standing approval.

**Telegram @hskaiapp** ID `6ae1661bf80a20df8f31158e` receives **one short factual Tajik Cyrillic product update plus an original 4:3 picture every three days**, based only on real user-facing changes verified from the **previous 72 hours of `akbarholturaev11-lang/HSK-AI-Bot` `main`**. This particular Telegram message+image is authorized for **automatic sending without individual owner confirmation**, as requested 2026-10-28. Never send video, never invent release claims, and skip if no real news, public-hosted image or matching live account. A **separate ChatGPT scheduled agent** owns it (not GitHub video workflows). The ChatGPT Scheduled Tasks agent **`6ae1893b53a08191803177bea34d82b5`** was verified enabled on 2026-10-28, scheduled from **2026-10-29 09:00 Asia/Shanghai** every three days. See `content/telegram-agent.json`. The enabled task does not establish that any Telegram post was delivered; require a Zernio post readback for each claim.

Additional connection-scoped key names: ZERNIO_UZ_INSTAGRAM_TIKTOK_API_KEY (read-only exact account verification 48495210606; PR #115), ZERNIO_RU_FACEBOOK_THREADS_API_KEY (verified both exact accounts in Actions run 47557820046) and ZERNIO_EXPERT_API_KEY (both exact Expert accounts verified in read-only Actions run 47561114654). Never disclose values. Secondary Expert account-only publishing uses the existing local exact-preview archive and account selection, not the legacy CTA artifact route; requires an independent account reservation, exact owner preview and unchanged MP4 hash; no primary-publication timestamp is needed. Threads native payload excludes undocumented cover fields; receipt retains reviewed cover hash, marked review-only-not-platform-supported.

## Isolated scene-review CI (test-only)

`.github/workflows/scene-review-one-take.yml` defaults to a deterministic synthetic tone smoke (RU/TJ/UZ, no API or credentials), with pinned input hashes, negative validation and decoded MP4 checks. Its labeled outputs are not speech, actual voice acceptance or publication media; output artifacts may expire without breaking future CI. Explicit manual `mode: archived` retains the historical exact RU/TJ voice/hash restore and fails closed if the source is missing. The 2026-10-31 archives from run 41183287146 had seven-day retention and are no longer available; never regenerate or substitute audio just to pass that historical check. Both modes are separate from the production pipeline.
