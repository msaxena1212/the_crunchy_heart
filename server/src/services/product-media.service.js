import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { query } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { assertActiveAdmin } from './admin-refund.service.js';
import { env } from '../config/env.js';

/*
|--------------------------------------------------------------------------
| Product media (images and videos)
|--------------------------------------------------------------------------
| Up to 6 items per product. Images up to 2 MB, videos up to 6 MB, 20 MB in total.
| The file type is decided from the file's first bytes, never from its name or the
| Content-Type header alone, so a renamed file cannot slip through.
| Files are stored under MEDIA_DIR/products and served at /media/products/<file>.
| The first image in the order is the product's main image (cards, cart, search).
| Each variant can also have its own set (same limits per set). The product page shows a
| variant's own set when it has one, otherwise the shared product set.
|--------------------------------------------------------------------------
*/

export const MEDIA_LIMITS = Object.freeze({
    maxItems: 6,
    maxImageBytes: 2 * 1024 * 1024,
    maxVideoBytes: 6 * 1024 * 1024,
    maxTotalBytes: 20 * 1024 * 1024,
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC_PREFIX = '/media/products/';

const fail = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });
const badRequest = message => fail(400, 'VALIDATION', message);
const notFound = message => fail(404, 'NOT_FOUND', message);
const tooLarge = message => fail(413, 'MEDIA_TOO_LARGE', message);

const mb = bytes => `${(bytes / (1024 * 1024)).toFixed(bytes % (1024 * 1024) ? 1 : 0)} MB`;

function assertUuid(value, label) {
    if (!UUID_RE.test(String(value || ''))) throw notFound(`${label} not found.`);
    return String(value);
}

export function mediaDirectory() {
    return path.join(env.mediaDir, 'products');
}

/** Identify the file from its first bytes. Returns null for anything not allowed. */
export function detectMedia(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
    const b = buffer;
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image', mime: 'image/jpeg', ext: 'jpg' };
    if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        return { type: 'image', mime: 'image/png', ext: 'png' };
    }
    if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
        return { type: 'image', mime: 'image/webp', ext: 'webp' };
    }
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
        return { type: 'video', mime: 'video/webm', ext: 'webm' };
    }
    if (b.toString('ascii', 4, 8) === 'ftyp') {
        const brand = b.toString('ascii', 8, 12);
        if (brand === 'qt  ') return { type: 'unsupported-mov' };
        return { type: 'video', mime: 'video/mp4', ext: 'mp4' };
    }
    return null;
}

function toMedia(row) {
    return {
        id: row.id,
        url: row.image_url,
        type: row.media_type || 'image',
        mimeType: row.mime_type || null,
        sizeBytes: row.size_bytes === null || row.size_bytes === undefined ? null : Number(row.size_bytes),
        isPrimary: row.is_primary,
        sortOrder: row.sort_order,
        altText: row.alt_text,
    };
}

async function loadMedia(db, productId, variantId = null) {
    const { rows } = await db.query(
        `SELECT id, image_url, media_type, mime_type, size_bytes, is_primary, sort_order, alt_text
           FROM product_images
          WHERE product_id = $1 AND variant_id IS NOT DISTINCT FROM $2::uuid
          ORDER BY sort_order ASC, created_at ASC`,
        [productId, variantId]
    );
    const items = rows.map(toMedia);
    const totalBytes = items.reduce((sum, m) => sum + (m.sizeBytes || 0), 0);
    return { media: items, totalBytes, limits: MEDIA_LIMITS };
}

/** Renumber 0..n-1 in the given order and mark the first image as the main one. */
async function normalise(client, productId, variantId, orderedIds) {
    const { rows } = await client.query(
        `SELECT id, media_type FROM product_images WHERE product_id = $1 AND variant_id IS NOT DISTINCT FROM $2::uuid`,
        [productId, variantId]
    );
    const typeById = new Map(rows.map(r => [r.id, r.media_type || 'image']));
    const ids = orderedIds.filter(id => typeById.has(id));
    const primaryId = ids.find(id => typeById.get(id) === 'image') || null;
    for (let i = 0; i < ids.length; i += 1) {
        await client.query(
            `UPDATE product_images SET sort_order = $2, is_primary = $3 WHERE id = $1`,
            [ids[i], i, ids[i] === primaryId]
        );
    }
}

async function lockProduct(client, productId) {
    const { rows } = await client.query(`SELECT id, name FROM products WHERE id = $1 FOR UPDATE`, [productId]);
    if (!rows.length) throw notFound('Product not found.');
    return rows[0];
}

/** Null for the shared product set, else a variant that must belong to this product. */
async function resolveVariant(db, productId, variantId) {
    if (!variantId) return null;
    const id = assertUuid(variantId, 'Variant');
    const { rows } = await db.query(`SELECT 1 FROM product_variants WHERE id = $1 AND product_id = $2`, [id, productId]);
    if (!rows.length) throw notFound('Variant not found.');
    return id;
}

const audit = (client, actor, action, productId, details) =>
    client.query(
        `INSERT INTO admin_audit_logs (admin_user_id, action, entity_type, entity_id, details)
         VALUES ($1, $2, 'product', $3, $4::jsonb)`,
        [actor.id, action, productId, JSON.stringify(details || {})]
    );

export async function listProductMedia({ actor, productId, variantId = null }) {
    await assertActiveAdmin(actor);
    const id = assertUuid(productId, 'Product');
    const { rows } = await query(`SELECT 1 FROM products WHERE id = $1`, [id]);
    if (!rows.length) throw notFound('Product not found.');
    return loadMedia({ query }, id, await resolveVariant({ query }, id, variantId));
}

export async function uploadProductMedia({ actor, productId, variantId = null, buffer }) {
    await assertActiveAdmin(actor);
    const id = assertUuid(productId, 'Product');

    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw badRequest('No file was received. Choose an image or video and try again.');
    }
    const kind = detectMedia(buffer);
    if (kind?.type === 'unsupported-mov') {
        throw badRequest('MOV (iPhone) videos are not supported. Export the video as MP4 and upload that.');
    }
    if (!kind) {
        throw badRequest('Only JPG, PNG or WebP images and MP4 or WebM videos can be uploaded.');
    }
    const limit = kind.type === 'image' ? MEDIA_LIMITS.maxImageBytes : MEDIA_LIMITS.maxVideoBytes;
    if (buffer.length > limit) {
        throw tooLarge(`This ${kind.type} is ${mb(buffer.length)}. ${kind.type === 'image' ? 'Images' : 'Videos'} can be at most ${mb(limit)}.`);
    }

    const dir = mediaDirectory();
    await mkdir(dir, { recursive: true });
    const fileName = `${id}-${randomUUID()}.${kind.ext}`;
    const filePath = path.join(dir, fileName);
    await writeFile(filePath, buffer, { mode: 0o644 });

    try {
        return await withTransaction(async client => {
            const product = await lockProduct(client, id);
            const vid = await resolveVariant(client, id, variantId);
            const current = await loadMedia(client, id, vid);
            if (current.media.length >= MEDIA_LIMITS.maxItems) {
                throw fail(409, 'MEDIA_LIMIT', `A product can have at most ${MEDIA_LIMITS.maxItems} images and videos. Remove one first.`);
            }
            if (current.totalBytes + buffer.length > MEDIA_LIMITS.maxTotalBytes) {
                throw tooLarge(
                    `Adding this file would bring the total to ${mb(current.totalBytes + buffer.length)}. The limit is ${mb(MEDIA_LIMITS.maxTotalBytes)} per product.`
                );
            }
            const inserted = await client.query(
                `INSERT INTO product_images
                    (product_id, image_url, alt_text, image_type, sort_order, is_primary, media_type, mime_type, size_bytes, storage_key, variant_id)
                 VALUES ($1, $2, $3, 'product', $4, FALSE, $5, $6, $7, $8, $9)
                 RETURNING id`,
                [id, PUBLIC_PREFIX + fileName, `${product.name} by The Crunchy Heart`, current.media.length,
                    kind.type, kind.mime, buffer.length, fileName, vid]
            );
            await normalise(client, id, vid, [...current.media.map(m => m.id), inserted.rows[0].id]);
            await audit(client, actor, 'product.media_added', id, { mediaId: inserted.rows[0].id, variantId: vid, type: kind.type, sizeBytes: buffer.length });
            return loadMedia(client, id, vid);
        });
    } catch (error) {
        await unlink(filePath).catch(() => {});
        throw error;
    }
}

export async function deleteProductMedia({ actor, productId, variantId = null, mediaId }) {
    await assertActiveAdmin(actor);
    const id = assertUuid(productId, 'Product');
    const mid = assertUuid(mediaId, 'Media');
    let storageKey = null;
    const result = await withTransaction(async client => {
        await lockProduct(client, id);
        const vid = await resolveVariant(client, id, variantId);
        const { rows } = await client.query(
            `DELETE FROM product_images WHERE id = $1 AND product_id = $2 AND variant_id IS NOT DISTINCT FROM $3::uuid RETURNING storage_key, image_url`,
            [mid, id, vid]
        );
        if (!rows.length) throw notFound('Media not found.');
        storageKey = rows[0].storage_key;
        const remaining = await loadMedia(client, id, vid);
        await normalise(client, id, vid, remaining.media.map(m => m.id));
        await audit(client, actor, 'product.media_removed', id, { mediaId: mid, variantId: vid, url: rows[0].image_url });
        return loadMedia(client, id, vid);
    });
    // Only files this feature uploaded are removed from disk; assets/... and https links are left alone.
    if (storageKey && /^[0-9a-f-]+\.(jpg|png|webp|mp4|webm)$/i.test(storageKey)) {
        await unlink(path.join(mediaDirectory(), storageKey)).catch(() => {});
    }
    return result;
}

export async function reorderProductMedia({ actor, productId, variantId = null, ids }) {
    await assertActiveAdmin(actor);
    const id = assertUuid(productId, 'Product');
    if (!Array.isArray(ids) || ids.length > 50) throw badRequest('Send the media ids in the new order.');
    const wanted = ids.map(x => assertUuid(x, 'Media'));
    return withTransaction(async client => {
        await lockProduct(client, id);
        const vid = await resolveVariant(client, id, variantId);
        const current = await loadMedia(client, id, vid);
        const existing = current.media.map(m => m.id);
        if (wanted.length !== existing.length || new Set(wanted).size !== wanted.length || !wanted.every(x => existing.includes(x))) {
            throw fail(409, 'CONFLICT', 'The media list changed. Reload the page and try again.');
        }
        await normalise(client, id, vid, wanted);
        await audit(client, actor, 'product.media_reordered', id, { order: wanted, variantId: vid });
        return loadMedia(client, id, vid);
    });
}

/** Public: { shared: [...], byVariant: Map(variantId -> [...]) } for the product page, in display order. */
export async function publicProductMedia(productId) {
    const { rows } = await query(
        `SELECT variant_id, image_url, media_type, alt_text FROM product_images
          WHERE product_id = $1
          ORDER BY sort_order ASC, created_at ASC`,
        [productId]
    );
    const shared = [];
    const byVariant = new Map();
    for (const r of rows) {
        if (r.variant_id && !byVariant.has(r.variant_id)) byVariant.set(r.variant_id, []);
        const list = r.variant_id ? byVariant.get(r.variant_id) : shared;
        if (list.length < MEDIA_LIMITS.maxItems) {
            list.push({ url: r.image_url, type: r.media_type || 'image', alt: r.alt_text || null });
        }
    }
    return { shared, byVariant };
}
