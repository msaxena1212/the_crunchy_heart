import { query } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { assertActiveAdmin } from './admin-refund.service.js';

/*
| "You May Also Like": in-stock products, same subcategory first, then same category,
| then featured products from the rest of the shop. Wholesale packs are only suggested
| next to other wholesale packs.
| "Pairs well with": products the admin picked for this product, in the admin's order.
*/

export const MAX_PAIRS = 4;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });

export async function getRelatedProducts(slug, limit = 4) {
    const { rows } = await query(
        `WITH base AS (
             SELECT p.id, p.category_id, p.subcategory_id, c.slug AS category_slug
               FROM products p JOIN categories c ON c.id = p.category_id
              WHERE p.slug = $1 AND p.is_active = TRUE
         )
         SELECT p.id, p.name, p.slug, p.short_description, c.name AS category_name, c.slug AS category_slug,
                img.image_url, v.sku, v.from_price,
                pp.product_id IS NOT NULL AS paired
           FROM base b
           JOIN products p ON p.id <> b.id AND p.is_active = TRUE
           JOIN categories c ON c.id = p.category_id AND c.is_active = TRUE
           JOIN LATERAL (
               SELECT pv.sku, MIN(pv.selling_price) OVER () AS from_price
                 FROM product_variants pv
                 JOIN inventory i ON i.variant_id = pv.id
                WHERE pv.product_id = p.id AND pv.is_active = TRUE AND pv.selling_price > 0
                  AND i.quantity_on_hand - i.quantity_reserved > 0
                ORDER BY pv.sort_order, pv.weight_grams LIMIT 1
           ) v ON TRUE
           LEFT JOIN LATERAL (
               SELECT pi.image_url FROM product_images pi
                WHERE pi.product_id = p.id AND pi.variant_id IS NULL AND pi.media_type = 'image'
                ORDER BY pi.is_primary DESC, pi.sort_order LIMIT 1
           ) img ON TRUE
           LEFT JOIN product_pairs pp ON pp.product_id = b.id AND pp.paired_product_id = p.id
          WHERE pp.product_id IS NOT NULL OR (c.slug LIKE 'bulk%') = (b.category_slug LIKE 'bulk%')
          ORDER BY (pp.product_id IS NOT NULL) DESC, pp.sort_order,
                   (p.subcategory_id IS NOT NULL AND p.subcategory_id = b.subcategory_id) DESC,
                   (p.category_id = b.category_id) DESC,
                   p.is_featured DESC, c.sort_order, p.sort_order, p.name
          LIMIT $2`,
        [slug, limit + MAX_PAIRS]
    );
    const toCard = r => ({
        id: r.id,
        name: r.name,
        slug: r.slug,
        shortDescription: r.short_description,
        category: { name: r.category_name, slug: r.category_slug },
        imageUrl: r.image_url ?? null,
        sku: r.sku,
        fromPrice: Number(r.from_price),
    });
    return {
        pairs: rows.filter(r => r.paired).map(toCard),
        products: rows.filter(r => !r.paired).slice(0, limit).map(toCard),
    };
}

/* ---------- Admin ---------- */

async function loadPairs(db, productId) {
    const { rows } = await db.query(
        `SELECT p.id, p.name, p.is_active AS "isActive" FROM product_pairs pp
           JOIN products p ON p.id = pp.paired_product_id
          WHERE pp.product_id = $1 ORDER BY pp.sort_order, p.name`,
        [productId]
    );
    return { pairs: rows };
}

/** The picked products, and every product that could be picked. */
export async function getProductPairs({ actor, productId }) {
    await assertActiveAdmin(actor);
    if (!UUID_RE.test(String(productId || ''))) throw fail(404, 'NOT_FOUND', 'Product not found.');
    const { rows } = await query(
        `SELECT id, name FROM products WHERE is_active = TRUE AND id <> $1 ORDER BY name, id`, [productId]);
    return { ...(await loadPairs({ query }, productId)), choices: rows };
}

/** Replaces the whole list, in the given order. */
export async function setProductPairs({ actor, productId, ids }) {
    await assertActiveAdmin(actor);
    if (!UUID_RE.test(String(productId || ''))) throw fail(404, 'NOT_FOUND', 'Product not found.');
    if (!Array.isArray(ids) || ids.length > MAX_PAIRS || !ids.every(x => UUID_RE.test(String(x)))
        || new Set(ids).size !== ids.length || ids.includes(productId)) {
        throw fail(400, 'VALIDATION', `Choose up to ${MAX_PAIRS} different products.`);
    }
    return withTransaction(async client => {
        const product = await client.query(`SELECT id FROM products WHERE id = $1 FOR UPDATE`, [productId]);
        if (!product.rows.length) throw fail(404, 'NOT_FOUND', 'Product not found.');
        const found = await client.query(`SELECT id FROM products WHERE id = ANY($1::uuid[])`, [ids]);
        if (found.rows.length !== ids.length) throw fail(400, 'VALIDATION', 'One of those products no longer exists.');
        await client.query(`DELETE FROM product_pairs WHERE product_id = $1`, [productId]);
        for (const [order, id] of ids.entries()) {
            await client.query(`INSERT INTO product_pairs (product_id, paired_product_id, sort_order) VALUES ($1, $2, $3)`, [productId, id, order]);
        }
        await client.query(
            `INSERT INTO admin_audit_logs (admin_user_id, action, entity_type, entity_id, details)
             VALUES ($1, 'product.pairs_updated', 'product', $2, $3::jsonb)`,
            [actor.id, productId, JSON.stringify({ pairs: ids })]
        );
        return loadPairs(client, productId);
    });
}
