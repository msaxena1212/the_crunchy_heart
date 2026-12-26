import { query } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { validateCouponInput } from './coupon.service.js';
import { assertActiveAdmin } from './admin-refund.service.js';

/*
|--------------------------------------------------------------------------
| Admin modules: dashboard, catalogue, inventory, coupons, customers,
| analytics status, and social media drafts
|--------------------------------------------------------------------------
| Read endpoints return identifiers, names, counts, and statuses. Credentials are never returned:
| integration status reports which configuration NAMES are present, never their values.
| Social posts: see social-publishing.service.js (review -> approve -> scheduled publish).
|--------------------------------------------------------------------------
*/

import { SOCIAL_PLATFORMS } from './social-publishing.service.js';
import { platformStatus } from './social-platforms.js';

export { SOCIAL_PLATFORMS };

// Environment names each integration needs. Only presence is reported.
const INTEGRATION_ENV = Object.freeze({
    analytics: ['GA_PROPERTY_ID', 'GOOGLE_APPLICATION_CREDENTIALS'],
});

function integrationStatus(names) {
    const missing = names.filter(name => !process.env[name] || !String(process.env[name]).trim());
    return { connected: missing.length === 0, missingConfig: missing };
}

const toNumber = value => Number(value || 0);

export async function dashboardSummary({ actor }) {
    await assertActiveAdmin(actor);

    const orders = await query(
        `SELECT
            COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 day')::int AS orders_24h,
            COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '7 days')::int AS orders_7d,
            COUNT(*)::int AS orders_total,
            COALESCE(SUM(total_amount) FILTER (
                WHERE payment_status = 'paid' AND created_at > NOW() - INTERVAL '30 days'
            ), 0) AS paid_revenue_30d,
            COUNT(*) FILTER (
                WHERE payment_method = 'ONLINE' AND payment_status <> 'paid' AND status NOT IN ('cancelled', 'returned')
            )::int AS awaiting_online_payment
         FROM orders`
    );

    const attention = await query(
        `SELECT
            (SELECT COUNT(*)::int FROM payments
               WHERE gateway_status IN ('ATTEMPT_INITIATED', 'GATEWAY_AMBIGUOUS_TIMEOUT')
                  OR (gateway_status = 'CASHFREE_PENDING' AND provider_order_id IS NULL)) AS payments_to_review,
            (SELECT COUNT(*)::int FROM refunds
               WHERE status IN ('manual_review', 'reconciliation_required')) AS refund_exceptions,
            (SELECT COUNT(*)::int FROM inventory i
               JOIN product_variants v ON v.id = i.variant_id
               WHERE v.is_active AND (i.quantity_on_hand - i.quantity_reserved) <= i.reorder_level) AS low_stock_variants,
            (SELECT COUNT(*)::int FROM coupons WHERE is_active) AS active_coupons,
            (SELECT COUNT(*)::int FROM products WHERE is_active) AS active_products`
    );

    const row = orders.rows[0];
    const flags = attention.rows[0];
    return {
        orders: {
            last24Hours: row.orders_24h,
            last7Days: row.orders_7d,
            total: row.orders_total,
            awaitingOnlinePayment: row.awaiting_online_payment,
        },
        revenue: { paidLast30Days: toNumber(row.paid_revenue_30d) },
        attention: {
            paymentsToReview: flags.payments_to_review,
            refundExceptions: flags.refund_exceptions,
            lowStockVariants: flags.low_stock_variants,
        },
        catalogue: { activeProducts: flags.active_products, activeCoupons: flags.active_coupons },
    };
}

export async function listProducts({ actor, search = '', limit = 100, category = '' }) {
    await assertActiveAdmin(actor);
    const cappedLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
    const term = `%${String(search || '').trim()}%`;
    const categorySlug = String(category || '').trim() || null;

    let result;
    try {
        result = await query(
            `SELECT p.id, p.name, p.slug, p.brand, p.is_active, p.is_featured, p.publication_status, p.updated_at,
                    c.name AS category_name, c.slug AS category_slug,
                    sc.name AS subcategory_name,
                    img.image_url,
                    COUNT(v.id)::int AS variant_count,
                    MIN(v.selling_price) FILTER (WHERE v.is_active) AS min_price,
                    COALESCE(SUM(i.quantity_on_hand - i.quantity_reserved), 0)::int AS available_units
             FROM products p
             LEFT JOIN categories c ON c.id = p.category_id
             LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
             LEFT JOIN LATERAL (
                 SELECT pi.image_url FROM product_images pi
                 WHERE pi.product_id = p.id AND pi.media_type = 'image' AND pi.variant_id IS NULL
                 ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1
             ) img ON TRUE
             LEFT JOIN product_variants v ON v.product_id = p.id
             LEFT JOIN inventory i ON i.variant_id = v.id
             WHERE ($1 = '%%' OR p.name ILIKE $1 OR p.slug ILIKE $1)
               AND ($3::text IS NULL OR c.slug = $3)
             GROUP BY p.id, c.name, c.slug, c.sort_order, sc.name, img.image_url
             ORDER BY c.sort_order ASC NULLS LAST, p.sort_order ASC, p.name ASC
             LIMIT $2`,
            [term, cappedLimit, categorySlug]
        );
    } catch {
        result = await query(
            `SELECT p.id, p.name, p.slug, p.brand, p.is_active, p.is_featured, p.updated_at,
                    c.name AS category_name, c.slug AS category_slug,
                    sc.name AS subcategory_name,
                    img.image_url,
                    COUNT(v.id)::int AS variant_count,
                    MIN(v.selling_price) FILTER (WHERE v.is_active) AS min_price,
                    COALESCE(SUM(i.quantity_on_hand - i.quantity_reserved), 0)::int AS available_units
             FROM products p
             LEFT JOIN categories c ON c.id = p.category_id
             LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
             LEFT JOIN LATERAL (
                 SELECT pi.image_url FROM product_images pi
                 WHERE pi.product_id = p.id AND pi.media_type = 'image' AND pi.variant_id IS NULL
                 ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1
             ) img ON TRUE
             LEFT JOIN product_variants v ON v.product_id = p.id
             LEFT JOIN inventory i ON i.variant_id = v.id
             WHERE ($1 = '%%' OR p.name ILIKE $1 OR p.slug ILIKE $1)
               AND ($3::text IS NULL OR c.slug = $3)
             GROUP BY p.id, c.name, c.slug, c.sort_order, sc.name, img.image_url
             ORDER BY c.sort_order ASC NULLS LAST, p.sort_order ASC, p.name ASC
             LIMIT $2`,
            [term, cappedLimit, categorySlug]
        );
    }

    return {
        products: result.rows.map(row => ({
            id: row.id,
            name: row.name,
            slug: row.slug,
            brand: row.brand,
            category: row.category_name,
            categorySlug: row.category_slug,
            subcategory: row.subcategory_name,
            imageUrl: row.image_url,
            isActive: row.is_active,
            isFeatured: row.is_featured,
            publicationStatus: row.publication_status || (row.is_active ? 'active' : 'draft'),
            variantCount: row.variant_count,
            fromPrice: row.min_price === null ? null : toNumber(row.min_price),
            availableUnits: row.available_units,
            updatedAt: row.updated_at,
        })),
    };
}

export async function listInventory({ actor, lowStockOnly = false, limit = 200 }) {
    await assertActiveAdmin(actor);
    const cappedLimit = Math.min(Math.max(Number(limit) || 200, 1), 500);

    const result = await query(
        `SELECT v.id, v.sku, v.variant_name, v.is_active, p.name AS product_name,
                i.quantity_on_hand, i.quantity_reserved, i.reorder_level,
                (i.quantity_on_hand - i.quantity_reserved) AS available
         FROM inventory i
         JOIN product_variants v ON v.id = i.variant_id
         JOIN products p ON p.id = v.product_id
         WHERE ($1::boolean = FALSE OR (i.quantity_on_hand - i.quantity_reserved) <= i.reorder_level)
         ORDER BY available ASC, p.name ASC
         LIMIT $2`,
        [Boolean(lowStockOnly), cappedLimit]
    );

    return {
        variants: result.rows.map(row => ({
            id: row.id,
            sku: row.sku,
            productName: row.product_name,
            variantName: row.variant_name,
            isActive: row.is_active,
            onHand: row.quantity_on_hand,
            reserved: row.quantity_reserved,
            available: row.available,
            reorderLevel: row.reorder_level,
            lowStock: row.available <= row.reorder_level,
        })),
    };
}

export async function listCoupons({ actor, limit = 200 }) {
    await assertActiveAdmin(actor);
    const cappedLimit = Math.min(Math.max(Number(limit) || 200, 1), 500);

    const result = await query(
        `SELECT id, code, description, discount_type, discount_value, minimum_order_value,
                maximum_discount, usage_limit, usage_count, per_customer_limit,
                starts_at, expires_at, is_active, first_order_only, created_at
         FROM coupons
         ORDER BY created_at DESC
         LIMIT $1`,
        [cappedLimit]
    );

    return {
        coupons: result.rows.map(row => ({
            id: row.id,
            code: row.code,
            description: row.description,
            discountType: row.discount_type,
            discountValue: toNumber(row.discount_value),
            minimumOrderValue: toNumber(row.minimum_order_value),
            maximumDiscount: row.maximum_discount === null ? null : toNumber(row.maximum_discount),
            usageLimit: row.usage_limit,
            usageCount: row.usage_count,
            perCustomerLimit: row.per_customer_limit,
            startsAt: row.starts_at,
            expiresAt: row.expires_at,
            isActive: row.is_active,
            firstOrderOnly: row.first_order_only,
        })),
    };
}

const COUPON_COLUMNS = {
    code: 'code',
    description: 'description',
    discountType: 'discount_type',
    discountValue: 'discount_value',
    minimumOrderValue: 'minimum_order_value',
    maximumDiscount: 'maximum_discount',
    usageLimit: 'usage_limit',
    perCustomerLimit: 'per_customer_limit',
    startsAt: 'starts_at',
    expiresAt: 'expires_at',
    isActive: 'is_active',
    firstOrderOnly: 'first_order_only',
};

function couponAudit(client, actor, action, couponId, details) {
    return client.query(
        `INSERT INTO admin_audit_logs (admin_user_id, action, entity_type, entity_id, details)
         VALUES ($1, $2, 'coupon', $3, $4::jsonb)`,
        [actor.id, action, String(couponId), JSON.stringify(details || {})]
    );
}

function mapCouponWriteError(error) {
    if (error.code === '23505') {
        const conflict = new Error('A coupon with this code already exists.');
        conflict.statusCode = 409;
        conflict.code = 'COUPON_CODE_EXISTS';
        return conflict;
    }
    return error;
}

export async function createCoupon({ actor, input }) {
    await assertActiveAdmin(actor);
    const data = validateCouponInput(input || {});
    const entries = Object.entries(data);
    const columns = entries.map(([key]) => COUPON_COLUMNS[key]);
    const values = entries.map(([, value]) => value);

    return withTransaction(async client => {
        let created;
        try {
            created = await client.query(
                `INSERT INTO coupons (${columns.join(', ')})
                 VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')})
                 RETURNING id, code`,
                values
            );
        } catch (error) {
            throw mapCouponWriteError(error);
        }
        await couponAudit(client, actor, 'COUPON_CREATED', created.rows[0].id, { code: created.rows[0].code, ...data });
        return { couponId: created.rows[0].id, code: created.rows[0].code };
    });
}

export async function updateCoupon({ actor, couponId, input }) {
    await assertActiveAdmin(actor);
    if (!/^[0-9a-f-]{36}$/i.test(String(couponId || ''))) {
        const error = new Error('A valid coupon id is required.');
        error.statusCode = 400;
        throw error;
    }
    const data = validateCouponInput(input || {}, { partial: true });
    const entries = Object.entries(data);
    if (!entries.length) {
        const error = new Error('Nothing to update.');
        error.statusCode = 400;
        throw error;
    }

    return withTransaction(async client => {
        const sets = entries.map(([key], i) => `${COUPON_COLUMNS[key]} = $${i + 1}`);
        let updated;
        try {
            updated = await client.query(
                `UPDATE coupons SET ${sets.join(', ')}, updated_at = NOW()
                 WHERE id = $${entries.length + 1} RETURNING id, code`,
                [...entries.map(([, value]) => value), couponId]
            );
        } catch (error) {
            throw mapCouponWriteError(error);
        }
        if (!updated.rows.length) {
            const error = new Error('Coupon not found.');
            error.statusCode = 404;
            throw error;
        }
        await couponAudit(client, actor, 'COUPON_UPDATED', couponId, data);
        return { couponId, code: updated.rows[0].code };
    });
}

export async function listCustomers({ actor, search = '', limit = 100 }) {
    await assertActiveAdmin(actor);
    const cappedLimit = Math.min(Math.max(Number(limit) || 100, 1), 200);
    const term = `%${String(search || '').trim()}%`;

    // Customers are derived from orders. Only checkout details are used, never sessions or tokens.
    const result = await query(
        `SELECT phone,
                (ARRAY_AGG(customer_name ORDER BY created_at DESC))[1] AS customer_name,
                (ARRAY_AGG(email ORDER BY created_at DESC) FILTER (WHERE email IS NOT NULL))[1] AS email,
                COUNT(*)::int AS order_count,
                COALESCE(SUM(total_amount) FILTER (WHERE payment_status = 'paid'), 0) AS paid_total,
                MAX(created_at) AS last_order_at
         FROM orders
         WHERE phone IS NOT NULL
           AND ($1 = '%%' OR customer_name ILIKE $1 OR phone ILIKE $1 OR email ILIKE $1)
         GROUP BY phone
         ORDER BY MAX(created_at) DESC
         LIMIT $2`,
        [term, cappedLimit]
    );

    return {
        customers: result.rows.map(row => ({
            phone: row.phone,
            name: row.customer_name,
            email: row.email,
            orderCount: row.order_count,
            paidTotal: toNumber(row.paid_total),
            lastOrderAt: row.last_order_at,
        })),
    };
}

export async function integrationsStatus({ actor }) {
    await assertActiveAdmin(actor);
    return {
        analytics: integrationStatus(INTEGRATION_ENV.analytics),
        socialAccounts: Object.fromEntries(
            SOCIAL_PLATFORMS.map(platform => [platform, platformStatus(platform)])
        ),
    };
}

// Social drafts, approval and publishing live in social-publishing.service.js.
export {
    listSocialDrafts,
    createSocialDraft,
    updateSocialDraft,
    publishSocialDraft,
    approveSocialDraft,
    rejectSocialDraft,
    unscheduleSocialDraft,
    uploadSocialMediaAdmin,
} from './social-publishing.service.js';
