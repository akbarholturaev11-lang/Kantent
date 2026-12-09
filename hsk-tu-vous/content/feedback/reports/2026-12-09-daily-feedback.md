# Daily content feedback — 2026-12-09 (Asia/Shanghai)

Verified partial recovery. Initial main 19da1d78ba783e78542fbe82a8bcf93f208dc582; pre-report main b39689aab5d658fe1e549abebf7e8c3667ea0c7a.

## Ledger and collection
Seven credential-group lists succeeded; 10 connected authorized video accounts, Threads disconnected, Telegram excluded. All 124 ledger mappings passed exact current validatePublicationMapping and applyPublicationMappings. 80 published, 44 scheduled. All 44 scheduled exact post GETs confirmed scheduled and matched platform/account, including alternate authenticated RU connector checks for three RU receipts. Exact reconcileProviderReadbacks returned 44 unchanged, zero changes/errors; no ledger write. Two RU aggregate analytics reads (19 IG videos plus two excluded non-video posts, 17 YT videos), all 50 other approved post analytics calls returned synced. An additional exact TikTok post analytics call confirmed an unmapped hit. Other-account native external coverage is not exhaustive. Expert IG latest native video was Aug 15, Expert TikTok native list empty; no rolling-window video evidence. Threads account 6b0e4c4607c1f06a91c319ed: accounts_get_account_posts twice returned 401 TOKEN_EXPIRED, "Threads needs you to log in at threads.com and complete its check, then reconnect the account." Dashboard had no records/watermark; this is unknown rather than measured zero.

## Immutable observations
Exact current-main validateDataset and applyPublicationMappings executed on each proposed dataset. Saved 30 validated rows, read back byte-for-byte:
- [Instagram RU, 17](../observations/instagram-2026-12-09-ru.json) commit b2fc9f13e8805f1bd9baabdfe4c82dcf18416406.
- [YouTube RU, 13](../observations/youtube-2026-12-09-ru.json) commit b39689aab5d658fe1e549abebf7e8c3667ea0c7a.
Six RU readings skipped because an identical post/update timestamp already existed in the prior day's file. 50 other approved and one extra unmapped reading not saved: full per-post provenance/duplicate validation and immutable write stage not completed. No exact fixed windows; no invented timestamps, acquisition, or attribution. Instagram raw write used a conservative strict URL equality criterion; receipts without exact URL equality remain null in its raw attribution. No historical observations overwritten.

## Live lifetime views for posts published in Nov 9–Dec 9 rolling interval
Different ages; these are not type comparisons or exact 7-day figures. RU IG row is conservative exact-ledger URL subset; YouTube RU additionally accepts an absent ledger URL with exact approved Zernio/native/account match. Other rows are exact Zernio receipt analytics by account-scoped connection; TikTok and Facebook receipt URL variants need independent native provenance confirmation before observation writes.

| Account | Lesson | Advertisement | Serial |
|---|---:|---:|---:|
| IG RU | 5015 | 2024 | 596 |
| YT RU | 2961 | 531 | 17 |
| TikTok RU | 4026 | 1028 | 431 |
| IG TJ | 2270 | 489 | 646 |
| YT TJ | 115 | 0 | 0 |
| TikTok TJ | 232 | 69 | 363 |
| FB TJ | 576 | 44 | 326 |
| FB RU | no receipt | 217 | no receipt |

Additional unattributed RU IG readings 5171 views across six posts in conservative raw join, YT 703 across two. RU TikTok high hit: Zernio 6b16f2551d1e616f1e1df353, native 7716621466917178644, exact account 6ae16327a2845fbdb07e5ccb, [video](https://www.tiktok.com/@hskai.app/video/7716621466917178644), published 2026-12-07T17:52:35.700Z, 5955 views/866 likes/9 comments/64 shares/348 saves, synced, platform dashboard watermark 2026-12-08T21:33:14.051Z only. No matching approved ledger entry, so episode/family unknown; also younger than 72h. IG RU native 18130113115886931, 3453 views, no verified lesson mapping. No 10k/50k/100k post hits in checked sample. No verified DMs, clicks, signups, or acquisition. Nov 30 lesson IG TJ 566 views/4 comments = 7.07 per 1000 proxy. Dec 8 ad FB RU 217 views, reach 206; brand recall not measured.

## Discovery and serials
Exact current evaluateDiscovery and serialReadbacks executed on 54 validated selected archive/fresh observations (not exhaustive archive). RU real-life-conflict retry-new-topic: IG first 397 at 82.03h, peak 470 at 190.53h; YT first 305 at 82.06h in selected set. TJ real-life-conflict retry-new-topic; selected IG archive reading 559 at 179.34h (dashboard proxy; earlier archive not fully included). Visual-contrast RU await-data/pending; no confirmed assigned family 3k hit and no retire. 14 serial groups, no comparable exact 7d or 72–96h lifetime pair in selected set, no first-part follows/1000 result. Live TJ Dec 5/6 pairs IG 203/157, YT 0/0, TikTok 96/267, FB 139/134; different ages, not returning viewers. No post-attributed profile visits or ending/opening retention confirmed. No Monday historical A/B review (Wednesday). Local repository CLI content:feedback, content:viral-plan, content:buffer, content:variety -- --results not executed in connector-only environment; exact pure engines ran on selected subset, full rotation/archive not executed. No production, publication, policy, calendar or schedule changes.

## CI
Initial canonical source consistency run 48200616103 succeeded. Instagram observation run 48203009934 succeeded; YouTube observation run 48203080142 in progress at last pre-report read. Final report commit CI must be checked separately.
