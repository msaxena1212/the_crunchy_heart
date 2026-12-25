// Run: node --test test/order-fulfilment.test.js  (local crunchy_heart_test database only)
import { test, describe, after } from 'node:test';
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
const { markOrderDelivered, recordCashReceived } = await import('../src/services/order-fulfilment.service.js');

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

    test('6. An unknown order gives 404', async () => {
        await assert.rejects(markOrderDelivered({ orderNumber: 'TCH-NOPE' }), e => e.statusCode === 404);
        await assert.rejects(recordCashReceived({ orderNumber: 'TCH-NOPE' }), e => e.statusCode === 404);
    });
});
