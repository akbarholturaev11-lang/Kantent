# Historical typography comparison archive — NOT production/main

This source-only archive is based on exact historical `7a594c92e4e16d5ad056b58297da35a607328e49` (tree `afe72dbabf8bcd519729b3a711fad798b51d95a8`). It is intentionally **not** a production merge candidate. Current-main candidate remains separate in #143; that source is 253 commits newer and has unrelated renderer changes. No private assets, audio, previews or R2 addresses are committed here. The previous approved RU reference's recorded historical tree was dirty by one CTA-cache path; exact approval/media hashes are separately preserved privately. Never reconstruct omitted content or invoke TTS.

## Scope of minimal backport

- The original dependency lock matched the current candidate's pre-change lock; only Inter6.0.1 and Noto Sans SC6.0.0 pinned OFL packages are added (both OFL-1.1, source/integrity in lock). Fonts are self-hosted; no proprietary font copied. License SHA inter5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57, noto1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9.
- Only original `EpisodeComposition`, `LiveEventTrack`, scoped font theme and shared renderer touched, plus new helpers and tests. Explicit `cloud-ofl-review-v1` live-event profile gates pinned fonts before render and fixes a measured orphan standalone dash within the existing safe width. No extra Hanzi punctuation resize, no source rewrite or frame/audio/caption/CTA timing change.
- Original `Stages.tsx` blob fc1f0937cb7f26bbf03acc9e5bd0ce6551e564cf, `Scenes.tsx` 8bd979f3f3e6e2d62d94644c18c5cb2c6451a3cd, `visual-system.json` 9e28f4c76c3ba84916e568d071926857a70cdf94 and `live-event-render.mjs` b9776bf1a5bf170d5c1085be7a0d99b36288d49f stay exact historical source. No later preview, cache or CTA-free Threads logic transplanted.

## Historical two-arm lower-level contract

Use `renderSharedPlatformVideos` on this archive only, exact existing episode/compiled cue timeline/voice, `isolatedTypographyReview:true` for **both** arms:

- OFF: omit `typographyProfile` (original font stacks).
- ON: pass `typographyProfile:"cloud-ofl-review-v1"`.

Each attempt independent fresh `<canonical absolute project>/review/.cloud-typography-v1/<crypto.randomBytes(16).toString("hex")>/work`, outputs exact sibling `artifacts/<platform>.mp4`; callers must not precreate attempt directories. Both arms use the same realpath/identity and exclusive claim guard; reject symlinks, traversal, aliases, existing paths, draft reuse, unknown/overriding arguments before destination writes. Props/concat exclusive wx, Remotion --overwrite=false, FFmpeg -n, exclusive copy. Existing callers omitting both options retain legacy behavior. Unknown/non-live typography profile fails closed. Private candidate attempts retain diagnostic work data; after acceptance persist only approved validation evidence and safely retire exact verified attempt (24h target in future durable runner, never delete approved ancestor or R2 input). Concurrent arbitrary same-UID code is not trusted; this is an internal bounded runner contract, not a sandbox.

## Synthetic validation — actual canonical source

Node24.24.0/Remotion4.0.529/Chrome Headless Shell149.0.7790.0 (Linux x64 exact binary SHA in metadata); reused prior pinned public dependency tree, no paid call. Historical old lock SHA 7410c2d541faf7f775cb7db10fae703f1525401877f8c88fb3cbac56f9ce2e68; candidate lock SHA 11e252f21b2fe8d377e148dd1c77dcb8bf0f9dd3960eeae131df19c1a6ceb838. Actual private runner should use established Node22.24.0 and verify all binaries/fonts.

- New typography5 + workspace7 + legacy platform/Expert13 = **25/25 passing**; TypeScript and touched-source lint pass.
- Actual Remotion canonical Headline/Caption/HanziStage synthetic frame30: ON renders twice byte-identical PNG SHA `d1152a03be9d5f53454de1c9e87359eeb0c66e382f2ddcb751e073bb22045ded`. OFF comparison to separately restored exact historical prepatch components **byte-identical** PNG SHA `aa651d6b45a8ca398e0bce197d9d820c857dc485cb859b3a326e7210586e3e81`, exact geometry and actual CDP fonts deep-equal. No PNG committed.
- Actual browser CDP `DOM.querySelector` + `CSS.getPlatformFontsForNode` sees Inter custom variable for Cyrillic route words, dash, Pinyin (15 glyphs), caption; Noto Sans SC custom variable for Hanzi (two route glyphs and one phrase glyph). Each tested leaf has one correct custom face and nonzero glyph count, no system fallback. Variable face metadata may report Inter-Regular/NotoSansSC-Thin; CSS weight actually 800/700/600/650. OFF uses system Noto Sans Bold and Noto Sans CJK SC Bold. Font availability negative cancels real Remotion synthetic preview.
- ON measured headline size76.27 vs OFF78; preceding word and dash y325, dash right897.875<900. Original Hanzi172.444px/700, Pinyin55.1822px/600, caption44px/650 retained. Candidate comparator checks actual CDP family/glyph count plus ≤1.5 CSS px geometry and ≤0.5px size; same Linux comparison0px, simulated fallback and 3px drift both rejected.
- Metadata only: candidate/off SHA `98eae804bdcc3c3f7ae886e77dbc603b949aad51ee7de3128ace69d394712455`; original SHA `6bc050ebdb0b6b92ca47243823bb7fb33b5e77b6ac70878ba8936ea7f3ebff6c`. No real approved reference rerender during this backport. No CI run or public artifact upload for this archive-only branch.

## Reproduce isolated source QA

Run from `hsk-tu-vous` in a disposable historical source checkout with exact lock, verified browser, no private assets needed beyond tracked public brand logo:

```sh
npm ci --ignore-scripts --no-audit --no-fund --legacy-peer-deps
node --test scripts/cloud-typography.test.mjs scripts/cloud-typography-workspace.test.mjs scripts/platform-exports.test.mjs scripts/expert-export.test.mjs
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint src/live-event/CloudTypographyGate.tsx src/live-event/LiveEventTrack.tsx src/live-event/theme.tsx src/EpisodeComposition.tsx
HSK_REMOTION_BROWSER_EXECUTABLE=/verified/chrome-headless-shell KANTENT_TYPOGRAPHY_PREVIEW_DIR=/isolated/synthetic  node scripts/cloud-typography-browser-test.mjs
node scripts/cloud-typography-compare.mjs cloud/typography-baseline-archive/synthetic-candidate-and-off-linux.json /isolated/synthetic/metrics.json
```

For original OFF test, disposable copy only: restore original tracked components `src/live-event/LiveEventTrack.tsx`, `src/live-event/theme.tsx`, `src/EpisodeComposition.tsx`, original package and lock plus renderer from exact historical commit; keep standalone synthetic fixture/test helper, existing dependency tree with the two extra unused packages, same public brand mark. Run with `KANTENT_TYPOGRAPHY_ORIGINAL_BASELINE=1`, compare against OFF `baseline.png` bytes and metrics/CDP object. Extra packages are unused in original source. Browser probe uses pinned Remotion browser-page CDP session for its own local tab; if browser session unavailable, fail test rather than pretend requested CSS equals actual font usage. Only synthetic metadata stored; no output images. Sandbox that denies interface enumeration used prior reviewed loopback-only CJS Remotion port discovery adaptation (127.0.0.1), no package or source edits to bypass network restrictions.

## Remaining private original-media quality acceptance (HOLD)

Once stable **private** runner is approved, verify stored manifest and original hashes, exact dirty-reference caveat, all tracked source/branding/SFX, same approved voice/cues. Same archive source, isolated OFF and ON two-arm render; no TTS, no publishing, no private/public cross-transfer. Check exact decoded878 frames,1080x1920/CFR30 and PTS, continuous audio/CTA join, AAC duration/LUFS/peak/waveform correlation, full SSIM/PSNR against original **and** ON vs OFF. Inspect frame338 and 410 plus CTA and actual caption/phrase `CSS.getPlatformFontsForNode` and geometry ≤1.5px between stable candidate runners; no unverified fallback. Persist private metrics, independently review actual video and obtain owner brand decision before any current-main enable. This source archive alone is not proof of original media equivalence or production readiness.
