# Daily content feedback — 2026-12-07 (Asia/Shanghai)

Execution status: partial coverage, verified writes completed. Input main: 2abe9fed26f7405a6839a027046a6e5d7528ac3f. Pre-report main: 06789fb3448336090cfa4374900bb7dc6721b289.

## Collection and reconciliation
- Seven credential/account listing calls; 11 distinct accounts. Seven video destinations with tracked receipts. RU Facebook has image-only evidence; expert IG/TikTok have no eligible current video evidence; Telegram excluded. RU Threads account 6b0e4c4607c1f06a91c319ed: accounts_get_account_posts failed twice with 401 TOKEN_EXPIRED, provider: "Threads needs you to log in at threads.com and complete its check, then reconnect the account."
- Rolling publication date filter 2026-11-08 through 2026-12-07. All 73 approved ledger rows have live analytics readings (26 matched RU IG/YT list results and 47 exact per-post analytics calls across the other accounts). RU IG/YT additional six unmapped video readings; two photos excluded. Other-account unmapped dashboard-only rows not exhaustively verified; native-list pagination incomplete. Dashboard recentPosts cap initially returned 400 at 50; recovered at 25. A local JS batching call limit was recovered for tracked analytics by splitting reads.
- Seven scheduled records checked and confirmed published with exact account/platform/Zernio/native identity. All 73 records validated; seven changed, zero reconciliation errors; 66 already complete. All approved source/media/creative fields preserved. Reconciliation commit 2ccc2b06639f939fe97c8995e66cc8fcec58bdf0; CI run 47733300269 success. No new publication mapping.
- 35 validated lifetime observations in 15 new immutable files: 32 receipt-matched, three unmapped. No exact 24h/7d window certified. Of 79 distinct tracked plus RU unmapped live readings, 44 not written (41 tracked, three RU unmapped): unchanged/stale or not fully compared for deduplication; exact breakdown not established. No claim of exhaustive external-post coverage. RU post metric timestamps retained; other platform dashboard watermarks explicitly not per-post timestamps. Unknown unsupported metrics and unverified creative/hook/HSK/storytelling left null. All files reread byte-for-byte.

- [observations/facebook-2026-12-07-tg-021301.json](../observations/facebook-2026-12-07-tg-021301.json)
- [observations/facebook-2026-12-07-tg.json](../observations/facebook-2026-12-07-tg.json)
- [observations/instagram-2026-12-07-ru-021113.json](../observations/instagram-2026-12-07-ru-021113.json)
- [observations/instagram-2026-12-07-ru-021353.json](../observations/instagram-2026-12-07-ru-021353.json)
- [observations/instagram-2026-12-07-ru.json](../observations/instagram-2026-12-07-ru.json)
- [observations/instagram-2026-12-07-tg-021113.json](../observations/instagram-2026-12-07-tg-021113.json)
- [observations/instagram-2026-12-07-tg-021850.json](../observations/instagram-2026-12-07-tg-021850.json)
- [observations/instagram-2026-12-07-tg.json](../observations/instagram-2026-12-07-tg.json)
- [observations/tiktok-2026-12-07-ru-021850.json](../observations/tiktok-2026-12-07-ru-021850.json)
- [observations/tiktok-2026-12-07-ru.json](../observations/tiktok-2026-12-07-ru.json)
- [observations/tiktok-2026-12-07-tg-021301.json](../observations/tiktok-2026-12-07-tg-021301.json)
- [observations/tiktok-2026-12-07-tg.json](../observations/tiktok-2026-12-07-tg.json)
- [observations/youtube-2026-12-07-ru-021439.json](../observations/youtube-2026-12-07-ru-021439.json)
- [observations/youtube-2026-12-07-ru.json](../observations/youtube-2026-12-07-ru.json)
- [observations/youtube-2026-12-07-tg.json](../observations/youtube-2026-12-07-tg.json)

## Latest selected live lifetime results
These are different content ages, not controlled comparisons. Views/comments for Nov 30 lesson; views/reach for Dec 1 advertisement; views for Dec 5 and Dec 6 series.

| Account | Lesson views/comments | Ad views/reach | Part 1 | Part 2 |
|---|---:|---:|---:|---:|
| IG RU | 443/3 | 413/291 | no approved receipt | 194 |
| YT RU | 304/0 | 68/unknown | no approved receipt | 1 |
| TikTok RU | 373/0 | 181/181 | no approved receipt | 103 |
| IG TJ | 557/4 | 259/150 | 188 | 131 |
| YT TJ | 0/0 | 0/unknown | 0 | 0 |
| TikTok TJ | 55/0 | 69/68 | 96 | 154 |
| FB TJ | 181/0 | 44/37 | 139 | 131 |

Lesson IG RU comments/1000 views 6.77; IG TJ 7.18. This is a proxy, not verified acquisition. RU IG ad mean watch ratio 5380 ms / 31 s = 17.35%; reach is not measured brand recall. No sourced conversions, link requests, clicks, DMs or signups. Series first-part post follows unknown for the new series; RU YT second-part follows 0; others unknown. No measured post-attributed profile visits or opening/ending retention.

## Viral Discovery
Exact current evaluateDiscovery executed using 71 validated selected historical/fresh observations. Active prospective family real-life-conflict, one attempt. First mature cumulative views / age hours / peak views:
- RU IG 397/82.03/443; YT 305/82.06/305; TikTok 372/83.14/373; newly expected FB/Threads pending; RU attempt incomplete.
- TJ IG 516/84.92/557; YT 0/83.83/0; TikTok 55/84.22/55; FB 181/83.91/181. Non-RU connector update timestamps unavailable; dashboard age proxy not certified post refresh.
- Canonical evaluator state retry/retry-new-topic for RU and TJ. No retire or replicate decision, no verified assigned 3k hit. Missing Dec 2/4 receipts are not failures. Unmapped RU IG video 3453 live views, excluded from family attribution. No 10k/50k/100k hits in checked rolling sample; old October unmapped 24297 outside current window. Do not interpret thresholds as acquisition or apply to series.
- Full local content:viral-plan CLI and planDiscoveryWeek output not executed; no new rotation assignments claimed. No calendar writes.

## Serial and Monday review
Exact serialReadbacks executed on 62 selected observations, 13 groups. New metro-bag-mystery mystery-clue: four TJ pairs have both receipts but no matching exact 7d or 72–96h lifetime pair yet; RU three second-part-only receipt groups. Continuation ratio null. Older Nov 28 part 1 near-window reads: RU IG 298/81.70h, YT 11/81.69h (0 follows), TikTok 287/83.67h; TJ IG 254/85.41h, YT 0/84.33h, FB 53/84.40h. No comparable second-part pair, no narrative winner.
- Monday incremental archive review: all 45 December observation files present before final two additions (210 rows), all lifetime; final two additions (3 rows) also lifetime. Prior Nov 30 report records 49 November files and zero exact-window eligible historical A/B receipts. November bytes not reread in full today. Registry: lesson-opening-v1 stopped; ad-brand-demo-v1 and serial-micro-drama-v1 queued, not active. No forced winner/promotion. No full experiment aggregation or visual-variety CLI output.
- Local repository CLI content:feedback, content:viral-plan, content:buffer, content:variety -- --results unavailable in connector-only execution; canonical pure validators, reconcileProviderReadbacks, evaluateDiscovery and serialReadbacks executed instead. No certified exact 24h/7d data or eligible fixed-window A/B comparison identified. Near-week capture not exhaustively checked across all historical experiments.
- Calendar ends Dec 6 at inspected main; missing Dec 2/4 receipts and source coverage should be addressed by authorized Calendar Reserve, not this feedback run. No calendar, policies, scripts, production, publishing, DM, reschedule, or task/schedule changes.

## CI
At pre-report read, 14 new commits' Canonical source consistency checks completed successfully; two newest observation commits pending (47734790564, 47734800145). No failed job observed. Report commit CI checked separately in execution response; do not infer success from a pending status.
