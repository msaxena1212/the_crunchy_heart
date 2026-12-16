-- ============================================================
-- MIGRATION: social publishing (review -> approve -> scheduled publish)
-- Extends social_post_drafts. Claude-generated drafts arrive as 'review';
-- only an administrator can approve, and only approved posts are published.
-- Idempotent: safe to apply twice.
-- ============================================================

BEGIN;

ALTER TABLE social_post_drafts DROP CONSTRAINT IF EXISTS chk_social_post_platform;
ALTER TABLE social_post_drafts ADD CONSTRAINT chk_social_post_platform
    CHECK (platform IN ('instagram', 'facebook', 'x', 'pinterest', 'tiktok', 'youtube'));

ALTER TABLE social_post_drafts DROP CONSTRAINT IF EXISTS chk_social_post_status;
ALTER TABLE social_post_drafts ADD CONSTRAINT chk_social_post_status
    CHECK (status IN ('draft', 'review', 'approved', 'publishing', 'published', 'failed', 'rejected', 'scheduled'));

ALTER TABLE social_post_drafts
    ADD COLUMN IF NOT EXISTS media_type       VARCHAR(10),
    ADD COLUMN IF NOT EXISTS cover_url        TEXT,
    ADD COLUMN IF NOT EXISTS alt_text         VARCHAR(1000),
    ADD COLUMN IF NOT EXISTS source           VARCHAR(20) NOT NULL DEFAULT 'manual',
    ADD COLUMN IF NOT EXISTS batch_id         UUID,
    ADD COLUMN IF NOT EXISTS brief            JSONB,
    ADD COLUMN IF NOT EXISTS scheduled_for    TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS approved_by      UUID REFERENCES admin_users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS approved_at      TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS external_post_id VARCHAR(255),
    ADD COLUMN IF NOT EXISTS permalink        TEXT,
    ADD COLUMN IF NOT EXISTS published_at     TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS publish_started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_error       TEXT,
    ADD COLUMN IF NOT EXISTS attempts         INT NOT NULL DEFAULT 0;

ALTER TABLE social_post_drafts DROP CONSTRAINT IF EXISTS chk_social_post_media_type;
ALTER TABLE social_post_drafts ADD CONSTRAINT chk_social_post_media_type
    CHECK (media_type IS NULL OR media_type IN ('image', 'video'));

CREATE INDEX IF NOT EXISTS ix_social_post_drafts_due
    ON social_post_drafts (scheduled_for) WHERE status = 'approved';
CREATE INDEX IF NOT EXISTS ix_social_post_drafts_status
    ON social_post_drafts (status, updated_at DESC);

COMMIT;
