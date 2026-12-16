# HSK AI Content Feedback — 2026-12-16

- **As-of:** 2026-12-16, Asia/Shanghai; collection through 2026-12-16T00:41Z.
- **Published-at cohort:** 2026-11-16 through 2026-12-16 (rolling 30 days).
- **Analytics window:** provider-returned lifetime cumulative snapshots only. No exact 24h or 7d post-age windows were returned; no cumulative values are relabelled as fixed windows.
- **Analytics exclusions:** static news/photos and Telegram excluded. UZ Instagram's only recent item is a static photo; UZ TikTok has no recent published video.
- **Sources:** current-main publication ledger; Zernio post/account/comment reads; nine existing observation datasets. Bulk `Zernio_RU.analytics_get_analytics` returned `insufficient_permissions`; per-post Zernio reads were used where available.

## Analytics — selected verified examples

All values below are **lifetime at read time**, not 24h/7d. Post type is taken only from an approved ledger/content identity.

| Account / platform | Verified content type | Lifetime views | Other provider metrics |
|---|---|---:|---|
| Expert Instagram — handwriting | expert | 29,759 | reach 22,850; likes 1,495; comments 11; shares 573; saves 1,005; engagement 10.36% |
| RU TikTok — 对不起 / 不好意思 | lesson | 12,098 | reach 10,660; likes 2,007; comments 19; shares 141; saves 841; engagement 28.22% |
| Expert TikTok — handwriting | expert | 3,980 | reach 3,943; likes 270; comments 6; shares 8; saves 88; engagement 9.43% |
| RU YouTube — handwriting | expert | 1,534 | likes 42; comments 8; engagement 3.26% |
| RU YouTube — 想 / 要 | lesson | 1,145 | comments 4; reach not supplied |
| RU YouTube — dictionary search | advertisement | 1,037 | comments 5; reach not supplied |
| TJ Instagram — 想 / 要 | lesson | 396 | reach 229; likes 9; comments 13; shares 2; saves 4; engagement 7.07% |
| TJ YouTube — 想 / 要 | lesson | 4 | likes 9; comments 5; provider returned reach 0; treat as anomalous low-volume snapshot |
| TJ TikTok — series part 2 | series-part | 144 | likes 10; comments 0; saves 2 |

**Milestones:** one lesson lifetime snapshot crossed 10k (RU TikTok, 12,098). No verified 50k or 100k post. Expert Instagram is near 30k but is an expert-format post, not a lesson-discovery trial. Expert TikTok crossed 3k, also not lesson discovery. These are directional lifetime counts only.

## Discovery pilot — exact current-main evaluator

- Ran the inspected current-main `evaluateDiscovery` logic with the active policy: 3,000 views, minimum age 72 hours.
- No actionable lesson family has a verified 3,000-view hit at a reliable 72h+ observation.
- RU `real-life-conflict`: two lesson attempts; Instagram and YouTube both below threshold; TikTok/Facebook/Threads still pending. Next action: await existing attempts, not retire.
- RU `quick-challenge` and `visual-contrast`: one-platform misses; other platforms pending. Next action: retry with a new topic when the existing attempt is complete.
- TG `quick-challenge`: no eligible 72h+ evidence yet. TG `real-life-conflict`: Instagram miss; other destinations pending.
- Legacy `lesson-opening-v1` arms remain diagnostic/non-actionable; no forced winner.
- One unlinked Instagram observation at 3,454 views remains **unattributed**: account `6a411e989d9472faae10a430`, post `18130113115886931`, [post URL](https://www.instagram.com/reel/DfmMz91P1ku/). No verified approved receipt, so it is not counted as a discovery hit.
- No 10k/50k/100k lesson-family promotion or calendar change authorized.

## Series readback

- No provider-certified exact 7d pair was available; follows and post-attributed profile visits remain null.
- Partial 72–96h lifetime evidence only: TG Instagram part 1 of `metro-bag-mystery-20261205` = 203 views at 82.33h; RU Instagram part 2 = 279 views at 83.42h. The matching parts do not both have comparable 72–96h readings, so continuation ratios remain null.
- RU Instagram part 1 of `platform-na-mixup-20261212` = 352 views at 74.96h; part 2 has no comparable 72–96h reading yet.
- No returning-viewer or causal-retention claim is made.

## Comments — read-only Social Inbox coverage

**63 post threads inspected across 13 owned account/platform scopes; provider summaries reported 287 comments in the 30-day cohort. No public replies, private messages, reactions or moderation changes were sent.**

| Account / platform | Recent posts with comments | Provider commentCount | Readback |
|---|---:|---:|---|
| RU Instagram | 18 | 84 | External HSK/support questions were answered; brand/owner test comments skipped |
| RU YouTube | 6 | 26 | One unanswered follow-up asks whether Japanese study benefits from this material |
| RU TikTok | 9 | 59 | Three substantive pinyin/translation comments remain unanswered; one generic AI clarification is inadequate |
| Expert Instagram | 4 | 20 | Three substantive handwriting-learning comments remain unanswered on the handwriting post |
| Expert TikTok | 2 | 10 | One non-question handwriting opinion has no brand reply; lower priority |
| RU Threads | 0 | 0 | No comments |
| RU Facebook | 2 | 5 | Sampled comments were owner/brand-authored, not customer requests |
| UZ Instagram | 1 static photo | 4 | Owner/brand-authored comments; excluded from video analytics |
| UZ TikTok | 0 | 0 | No recent posts/comments |
| TJ Instagram | 12 | 55 | External install/HSK questions answered; brand/owner test comments skipped |
| TJ YouTube | 3 | 12 | Sampled threads were channel-authored comments; no customer request left open |
| TJ TikTok | 3 | 6 | Reaction/test comments answered by the brand account |
| TJ Facebook | 3 | 6 | Sampled comments were owner/brand-authored |

**Owner review needed (no send performed):**
1. RU YouTube `UfViEwIkSi4`: the follow-up asks whether learning Japanese would benefit; no brand answer is present.
2. RU TikTok `7719066749559147796`: two pinyin-learning comments and one translation clarification have no brand answer. A separate question about reading pinyin received a generic “cannot confirm” reply rather than a useful teaching answer.
3. Expert Instagram `DguUi9NqK--`: three substantive comments about handwriting, memorisation and university study remain unanswered. The hostile comment received a reply; the debate is still visible.
4. Expert TikTok `7717242911284383015`: one opinion about repeated handwriting practice has no brand reply; non-urgent.

All other substantive customer questions inspected in this cohort already have a brand response. Owner/brand self-comments, reactions and test comments were skipped as non-customer activity.

## Ledger, observations and execution

- **Ledger:** 145 approved records validated. Seven published readbacks reconciled using exact Zernio post ID, account/platform, provider status, publishedAt and native permalink. Two Instagram shortcode identities were stored separately in `source.urlIdentity` with native numeric ID null. YouTube canonical watch ID and TikTok provider-native ID were stored under the owner exceptions.
- **Unresolved native IDs:** 12 published Facebook records still lack provider-confirmed native IDs. Facebook `accounts_get_account_posts` was blocked by connector eligibility; no Facebook ID was decoded from the URL. This includes the newly reconciled RU Facebook post.
- **Failed provider records:** RU Facebook `6b183539d4659b6ed534affc` is failed because the Page is no longer accessible under the current connection; TJ Facebook `6b1a1d0ab5548ad09eea25cf` is failed because the connecting account password changed. Ledger records remain scheduled; no downgrade or reconnect attempted.
- **Existing observations:** nine dated datasets, 215 observations, all passed the exact current-main `validateDataset`; all 145 mappings passed `validatePublicationMapping`; `applyPublicationMappings` matched all 215 observations without conflict.
- **New observations:** none saved. Per-post analytics responses lacked a per-post `syncedAt`/collection timestamp required for immutable source provenance. Exact 24h/7d evidence was absent. No zeroes or fixed windows were fabricated.
- **CLI limitation:** repository scripts were inspected and their pure `evaluateDiscovery`, `serialReadbacks`, `reconcileProviderReadbacks`, `validateDataset` and mapping-validation declarations were executed in JavaScript. The repository `content:feedback`, `content:viral-plan -- --json`, `content:buffer` and `content:variety` CLI commands were not executable through the available GitHub connector in this run.
- **Ledger commit:** `6c6e90ea8a373c46fdb58f635e3de84f06528d56`.
- **No changes:** calendars, creative/experiment registries, policy, scripts, mappings outside the approved ledger readbacks, rendering, schedules, publication/re-upload/rescheduling and social sends were untouched.
