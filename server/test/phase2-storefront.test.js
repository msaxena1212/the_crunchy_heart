/**
 * The Crunchy Heart - Phase 2 storefront: verified-buyer reviews, variant photos,
 * related products and per-page metadata.
 *
 * Runs only against the local crunchy_heart_test database. No external service is contacted.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const TEST_DB_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/crunchy_heart_test';
if (TEST_DB_URL.includes('neon.tech') || !TEST_DB_URL.includes('crunchy_heart_test')) {
    throw new Error("FATAL SAFETY VIOLATION: this suite only runs against the local 'crunchy_heart_test' database.");
}
const tmp = await mkdtemp(path.join(os.tmpdir(), 'tch-phase2-'));
process.env.DATABASE_URL = TEST_DB_URL;
process.env.DATABASE_URL_UNPOOLED = TEST_DB_URL;
process.env.NODE_ENV = 'test';
process.env.MEDIA_DIR = tmp;

const { query, pool } = await import('../src/db/pool.js');
const reviews = await import('../src/services/review.service.js');
const media = await import('../src/services/product-media.service.js');
const { getRelatedProducts, setProductPairs } = await import('../src/services/related-products.service.js');
const { renderHead, createStorefrontPageHandler } = await import('../src/services/storefront-page.service.js');

const { categorySlugsFor } = await import('../src/utils/category-groups.js');

const rand = () => Math.random().toString(36).slice(2, 9);
const one = async (sql, params) => (await query(sql, params)).rows[0];
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
const SHELL = '<html><head><title>\n Generic\n</title><meta name="description" content="Generic"></head><body><app-root></app-root></body></html>';

let actor, categoryId, product, other, v1, v2, buyer, stranger;
const orderIds = [];

async function makeProduct(name) {
    return one(`INSERT INTO products (category_id, name, slug, brand, is_active, short_description)
                VALUES ($1, $2, $3, 'The Crunchy Heart', TRUE, 'Costs $1 & "crunchy" </script>') RETURNING id, slug, name`,
        [categoryId, name, `p2-${rand()}`]);
}
async function makeVariant(productId, flavor, price) {
    const v = await one(`INSERT INTO product_variants (product_id, sku, variant_name, weight_grams, flavor, mrp, selling_price, is_active, sort_order)
                         VALUES ($1, $2, $3, 70, $3, 250, $4, TRUE, $5) RETURNING id, sku`,
        [productId, `P2-${rand().toUpperCase()}`, flavor, price, price]);
    await query(`INSERT INTO inventory (variant_id, quantity_on_hand) VALUES ($1, 10)`, [v.id]);
    return v;
}
async function makeOrder(customer, variantId, status, dispatchedDaysAgo) {
    const o = await one(`INSERT INTO orders (order_number, customer_id, customer_name, phone, shipping_address, status)
                         VALUES ($1, $2, 'Test Buyer', $3, '{}', $4) RETURNING id`,
        [`P2-${rand()}`, customer.id, customer.phone, status]);
    orderIds.push(o.id);
    await query(`INSERT INTO order_items (order_id, variant_id, product_name, quantity, unit_price, total_price) VALUES ($1, $2, 'x', 1, 1, 1)`, [o.id, variantId]);
    if (dispatchedDaysAgo !== null) {
        await query(`INSERT INTO order_status_history (order_id, status, created_at) VALUES ($1, 'dispatched', NOW() - make_interval(days => $2))`, [o.id, dispatchedDaysAgo]);
    }
}
const makeCustomer = async name => {
    const phone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    const c = await one(`INSERT INTO customers (first_name, phone) VALUES ($1, $2) RETURNING id, phone`, [name, phone]);
    return { ...c, name };
};
const input = (over = {}) => ({ productId: product.id, rating: 4, title: 'Good', text: 'Crunchy and fresh, will buy again.', ...over });
const pending = async () => (await reviews.listReviewsAdmin({ actor })).reviews.find(r => r.productSlug === product.slug);

function callPage(handler, { path: p, params = {}, q = {} }) {
    return new Promise(resolve => {
        const out = { status: 200 };
        const res = { setHeader() {}, type() { return res; }, status(s) { out.status = s; return res; }, send(b) { out.body = b; resolve(out); } };
        handler({ path: p, params, query: q }, res);
    });
}

describe('Phase 2 storefront', () => {
    before(async () => {
        actor = await one(`INSERT INTO admin_users (email, password_hash, full_name, role, is_active)
                           VALUES ($1, 'x', 'Phase 2 Admin', 'ADMIN', TRUE) RETURNING id, role`, [`p2-${rand()}@example.test`]);
        categoryId = (await one(`INSERT INTO categories (name, slug, is_active, sort_order) VALUES ('P2 Cat', $1, TRUE, 999) RETURNING id`, [`p2-cat-${rand()}`])).id;
        product = await makeProduct('P2 Makhana');
        other = await makeProduct('P2 Other');
        v1 = await makeVariant(product.id, 'Peri Peri', 199);
        v2 = await makeVariant(product.id, 'Mint', 229);
        await makeVariant(other.id, 'Plain', 99);
        buyer = await makeCustomer('Asha Verma');
        stranger = await makeCustomer('Ravi');
        await makeOrder(buyer, v1.id, 'dispatched', 5);
    });

    after(async () => {
        await query(`DELETE FROM reviews WHERE product_id = ANY($1)`, [[product.id, other.id]]);
        await query(`DELETE FROM orders WHERE id = ANY($1)`, [orderIds]);
        await query(`DELETE FROM customers WHERE id = ANY($1)`, [[buyer.id, stranger.id]]);
        await query(`DELETE FROM products WHERE id = ANY($1)`, [[product.id, other.id]]);
        await query(`DELETE FROM categories WHERE id = $1`, [categoryId]);
        await query(`UPDATE admin_users SET is_active = FALSE WHERE id = $1`, [actor.id]);
        await pool.end();
        await rm(tmp, { recursive: true, force: true });
    });

    test('only a buyer whose order has had time to arrive can review', async () => {
        const refused = err => err.statusCode === 403 && err.code === 'NOT_A_VERIFIED_BUYER';
        await assert.rejects(reviews.submitReview({ customer: stranger, input: input() }), refused);
        await makeOrder(stranger, v1.id, 'confirmed', null);
        await assert.rejects(reviews.submitReview({ customer: stranger, input: input() }), refused);
        await makeOrder(stranger, v1.id, 'dispatched', 1);
        await assert.rejects(reviews.submitReview({ customer: stranger, input: input() }), refused);
        await makeOrder(stranger, v1.id, 'cancelled', 9);
        await assert.rejects(reviews.submitReview({ customer: stranger, input: input() }), refused);
        await assert.rejects(reviews.submitReview({ customer: buyer, input: input({ productId: other.id }) }), refused);
        assert.deepEqual(await reviews.getReviewableProducts(stranger), []);
        assert.equal((await reviews.getReviewableProducts(buyer))[0].slug, product.slug);
    });

    test('rating and text are validated', async () => {
        for (const bad of [{ rating: 0 }, { rating: 6 }, { rating: 4.5 }, { text: 'short' }, { text: 'x'.repeat(2001) }, { title: 'x'.repeat(121) }]) {
            await assert.rejects(reviews.submitReview({ customer: buyer, input: input(bad) }), err => err.statusCode === 400);
        }
    });

    test('a review is private until approved, and an edit needs approval again', async () => {
        await reviews.submitReview({ customer: buyer, input: input() });
        assert.equal((await reviews.getPublicReviews({ slug: product.slug })).summary.count, 0);

        const first = await pending();
        await reviews.moderateReview({ actor, reviewId: first.id, status: 'approved', updatedAt: first.updatedAt });
        const shown = await reviews.getPublicReviews({ slug: product.slug });
        assert.equal(shown.summary.average, 4);
        assert.equal(shown.summary.breakdown[4], 1);
        assert.equal(shown.reviews[0].author, 'Asha V.');
        assert.equal(shown.reviews[0].verified, true);

        await reviews.submitReview({ customer: buyer, input: input({ rating: 2 }) });
        assert.equal((await reviews.getPublicReviews({ slug: product.slug })).summary.count, 0);
        assert.equal((await one(`SELECT COUNT(*)::int AS n FROM reviews WHERE product_id = $1`, [product.id])).n, 1);

        // Approving from a stale list must not publish wording nobody read.
        await assert.rejects(
            reviews.moderateReview({ actor, reviewId: first.id, status: 'approved', updatedAt: first.updatedAt }),
            err => err.statusCode === 409
        );
        const edited = await pending();
        await reviews.moderateReview({ actor, reviewId: edited.id, status: 'approved', updatedAt: edited.updatedAt });
        assert.equal((await reviews.getPublicReviews({ slug: product.slug })).summary.average, 2);
    });

    test('only an active admin can list or moderate', async () => {
        const ghost = { id: '00000000-0000-4000-8000-000000000000', role: 'ADMIN' };
        await assert.rejects(reviews.listReviewsAdmin({ actor: ghost }));
        await assert.rejects(reviews.moderateReview({ actor: ghost, reviewId: ghost.id, status: 'approved', updatedAt: new Date() }));
    });

    test('variant photos are separate from shared photos', async () => {
        await media.uploadProductMedia({ actor, productId: product.id, buffer: PNG });
        const own = await media.uploadProductMedia({ actor, productId: product.id, variantId: v1.id, buffer: PNG });
        assert.equal(own.media.length, 1);
        assert.equal(own.media[0].isPrimary, true);
        const pub = await media.publicProductMedia(product.id);
        assert.equal(pub.shared.length, 1);
        assert.equal(pub.byVariant.get(v1.id).length, 1);
        assert.equal(pub.byVariant.has(v2.id), false);

        const otherVariant = await one(`SELECT id FROM product_variants WHERE product_id = $1`, [other.id]);
        await assert.rejects(media.uploadProductMedia({ actor, productId: product.id, variantId: otherVariant.id, buffer: PNG }), err => err.statusCode === 404);
        // A shared-set delete cannot remove a variant's photo.
        await assert.rejects(media.deleteProductMedia({ actor, productId: product.id, mediaId: own.media[0].id }), err => err.statusCode === 404);
        const left = await media.deleteProductMedia({ actor, productId: product.id, variantId: v1.id, mediaId: own.media[0].id });
        assert.equal(left.media.length, 0);
        assert.equal((await media.publicProductMedia(product.id)).shared.length, 1);
    });

    test('related products put the same category first and leave out the product itself and sold-out items', async () => {
        const { products: list } = await getRelatedProducts(product.slug);
        assert.equal(list[0].slug, other.slug);
        assert.equal(list[0].fromPrice, 99);
        assert.ok(!list.some(p => p.slug === product.slug));
        await query(`UPDATE inventory SET quantity_on_hand = 0 WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = $1)`, [other.id]);
        assert.ok(!(await getRelatedProducts(product.slug)).products.some(p => p.slug === other.slug));
        await query(`UPDATE inventory SET quantity_on_hand = 10 WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = $1)`, [other.id]);
    });

    test('hand-picked pairs show separately and are validated', async () => {
        for (const ids of [[product.id], [other.id, other.id], ['x'], 'x', ['00000000-0000-4000-8000-000000000000']]) {
            await assert.rejects(setProductPairs({ actor, productId: product.id, ids }), err => err.statusCode === 400);
        }
        await setProductPairs({ actor, productId: product.id, ids: [other.id] });
        const shown = await getRelatedProducts(product.slug);
        assert.deepEqual(shown.pairs.map(p => p.slug), [other.slug]);
        assert.ok(!shown.products.some(p => p.slug === other.slug));
        assert.deepEqual((await getRelatedProducts(other.slug)).pairs, []);
        assert.deepEqual((await setProductPairs({ actor, productId: product.id, ids: [] })).pairs, []);
    });

    test('review photos: own review only, images only, at most 3, and need approval', async () => {
        const add = (customer, buffer) => reviews.addReviewPhoto({ customer, productId: product.id, buffer });
        await assert.rejects(add(stranger, PNG), err => err.statusCode === 404);
        await assert.rejects(add(buyer, Buffer.from('<svg onload=alert(1)></svg>')), err => err.code === 'INVALID_PHOTO');
        await assert.rejects(add(buyer, null), err => err.code === 'INVALID_PHOTO');
        await assert.rejects(add(buyer, Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)])), err => err.statusCode === 413);

        assert.equal((await reviews.getPublicReviews({ slug: product.slug })).summary.count, 1);
        const { photo } = await add(buyer, PNG);
        assert.equal((await reviews.getPublicReviews({ slug: product.slug })).summary.count, 0, 'a new photo needs approval');
        await add(buyer, PNG);
        await add(buyer, PNG);
        await assert.rejects(add(buyer, PNG), err => err.code === 'PHOTO_LIMIT');

        await assert.rejects(reviews.deleteReviewPhoto({ customer: stranger, photoId: photo.id }), err => err.statusCode === 404);
        await reviews.deleteReviewPhoto({ customer: buyer, photoId: photo.id });
        const waiting = await pending();
        assert.equal(waiting.photos.length, 2);
        await reviews.moderateReview({ actor, reviewId: waiting.id, status: 'approved', updatedAt: waiting.updatedAt });
        const shown = (await reviews.getPublicReviews({ slug: product.slug })).reviews[0];
        assert.equal(shown.photos.length, 2);
        assert.equal((await readdir(path.join(tmp, 'reviews'))).length, 2, 'removed and refused photos leave no files');
    });

    test('product pages get their own metadata, safely escaped', async () => {
        const indexPath = path.join(tmp, 'index.html');
        await writeFile(indexPath, SHELL);
        const handler = createStorefrontPageHandler({ indexPath, siteUrl: 'https://thecrunchyheart.com' });

        const page = await callPage(handler, { path: `/product/${product.slug}`, params: { slug: product.slug } });
        assert.equal(page.status, 200);
        assert.match(page.body, /<title>P2 Makhana \| The Crunchy Heart<\/title>/);
        assert.equal(page.body.match(/<title>/g).length, 1);
        assert.equal(page.body.match(/name="description"/g).length, 1);
        assert.ok(page.body.includes(`<link rel="canonical" href="https://thecrunchyheart.com/product/${product.slug}">`));
        const json = page.body.match(/data-tch-product-jsonld="true">([\s\S]*?)<\/script>/)[1];
        const data = JSON.parse(json);
        assert.equal(data.offers.lowPrice, '199.00');
        assert.equal(data.offers.highPrice, '229.00');
        assert.deepEqual([data.aggregateRating.ratingValue, data.aggregateRating.reviewCount], [2, 1]);

        const linked = await callPage(handler, { path: `/product/${product.slug}`, params: { slug: product.slug }, q: { variant: v1.sku.toLowerCase() } });
        assert.match(linked.body, /<title>P2 Makhana Peri Peri 70 g \| The Crunchy Heart<\/title>/);

        assert.equal((await callPage(handler, { path: '/product/nope', params: { slug: 'nope' } })).status, 404);
        assert.match((await callPage(handler, { path: '/faq/' })).body, /<title>FAQs \| The Crunchy Heart<\/title>/);
        assert.ok((await callPage(handler, { path: '/' })).body.includes('<link rel="canonical" href="https://thecrunchyheart.com/">'));
        assert.match((await callPage(handler, { path: '/category/spices', params: { slug: 'spices' } })).body, /<title>Spices/);
        const unknown = await callPage(handler, { path: '/category/nope', params: { slug: 'nope' } });
        assert.deepEqual([unknown.status, unknown.body], [200, SHELL]);

        const missing = createStorefrontPageHandler({ indexPath: path.join(tmp, 'gone.html'), siteUrl: 'https://x.test' });
        assert.equal((await callPage(missing, { path: '/faq' })).status, 503);
    });

    test('menu links reach the stored categories', () => {
        assert.deepEqual(categorySlugsFor('seeds-superfoods'), ['seeds-and-superfoods']);
        assert.deepEqual(categorySlugsFor('grains-millets'), ['grains-and-millets']);
        assert.ok(categorySlugsFor('spices').includes('whole-spices'));
        assert.ok(categorySlugsFor('festive-gifting').includes('gifting-and-hampers'));
        assert.deepEqual(categorySlugsFor('dry-fruits'), ['dry-fruits']);
        assert.deepEqual(categorySlugsFor('constructor'), ['constructor']);
    });

    test('"$" and quotes in product text survive unchanged', () => {
        const html = renderHead(SHELL, { title: "A $& $' $1", description: 'say "hi" <b>', canonical: 'https://x.test/a' });
        assert.ok(html.includes("<title>A $&amp; $' $1</title>"));
        assert.ok(html.includes('content="say &quot;hi&quot; &lt;b&gt;"'));
    });
});
