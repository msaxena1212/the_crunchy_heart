-- Product media gallery: up to 6 uploaded images or videos per product.
-- Existing product_images rows (assets/... paths or https links) stay valid and count as images.
-- size_bytes is NULL for those older rows, so they do not count toward the 20 MB upload total.

ALTER TABLE product_images
    ADD COLUMN IF NOT EXISTS media_type VARCHAR(10) NOT NULL DEFAULT 'image',
    ADD COLUMN IF NOT EXISTS mime_type VARCHAR(100),
    ADD COLUMN IF NOT EXISTS size_bytes INTEGER,
    ADD COLUMN IF NOT EXISTS storage_key VARCHAR(255);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'product_images_media_type_check'
    ) THEN
        ALTER TABLE product_images
            ADD CONSTRAINT product_images_media_type_check CHECK (media_type IN ('image', 'video'));
    END IF;
END $$;
