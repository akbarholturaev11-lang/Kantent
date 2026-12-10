# Daily content feedback — 2026-12-08 (Asia/Shanghai)

Partial but verified daily readback. Input main e0d5321cabf3ed16349e6cc2c8e8e00527d96ed7; pre-report main 62ee7756aa9f323596371d87dacd5bf51f2f3b25.

## Collection and ledger
Seven account-group list calls; ten connected video accounts plus disconnected Threads and excluded Telegram. RU IG/YT IDs match both credential groups. Expert Instagram latest native posts predate the rolling window; Expert TikTok native list empty. Threads account 6b0e4c4607c1f06a91c319ed: accounts_get_account_posts twice failed 401 TOKEN_EXPIRED: "Threads needs you to log in at threads.com and complete its check, then reconnect the account." RU FB post 6b16f528c8c5976daeda0641 analytics pending; no measured zeros. TJ YouTube current username hskai-tj, same verified account ID as canonical destination. No account changes.

92 approved ledger rows: 80 published, 12 scheduled. All 12 exact scheduled Zernio GET reads confirm scheduled, account and platform; all 92 mappings passed current validatePublicationMapping and applyPublicationMappings; exact reconcileProviderReadbacks returned 12 unchanged, zero changes/errors. No ledger write. 30 RU IG/YT matched video analytics plus six unmapped videos, two photos excluded. Other 50 exact Zernio post analytics calls: 49 synced, one pending. Account-native external video coverage outside RU IG/YT not exhaustive. 85 synced live readings, 79 tracked plus six unmapped; no fixed-window evidence.

27 observation rows passed exact current-main validateDataset and applyPublicationMappings and were saved and reread byte-for-byte:
- [Instagram RU, 12](../observations/instagram-2026-12-08-ru.json) — 87a7d60c02af586eaff5380411885cace0abe03b.
- [YouTube RU, 11](../observations/youtube-2026-12-08-ru.json) — f1a06f94b2af309ceb8726b4508effe93210b726.
- [Instagram TJ, 4](../observations/instagram-2026-12-08-tg.json) — 62ee7756aa9f323596371d87dacd5bf51f2f3b25.
58 synced readings not saved: unchanged or not fully deduplicated/identity-verified; no exact breakdown. One TJ Instagram new advertisement receipt lacks ledger permalink, so not saved by that strict pass. Non-RU per-post updatedAt unavailable; only platform dashboard watermark used in four TJ observations, explicitly scoped. A script's tool-call limit interrupted the initial TJ IG write; recovered with smaller batch. Remaining other-account observation validation/writes not completed. No approximate validator.

## Live lifetime views for approved receipts published Nov 9–Dec 8
Different post ages, no controlled type comparison.

| Account | Lesson views | Ad views | Serial views |
|---|---:|---:|---:|
| IG RU | 4985 | 2266 | 778 |
| YT RU | 2220 | 382 | 12 |
| TikTok RU | 4015 | 1024 | 418 |
| IG TJ | 2258 | 339 | 639 |
| YT TJ | 115 | 0 | 0 |
| TikTok TJ | 231 | 69 | 348 |
| FB TJ | 576 | 44 | 326 |
| FB RU | no receipt | pending | no receipt |

Nov 30 lesson: IG RU 454 views / 3 comments (6.61 per 1000); IG TJ 559 / 4 (7.16); YT RU 304/0, TikTok RU 373/0, YT TJ 0/0, TikTok TJ 55/0, FB TJ 181/0. Comments are a proxy, not acquisition. No sourced link requests, DMs, clicks or signups. Dec 1 ad IG RU 426 views, reach 296, 5344 ms / 31 s = 17.24% mean watch ratio; IG TJ 259/150; TikTok RU 181/181; TikTok TJ 69/68; FB TJ 44/37; YT reach unknown. Reach is not recall.

## Discovery and serials
Exact current evaluateDiscovery executed on 55 validated selected archive/fresh observations (not full archive). real-life-conflict RU: first IG 397 at 82.03h, peak 454 at 165.78h; YT first 305 at 82.06h; TikTok 372 at 83.14h (dashboard proxy), FB/Threads pending. TJ IG first 516 at 84.92h (dashboard proxy); current live 559, other historical selected coverage incomplete. Both languages engine retry/retry-new-topic. Visual-contrast RU first attempt Dec 7 YT 690 views, less than 72h, engine pending/await-data. No assigned 3k threshold hit, no retire. Unmapped IG RU native 18130113115886931 live 3453 views, not a family hit. No 10k/50k/100k hits in the checked live sample. No calendar writes or permanent promotion.

Exact serialReadbacks executed on 44 validated selected observations, 14 groups, no comparable exact 7d or matched 72–96h pair. Dec 5/6 TJ pairs live views IG 198/156, YT 0/0, TikTok 96/252, FB 139/134; unequal ages, no returning viewer claim. RU second-only series receipt groups IG 247, YT 1, TikTok 130; no same-pair first receipt. Native post follows unavailable for these first parts, profile visits and ending/opening retention unknown. No narrative winner or lesson threshold applied to serials.

Tuesday: no Monday historical A/B review. Local repository CLI content:feedback, content:viral-plan, content:buffer, content:variety -- --results not executable in this connector-only runtime; exact pure evaluateDiscovery and serialReadbacks used on selected subsets, full rotation not executed. No production, publication, calendar, policy or schedule changes.

## CI
Input main run 47903442299 failed semantic-foundation. New RU observation commits' runs 47968844789 and 47968901863 failed the same existing tests: live-event-plan.test.mjs:152:12 (string argument undefined), video-cover.test.mjs:40:10 (expected 'Учишь слова, а завтра', actual undefined). TJ IG commit run 47969248629 in progress at pre-report read. CI not claimed green. Report commit status must be checked separately.
