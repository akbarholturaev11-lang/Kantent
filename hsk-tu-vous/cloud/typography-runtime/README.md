# Cloud typography candidate (review-only)

This independent source draft uses actual canonical React/Remotion `Headline`, `Caption` and `HanziStage`, not a parallel layout implementation. Earlier synthetic HTML investigation is draft #140. **Default production profile is unchanged.** No audio, motion, cue frames, montage, approval, or publication changes.

## Explicit candidate

- `cloud-ofl-review-v1` is allowed only on live-event motion version 3. Missing profile retains original font stacks. Unknown profile, non-live motion and reusable production draft reject. No production CLI flag or new publishing authority. The lower-level shared renderer option is for **isolated review output only**.
- Use a fresh unpredictable 128-bit attempt ID (`crypto.randomBytes(16).toString("hex")`) below canonical absolute `<project>/review/.cloud-typography-v1/<id>/`, with `workDir` exactly `work` and each output exactly `artifacts/<platform>.mp4`. The caller does **not** create those directories. Validate all paths and options before any write, reject prior attempts, links, traversal, aliases, extra platform keys and normal package paths; atomically claim mode0700, recheck real directory identities, use `wx` for props/concat, Remotion `--overwrite=false`, FFmpeg `-n`, and exclusive copy. No candidate recursive directory cleanup or arbitrary render option overrides. This guard assumes trusted same-UID worker execution; it is not a sandbox for arbitrary same-process code.
- The candidate attempt keeps private work files for diagnostics (existing `review` is gitignored). Persist only owner-approved private evidence, then retire the exact attempt in isolated compute, after verifying its realpath, ownership and recorded ID; never delete an ancestor, a normal review/package or R2 source. Set a short 24h review/cleanup target and bounded attempts in the future durable runner; no accumulating recurring private copies, no Mac disk pressure. No cleanup of preexisting files is performed here. Legacy renderer paths and cleanup are unchanged.
- Bundled local font faces are loaded before capture via Remotion delay-render. Missing/error face, missing named family, or failed measured layout cancels the candidate rather than silently falling back. Plan text triggers matching unicode-range subsets. FontFaceSet readiness is not proof of every glyph's actual font selection; verify any previously untested script/symbol via browser CDP and independent QA.
- Only standalone em/en dash measurably orphaned onto a new line triggers pairing and bounded size adjustment. Preserve separate token frame and highlight, reserve 4CSS px for subpixel rounding, never shrink more than 10%. Overflow, unresolved orphan or excessive reduction requires editorial review. No extra fullwidth punctuation reserve; existing Hanzi size, weight and punctuation cell allocation remain.
- Font scope is the live-event tree, not non-live/legacy CTA. Audio and CTA sequencing are untouched.

## Licensed, exact dependencies

| Package | Version | License SHA-256 |
|---|---|---|
| `@fontsource-variable/inter` | 6.0.1 | `5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57` |
| `@fontsource-variable/noto-sans-sc` | 6.0.0 | `1c05c68c34f9708415aada51f17e1b0092d2cea709bf4a94cd38114f9e73d7d9` |

Both OFL-1.1; [Inter](https://fontsource.org/fonts/inter), [Noto Sans SC](https://fontsource.org/fonts/noto-sans-sc). Exact npm URLs and SHA-512 integrity in canonical lock. Keep license notices when distributing; no proprietary macOS font transferred. Lock SHA-256 `11e252f21b2fe8d377e148dd1c77dcb8bf0f9dd3960eeae131df19c1a6ceb838`. Remotion4.0.529, Chrome Headless Shell149.0.7790.0, Node24.24.0 for this test; use established Node22.24.0 runner for actual parity.

## Isolated local reproduction

From `hsk-tu-vous`, with exact lock and preinstalled verified browser:

```sh
npm ci --ignore-scripts --no-audit --no-fund --legacy-peer-deps
node --test scripts/cloud-typography.test.mjs scripts/cloud-typography-workspace.test.mjs
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/eslint src/live-event/CloudTypographyGate.tsx src/live-event/LiveEventTrack.tsx src/live-event/theme.tsx src/EpisodeComposition.tsx
HSK_REMOTION_BROWSER_EXECUTABLE=/verified/chrome-headless-shell \
 KANTENT_TYPOGRAPHY_PREVIEW_DIR=/isolated/synthetic-out \
 node scripts/cloud-typography-browser-test.mjs
node scripts/cloud-typography-compare.mjs cloud/typography-runtime/synthetic-acceptance-linux.json /isolated/synthetic-out/metrics.json
```

For a different platform/architecture, use the same Chrome release and independently verified official binary SHA through `KANTENT_TYPOGRAPHY_BROWSER_SHA256` (Linux x64 pinned in test). The test stages only the approved public brand mark, not the media tree. It renders synthetic frame30 with actual production components, repeats candidate, renders legacy profile, and simulates unavailable font face to exercise actual cancelRender. This hosted sandbox disallows interface enumeration; isolated test used loopback-only Remotion CJS port discovery adaptation (bind 127.0.0.1), not a production package/source edit. Normal runner does not need it.

## Actual synthetic acceptance (no claim of approved video equivalence)

- Measured canonical 1080x1920 preview: headline 78px default → 76.27px candidate (−2.22%); dash y325 same as preceding word, end x897.875<safe right900. Default dash on next line. Hanzi172.444px/700, Pinyin55.1822px/600, caption44px/650 unchanged. No unnecessary punctuation shrink.
- Candidate twice byte-identical PNG SHA `d1152a03be9d5f53454de1c9e87359eeb0c66e382f2ddcb751e073bb22045ded`. Default OFF versus separately restored exact pre-change `LiveEventTrack` and theme from main `1cd60f3f61ae092804ea3baa713678d020ae20bb` is byte-identical PNG SHA `aa651d6b45a8ca398e0bce197d9d820c857dc485cb859b3a326e7210586e3e81`. Images not committed.
- Original typography unit tests5/5; additional candidate workspace security tests7/7, legacy platform/Expert renderer tests14/14. TypeScript and touched-source lint pass. Browser repeat and missing-font negative pass. Existing targeted 23 tests passed; two suites require omitted authored-track/SFX paths in sparse checkout; not all-repo CI claim.
- Actual metrics/evidence preserved next to this document. Comparator tolerance ≤1.5 CSS px per glyph/line rect, font size ≤0.5px; same source fixture/lock/font license hashes, browser release, stacks/weights required. Linux self comparison delta0 passed; intentionally mutated 3px failed. No second OS acceptance yet.

## Remaining original private reference quality gate

1. Work only in durable isolated Linux runner with exact source and private approved R2 pack; persist input checkpoints first, no public CI/private asset exposure, no full retransfer until runner stable.
2. Use lower-level shared renderer in the **fresh canonical review attempt** above, explicit profile, no reusable draft, exact existing narration/cue/episode and continuous AAC with original body+CTA. No TTS, no publish, no approved overwrite. Baseline original dirty-tree caveat remains.
3. Compare all 878 frames, resolution/CFR/PTS, full SSIM/PSNR, audio durations/peaks/LUFS/correlation/CTA seam; visually inspect worst338 and 410 plus CTA. On real caption and phrase spans capture `CSS.getPlatformFontsForNode`, glyph fallback, actual safe line bounds and Chinese/Pinyin alignment. Second runner same candidate acceptance ≤1.5px rect tolerance. Not proven by this synthetic test.
4. Persist private validation metadata and separately named candidate evidence; obtain independent QA and owner brand decision before enabling cloud candidate. Existing production stays unchanged. This draft is HOLD for actual original-media parity and production adoption.
