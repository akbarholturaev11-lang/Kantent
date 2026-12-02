# Daily Feedback — 2026-12-02 (Asia/Shanghai)

## OBSERVATION

Recovered the interrupted run on current main 91c62d6cbcee114c4cdf46cb1c1660d13e0b21d8. All five connector credential groups and seven authorized video destinations verified; Telegram excluded as non-video, Threads excluded because no configured video destination/evidence. PR #57 closed; no open PR. Readback: all 18 previously scheduled ledger records queried by exact Zernio ID, seven Dec 1 advertisement posts verified published, eleven still scheduled. All 73 ledger records validated using exact reconcileProviderReadbacks, validatePublicationMapping and applyPublicationMappings; seven existing records updated and read back at 8a77259be036591ef59d0c62be221f9d81ad2be3. Native IDs explicitly verified via RU analytics or authenticated account posts + exact per-post analytics; Facebook analytics permalink matched the native listing while ledger retains its receipt URL. 62 published, 11 scheduled, zero missing native IDs in published ledger. No new mappings, approval/hash/assignment changes or social writes.

Rolling 30-day published cohort: RU Instagram 17 provider records (15 videos, two images excluded), RU YouTube 13 videos, 38 exact Zernio-post analytics reads on the remaining five accounts. 66 video readings, 62 tracked ledger identities and four additional RU video readings without approved content attribution. All tracked published receipts covered. Other untracked native video history across the five non-RU-primary accounts was not exhaustively enumerated; dashboard-only records without verified identity were not attributed or saved. No persistent per-post API error. Collection was split after a connector call-limit interruption; retry batches completed. Five other-account dashboards verified account-scoped dataAsOf, not post refresh. No fixed 24h/7d record.

55 new lifetime observations validated with exact current validateDataset and read back, 52 with approved ledger identities and three unmapped. Nine unchanged readings and two older/stale RU readings skipped; two photo rows excluded. Creative/hook/HSK/storytelling fields deliberately null in new snapshots, not inferred from titles. Source hashes and approved video identities preserved. RU sync is per-post provider lastUpdated; other account post update time null, syncedAt explicitly scoped to platform dashboard watermark, observedAt/collectedAt actual collection. Facebook native listing verifies reel permalink against ledger native ID; no receipt URLs rewritten. No unsupported metric interpreted as measured zero; YouTube reach/watch and TikTok zero reach treated as unknown.

Evidence (all paths relative to feedback):
- [RU Instagram](../observations/instagram-2026-12-02-ru.json) — 13
- [RU YouTube](../observations/youtube-2026-12-02-ru.json) — 13
- [TG Instagram](../observations/instagram-2026-12-02-tg.json) — 4
- [TG YouTube](../observations/youtube-2026-12-02-tg.json) — 3
- [RU TikTok](../observations/tiktok-2026-12-02-ru.json) — 11
- [TG TikTok](../observations/tiktok-2026-12-02-tg.json) — 3
- [TG Facebook](../observations/facebook-2026-12-02-tg.json) — 8

Latest per-account/type lifetime metrics, unequal ages. Nov 30 lesson views/comments (proxy only); Dec 1 advertisement views/reach (reach proxy, not recall); Nov 28 serial part 1 views/follows:
| Account | Lesson views/comments | Ad views/reach | Part 1 views/follows |
| --- | --- | --- | --- |
| RU Instagram | 368/2 | 293/205 | 298/unknown |
| RU YouTube | 204/0 | 25/unknown | 11/0 |
| RU TikTok | 370/0 | 92/unknown | 287/unknown |
| TG Instagram | 465/3 | 166/88 | 254/unknown |
| TG YouTube | 0/0 | 0/unknown | 0/unknown |
| TG TikTok | 55/0 | 66/unknown | not in ledger |
| TG Facebook | 181/0 | 42/35 | 53/unknown |

No sourced app installs, signups, DMs or actual link requests. RU Instagram Dec 1 ad average watch 5681ms / 31s = 18.3%, not actual ending retention. The Nov 25 RU TikTok lesson has 372 views, 11 comments = 29.57/1000 views, not verified acquisition; Nov 27 RU TikTok 545 views. All results cumulative, not controlled comparisons.

## HYPOTHESIS / EXPERIMENT

Exact current evaluateDiscovery, planDiscoveryWeek and serialReadbacks executed with 75 validated observations from seven new and three Dec 1 files plus full current ledger, destinations, policy and calendar. This is a daily scope, not exhaustive historical review. The only prospectively registered published family real-life-conflict (Nov 30 lesson) is pending in RU and TG on all seven destinations; first reliable 72h not reached, zero eligible hits/misses, no retry/retire/replicate decision. RU Instagram native 18130113115886931 3443 views is unmapped, excluded from trials. No 10k/50k/100k in the 75 inspected snapshots; historical peak outside this daily sample not reassessed.

Exact serial engine finds six part-1-only cohorts; no verified part 2 publication, no continuation ratio. Part 1 directional 72–96h lifetime: RU IG 298 at 81.70h, RU YT 11 at 81.69h (0 provider-reported follows), RU TikTok 287 at 83.67h, TG YT 0 at 84.33h, TG FB 53 at 84.40h, TG IG 254 at 85.41h. Non-RU-primary ages use platform watermark as proxy, no exact per-post update; no real ending/opening retention or post-attributed profile visits, no verified narrative-family winner. No lesson threshold applied to serials.

## DECISION

Read-only next-week engine preview as of Dec 2: explore visual-contrast (Dec 7), quick-challenge (Dec 9), unexpected-fact (Dec 11); not a frozen Sunday plan and not a policy promotion. Existing pending or unattempted families remain protected by canonical engine. Calendar currently ends Dec 6; Dec 7–13 reserve not yet authored in current calendar, source readiness CLI unavailable; Calendar Reserve owns the next Sunday run. No script/calendar/policy changes. Monday-only historical A/B review not performed on Wednesday. Full npm content:feedback, content:viral-plan, content:buffer, content:variety CLI unavailable in connector-only runtime; exact discovery/series/weekly-planning pure functions executed. No fabricated fixed windows or winner.

Pre-report head 11577a82ea7fe5c8ee4cc56143b7415a0654db40. Actual Actions readback before report: 46783122560 11577a82ea7fe5c8ee4cc56143b7415a0654db40 in_progress ; 46783057056 6da3b47a3d69da530330c523177d8efb91687183 in_progress ; 46782989190 440aec4d563938311aa2a41b34ce272dcf646bd8 in_progress ; 46782919898 24e2c1c9a8cb3d95c71bc27e1c6e0569791f426f completed success; 46782864356 12fe321efb6a05b0647c87ae839700061f8b9f69 completed success; 46782543643 ed96190c49127eff85dca82c81734659eafcd96e completed success; 46782535913 cb3a83c78e617e64e4b455e3d87da249c13efeec completed success; 46782333940 8a77259be036591ef59d0c62be221f9d81ad2be3 completed success; 46561348977 91c62d6cbcee114c4cdf46cb1c1660d13e0b21d8 completed success. Report commit CI is checked separately after write; pending is not success.
