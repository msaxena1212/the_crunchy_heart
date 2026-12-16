/**
 * The Crunchy Heart - customer cancellation of online orders
 *
 * Runs strictly against the isolated local test database (crunchy_heart_test).
 * Tests all 12 core requirements for Phase 1 Order, Payment, and Inventory Correctness.
 */

import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

// --------------------------------------------------------------------------
// 1. HARD SECURITY & PRODUCTION SAFETY ASSERTION
// --------------------------------------------------------------------------
const TEST_DB_URL =
    process.env.TEST_DATABASE_URL ||
    'postgresql://postgres:postgres@127.0.0.1:5432/crunchy_heart_test';

if (
    TEST_DB_URL.includes('neon.tech') ||
    TEST_DB_URL.includes('aws.neon.tech') ||
    TEST_DB_URL.includes('ep-solitary-block')
) {
    throw new Error(
        'FATAL SAFETY VIOLATION: Test suite attempted to run against live Neon database! Aborting immediately.'
    );
}

if (!TEST_DB_URL.includes('crunchy_heart_test')) {
    throw new Error(
        `FATAL SAFETY VIOLATION: Test suite must strictly run against 'crunchy_heart_test'. Provided: ${TEST_DB_URL}`
    );
}

// Override environment variables BEFORE any service/pool imports
process.env.DATABASE_URL = TEST_DB_URL;
process.env.DATABASE_URL_UNPOOLED = TEST_DB_URL;
process.env.NODE_ENV = 'test';
process.env.CASHFREE_CLIENT_ID = 'TEST_MOCK_CLIENT_ID';
process.env.CASHFREE_CLIENT_SECRET = 'TEST_MOCK_CLIENT_SECRET';
process.env.CASHFREE_ENVIRONMENT = 'sandbox';

// Import services after environment is safely configured
const { pool, query } = await import('../src/db/pool.js');
const { withTransaction } = await import('../src/db/transaction.js');
const {
    deductInventoryAtomic,
    deductOrderInventory,
    releaseInventoryReservation,
    getInventoryForVariants,
} = await import('../src/services/inventory.service.js');
const {
    createOrder,
} = await import('../src/services/order.service.js');
const {
    calculateShipping,
} = await import('../src/services/shipping.service.js');
const {
    calculateInclusiveTax,
} = await import('../src/utils/gst.js');
const {
    calculateItemPricing,
} = await import('../src/services/pricing.service.js');

// --------------------------------------------------------------------------
// Test Fixture Helpers
// --------------------------------------------------------------------------
let testCategoryId;
let testProductId;

async function createFixtureCategoryAndProduct() {
    const catRes = await query(
        `
        INSERT INTO categories (name, slug, description, is_active)
        VALUES ('Test Category', 'test-cat-' || gen_random_uuid(), 'Test', true)
        RETURNING id
        `
    );
    testCategoryId = catRes.rows[0].id;

    const prodRes = await query(
        `
        INSERT INTO products (category_id, name, slug, brand, is_active)
        VALUES ($1, 'Test Product', 'test-prod-' || gen_random_uuid(), 'The Crunchy Heart', true)
        RETURNING id
        `,
        [testCategoryId]
    );
    testProductId = prodRes.rows[0].id;
}

async function createFixtureVariant({
    name = 'Test Makhana 100g',
    sku = 'TEST-SKU-' + Math.random().toString(36).substring(2, 9).toUpperCase(),
    sellingPrice = 229.00,
    mrp = 299.00,
    taxRate = 18.00,
    stock = 10,
    reserved = 0,
}) {
    const variantRes = await query(
        `
        INSERT INTO product_variants (
            product_id, sku, variant_name, weight_grams, flavor,
            mrp, selling_price, cost_price, tax_rate, is_active
        )
        VALUES ($1, $2, $3, 100, 'Classic', $4, $5, 100.00, $6, true)
        RETURNING id, sku, variant_name, selling_price, tax_rate
        `,
        [testProductId, sku, name, mrp, sellingPrice, taxRate]
    );
    const variant = variantRes.rows[0];

    await query(
        `
        INSERT INTO inventory (variant_id, quantity_on_hand, quantity_reserved, reorder_level)
        VALUES ($1, $2, $3, 5)
        `,
        [variant.id, stock, reserved]
    );

    return variant;
}

function sampleCustomer() {
    return {
        name: 'Test Customer',
        phone: '9876543210',
        email: 'test@crunchyheart.example.com',
    };
}

function sampleAddress() {
    return {
        name: 'Test Customer',
        phone: '9876543210',
        addressLine1: '123 Makhana Lane',
        addressLine2: 'Suite 4',
        city: 'Mumbai',
        state: 'Maharashtra',
        pincode: '400001',
        country: 'India',
    };
}

// --------------------------------------------------------------------------
// TEST SUITE
// --------------------------------------------------------------------------

const { cancelOrderByCustomer } = await import('../src/services/order-cancellation.service.js');

async function inv(variantId) {
    const r = await query('SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE variant_id = $1', [variantId]);
    return { onHand: Number(r.rows[0].quantity_on_hand), reserved: Number(r.rows[0].quantity_reserved) };
}

async function placeOrder(variantId, quantity, paymentMethod) {
    return createOrder({
        customer: sampleCustomer(),
        shippingAddress: sampleAddress(),
        items: [{ variantId, quantity }],
        paymentMethod,
    });
}

const allow = async () => true;

describe('Customer cancellation of online orders', () => {
    before(async () => { await createFixtureCategoryAndProduct(); });
    after(async () => { await pool.end(); });

    test('1. An unpaid online order with no gateway attempt is cancelled and stock released', async () => {
        const v = await createFixtureVariant({ stock: 10, reserved: 0 });
        const o = await placeOrder(v.id, 2, 'ONLINE');
        assert.deepEqual(await inv(v.id), { onHand: 10, reserved: 2 });

        const res = await cancelOrderByCustomer({ orderNumber: o.order.order_number, reason: 'ordered wrong size', authorize: allow });
        assert.equal(res.status, 'cancelled');
        assert.equal(res.paid, false);
        assert.deepEqual(await inv(v.id), { onHand: 10, reserved: 0 });
        const refunds = await query('SELECT id FROM refunds WHERE order_id = $1', [o.order.id]);
        assert.equal(refunds.rows.length, 0);
    });

    test('2. A paid online order is cancelled, marked refund_pending and gets one full refund intent', async () => {
        const v = await createFixtureVariant({ stock: 10, reserved: 0 });
        const o = await placeOrder(v.id, 1, 'ONLINE');
        const total = (await query('SELECT total_amount FROM orders WHERE id = $1', [o.order.id])).rows[0].total_amount;
        await query(
            `INSERT INTO payments (order_id, provider, provider_order_id, amount, currency, status)
             VALUES ($1, 'cashfree', $2, $3, 'INR', 'paid')`,
            [o.order.id, o.order.order_number + '-R1', total]
        );
        await query("UPDATE orders SET payment_status = 'paid', status = 'confirmed' WHERE id = $1", [o.order.id]);

        const res = await cancelOrderByCustomer({ orderNumber: o.order.order_number, authorize: allow });
        assert.equal(res.paid, true);
        assert.equal(res.refundStatus, 'pending');

        const row = (await query('SELECT status, payment_status FROM orders WHERE id = $1', [o.order.id])).rows[0];
        assert.equal(row.status, 'cancelled');
        assert.equal(row.payment_status, 'refund_pending');
        const refunds = await query('SELECT amount, origin, status FROM refunds WHERE order_id = $1', [o.order.id]);
        assert.equal(refunds.rows.length, 1);
        assert.equal(Number(refunds.rows[0].amount), Number(total));
        assert.equal(refunds.rows[0].origin, 'customer_cancellation');

        const again = await cancelOrderByCustomer({ orderNumber: o.order.order_number, authorize: allow });
        assert.equal(again.alreadyCancelled, true);
        assert.equal((await query('SELECT id FROM refunds WHERE order_id = $1', [o.order.id])).rows.length, 1);
    });

    test('3. A dispatched online order cannot be cancelled', async () => {
        const v = await createFixtureVariant({ stock: 10, reserved: 0 });
        const o = await placeOrder(v.id, 1, 'ONLINE');
        await query("UPDATE orders SET status = 'dispatched' WHERE id = $1", [o.order.id]);
        await assert.rejects(
            () => cancelOrderByCustomer({ orderNumber: o.order.order_number, authorize: allow }),
            (err) => err.statusCode === 409 && err.code === 'ORDER_ALREADY_SHIPPED'
        );
    });

    test('4. Someone who does not own the order is refused', async () => {
        const v = await createFixtureVariant({ stock: 10, reserved: 0 });
        const o = await placeOrder(v.id, 1, 'ONLINE');
        await assert.rejects(
            () => cancelOrderByCustomer({ orderNumber: o.order.order_number, authorize: async () => false }),
            (err) => err.statusCode === 403
        );
        assert.deepEqual(await inv(v.id), { onHand: 10, reserved: 1 });
    });

    test('5. COD orders still cancel through the customer path', async () => {
        const v = await createFixtureVariant({ stock: 10, reserved: 0 });
        const o = await placeOrder(v.id, 1, 'COD');
        const res = await cancelOrderByCustomer({ orderNumber: o.order.order_number, authorize: allow });
        assert.equal(res.status, 'cancelled');
        assert.deepEqual(await inv(v.id), { onHand: 10, reserved: 0 });
    });

    test('6. Admin can approve a customer-cancel refund with a deduction, never above what was paid', async () => {
        const { approveRefundAdmin } = await import('../src/services/admin-refund.service.js');
        const admin = (await query(
            `INSERT INTO admin_users (email, password_hash, full_name, role, is_active)
             VALUES ($1, 'x', 'Deduction Admin', 'ADMIN', true) RETURNING id`,
            [`deduct-${Date.now()}@example.test`]
        )).rows[0].id;
        const actor = { id: admin, role: 'ADMIN' };

        const v = await createFixtureVariant({ stock: 10, reserved: 0 });
        const o = await placeOrder(v.id, 1, 'ONLINE');
        const total = Number((await query('SELECT total_amount FROM orders WHERE id = $1', [o.order.id])).rows[0].total_amount);
        await query(
            `INSERT INTO payments (order_id, provider, provider_order_id, amount, currency, status)
             VALUES ($1, 'cashfree', $2, $3, 'INR', 'paid')`,
            [o.order.id, o.order.order_number + '-R1', total]
        );
        await query("UPDATE orders SET payment_status = 'paid', status = 'confirmed' WHERE id = $1", [o.order.id]);
        const { refundId } = await cancelOrderByCustomer({ orderNumber: o.order.order_number, authorize: allow });

        await assert.rejects(() => approveRefundAdmin({ actor, refundId, amount: total + 1 }),
            (e) => e.code === 'REFUND_AMOUNT_TOO_HIGH');
        await assert.rejects(() => approveRefundAdmin({ actor, refundId, amount: 0 }),
            (e) => e.code === 'INVALID_REFUND_AMOUNT');

        const reduced = Math.round((total - 50) * 100) / 100;
        await approveRefundAdmin({ actor, refundId, amount: reduced, deductionNote: 'shipping charges' });
        const r = (await query('SELECT amount, status, reason FROM refunds WHERE id = $1', [refundId])).rows[0];
        assert.equal(Number(r.amount), reduced);
        assert.equal(r.status, 'approved');
        assert.match(r.reason, /Deduction ₹50\.00: shipping charges/);

        await assert.rejects(() => approveRefundAdmin({ actor, refundId, amount: 10 }),
            (e) => e.code === 'REFUND_NOT_PENDING');
        await query('DELETE FROM admin_audit_logs WHERE admin_user_id = $1', [admin]);
    });
});
