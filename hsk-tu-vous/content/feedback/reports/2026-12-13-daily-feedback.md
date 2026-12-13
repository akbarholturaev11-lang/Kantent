# Daily content feedback — 2026-12-13 (Asia/Shanghai)

Read-only social coverage; no social sends, moderation, reactions, calendar or publishing changes. Sunday: historical A/B not due.

## Ledger
41/41 exact provider receipts read: 13 newly published, 22 future scheduled unchanged, 2 historical Facebook failures, 4 existing native gaps. Exact canonical reconcileProviderReadbacks, validatePublicationMapping and applyPublicationMappings passed 145 records. Commit bee1338f8df196928d5cc71583ec4377639b7df8 byte-for-byte verified: 121 published, 24 scheduled (including two historical failures); eight new native IDs, nine published native IDs null. Additional RU IG native ID pending because follow-up write aborted on concurrent main change. FB RU 6b183539d4659b6ed534affc inaccessible page/reconnect; FB TJ 6b1a1d0ab5548ad09eea25cf password changed/reconnect. Watch/reel identity mismatch not inferred.

## Analytics
2026-11-14 through 2026-12-13 published-date cohort, lifetime views, not incremental 30-day or fixed-age windows. 44 RU video rows plus 75 other exact tracked post reads; five static RU rows excluded. Other wrapper metrics lack precise per-post timestamps; directional only.

| Account | Lesson | Ad | Series | Expert | Unattributed |
|---|---:|---:|---:|---:|---:|
| IG RU |6370|2380|669|2321|1848|
| YT RU |3680|1350|694|2781|2740|
| TT RU |3305|1141|568|208|—|
| IG TJ |2067|526|874|—|334|
| YT TJ |114|0|140|—|—|
| TT TJ |303|562|542|—|—|
| Expert IG |—|—|—|27621|3233|
| Expert TT |—|—|—|4276|—|
| FB RU |—|—|—|—|585|
| FB TJ |—|—|—|—|829|

Zero provider-returned, dash unknown. Lesson comments per 1000 views: IG RU 7.22, YT RU 2.17, TT RU 6.96, IG TJ 8.22; not acquisition or controlled comparison. Summed per-post ad reach IG RU 1843, TT RU 1127, IG TJ 344, TT TJ 559, not unique reach or recall. Expert IG handwriting 26000 views, 19858 reach, 864 saves, 499 shares; not lesson discovery. RU TT 10141 views dashboard hit unmapped, no approved lesson receipt. Threads RU live list five videos and one carousel, dashboard cannot verify exact native mapping. UZ IG carousel only; UZ TT empty.

## Discovery / serial
Exact evaluateDiscovery, serialReadbacks and analyzeObservations JS declarations executed at source main 85c37ea8e44e12252678c3f30cc142e91e00927b on 116 validated observations from Dec 10–12 archives (subset only). RU quick-challenge await-data; real-life-conflict await-existing-attempt; visual-contrast retry-new-topic (YT 1679 at 75.48h, archived peak 1702 at 103.22h; other platforms pending). TJ quick-challenge and real-life-conflict await-data within inspected subset. IG 3454 unattributed not a hit. Serial 21 account/series rows: no comparable continuation ratio or follows/1000; no returning-viewer claim. Analyzer 41 recent post/windows; insufficient-evidence, no primary 7d cohort. Full-history and local CLI/buffer/variety not executed, no authenticated local checkout.

## Comments
60 posts read; all returned pagination exhausted. 11 successful scopes including empty lists; two Instagram scopes unavailable. Top-level comments/no owner reply are not necessarily actionable (emoji/general remarks/DMs).

| Scope | Read | Owner comment | Owner reply | No owner reply |
|---|---:|---:|---:|---:|
| YT RU |17|0|13|4|
| YT TJ |8|0|5|3|
| TT RU |17|1|13|3|
| TT TJ |3|0|3|0|
| Expert TT |6|0|2|4|
| FB RU |5|0|0|5|
| FB TJ |6|4|0|2|
| IG UZ |2|0|2|0|
| IG TJ |808|10|710|88|

RU TT two truncated reply threads separately expanded. Threads RU, UZ TT empty lists. RU IG accountsQueried=0; RU and Expert IG live reads 401 reconnect, not zero comments. Prioritize RU FB Pro/free and HSK links, TJ FB iPhone installation/TJS price, TJ IG beginner/free access and HSK links. No sends.

## Archive / CI
36 new RU observations (26 attributed, 10 unknown; eight duplicates against Dec 10–12; zero invalid) passed exact validateDataset, Three fresh-head conflicts initially prevented write; subsequent fresh-head retry succeeded in commit 2f03dc02243bf8988dc2a1b0ef1b6525f1fc46f4. Archive observations/ru-video-2026-12-13.json readback confirmed 36 rows (26 attributed). Initial main Actions 48929404882 succeeded; final main CI checked separately. No fixed 24h/7d evidence substituted. Keep schedule unchanged.
