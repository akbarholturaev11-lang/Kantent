# Content Feedback — 2026-12-20, 08:00 Asia/Shanghai

## Run and evidence boundary

- Actual Analyst: GPT-6.1 Sol xhigh, the owner-authorized fallback after the runtime rejected GPT-6.3 Astra High. Independent QA used a separate agent.
- Successor: 6b229d415fc88191a415711943217c54; the predecessor remains paused. Root confirmed the matching saved definition and journal. This is Sunday: Monday-only historical experiment review was not run.
- Pinned source: Kantent main b5b401c5111e912edeadd9aaf4034bcf6cfb5f03. The Dec20 report did not exist at collection start. Open PRs #124/#121 are still drafts; no pending same-date observation/report was found.
- Publication cohort: actual publishedAt from 2026-11-20T00:00:00.000Z through 2026-12-20T00:00:00.000Z, not collection date or scheduled date.
- Starting main push CI 50472066578 is RED at weekly-autopilot.test.mjs:179: expected preview-required, observed owner-standing-approval-2026-12-19. This is a pre-existing Expert approval-policy migration mismatch, not a Zernio publication failure and not caused by these data-only candidates. No fresh post-write CI result is claimed here.
- Scope is read-only provider collection, append-only feedback candidates and narrow existing-ledger reconciliation evaluation. No calendar/source/voice/media/CTA changes; no publishing, scheduling, comment, DM, reaction, moderation or production actions.

## OBSERVATION

### Exact connected destinations and coverage

All 13 canonical VIDEO accounts were read from their seven exact connected credential groups before analytics. All returned connected, with current canonical IDs/usernames. Telegram was explicitly skipped and SHOP accounts were not inspected. No new UZ YouTube/Facebook/Threads or TJ Expert destination was inferred.

| Locale/lane | Platform | Exact account ID | Native videos read |
| --- | --- | --- | ---: |
| RU primary | Instagram | 6a411e989d9472faae10a430 | 23 |
| RU primary | YouTube | 6ac96e053f8f4ffc10b0655f | 23 |
| RU primary | TikTok | 6ae16327a2845fbdb07e5ccb | 23 |
| RU primary | Facebook | 6b145428ebb2edc0b5789da6 | 11 |
| RU primary | Threads | 6b0e4c4607c1f06a91c319ed | 13 |
| TJ primary | Instagram | 6ae0f16205fd6f5357f8503d | 14 |
| TJ primary | YouTube | 6ae160123787e4c71b522d64 | 11 |
| TJ primary | TikTok | 6ae16064ecf91092adba7d68 | 10 |
| TJ primary | Facebook | 6ae161de384955d3b3ff194b | 11 |
| UZ primary | Instagram | 6b1a511951d03445f9fe0cc4 | 1 |
| UZ primary | TikTok | 6b1a4b7460ecbd4e0e077dff | 1 |
| RU Expert | Instagram | 6b145c28edc5856a8dab2afe | 5 |
| RU Expert | TikTok | 6b145e03f40382cce6b48cc2 | 5 |
| **Total** | | | **151** |

- Seven native comment/feed catalogs: 158 unique posts, all hasMore=false, 13 account queries, zero failed accounts. Seven verified static news/photo objects were excluded from video analytics. The Threads photo was checked through the matching Zernio post media list, not guessed from its caption.
- RU analytics_get_analytics: two pages, provider-clamped limit40, 50 total native objects (40+10), 46 videos and four photos. Exact account/native/Zernio identity is retained separately.
- Other scopes: 105 successful per-video analytics reads. These return sync_status but omit per-post metric update time. They are coverage/readback-only, not new immutable snapshots with invented observation timestamps.
- 119 video readings have one usable exact approved ledger mapping; two old Facebook native/feed identity conflicts remain held; 30 readings have no safe content mapping. Unknown content/episode/hook/format/HSK/source hashes remain null.
- RU actual per-post update times span 2026-12-19T00:20:28Z–21:38:14Z. Pages were retrieved at 2026-12-20T00:06:18.653Z–00:06:20.718Z. Thus readings have unequal freshness (roughly 2.5–23.8 hours), not a current real-time stream.
- Provider overview reported automatic dataStaleness.syncTriggered=true with staleAccountCount2 on page1; page2 reported false. No explicit force-refresh action or parameter was requested. This provider behavior is not proof all metrics refreshed.

### Immutable observations candidates

- [Instagram immutable evidence](../observations/instagram-2026-12-20-ru.json): 23 rows.
- [YouTube immutable evidence](../observations/youtube-2026-12-20-ru.json): 23 rows.
- All 46 are genuine new lifetime snapshots: 44 newer provider snapshots plus two newly published posts. 41 retain exact approved content identity; five are explicitly unlinked. Existing 1,046 raw rows remain immutable.
- Actual imported current-main validateObservation / validateDataset / validatePublicationMapping / applyPublicationMappings passed the full 1,092-row union, zero duplicate identities or mapping errors.
- Unsupported YouTube reach, saves, shares, average watch, skip rate and follows are null, not generic zero placeholders. All units are explicit; no exact24h/72h/7d window is fabricated.
- Independent QA separately matched every candidate against raw native IDs, source timestamps, collection order, publication time, sync state, URL, account, supported metrics and ledger proof; normalized serialized analyzer/Discovery/serial outputs reproduced exactly.
- Pending root single-writer persistence is distinct from collection and QA. These candidates were not written to GitHub by the Analyst.

### Descriptive outcomes, not attributable conversion

- RU Expert handwriting Instagram: 31,689 lifetime views, 1,081 saves, 595 shares. Separate Expert TikTok: 4,060 lifetime views. These are different platform/account cohorts. Paid/organic split and resulting app users/revenue are unknown.
- The distinct unmapped RU TikTok post with native ID 7716621466917178644 has 13,623 lifetime views, 964 saves and166 shares. It has no safe approved episode linkage; it is not a lesson Discovery trial or evidence that PR#124 works.
- Newly published Dec19 不/没 package has provider RU Instagram401 views at21:38:14Z and YouTube1,250 at21:37:17Z. RU TikTok351, Facebook208, Threads2; UZ Instagram147 and TikTok214 are separate generic cumulative readbacks with unknown per-post refresh time. The posts are only about11–12.5 hours old at the run boundary, below Discovery's72h minimum. No winner, organic10K result, uplift, install or purchase attribution is established.

Sources: [Expert Instagram](https://www.instagram.com/reel/DguUi9NqK--/), [unmapped RU TikTok](https://www.tiktok.com/@hskai.app/video/7716621466917178644), [new RU Instagram](https://www.instagram.com/reel/DhIY2phKo5v/), [new RU YouTube](https://www.youtube.com/watch?v=BpcETUwduIc), [new UZ Instagram](https://www.instagram.com/reel/DhIOdkpsQVY/).

### Publication readback reconciliation

All four existing rows needing status/native/URL follow-up were fetched with the exact owned credential and Zernio post ID.

- Two historical Facebook rows still recorded scheduled are actually failed at provider: one old page-access error, one old password/reconnection error. These were already known; current account reads succeed. Do not describe them as a new current outage. The canonical reconciliation function refuses failed status, so the ledger is not silently downgraded or rewritten.
- Two existing Facebook published rows return their canonical watch URLs, but native feed IDs still conflict with the prior ledger identity representation. They remain deliberately held; no ID overwrite or URL-only repair was persisted by this run.
- No new publication record, inferred native Facebook/TikTok ID, approval/hash mutation or ledger write was made.

### Read-only comments

Catalog collection: 00:04:22–00:04:25 UTC;66 catalog-selected thread requests fetched00:07:50–00:08:05, of which65 returned roots, with three dedicated TikTok reply fetches completing00:08:48.251.

- All catalog/root/reply cursors finished. Initial inline TikTok replies were capped at3 on three roots; exact comment_id reads recovered all5/7/9 replies. No unresolved pagination or inline reply-count mismatch remains in the returned rows. One Instagram catalog object reports2 comments while its successful root GET returns0 with hasMore=false; this catalog-versus-thread discrepancy remains a coverage unknown, not proof of zero comments or complete visibility.
- All catalog scope:145 roots,137 retrieved replies;106 roots have an owner reply,7 roots are owned-account comments,32 roots have no owner reply retrieved. Of those32,17 match other owned-account names, one is hidden and14 are other visible roots. This is a retrieval classification, not a count of32 proven ignored customers.
- Video-only:141 roots/133 replies,102 owner-replied; static-only:4roots/4replies, all4owner-replied. Video and news comments are not pooled as one video KPI.
- Compared with the last checked Dec19 event cutoff, only two new roots and one owner reply were retrieved: one Instagram ASCII-HSK request already has a profile-link fallback reply; one TikTok visually similar mixed-script keyword request has no owner reply retrieved. No new complaint or demonstrated production incident was found.
- A public profile-link response proves only that public response. It does not establish DM delivery. Read access/canReply does not prove effective sender permissions, Support Worker health or full private-message coverage.
- No raw customer text, handles, comment identifiers or private object payloads belong in this public report. Private working evidence is kept outside the repository. The authenticated Support S6 export was not collected in this run; its activation/completeness and cohort rates remain unknown, and Zernio counts were not substituted for it.

## HYPOTHESIS

One new TikTok request visually resembles the canonical keyword but begins with a Cyrillic homoglyph. Trigger normalization may be a reason for nonresponse, but code/log confirmation has not yet been performed. The alternative explanations include processing delay, account capability, quota or deliberate trigger rules. Route this one sanitized case to the existing Support/technical owner; do not create a competing sender or send a reply from Feedback.

Expert result-first visual contrast remains a hypothesis for a future separately approved lesson topic, not a proven transfer effect or permanent policy. Keep concrete payoff and CTA technically aligned; do not copy Expert results into lesson/advertisement goals.

## EXPERIMENT

- No new experiment, source script, calendar assignment or policy was created.
- Actual current evaluateDiscovery: RU quick-challenge and visual-contrast remain retry-new-topic; TJ real-life-conflict remains retry-new-topic; RU real-life-conflict awaits existing attempt; TJ quick-challenge awaits data. No actionable verified>=3,000 hit was established.
- Feedback and viral-plan CLI: success. Fixed-window creative evidence remains insufficient; visual-variety A/B arms A0/B0, insufficient-evidence. Monday-specific experiment review is not due on Sunday.
- Current serialReadbacks still returns one descriptive RU Instagram pair: part1 352 views at74.9566h, part2 205 at89.1843h, continuation ratio0.582386. Both follows/profileVisits are null. Different actual publication dates and unequal cumulative ages prevent exact7d, same-viewer, return-viewer or causal claims.
- The Analyst's partial scripts/content archive cannot establish source-buffer readiness because it omits public evidence assets; its buffer exit2 was an incomplete-input artifact and is withdrawn as a product/source gap. Full-tree source and future publication validation is owned by the separate Calendar lead, not rerun as authoring here.

## DECISION

1. Persist only the two exact independently verified append-only RU datasets and this sanitized dated report after root's concurrency/latest-main checks. Keep previous raw files immutable.
2. Preserve two Facebook identity holds and the two old provider-failed rows without unauthorized ledger rewriting. No retry, rescheduling or crossposting.
3. Handoff the single possible homoglyph trigger gap for read-only Support investigation. It is a hypothesis, not yet a confirmed bug.
4. Do not attribute new posts or Expert results to the unmerged PR#124 pipeline. Do not declare an organic10K result or conversion from lifetime views.
5. Keep CI status truthful: starting main CI is red; only a later exact resulting-main Actions readback may establish success. No repository or production mutation was performed by this Analyst.

