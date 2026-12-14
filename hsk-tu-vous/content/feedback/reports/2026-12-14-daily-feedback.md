# Daily feedback — 2026-12-14 (Asia/Shanghai, Monday)

## Evidence and execution
Collection: 2026-12-14T01:00Z; rolling published-date query 2026-11-14–2026-12-14. All metrics below are provider lifetime counts at their respective latest readbacks, not comparable 24h/7d cohorts. No exact fixed-age window evidence was returned. No platform-level dataAsOf was used as a post sync timestamp.

- Started at main 8d223685d53e9cb26daf2b03e2322d62e1591cbb. Canonical playbook, registry, calendar, scripts and current engine sources inspected.
- Ledger: all 33 eligible receipts read individually; 11 new published updates (8 native IDs, 3 FB native IDs remain null), 8 scheduled no-op, 9 existing published native gaps kept, 2 publishing/connection blockers, 2 historical scheduled FB failures. All 145 records validated with exact current-main reconcileProviderReadbacks, validatePublicationMapping and applyPublicationMappings. No hashes, approval or assignment changed. Commit 74b105ca73e0e9f7d6a6fc418ef31e4c03210f58, exact readback verified. FB RU/TJ watch/reel permalink mismatch not used to derive native IDs.
- RU analytics: 51 rows over two pages, 5 non-video excluded, 13 stale/duplicate skipped, 33 new validated (25 exact content matches, 8 unattributed, zero invalid after account identity recovery). Exact validateDataset/validateObservation/validateContentIdentity declarations and dependencies executed in JS against canonical config. Immutable archive ../observations/ru-video-2026-12-14.json, commit f41a39bc38c89533a4d7ff71dbe1d5404d9f9ff1, exact readback verified.
- Seven credential groups and all 13 video-account scopes checked. Other groups: dashboards and 12 priority exact per-post analytics reads; these reads lack exact per-post metric update timestamps, so no additional raw observations written. Full non-RU/per-group rolling pagination not completed. UZ IG only static Google Play photo in dashboard (excluded); UZ TT dashboard empty. Unknown is not zero.

## First three formats: script audit

| Date / content | RU IG views / reach | RU IG avg watch / duration / skip | RU YT views | RU TT views |
|---|---:|---|---:|---:|
| Dec 9 lesson: 什么 vs 怎么 (taxi) | 1551 / 1273 | 9.459s / 29s / 60.3% | 1256 | 507 |
| Dec 11 lesson: 想 vs 要 (cafe) | 337 / 220 | 5.984s / 29s / 74.1% | 1136 | 473 |
| Dec 10 ad: dictionary menu | 311 / 218 | 5.533s / 29s / 72.8% | 1036 | unknown |

RU IG lesson comments/1000 views: Dec 9 9.03, Dec 11 17.80; RU YT 3.18, 3.52; RU TT 0, 8.46 respectively. TJ Dec 11 lesson: IG 353 views/12 comments (34.0 per 1000), TT 167 views/0 comments, YT 4 views (provider counts differ in freshness). Comments are only acquisition proxies, not installs or subscriptions. Advertisement reach is primary; recall unmeasured. Ad RU IG average watch ratio 19.1%. No matched causal comparison.

Dec 7 RU TikTok topic 谢谢→不客气 / 对不起→没关系: 10,611 lifetime views, 9,613 reach, 1,683 likes, 19 comments, 708 saves, 120 shares. Native 7716621466917178644, Zernio post 6b16f2551d1e616f1e1df353; external analytics ID 6b16f48d9c9717d3d99af70d. Exact account/permalink independently checked. https://www.tiktok.com/@hskai.app/video/7716621466917178644 . Topic known from post content, approved exact lesson receipt unavailable; do not retroactively assign discovery ID or count this as verified hit. No verified 50k/100k result in inspected evidence. Expert separate: TT 3943 views on handwriting topic (native 7717242911284383015); prior Dec 13 report records 26k IG views; current IG access needs reconnect. Not lesson threshold evidence.

Script findings, hypotheses only:
1. Lesson: Dec 11 spoken opening describes a difference but asks no actual challenge; six-second hook delays the usable distinction. At average 5.98s many viewers may not receive the answer. Dec 9 likewise uses problem exposition before payoff. Test a real choice and correct answer/visual evidence within 2–3s, then one useful contextual example; test 15–22s length, not a permanent rule. Avoid repeated explanatory scenes and misleading grammar absolutes.
2. Advertisement: Dec 10 begins with a hypothetical menu situation before demonstration. Test real UI/problem/result in first 1–2s; one function and concrete benefit rather than generic exposition. No invented UI or claims.
3. Series: Dec 12/13 train story part 2 begins dependent on previous exposition. Test independently understandable first frame, immediate consequence, useful language answer, then earned open loop. RU YT part1 1080 vs part2 4, TJ IG 232 vs 142, RU TT 142 vs 62; unequal ages, not matched continuation, not returning viewers. Native follows and boundary retention unavailable. No lesson threshold applied.
4. Dec 14 draft has more direct correction but still repeated three-scene explanatory scaffold; not published performance evidence. Calendar Reserve can test these hypotheses under existing rules; no calendar, scripts, creative registry, policy or schedule modified. No permanent promotion authorized.

## Discovery / serial / Monday A/B
Exact evaluateDiscovery, serialReadbacks, analyzeObservations executed against 69 validated observations from Dec 13–14 archives (42 post/windows; subset, not entire history). RU quick-challenge await-data; real-life-conflict await-existing-attempt (Nov30 IG509/YT307; Dec9 IG1549 at 81.75h, later1551; YT1251 at81.86h, later1256; others pending). Visual-contrast retry-new-topic (YT latest1711; Dec13 report earlier 1679 at75.48h, subset first1710 at125.04h; no other verified platform outcomes). TJ quick-challenge / real-life-conflict await-data. No verified two-episode hits or complete two-miss retirements. Unknown/stale not failures. Separate unmapped TikTok 10k above. 21 serial groups, zero eligible matched pairs or known post follows in this subset. Historical Monday A/B: no exact eligible 7d cohorts, insufficient evidence, no winner; full historical corpus and other active-experiment review incomplete. No cumulative substitution. Local authenticated checkout unavailable: content:feedback/content:viral-plan CLI not run (exact core declarations used instead); content:buffer and content:variety not executed.

## Comments (read-only, Social Inbox cutover)
41 unique posts with comments read in 11 accessible scopes, 2 truncated RU TT reply threads expanded (7 and 9 replies); reported pages exhausted. Counts below are top-level comments / owner comments / with owner reply / without owner reply, not proof of DM delivery.

| Account | Posts | Top | Owner | Replied | No owner reply |
|---|---:|---:|---:|---:|---:|
| RU YT | 6 | 13 | 0 | 12 | 1 |
| TJ YT | 3 | 7 | 0 | 5 | 2 |
| RU TT | 8 | 14 | 1 | 12 | 1 |
| TJ TT | 3 | 3 | 0 | 3 | 0 |
| Expert TT | 2 | 6 | 0 | 5 | 1 |
| RU FB | 2 | 5 | 0 | 0 | 5 |
| TJ FB | 3 | 6 | 4 | 0 | 2 |
| UZ IG | 1 | 2 | 0 | 2 | 0 |
| TJ IG | 13 | 31 | 2 | 23 | 6 |
| RU Threads / UZ TT | 0 | 0 | 0 | 0 | 0 |
| Total | 41 | 87 | 7 | 62 | 18 |

18 without owner public reply includes greetings, emoji and non-questions. At least 8 actionable top-level questions/HSK requests plus 2 follow-ups: RU YT offline and Japanese follow-up, RU TT free follow-up, RU FB Pro vs free and two HSK requests, TJ FB iPhone installation/price, TJ IG beginner/free and two HSK requests. Expert disagreement on handwriting is editorial feedback; RU TT correction 不用谢 also valid was clarified by owner. No critical abuse identified in inspected scope. Support Worker is sole automated sender; zero replies, DMs, reactions or moderation changes performed by this run.

## Blockers / CI
- RU IG @hskai.app and Expert IG @kh.akbarjonn need reconnection; zero accounts queried for comments, not zero comments. Publishing affected RU serial part2 6b1701fe47b2b97fb50c59f3 and Expert active-vocabulary 6b18aaf3aa5550ce087feb18.
- Dec10 RU FB 6b183539d4659b6ed534affc inaccessible page/reconnect all pages; TJ FB 6b1a1d0ab5548ad09eea25cf password changed/reconnect. No rescheduling or status downgrade.
- Initial main CI: MotionKit isolated demo, canonical source consistency and SoundKit P2 success (49129998613,49129998546,49129998577). Final main SHA/Actions checked after this report write and reported in conversation; not asserted ahead of write.

Хулоса: биринчи уч форматда сценарийнинг биринчи 2–3 сониясида фойдани кўрсатиш, такрорий тушунтиришни қисқартириш ва ҳар бир қисмни мустақил қизиқарли қилиш гипотезаларини синаш керак. 3000 кўриш мезони сақланади; ҳозирча автоматик ғолиб ёки форматни бекор қилиш учун етарли далил йўқ. Жадвал ўзгармаган.
