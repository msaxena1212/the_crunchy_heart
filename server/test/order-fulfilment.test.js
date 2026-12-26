// Run: node --test test/order-fulfilment.test.js  (local crunchy_heart_test database only)
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const DB = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/crunchy_heart_test';
const target = new URL(DB);
if (!['127.0.0.1', 'localhost'].includes(target.hostname) || !target.pathname.includes('crunchy_heart_test')) {
    throw new Error('ABORT: these tests only run against the local crunchy_heart_test database.');
}
process.env.DATABASE_URL = DB;
process.env.DATABASE_URL_UNPOOLED = DB;
process.env.NODE_ENV = 'test';

const { pool, query } = await import('../src/db/pool.js');
const { markOrderDelivered, markOrderReturned, recordCashReceived, recordCashRefunded } = await import('../src/services/order-fulfilment.service.js');
const { deductOrderInventory } = await import('../src/services/inventory.service.js');
const { markPaymentSuccess, markPaymentFailed } = await import('../src/services/payment.service.js');
const { withTransaction } = await import('../src/db/transaction.js');

const made = [];
async function order({ method = 'COD', status = 'dispatched', paid = 'pending' } = {}) {
    const number = `TCH-FUL-${crypto.randomBytes(5).toString('hex')}`;
    const { rows } = await query(
        `INSERT INTO orders (order_number, customer_name, phone, shipping_address, subtotal, total_amount, status, payment_method, payment_status)
         VALUES ($1, 'Test Customer', '9876543210', '{}', 348, 348, $2, $3, $4) RETURNING id`, [number, status, method, paid]);
    made.push(rows[0].id);
    await query(`INSERT INTO payments (order_id, provider, amount, status, gateway_status) VALUES ($1, $2, 348, $3, $4)`,
        [rows[0].id, method === 'COD' ? 'internal' : 'cashfree', paid, method === 'COD' ? 'COD_PENDING' : 'PAID']);
    return { id: rows[0].id, number };
}
const read = async id => (await query(
    `SELECT o.status, o.payment_status, p.status AS pay, p.gateway_status AS gateway,
            (SELECT array_agg(h.status ORDER BY h.created_at) FROM order_status_history h WHERE h.order_id = o.id) AS history
       FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = $1`, [id])).rows[0];
const code = expected => error => error.code === expected;

describe('Delivered and cash received', () => {
    after(async () => {
        await query('DELETE FROM orders WHERE id = ANY($1)', [made]);
        await pool.end();
    });

    test('1. Delivered, then cash received days later', async () => {
        const o = await order();
        assert.deepEqual(await markOrderDelivered({ orderNumber: o.number }), { orderNumber: o.number, status: 'delivered', paymentStatus: 'pending' });
        assert.deepEqual(await recordCashReceived({ orderNumber: o.number }), { orderNumber: o.number, status: 'delivered', paymentStatus: 'paid' });
        assert.deepEqual(await read(o.id), { status: 'delivered', payment_status: 'paid', pay: 'paid', gateway: 'COD_COLLECTED', history: ['delivered', 'cash_received'] });
        const audit = await query('SELECT action FROM admin_audit_logs WHERE entity_id = $1 ORDER BY created_at', [o.number]);
        assert.deepEqual(audit.rows.map(r => r.action), ['ORDER_DELIVERED', 'COD_CASH_RECEIVED']);
    });

    test('2. Cash can come first, and does not mark the order delivered', async () => {
        const o = await order();
        assert.equal((await recordCashReceived({ orderNumber: o.number })).status, 'dispatched');
        assert.equal((await markOrderDelivered({ orderNumber: o.number })).paymentStatus, 'paid');
    });

    test('3. Each step happens only once, even when clicked twice at the same moment', async () => {
        const o = await order();
        for (const [step, expected] of [[markOrderDelivered, 'ALREADY_DELIVERED'], [recordCashReceived, 'CASH_ALREADY_RECORDED']]) {
            const results = await Promise.allSettled([step({ orderNumber: o.number }), step({ orderNumber: o.number })]);
            assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
            assert.equal(results.find(r => r.status === 'rejected').reason.code, expected);
        }
        assert.deepEqual((await read(o.id)).history, ['delivered', 'cash_received']);
    });

    test('4. Orders that have not gone out, or were cancelled, are refused and unchanged', async () => {
        for (const status of ['confirmed', 'cancelled']) {
            const o = await order({ status });
            await assert.rejects(markOrderDelivered({ orderNumber: o.number }), code('ORDER_NOT_DISPATCHED'));
            await assert.rejects(recordCashReceived({ orderNumber: o.number }), code('ORDER_NOT_DISPATCHED'));
            const now = await read(o.id);
            assert.deepEqual([now.status, now.payment_status, now.history], [status, 'pending', null]);
        }
    });

    test('5. Online orders can be delivered but never take cash', async () => {
        const o = await order({ method: 'ONLINE', paid: 'paid' });
        await assert.rejects(recordCashReceived({ orderNumber: o.number }), code('NOT_COD_ORDER'));
        assert.equal((await markOrderDelivered({ orderNumber: o.number })).status, 'delivered');
        assert.equal((await read(o.id)).gateway, 'PAID');
    });

    describe('Returned parcels', () => {
        const REASON = 'Customer refused the parcel';
        let category;
        let variants;
        before(async () => {
            const tag = crypto.randomBytes(5).toString('hex');
            category = (await query(`INSERT INTO categories (name, slug) VALUES ($1, $1) RETURNING id`, [`ret-${tag}`])).rows[0].id;
            const product = (await query(`INSERT INTO products (category_id, name, slug) VALUES ($1, 'Return test', $2) RETURNING id`, [category, `ret-${tag}`])).rows[0].id;
            variants = (await query(
                `INSERT INTO product_variants (product_id, sku, variant_name) VALUES ($1, $2, '100g'), ($1, $3, '250g') RETURNING id`,
                [product, `R1-${tag}`, `R2-${tag}`])).rows.map(r => r.id);
            for (const id of variants) await query('INSERT INTO inventory (variant_id, quantity_on_hand) VALUES ($1, 10)', [id]);
        });
        after(async () => {
            await query('DELETE FROM refunds WHERE order_id = ANY($1)', [made]);
            await query('DELETE FROM products WHERE category_id = $1', [category]);
            await query('DELETE FROM categories WHERE id = $1', [category]);
        });
        const stock = async () => (await query(
            'SELECT quantity_on_hand AS n FROM inventory WHERE variant_id = ANY($1) ORDER BY array_position($1, variant_id)', [variants])).rows.map(r => r.n);
        /** An order whose 2 + 1 packs have left the shelf. */
        async function sent(options) {
            const o = await order(options);
            await withTransaction(client => deductOrderInventory(client, {
                orderId: o.id, items: [{ variantId: variants[0], quantity: 2 }, { variantId: variants[1], quantity: 1 }] }));
            return o;
        }
        const refundsOf = async id => (await query('SELECT amount::float, status FROM refunds WHERE order_id = $1', [id])).rows;

        test('7. A refused COD parcel goes back in stock, with nothing to refund', async () => {
            const full = await stock();
            const o = await sent();
            assert.deepEqual(await stock(), [full[0] - 2, full[1] - 1]);
            const result = await markOrderReturned({ orderNumber: o.number, reason: REASON, restock: true });
            assert.deepEqual(result, { orderNumber: o.number, status: 'returned', paymentStatus: 'pending', restockedUnits: 3, refundId: null });
            assert.deepEqual(await stock(), full);
            assert.deepEqual(await refundsOf(o.id), []);
            await assert.rejects(recordCashReceived({ orderNumber: o.number }), code('ORDER_NOT_DISPATCHED'));
            await assert.rejects(recordCashRefunded({ orderNumber: o.number }), code('NO_CASH_TO_REFUND'));
            await assert.rejects(markOrderDelivered({ orderNumber: o.number }), code('ORDER_NOT_DISPATCHED'));
        });

        test('8. Damaged packs stay out of stock', async () => {
            const o = await sent();
            const gone = await stock();
            assert.equal((await markOrderReturned({ orderNumber: o.number, reason: 'Damaged on the way', restock: false })).restockedUnits, 0);
            assert.deepEqual(await stock(), gone);
        });

        test('9. Two clicks at once restock only once', async () => {
            const full = await stock();
            const o = await sent();
            const again = () => markOrderReturned({ orderNumber: o.number, reason: REASON, restock: true });
            const results = await Promise.allSettled([again(), again()]);
            assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
            assert.equal(results.find(r => r.status === 'rejected').reason.code, 'ALREADY_RETURNED');
            assert.deepEqual(await stock(), full);
        });

        test('10. Collected cash is owed back, then recorded as given back once', async () => {
            const o = await sent();
            await markOrderDelivered({ orderNumber: o.number });
            await recordCashReceived({ orderNumber: o.number });
            assert.equal((await markOrderReturned({ orderNumber: o.number, reason: 'Customer sent it back', restock: true })).paymentStatus, 'refund_pending');
            assert.equal((await recordCashRefunded({ orderNumber: o.number })).paymentStatus, 'refunded');
            await assert.rejects(recordCashRefunded({ orderNumber: o.number }), code('CASH_ALREADY_REFUNDED'));
            assert.deepEqual(await read(o.id), { status: 'returned', payment_status: 'refunded', pay: 'refunded', gateway: 'COD_REFUNDED',
                history: ['delivered', 'cash_received', 'returned', 'cash_refunded'] });
        });

        test('11. A paid online order gets one refund, waiting for approval', async () => {
            const o = await sent({ method: 'ONLINE', paid: 'paid' });
            const result = await markOrderReturned({ orderNumber: o.number, reason: REASON, restock: true });
            assert.equal(result.paymentStatus, 'refund_pending');
            assert.ok(result.refundId);
            assert.deepEqual(await refundsOf(o.id), [{ amount: 348, status: 'pending' }]);
            await assert.rejects(recordCashRefunded({ orderNumber: o.number }), code('NOT_COD_ORDER'));
        });

        test('12. If the stock cannot be put back, nothing changes, not even the refund', async () => {
            const o = await order({ method: 'ONLINE', paid: 'paid' }); // no record of stock leaving
            await assert.rejects(markOrderReturned({ orderNumber: o.number, reason: REASON, restock: true }), code('NO_STOCK_RECORD'));
            assert.deepEqual([(await read(o.id)).status, (await read(o.id)).payment_status, await refundsOf(o.id)], ['dispatched', 'paid', []]);
        });

        test('13. A reason and a stock choice are required, and only sent orders can return', async () => {
            const o = await sent();
            await assert.rejects(async () => markOrderReturned({ orderNumber: o.number, reason: ' ', restock: true }), code('RETURN_REASON_REQUIRED'));
            for (const restock of [undefined, 'false', 1]) {
                await assert.rejects(async () => markOrderReturned({ orderNumber: o.number, reason: REASON, restock }), code('RESTOCK_CHOICE_REQUIRED'));
            }
            for (const status of ['confirmed', 'cancelled']) {
                const other = await order({ status });
                await assert.rejects(markOrderReturned({ orderNumber: other.number, reason: REASON, restock: false }), code('ORDER_NOT_DISPATCHED'));
            }
        });

        test('14. A late payment message never reopens a returned order', async () => {
            const o = await sent({ method: 'ONLINE', paid: 'paid' });
            await markOrderReturned({ orderNumber: o.number, reason: REASON, restock: true });
            const before = await stock();
            const attempt = async () => {
                const providerOrderId = `late-${crypto.randomBytes(5).toString('hex')}`;
                await query(`INSERT INTO payments (order_id, provider, provider_order_id, amount, status) VALUES ($1, 'cashfree', $2, 348, 'pending')`, [o.id, providerOrderId]);
                return providerOrderId;
            };
            await markPaymentFailed({ providerOrderId: await attempt() });
            assert.equal((await markPaymentSuccess({ providerOrderId: await attempt() })).duplicateSettlement, true);
            const now = (await query('SELECT status, payment_status FROM orders WHERE id = $1', [o.id])).rows[0];
            assert.deepEqual(now, { status: 'returned', payment_status: 'refund_pending' });
            assert.deepEqual(await stock(), before);
            assert.equal((await refundsOf(o.id)).length, 2);
        });
    });

    test('6. An unknown order gives 404', async () => {
        await assert.rejects(markOrderDelivered({ orderNumber: 'TCH-NOPE' }), e => e.statusCode === 404);
        await assert.rejects(recordCashReceived({ orderNumber: 'TCH-NOPE' }), e => e.statusCode === 404);
    });
});
