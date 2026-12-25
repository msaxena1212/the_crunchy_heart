-- Verified-buyer reviews: public display name, moderation trail, one review per customer per product.
-- The reviews table already exists in schema.sql; this only adds to it and is safe to run twice.

BEGIN;

ALTER TABLE reviews ADD COLUMN IF NOT EXISTS author_name VARCHAR(80);
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS moderated_by UUID;
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS uq_reviews_product_customer
    ON reviews(product_id, customer_id)
    WHERE customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reviews_status_created
    ON reviews(status, created_at DESC);

-- Customer photos. The table is in schema.sql already; created here for databases that lack it.
CREATE TABLE IF NOT EXISTS review_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    review_id UUID NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_review_images_review
    ON review_images(review_id);

COMMIT;
