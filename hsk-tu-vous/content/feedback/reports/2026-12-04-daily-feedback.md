# Daily Feedback — 2026-12-04 (Asia/Shanghai)

## OBSERVATION

Started at current main 978a21d21b15198cd9cc940309b6d5754a04e933. All five connector groups and seven authorized video accounts verified; Telegram and Threads excluded. Current TG Instagram username is hskai.tj (same verified account ID; historical receipt username hskai.apptj retained). PR #57 closed; only open PR #82 is not feedback. No schedule changes.

Ledger: 73 records, 62 published, 11 scheduled, zero missing native IDs in published records. Exact post readbacks for all 11 scheduled rows confirmed scheduled. Nine responses included exact target account ID and were run through the current reconcileProviderReadbacks pure declaration: 9 unchanged, 0 changed. The two RU posts_get text responses omit target account ID; no-op, no write, not claimed as fully account-verified readbacks. All 73 records passed current validatePublicationMapping and applyPublicationMappings executed against the new observations. No ledger change.

Rolling published-date cohort Nov 4–Dec 4 inclusive: RU Instagram 18 provider rows (15 non-story videos, 2 images and 1 story excluded), RU YouTube 14 videos, and 38 exact tracked post analytics reads for the other five accounts. All 62 tracked published receipts read; 5 additional RU videos unlinked. 67 unique video readings. No persistent per-post read error. Non-RU native history not fully enumerated outside tracked posts; dashboard-only records do not establish media identity. Facebook native list verified exact IDs and provider permalinks; receipt URLs untouched. Telegram/photos excluded; unverified content type and creative fields remain null. Dashboard endpoint with explicit profile IDs returned [404] Profile not found or access denied after retry (IG/YT 6ae084d010186a7fc99c4116; RU TikTok 6ae162d3498e2f18fe6253fc; TG TikTok/Facebook 6ae16039f7b0c10fffd6c868); recovered all five through profile_id=all in account-matched connector groups. Dashboard dataAsOf is platform-scoped only; actual per-post metric update timestamp remains null where unavailable.

49 new lifetime observations validated by exact current-main validateDataset and re-read after write (45 exact approved ledger matches, 4 unmapped); 18 not saved after recent snapshot checks for unchanged/stale readings. Duplicate checks focused on Dec 1/2 or latest available relevant files, not exhaustive historical re-review. TG YouTube first mature Discovery snapshot retained separately even with unchanged reported zero views, because it is a new age milestone; its per-post refresh is unknown. No exact 24h/7d evidence. No HSK/hook/creative/storytelling attribution guessed. Source hashes and approved video identities retained for mapped rows.

Evidence (paths relative to feedback):
- [RU Instagram](../observations/instagram-2026-12-04-ru.json) — 15
- [RU YouTube](../observations/youtube-2026-12-04-ru.json) — 5
- [TG Instagram](../observations/instagram-2026-12-04-tg.json) — 7
- [TG YouTube](../observations/youtube-2026-12-04-tg.json) — 5
- [TG YouTube first mature Discovery](../observations/youtube-2026-12-04-tg-015340.json) — 1
- [RU TikTok](../observations/tiktok-2026-12-04-ru.json) — 5
- [TG TikTok](../observations/tiktok-2026-12-04-tg.json) — 3
- [TG Facebook](../observations/facebook-2026-12-04-tg.json) — 8

Latest lifetime readings (not fixed-age comparisons; Nov 30 lesson views/comments; Dec 1 ad views/reach; Nov 28 serial part 1 views/follows):
| Account | Lesson views/comments | Ad views/reach | Part 1 views/follows |
| --- | --- | --- | --- |
| RU Instagram | 397/2 | 375/255 | 313/unknown |
| RU YouTube | 305/0 | 68/unknown | 11/0 |
| RU TikTok | 372/0 | 181/91 | 288/unknown |
| TG Instagram | 516/3 | 224/130 | 272/unknown |
| TG YouTube | 0/0 | 0/unknown | 0/unknown |
| TG TikTok | 55/0 | 68/66 | no ledger record |
| TG Facebook | 181/0 | 44/37 | 53/unknown |

Comments are a proxy only; no verified acquisition, link request, DM, install or signup evidence. Ad reach is a recall proxy, not measured recall. RU TikTok Nov 25 lesson 372 views/11 comments (29.57 per 1000); no verified conversions. No comparison of different types as winners.

## HYPOTHESIS / EXPERIMENT

Current exact pure evaluateDiscovery, planDiscoveryWeek executed on all 49 new validated observations, current ledger, policy, calendar and destinations. Active family real-life-conflict (Nov 30 lesson) first mature lifetime:
| Account | Views | Age hours | Timestamp kind |
| --- | ---: | ---: | --- |
| RU Instagram | 397 | 82.03 | provider-post-update |
| RU YouTube | 305 | 82.06 | provider-post-update |
| RU TikTok | 372 | 83.14 | dashboard proxy |
| TG Instagram | 516 | 84.92 | dashboard proxy |
| TG YouTube | 0 | 83.83 | dashboard proxy |
| TG TikTok | 55 | 84.22 | dashboard proxy |
| TG Facebook | 181 | 83.91 | dashboard proxy |

Engine returns retry / retry-new-topic for both locales; 0 hits, first attempt complete per engine, 7 platform misses per engine. Dashboard-based ages are weaker evidence (per-post timestamps unknown); do not treat missing/stale data as confirmed failures. No family retired or replicated. One unmapped hit RU Instagram native 18130113115886931 3447 views, excluded from family trials. No 10k/50k/100k in new observations or inspected daily reads, not a full historical reassessment. Next weekly read-only preview: Dec 7 explore visual-contrast, Dec 9 retry real-life-conflict, Dec 11 explore quick-challenge. Calendar ends Dec 6, reserve owns future drafting.

Exact current serialReadbacks and serialPlanningBrief run on 103 validated observations (Dec 2 and current seven platform files, excluding separate extra YouTube discovery-only row). Six cohorts have only part 1 and no verified part 2; no continuation ratio. Earlier 72–96h directional readbacks: RU IG 298 views/81.70h, RU YT 11/81.69h (0 follows; 0 per 1000), RU TikTok 287/83.67h; TG IG 254/85.41h, TG YT 0/84.33h, TG FB 53/84.40h. Remaining follows unknown; no post-attributed profile visits or opening/ending retention evidence. No narrative-family winner; exact engine candidate order mystery-clue, choice-consequence, misunderstanding-reversal, mission-obstacle, social-comedy; each has zero attributable stories. The series threshold is not the lesson threshold.

## DECISION

Friday daily run only. Current experiment registry: lesson-opening-v1 stopped, ad-brand-demo-v1 and serial-micro-drama-v1 queued, visual variety vv-setting-group-v1 paused; no active historical A/B near-week capture due. No Monday review, promotion, policy, calendar, voice, publishing or production change. Full npm content:feedback, content:viral-plan, content:buffer, content:variety CLI not executable in connector-only runtime; exact inspected pure functions above executed. Source readiness not certified.

Pre-report head 0502efceebd59a38f713f1f2196efb9380a38e98. GitHub Actions readback at that head: Canonical source consistency run 47247323100 in_progress, no completed result yet; earlier observation commits 603089fe, 66be894c, 10d2a37c had successful consistency runs at inspection. Final report commit CI must be read separately, not inferred from earlier success.
