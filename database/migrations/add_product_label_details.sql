-- ==============================================================================
-- THE CRUNCHY HEART
-- Migration: product label details (ingredients, nutrition, allergens, veg mark,
-- shelf life, storage, manufacturer, country of origin) for product pages.
-- Additive and idempotent. Values are entered per product in Admin → Products.
-- ==============================================================================

BEGIN;

ALTER TABLE products
    ADD COLUMN IF NOT EXISTS label_details jsonb;

COMMIT;
