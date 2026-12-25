-- "Pairs well with": products the admin picks by hand to show on a product's page.
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS product_pairs (
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    paired_product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (product_id, paired_product_id),
    CHECK (product_id <> paired_product_id)
);
