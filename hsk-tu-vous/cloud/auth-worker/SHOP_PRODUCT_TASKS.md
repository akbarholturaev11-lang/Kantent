# SHOP publication → Kantent specialist task

The existing daily Worker event checks the SHOP's read-only `/api/v1/catalog/publication-feed?after=<cursor>` once. SHOP records a durable, increasing sequence when an educational product first becomes PUBLISHED or is republished. Currently published products are backfilled; unpublished/custom products are not returned. New offers, edits and stock changes do not create events. No synchronous dependency is added to SHOP publication.

Each new product has one stable SHA-256-derived desk request ID, independent of title, slug, product revision and event sequence. The existing `studio.tasks` / `studio.work` desk and lease/checkpoint protocol are reused. The task starts in research immediately and indicates the next Monday UTC weekly preparation batch (`targetWeek`). Research must revalidate the current product, offer, SKU, images, and language/channel rules before using the existing format-pack planner. The specialist workflow keeps its normal review gates; the poll has no power to wake Railway, generate speech, render, publish or charge.

One page of 20 events per daily tick bounds work. R2 contains the cursor and the existing desk JSON, not duplicate images/videos. Cursor writes are conditional and only after every task on the page is stored or already exists. A failed poll is retried by the next existing daily tick; a partial failure never repeats a task or loses a publication. Concurrent polls are fenced. Large backlogs drain over subsequent ticks.

## Rollout

1. SHOP: apply and verify the new append-only publication-feed migration, release the read-only endpoint, and verify its live schema and pagination. No editing, removal or re-publication of actual products merely for a test.
2. Kantent: deploy the independently reviewed Worker bundle with existing owner authorization, R2 and desk bindings unchanged. Set `STUDIO_SHOP_TASKS=1` only after the SHOP feed is verified and `STUDIO_DESK=1` is already enabled. Keep the existing cron, renderer and publication configs unchanged. The default is disabled.
3. Verify a bounded existing-public-product backfill from the scheduled entry point, read the task via authorized MCP `studio.tasks`, then confirm the same poll is idempotent and leaves Railway asleep. New product tasks are visible at the next daily scan; no paid service is needed.
4. Rollback: set only `STUDIO_SHOP_TASKS=0`; preserve the cursor, completed/active tasks and publication feed. No data deletions.

Tests: `node --test test/shop-product-tasks.test.mjs test/desk.test.mjs` from this directory. Production verification and owner deployment approval are separate from local tests.

## Resume a missed poll

An authorized preparation client can call `studio.collect` with `{"target":"shop-products"}` to run the same bounded feed operation as the daily trigger. It reads the stored cursor. It cannot change the URL, date, cursor, permissions or schedule. The original empty input still refreshes market research only. Verify each returned ID through `studio.tasks`. An unchanged feed should return an empty `opened` list and the same cursor. A manual catch-up does not prove that the next timed event fired.

Both daily sources use manual redirect handling and reject non-success responses before parsing. Exercise native Workerd fetch on the configured compatibility date with `node --test test/shop-product-tasks*.test.mjs test/desk.test.mjs`.
