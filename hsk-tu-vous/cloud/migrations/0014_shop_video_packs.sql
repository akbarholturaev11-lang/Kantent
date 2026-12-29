-- HSK AI SHOP Video Factory D1 schema (extends 0001_cloud_jobs.sql).
-- Tracks 1-product -> 12..24 evergreen price-free format packs, JIT publication slots,
-- and fail-closed R2 ephemeral media purge records.

CREATE TABLE shop_video_packs (
  pack_id TEXT NOT NULL PRIMARY KEY CHECK(length(pack_id) BETWEEN 6 AND 96),
  product_id TEXT NOT NULL CHECK(length(product_id) BETWEEN 4 AND 64),
  product_slug TEXT NOT NULL CHECK(length(product_slug) BETWEEN 2 AND 128),
  product_revision INTEGER NOT NULL CHECK(product_revision >= 1),
  offer_id TEXT NOT NULL CHECK(length(offer_id) BETWEEN 4 AND 64),
  offer_revision INTEGER NOT NULL CHECK(offer_revision >= 1),
  locales_json TEXT NOT NULL CHECK(json_valid(locales_json)),
  pack_size INTEGER NOT NULL CHECK(pack_size IN (12, 24)),
  status TEXT NOT NULL DEFAULT 'planned'
    CHECK(status IN ('planned','rendering','qa-ready','pilot-pending-owner','active','paused','blocked','completed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID, STRICT;

CREATE TABLE shop_format_items (
  item_id TEXT NOT NULL PRIMARY KEY CHECK(length(item_id) BETWEEN 8 AND 128),
  pack_id TEXT NOT NULL REFERENCES shop_video_packs(pack_id),
  format_id TEXT NOT NULL CHECK(format_id GLOB 'F[0-2][0-9]'),
  funnel_layer TEXT NOT NULL
    CHECK(funnel_layer IN ('attention-problem','story-focus','proof-education','conversion-offer')),
  locale TEXT NOT NULL CHECK(locale IN ('tg','ru','uz')),
  creative_key TEXT NOT NULL UNIQUE CHECK(length(creative_key) BETWEEN 3 AND 64),
  public_link_id TEXT,
  voice_mode TEXT NOT NULL CHECK(voice_mode IN ('voiced','kinetic-music')),
  baked_price_check TEXT NOT NULL DEFAULT 'pending' CHECK(baked_price_check IN ('pending','none','rejected')),
  qa_status TEXT NOT NULL DEFAULT 'pending' CHECK(qa_status IN ('pending','passed','failed')),
  video_sha256 TEXT CHECK(video_sha256 IS NULL OR (length(video_sha256)=64 AND video_sha256 NOT GLOB '*[^a-f0-9]*')),
  cover_sha256 TEXT CHECK(cover_sha256 IS NULL OR (length(cover_sha256)=64 AND cover_sha256 NOT GLOB '*[^a-f0-9]*')),
  r2_key TEXT,
  r2_bytes INTEGER NOT NULL DEFAULT 0 CHECK(r2_bytes >= 0),
  retention TEXT NOT NULL DEFAULT 'ephemeral' CHECK(retention IN ('ephemeral','pinned','cached')),
  r2_purged_at TEXT,
  purged_by_agent TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) WITHOUT ROWID, STRICT;

CREATE TABLE shop_publication_slots (
  slot_id TEXT NOT NULL PRIMARY KEY CHECK(length(slot_id) BETWEEN 8 AND 128),
  item_id TEXT NOT NULL REFERENCES shop_format_items(item_id),
  destination_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK(platform IN ('instagram','telegram','tiktok','youtube','hsk-ai-s1204g')),
  publish_mode TEXT NOT NULL CHECK(publish_mode IN ('trial-reel','reel','story','channel-post','short','limit-window')),
  trial_graduation_strategy TEXT CHECK(trial_graduation_strategy IS NULL OR trial_graduation_strategy IN ('SS_PERFORMANCE','MANUAL')),
  scheduled_for TEXT NOT NULL,
  jit_checked_at TEXT,
  jit_status TEXT NOT NULL DEFAULT 'pending' CHECK(jit_status IN ('pending','passed','held-stockout','held-price-drift','held-paused','held-rights')),
  zernio_post_id TEXT,
  final_status TEXT NOT NULL DEFAULT 'queued'
    CHECK(final_status IN ('queued','scheduled','publishing','published','held','failed')),
  published_at TEXT,
  updated_at TEXT NOT NULL
) WITHOUT ROWID, STRICT;

-- Database-level guard: never mark a pinned item (e.g. active S12.04g video) as purged.
CREATE TRIGGER shop_format_items_protect_pinned_purge
BEFORE UPDATE OF r2_purged_at ON shop_format_items
WHEN NEW.r2_purged_at IS NOT NULL AND OLD.retention = 'pinned'
BEGIN
  SELECT RAISE(ABORT, 'cannot_purge_pinned_media');
END;

-- Database-level guard: refuse purging an ephemeral item if any slot is not yet verified published.
CREATE TRIGGER shop_format_items_require_published_before_purge
BEFORE UPDATE OF r2_purged_at ON shop_format_items
WHEN NEW.r2_purged_at IS NOT NULL AND OLD.retention = 'ephemeral'
  AND (
    NOT EXISTS (SELECT 1 FROM shop_publication_slots s WHERE s.item_id = OLD.item_id)
    OR EXISTS (
      SELECT 1 FROM shop_publication_slots s
      WHERE s.item_id = OLD.item_id AND (s.final_status <> 'published' OR s.zernio_post_id IS NULL)
    )
  )
BEGIN
  SELECT RAISE(ABORT, 'cannot_purge_unpublished_media');
END;
