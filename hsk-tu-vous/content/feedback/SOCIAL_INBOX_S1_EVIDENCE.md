# S1 — capability and cost evidence (2026-12-10)

Status: PARTIAL. Read-only audit only. All 7 connector account lists and health endpoints returned successfully. Exact 13 intended social IDs match the canonical registry; Telegram news account excluded. 12 healthy, 1 reconnect required. Connection health/canPost/canFetchAnalytics is NOT inbox read/write/webhook proof. No social send, webhook creation, test delivery, Cloudflare mutation, or paid model invocation.

| Locale | Platform | Account | Exact account ID | Connection health | Public comment / private reply capability (documented, NOT live verified) |
|---|---|---|---|---|---|
| RU | Instagram | hskai.app | 6a411e989d9472faae10a430 | healthy; provider reports recent inbound messages | public + private comment + DM |
| RU | YouTube | hskai-app | 6ac96e053f8f4ffc10b0655f | healthy | public only |
| RU | TikTok | hskai.app | 6ae16327a2845fbdb07e5ccb | healthy | public; DM only if eligible Business connection verified; no comment private reply |
| RU | Facebook | HSK AI | 6b145428ebb2edc0b5789da6 | healthy | public + private comment + DM |
| RU | Threads | hskai.app | 6b0e4c4607c1f06a91c319ed | healthy | public only |
| TJ | Instagram | hskai.tj | 6ae0f16205fd6f5357f8503d | healthy | public + private comment + DM |
| TJ | YouTube | hskai-tj | 6ae160123787e4c71b522d64 | healthy | public only |
| TJ | TikTok | hskai.tj | 6ae16064ecf91092adba7d68 | healthy | public; DM unverified |
| TJ | Facebook | Akbarholturaev | 6ae161de384955d3b3ff194b | BLOCKED: needs reconnection, Meta 190, inactive/password-change reason | no route until reverified |
| UZ | Instagram | hskai.uz | 6b1a511951d03445f9fe0cc4 | healthy | public + private comment + DM |
| UZ | TikTok | hskai.uz | 6b1a4b7460ecbd4e0e077dff | healthy | public; DM unverified |
| Professional RU | Instagram | kh.akbarjonn | 6b145c28edc5856a8dab2afe | healthy | public + private comment + DM |
| Professional RU | TikTok | kh.akbarjonn | 6b145e03f40382cce6b48cc2 | healthy | public; DM unverified |

Source: connected Zernio list_social_accounts and accounts_get_all_accounts_health for every canonical credential group, 2026-12-10. IDs are existing owned account registry identifiers, not customer data. No other agent publishing rules changed. Scope for all account rows: live inbox GET/POST capability, actual provider event delivery, Support Worker scoped credential presence and subscription acceptance remain unverified. Do not infer access from video permissions. Existing automation remains unchanged.

## Provider contract
- Official Zernio Node SDK https://github.com/zernio-dev/zernio-node documents V2 available 2026-12-07, V1 supported until 2027-03-07; V2 base https://api.zernio.com/v2. Reuse staged safety/intent logic, replace transport only with exact verified V2 operations. Do not assume V1 request/response fields or API paths work in V2.
- https://docs.zernio.com/webhooks documents comment.received on tracked posts, message.received, message.sent and delivery events; signature header X-Zernio-Signature is lowercase hexadecimal HMAC-SHA256 of raw body. Zernio connector confirms event ID/type headers and synthetic test:true event samples; test events must never send. Scope subscriptions by exact account IDs; admin permission required; no wildcard subscriptions. RU-primary connector webhooks_get_webhook_settings returned zero existing webhooks; other six groups not verified for webhook admin/list capability. No new subscription created. Per-platform realtime vs polling cadence and event coverage still unverified.
- https://docs.zernio.com/platforms/instagram and /facebook document Meta messaging windows. Connector confirms one private reply/comment within 7 days, Instagram/Facebook only. No second comment-only DM. https://docs.zernio.com/platforms/tiktok documents eligible TikTok Business DM support and 48h/10-message constraints; keep TikTok DM disabled until exact account permission and fresh contract verified. https://docs.zernio.com/platforms/youtube and /threads document no DM API. Treat unsupported/unknown as disabled.
- RU-primary usage_get_inbox_addon_access: hasAccess=true, required=false, price=0; usage_get_usage_stats: Usage-Based, monthly, access true, no message counter returned. This is ONE connection, not global cap or complete cost proof. No validated 10k provider entitlement or across-connection monthly message meter. Local 10k hard target/8k warning remains; require full usage evidence before writes. Other groups billing/permissions open.
- Tracking link stats tool reports aggregate clicks/conversions, excludes bots, max 90-day retention. No verified delivery-specific click receipt or nonclick completeness; reminder stays disabled. No conversion inference.

## Cloudflare
- Support repository wrangler.toml confirms configured existing Workers AI, D1, R2 and maintenance cron; deployed binding and account plan/current actual usage/headroom still unverified.
- Official https://developers.cloudflare.com/workers-ai/platform/pricing/ and https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/ confirm 10,000 free Neurons/day across account, UTC reset, Gemma 4 26B available on Free; Paid accounts incur charges above allowance. Not 10k messages/day. Explicit free-only guard must use verified account-wide consumption + conservative reservations; if unable to guarantee no billable overage, disable AI and use deterministic safe reply/human queue. Never activate external or paid fallback for social.
- https://developers.cloudflare.com/d1/platform/pricing/ documents free allowance; actual Worker CPU, subrequests, D1/R2/storage usage/headroom and plan must be measured before activation. Do not assume shared resources are unlimited; Telegram has priority.

## Remaining S1
1. Obtain exact V2 read/write/webhook event schemas and quota contract; test signed fixtures with no real customer data.
2. Per-account GET capability/permission probes (no read-marking TikTok message history), actual webhook admin access and test delivery in isolated paused receiver; real POST proof only at controlled S7.
3. Verify Worker deployment and free quota, account-wide current AI/Worker/D1/R2 usage and actual message metering/cost across 7 groups; ensure no paid fallback.
4. Reconnect TJ FB then reverify. Keep every unverified route paused.
5. S2 may develop isolated receiver and tests without production subscriptions. S1 stays PARTIAL until the evidence gaps above are resolved.

## V2 source contract follow-up
Official SDK main pinned commit `00eb28d835f21509f713f2bcfc74e9322b4058d4`: [operations](https://github.com/zernio-dev/zernio-node/blob/00eb28d835f21509f713f2bcfc74e9322b4058d4/src/v2/generated/operations.gen.ts) and [types](https://github.com/zernio-dev/zernio-node/blob/00eb28d835f21509f713f2bcfc74e9322b4058d4/src/v2/generated/types.gen.ts). V2 GET `/comments/posts`, `/comments` (accountId/postId query), `/conversations`, `/conversations/{conversationId}/messages` use data and pagination.nextCursor/hasMore; comment createdTime/message and composite encoded id, message createdAt/direction. V2 listConversations has no updatedSince query in this schema; do not reuse V1 cursor filters. V2 POST `/comments/{commentId}/replies` and `/private-replies` accept text and require idempotency-key; use exact composite comment ID from authenticated read and encode entire path component. Runtime V2 GET still unverified on actual accounts, write receipt contracts and live quota remain open.

## 2026-12-10 — revalidation / independent account pause
Zernio health read across all 7 credential groups: 12/13 healthy; RU Facebook 6b145428ebb2edc0b5789da6 error / reconnect needed, TJ Facebook 6ae161de384955d3b3ff194b healthy (old block still retained pending actual inbox permissions). Connection health is not inbox write/webhook verification. RU-primary usage: monthly Usage-Based, 2 connected accounts, currentPeriodCents=0, hasAccess=true, no message meter or 10k entitlement evidence; webhook list empty. Cloudflare primary: account list succeeds but subscriptions and Support Worker settings/secrets/deployments GET 403; second account subscriptions 403, exact Worker settings/secrets 404. Actual deployed flags/keys and free resource headroom unverified. Support #34 `13a5b2ad` adds migration 010 per-account default-paused gate before AI, atomic customer send reservation and operator alert reservation; missing account row blocks. 3 new synthetic tests. No deployment, D1 mutation, credential or message change. CI verify separately.

## S1/S3 follow-up — verified tariff, private receipt resolver
Official [pricing](https://docs.zernio.com/pricing): first 10,000 delivered messages per month free, then $0.0001/message. RU-primary usage_get_billing confirms Usage-Based active; usage_get_usage cycle total (Dec 1 2026–Jan 1 2027 UTC) shows messages USD=0, no message quantity line; $3.87 account charges offset by $3.87 credit. This is not a remaining free-message count. V2 SDK has /usage/messages count shape but social coverage not established; no global or cross-workspace meter proof, Cloudflare proof still missing. Support #34 `d828963d` adds exact private Meta conversation resolver (bounded complete scoped list, unique participant ID), integrated into independent receipt verifier, and 5-minute credential-group cooldown after a write 429. Five synthetic tests. No production change; verify CI separately. Remaining: actual account read/write/webhook proof, complete usage/free AI proof and trusted runtime policy, partial-send recovery, debounce and live acceptance. Operator native account link unchanged.
