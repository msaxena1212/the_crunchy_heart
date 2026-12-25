import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { query } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { assertActiveAdmin } from './admin-refund.service.js';
import { normalizePhone } from './customer-auth.service.js';
import { detectMedia } from './product-media.service.js';

/*
|--------------------------------------------------------------------------
| Product reviews (verified buyers only)
|--------------------------------------------------------------------------
| A customer can review a product only if one of their own orders containing it
| was dispatched at least REVIEW_DELAY_DAYS ago (the store has no "delivered"
| status, so dispatch plus the shortest delivery time stands in for it).
| One review per customer per product; editing it sends it back for approval.
| Nothing is public, and nothing counts towards the rating, until approved.
|--------------------------------------------------------------------------
*/

export const REVIEW_DELAY_DAYS = 3;
export const REVIEW_LIMITS = Object.freeze({ title: 120, text: 2000, minText: 10, photos: 3, photoBytes: 2 * 1024 * 1024 });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHOTO_PREFIX = '/media/reviews/';
const photoDirectory = () => path.join(env.mediaDir, 'reviews');
/** A review's photos as a JSON array, oldest first. */
const PHOTOS = `(SELECT COALESCE(json_agg(json_build_object('id', ri.id, 'url', ri.image_url) ORDER BY ri.created_at, ri.id), '[]'::json)
                   FROM review_images ri WHERE ri.review_id = r.id) AS photos`;
const STATUSES = ['pending', 'approved', 'rejected'];

const fail = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });

/** Orders by this customer, containing a product, dispatched long enough ago to have arrived. */
const ELIGIBLE_ORDERS = `
    FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    JOIN product_variants v ON v.id = oi.variant_id
    JOIN products p ON p.id = v.product_id
   WHERE (o.customer_id = $1 OR ($2::text IS NOT NULL AND o.phone = $2))
     AND (
         o.status = 'delivered'
         OR (o.status = 'dispatched' AND EXISTS (
             SELECT 1 FROM order_status_history h
              WHERE h.order_id = o.id AND h.status = 'dispatched'
                AND h.created_at <= NOW() - make_interval(days => ${REVIEW_DELAY_DAYS})
         ))
     )`;

function phoneOf(customer) {
    try {
        return customer.phone ? normalizePhone(customer.phone) : null;
    } catch {
        return null;
    }
}

/** "Asha Verma" -> "Asha V." so a full name is never published. */
export function publicAuthorName(name) {
    const parts = String(name || '').replace(/[<>]/g, '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length || ['Customer', 'Crunch Lover'].includes(parts.join(' '))) return 'Verified buyer';
    const last = parts.length > 1 ? ` ${[...parts[parts.length - 1]][0].toUpperCase()}.` : '';
    return `${parts[0].slice(0, 40)}${last}`;
}

function normaliseInput(input) {
    const rating = Number(input?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        throw fail(400, 'INVALID_RATING', 'Choose a rating from 1 to 5 stars.');
    }
    const title = String(input?.title ?? '').trim();
    const text = String(input?.text ?? '').trim();
    if (title.length > REVIEW_LIMITS.title) {
        throw fail(400, 'INVALID_REVIEW', `The title can be at most ${REVIEW_LIMITS.title} characters.`);
    }
    if (text.length < REVIEW_LIMITS.minText || text.length > REVIEW_LIMITS.text) {
        throw fail(400, 'INVALID_REVIEW', `Write between ${REVIEW_LIMITS.minText} and ${REVIEW_LIMITS.text} characters.`);
    }
    return { rating, title: title || null, text };
}

/* ---------- Public ---------- */

export async function getReviewSummary(productId) {
    const { rows } = await query(
        `SELECT rating, COUNT(*)::int AS n FROM reviews
          WHERE product_id = $1 AND status = 'approved' GROUP BY rating`,
        [productId]
    );
    const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of rows) breakdown[r.rating] = r.n;
    const count = Object.values(breakdown).reduce((a, b) => a + b, 0);
    const sum = Object.entries(breakdown).reduce((a, [stars, n]) => a + Number(stars) * n, 0);
    return { count, average: count ? Math.round((sum / count) * 10) / 10 : null, breakdown };
}

export async function getPublicReviews({ slug, limit = 10, offset = 0 }) {
    const product = await query(`SELECT id FROM products WHERE slug = $1 AND is_active = TRUE`, [slug]);
    if (!product.rows.length) throw fail(404, 'NOT_FOUND', 'Product not found.');
    const productId = product.rows[0].id;
    const take = Math.min(Math.max(Number.parseInt(limit, 10) || 10, 1), 50);
    const skip = Math.min(Math.max(Number.parseInt(offset, 10) || 0, 0), 10000);
    const [summary, list] = await Promise.all([
        getReviewSummary(productId),
        query(
            `SELECT r.id, r.rating, r.title, r.review_text, r.author_name, r.is_verified_purchase, r.created_at, ${PHOTOS}
               FROM reviews r WHERE r.product_id = $1 AND r.status = 'approved'
              ORDER BY r.created_at DESC, r.id LIMIT $2 OFFSET $3`,
            [productId, take, skip]
        ),
    ]);
    return {
        summary,
        reviews: list.rows.map(r => ({
            id: r.id,
            rating: r.rating,
            title: r.title,
            text: r.review_text,
            author: r.author_name || 'Verified buyer',
            verified: r.is_verified_purchase,
            photos: r.photos.map(x => x.url),
            createdAt: r.created_at,
        })),
    };
}

/* ---------- Signed-in customer ---------- */

/** Products this customer may review, each with their existing review if there is one. */
export async function getReviewableProducts(customer) {
    const { rows } = await query(
        `SELECT e.product_id, e.name, e.slug, r.rating, r.title, r.review_text, r.status, ${PHOTOS}
           FROM (SELECT DISTINCT p.id AS product_id, p.name, p.slug ${ELIGIBLE_ORDERS} AND p.is_active = TRUE) e
           LEFT JOIN reviews r ON r.product_id = e.product_id AND r.customer_id = $1
          ORDER BY e.name`,
        [customer.id, phoneOf(customer)]
    );
    return rows.map(r => ({
        productId: r.product_id,
        name: r.name,
        slug: r.slug,
        review: r.status ? { rating: r.rating, title: r.title, text: r.review_text, status: r.status, photos: r.photos } : null,
    }));
}

export async function submitReview({ customer, input }) {
    const productId = String(input?.productId ?? '');
    if (!UUID_RE.test(productId)) throw fail(404, 'NOT_FOUND', 'Product not found.');
    const { rating, title, text } = normaliseInput(input);

    const order = await query(
        `SELECT o.id ${ELIGIBLE_ORDERS} AND p.id = $3 ORDER BY o.created_at DESC LIMIT 1`,
        [customer.id, phoneOf(customer), productId]
    );
    if (!order.rows.length) {
        throw fail(403, 'NOT_A_VERIFIED_BUYER', 'You can review a product once your order for it has been delivered.');
    }

    const { rows } = await query(
        `INSERT INTO reviews (product_id, customer_id, order_id, rating, title, review_text, author_name, is_verified_purchase, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, 'pending')
         ON CONFLICT (product_id, customer_id) WHERE customer_id IS NOT NULL
         DO UPDATE SET rating = EXCLUDED.rating, title = EXCLUDED.title, review_text = EXCLUDED.review_text,
                       author_name = EXCLUDED.author_name, order_id = EXCLUDED.order_id, status = 'pending',
                       moderated_by = NULL, moderated_at = NULL, updated_at = NOW()
         RETURNING id, status`,
        [productId, customer.id, order.rows[0].id, rating, title, text, publicAuthorName(customer.name)]
    );
    return { reviewId: rows[0].id, status: rows[0].status };
}

/** Adds one photo to the customer's own review and sends the review back for approval. */
export async function addReviewPhoto({ customer, productId, buffer }) {
    const kind = detectMedia(buffer);
    if (kind?.type !== 'image') throw fail(400, 'INVALID_PHOTO', 'Photos must be JPG, PNG or WebP.');
    if (buffer.length > REVIEW_LIMITS.photoBytes) throw fail(413, 'PHOTO_TOO_LARGE', 'Each photo can be at most 2 MB.');
    if (!UUID_RE.test(String(productId || ''))) throw fail(404, 'NOT_FOUND', 'Product not found.');

    const fileName = `${randomUUID()}.${kind.ext}`;
    const filePath = path.join(photoDirectory(), fileName);
    try {
        return await withTransaction(async client => {
            const review = await client.query(
                `SELECT id FROM reviews WHERE product_id = $1 AND customer_id = $2 FOR UPDATE`, [productId, customer.id]);
            if (!review.rows.length) throw fail(404, 'NOT_FOUND', 'Write your review first, then add photos.');
            const reviewId = review.rows[0].id;
            const count = await client.query(`SELECT COUNT(*)::int AS n FROM review_images WHERE review_id = $1`, [reviewId]);
            if (count.rows[0].n >= REVIEW_LIMITS.photos) {
                throw fail(409, 'PHOTO_LIMIT', `A review can have at most ${REVIEW_LIMITS.photos} photos.`);
            }
            await mkdir(photoDirectory(), { recursive: true });
            await writeFile(filePath, buffer, { mode: 0o644 });
            const { rows } = await client.query(
                `INSERT INTO review_images (review_id, image_url) VALUES ($1, $2) RETURNING id, image_url AS url`,
                [reviewId, PHOTO_PREFIX + fileName]);
            await client.query(
                `UPDATE reviews SET status = 'pending', moderated_by = NULL, moderated_at = NULL, updated_at = clock_timestamp() WHERE id = $1`,
                [reviewId]);
            return { photo: rows[0] };
        });
    } catch (error) {
        await unlink(filePath).catch(() => {});
        throw error;
    }
}

export async function deleteReviewPhoto({ customer, photoId }) {
    if (!UUID_RE.test(String(photoId || ''))) throw fail(404, 'NOT_FOUND', 'Photo not found.');
    const { rows } = await query(
        `DELETE FROM review_images ri USING reviews r
          WHERE ri.id = $1 AND r.id = ri.review_id AND r.customer_id = $2 RETURNING ri.image_url`,
        [photoId, customer.id]
    );
    if (!rows.length) throw fail(404, 'NOT_FOUND', 'Photo not found.');
    if (rows[0].image_url.startsWith(PHOTO_PREFIX)) {
        await unlink(path.join(photoDirectory(), path.basename(rows[0].image_url))).catch(() => {});
    }
    return {};
}

/* ---------- Admin moderation ---------- */

export async function listReviewsAdmin({ actor, status = 'pending', limit = 100 }) {
    await assertActiveAdmin(actor);
    const wanted = STATUSES.includes(status) ? status : 'pending';
    const take = Math.min(Math.max(Number.parseInt(limit, 10) || 100, 1), 200);
    const [list, counts] = await Promise.all([
        query(
            `SELECT r.id, r.rating, r.title, r.review_text, r.author_name, r.status, r.created_at, r.updated_at, ${PHOTOS},
                    p.name AS product_name, p.slug AS product_slug, o.order_number
               FROM reviews r
               JOIN products p ON p.id = r.product_id
               LEFT JOIN orders o ON o.id = r.order_id
              WHERE r.status = $1 ORDER BY r.updated_at DESC LIMIT $2`,
            [wanted, take]
        ),
        query(`SELECT status, COUNT(*)::int AS n FROM reviews GROUP BY status`),
    ]);
    return {
        reviews: list.rows.map(r => ({
            id: r.id,
            rating: r.rating,
            title: r.title,
            text: r.review_text,
            author: r.author_name || 'Verified buyer',
            status: r.status,
            photos: r.photos.map(x => x.url),
            productName: r.product_name,
            productSlug: r.product_slug,
            orderNumber: r.order_number,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
        })),
        counts: Object.fromEntries(STATUSES.map(s => [s, counts.rows.find(c => c.status === s)?.n ?? 0])),
    };
}

/** Approve or reject only: the wording and rating are the customer's and cannot be edited here. */
export async function moderateReview({ actor, reviewId, status, updatedAt }) {
    await assertActiveAdmin(actor);
    if (!UUID_RE.test(String(reviewId || ''))) throw fail(404, 'NOT_FOUND', 'Review not found.');
    if (!['approved', 'rejected'].includes(status)) throw fail(400, 'VALIDATION', 'Status must be approved or rejected.');
    const seen = new Date(updatedAt ?? NaN);
    if (Number.isNaN(seen.getTime())) throw fail(400, 'VALIDATION', 'Reload the list and try again.');
    return withTransaction(async client => {
        const { rows } = await client.query(
            `UPDATE reviews SET status = $2, moderated_by = $3, moderated_at = NOW()
              WHERE id = $1 AND date_trunc('milliseconds', updated_at) = $4::timestamptz
              RETURNING id, status, rating, product_id`,
            [reviewId, status, actor.id, seen]
        );
        // The customer may have edited it since the list was loaded: never approve wording nobody read.
        if (!rows.length) throw fail(409, 'CONFLICT', 'This review changed or was removed. Reload the list and check it again.');
        await client.query(
            `INSERT INTO admin_audit_logs (admin_user_id, action, entity_type, entity_id, details)
             VALUES ($1, $2, 'review', $3, $4::jsonb)`,
            [actor.id, `review.${status}`, reviewId, JSON.stringify({ rating: rows[0].rating, productId: rows[0].product_id })]
        );
        return { reviewId: rows[0].id, status: rows[0].status };
    });
}
