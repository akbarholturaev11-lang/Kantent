# Daily Feedback and Monday experiment review — 2026-11-30 (Asia/Shanghai)

## OBSERVATION

Run recovered from the earlier connector call-limit interruption. All four credential groups and seven configured video accounts verified; Telegram and images excluded. Initial main f3730b513174a5917aa3805c9d4e0d6b959ca4ea. All 31 scheduled receipts checked by exact Zernio ID: six 28 November series-part publications verified and 25 remain scheduled. All 73 ledger rows validated with current reconcileProviderReadbacks, validatePublicationMapping and applyPublicationMappings. Updated six existing rows, then independently resolved the Facebook native identity from authenticated account posts and exact per-post analytics permalink; no approval, source/video hash or assignment changed. 48 published, 25 scheduled, no missing native ID among published rows. Commits a71d1655 and 44585353. No new publication mappings or social writes.

Rolling 30-day collection (2026-10-31 to 2026-11-30; provider date filter plus actual publishedAt). RU Instagram 13 videos, RU YouTube 11 videos, 28 per-post readings on remaining five accounts (52 video readings). Two RU IG image rows excluded. 39 validated and re-read lifetime observations, 36 exact approved content mappings, three unmapped. 13 skipped (two prior/stale RU readings, six unchanged, five Facebook URL-identity guard skips). Facebook exact analytics returned reel permalinks while existing receipt stores watch URLs, so older five readings are reported live but not saved. No per-post refresh time asserted where only platform dashboard dataAsOf is returned. Dashboard cap 25; initial 50 request returned HTTP 400, recovered at 25. Dashboard-only external posts without exact source/native confirmation were not written or counted as trials. Provider metric timestamps for RU are actual lastUpdated; other accounts use actual collection time and separately scoped dashboard watermark, not per-post update.

New files, all independently read back and exact current validateDataset executed:
- [Instagram RU](../observations/instagram-2026-11-30-ru.json) — 11
- [YouTube RU](../observations/youtube-2026-11-30-ru.json) — 11
- [TikTok](../observations/tiktok-2026-11-30.json) — 10
- [Instagram TG](../observations/instagram-2026-11-30-tg.json) — 5
- [YouTube TG](../observations/youtube-2026-11-30-tg.json) — 1
- [Facebook](../observations/facebook-2026-11-30.json) — 1

All metrics below are lifetime, unequal ages, not fixed 24h/7d. Latest 27 November lesson and 28 November series-part 1:
| Account | Lesson views | Lesson comments | Part 1 views | Post follows (part 1) |
| --- | ---: | ---: | ---: | ---: |
| IG RU | 321 | 1 | 270 | unknown |
| YT RU | 176 | 0 | 9 | 0 |
| TikTok RU | 277 | 0 | 246 | unknown |
| IG TG | 174 | 1 | 219 | unknown |
| YT TG | 20 | 0 | 0 | unknown |
| TikTok TG | not published in ledger | unknown | not published in ledger | unknown |
| Facebook TG | 42 | 0 | 53 | unknown |

Other actual lesson readings: RU TikTok Nov 25 B 372 views and 11 comments (29.57 comments per 1000 views, proxy only); RU IG same episode 806 and 1 comment; RU IG Nov 23 A 478/1, RU YT 475/0, RU TikTok 252/0; TG YT 0 and Facebook 107/0. Advertisement goal is reach, not actual recall: Nov 26 RU IG 643 reach (792 views), RU TikTok 526 reach (533 views); Nov 24 RU IG 605 reach (734 views), RU TikTok 308 reach (310 views). RU YouTube ad reach unavailable; views 97 and 147 respectively. No sourced installs, DMs, link requests, actual recall, or post-attributed profile visits. No unsupported retention or follows inferred.

## HYPOTHESIS / EXPERIMENT — active threshold Discovery

Current hook-lab pilot active from Nov 30, 3000 views, minimum age 72h, maximum initial attempts two distinct episodes. Exact current evaluateDiscovery and serialReadbacks executed against all 39 newly saved observations, current full ledger and destination registry. No prospectively registered family published yet; the first real-life-conflict lesson (buyao-chili-kitchen-20261130) has seven scheduled destinations, not seven published attempts. Hence no active retry, retire or replicate decision; legacy arms visible only as historical diagnostics and not actionable. Unmapped hit Instagram RU native 18130113115886931, 3442 lifetime views (published Nov 11), no verified lesson receipt, excluded from trials. Historical archive contains unmapped IG native 18112275989167272 peak 24297 lifetime views, October publication outside current rolling horizon; no 50k or 100k reading found in 49 files. Do not retrofit family IDs.

Exact current serialReadbacks shows six part-1-only groups for class-tickets-night-show-20261128. No matched 72–96h lifetime or exact 7d pair yet, continuation and first-part follows rate for the engine null. RU YouTube explicitly reports zero follows at 9 lifetime views; not a mature serial verdict. No post-attributed profile visits or real opening/ending retention. Do not apply 3000 lesson threshold to serial. Next Sunday needs comparable pairs before claiming narrative-family evidence.

## Monday historical experiment review

Read all 43 prior observation files (392 historical observations) plus six current files (39); every recorded window is lifetime. Zero provider-certified exact 24h/7d. Stopped lesson-opening-v1: five assigned episodes, 17 published receipts (A14/B3), six language/platform cohorts; exact 7d eligible A0/B0 in every cohort. Actual current experimentResults executed for the archived near-week evidence: RU IG Nov 18 A 529 views at 191.1h, zero comments, 15.75% average watch ratio, 22.68 saves/1000; directional only. Nov 23 post has not reached 168h at this morning's collection. No verified Nov 20 B publication. No statistically or operationally eligible winner. The engine's insufficient-evidence recommendation must not restart this stopped test. Current registry: ad-brand-demo-v1 and serial-micro-drama-v1 queued; visual-variety paused; no other active experiment. Owner decision supersedes legacy lesson arm. No promotion.

## DECISION

Continue canonical prospective family exploration. No policy/CTA/calendar/source/media changes; threshold rotation is handled by Calendar Reserve. Preserve verified historical data; missing readbacks not failures. Full npm content:feedback, content:viral-plan, content:buffer and content:variety CLI unavailable in connector-only runtime; pure exact validators, evaluateDiscovery, serialReadbacks, and historical experimentResults executed for described inputs; full planning CLI and full buffer/variety diagnostics not executed. Historical file review all 49 files, no exact window. External dashboard-only rows not fully verified; five older Facebook receipts not appended due URL identity conflict. No unverified observation writes.

CI: pre-existing main failure [46289277619](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/46289277619). Actual latest completed prior run [46333443819](https://github.com/akbarholturaev11-lang/Kantent/actions/runs/46333443819), consistency job 141568277980 fails in cta-current-registration.test.mjs:11:3: RU ye-dou-placement-20261120 "Register this CTA before voice preparation/rendering"; TG recognition-demo "resolve promo artwork/capture limitations before voice/render". Semantic-foundation passed. Same two errors on initial main, not repaired by Feedback. Observation HEAD c0a0c1c789a931ddfd1c371e63ae42c655156cf3; CI for latest and report commit must be checked separately after write. PR #57 closed unmerged; no open PR. No schedules changed.
