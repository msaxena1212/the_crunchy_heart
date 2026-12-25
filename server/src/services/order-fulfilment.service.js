import { withTransaction } from '../db/transaction.js';

/*
|--------------------------------------------------------------------------
| After dispatch: mark an order delivered, and record cash collected on COD
|--------------------------------------------------------------------------
| The two steps are separate because a courier often hands the cash over days
| after the delivery. Neither touches stock: dispatch already deducted it.
*/

const fail = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });

async function updateOrder({ orderNumber, adminUserId, action }, change) {
    if (!orderNumber || typeof orderNumber !== 'string') {
        throw fail(400, 'ORDER_NUMBER_REQUIRED', 'A valid order number is required.');
    }
    return withTransaction(async (client) => {
        const found = await client.query(
            `SELECT id, order_number, status, payment_status, payment_method, total_amount
               FROM orders WHERE order_number = $1 FOR UPDATE`,
            [orderNumber.trim()]
        );
        if (!found.rows.length) throw fail(404, 'ORDER_NOT_FOUND', `Order ${orderNumber} not found.`);
        const order = found.rows[0];

        const { history, note, details = {} } = await change(client, order);

        await client.query(
            'INSERT INTO order_status_history (order_id, status, note, created_at) VALUES ($1, $2, $3, NOW())',
            [order.id, history, `${note}${adminUserId ? ` (admin: ${adminUserId})` : ''}`]
        );
        await client.query(
            `INSERT INTO admin_audit_logs (admin_user_id, action, entity_type, entity_id, details, created_at)
             VALUES ($1, $2, 'order', $3, $4::jsonb, NOW())`,
            [adminUserId, action, order.order_number, JSON.stringify({ orderId: order.id, previousStatus: order.status, ...details })]
        );
        const now = await client.query('SELECT status, payment_status FROM orders WHERE id = $1', [order.id]);
        return { orderNumber: order.order_number, status: now.rows[0].status, paymentStatus: now.rows[0].payment_status };
    });
}

/** Dispatched -> delivered, for cash and online orders. */
export function markOrderDelivered({ orderNumber, adminUserId = null }) {
    return updateOrder({ orderNumber, adminUserId, action: 'ORDER_DELIVERED' }, async (client, order) => {
        if (order.status === 'delivered') {
            throw fail(409, 'ALREADY_DELIVERED', `Order ${order.order_number} is already marked as delivered.`);
        }
        if (order.status !== 'dispatched') {
            throw fail(400, 'ORDER_NOT_DISPATCHED', `Order ${order.order_number} is '${order.status}'. Only a dispatched order can be marked as delivered.`);
        }
        await client.query(`UPDATE orders SET status = 'delivered', updated_at = NOW() WHERE id = $1`, [order.id]);
        return { history: 'delivered', note: 'Marked as delivered' };
    });
}

/** Records the full cash amount for a COD order, which then counts as paid revenue. */
export function recordCashReceived({ orderNumber, adminUserId = null }) {
    return updateOrder({ orderNumber, adminUserId, action: 'COD_CASH_RECEIVED' }, async (client, order) => {
        if (order.payment_method !== 'COD') {
            throw fail(400, 'NOT_COD_ORDER', 'Cash can only be recorded for Cash on Delivery orders.');
        }
        if (order.payment_status === 'paid') {
            throw fail(409, 'CASH_ALREADY_RECORDED', `Cash for order ${order.order_number} has already been recorded.`);
        }
        if (!['dispatched', 'delivered'].includes(order.status)) {
            throw fail(400, 'ORDER_NOT_DISPATCHED', `Order ${order.order_number} is '${order.status}'. Cash can be recorded once it is dispatched.`);
        }
        await client.query(`UPDATE orders SET payment_status = 'paid', updated_at = NOW() WHERE id = $1`, [order.id]);
        await client.query(
            `UPDATE payments SET status = 'paid', gateway_status = 'COD_COLLECTED', updated_at = NOW()
              WHERE order_id = $1 AND gateway_status = 'COD_PENDING'`,
            [order.id]
        );
        const amount = Number(order.total_amount);
        return { history: 'cash_received', note: `Cash received: ₹${amount.toFixed(2)}`, details: { amount } };
    });
}
