import { withTransaction } from '../db/transaction.js';
import { restockReturnedOrder } from './inventory.service.js';
import { createRefundIntent } from './refund.service.js';

/*
|--------------------------------------------------------------------------
| After dispatch: delivered, cash collected on COD, and parcels that come back
|--------------------------------------------------------------------------
| Delivery and cash are separate because a courier often hands the cash over
| days after the delivery. Neither touches stock: dispatch already deducted it.
|
| A return covers the whole order, whether it was refused at the door or sent
| back later. The admin says whether the packs can be sold again. Money already
| taken becomes 'refund_pending': online payments get a refund to approve in
| Refunds, cash is handed back by the shop and then recorded here.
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

        const { history, note, details = {}, result = {} } = await change(client, order);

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
        return { orderNumber: order.order_number, status: now.rows[0].status, paymentStatus: now.rows[0].payment_status, ...result };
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

/** Dispatched or delivered -> returned. `restock` must be a clear yes or no. */
export function markOrderReturned({ orderNumber, adminUserId = null, reason, restock }) {
    const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 200) : '';
    if (!cleanReason) throw fail(400, 'RETURN_REASON_REQUIRED', 'Choose why the parcel came back.');
    if (typeof restock !== 'boolean') {
        throw fail(400, 'RESTOCK_CHOICE_REQUIRED', 'Choose whether the items go back into stock.');
    }
    return updateOrder({ orderNumber, adminUserId, action: 'ORDER_RETURNED' }, async (client, order) => {
        if (order.status === 'returned') {
            throw fail(409, 'ALREADY_RETURNED', `Order ${order.order_number} is already marked as returned.`);
        }
        if (!['dispatched', 'delivered'].includes(order.status)) {
            throw fail(400, 'ORDER_NOT_DISPATCHED', `Order ${order.order_number} is '${order.status}'. Only an order that was sent out can be returned.`);
        }

        const paid = order.payment_status === 'paid';
        let refundId = null;
        if (paid && order.payment_method === 'ONLINE') {
            const payment = (await client.query(
                `SELECT id, amount, currency FROM payments
                  WHERE order_id = $1 AND status = 'paid' AND gateway_status IS DISTINCT FROM 'PAID_DUPLICATE_ORDER_SETTLED'
                  ORDER BY updated_at DESC LIMIT 1`,
                [order.id]
            )).rows[0];
            if (!payment) throw fail(409, 'ORDER_NOT_PAID', `Order ${order.order_number} has no settled payment to refund.`);
            // Recorded as pending: the admin can lower the amount before approving it in Refunds.
            ({ refundId } = await createRefundIntent({
                orderId: order.id,
                paymentId: payment.id,
                amount: Number(payment.amount),
                currency: payment.currency,
                reason: `Parcel returned: ${cleanReason}`,
                origin: 'operator',
                idempotencyKey: `return-refund:${order.id}`,
                actorAdminId: adminUserId,
                client,
            }));
        }

        const restockedUnits = restock ? await restockReturnedOrder(client, { orderId: order.id, orderNumber: order.order_number }) : 0;
        await client.query(
            `UPDATE orders SET status = 'returned', payment_status = $2, updated_at = NOW() WHERE id = $1`,
            [order.id, paid ? 'refund_pending' : order.payment_status]
        );
        return {
            history: 'returned',
            note: `Parcel returned: ${cleanReason}. ${restock ? `${restockedUnits} pack(s) put back in stock` : 'Not put back in stock'}`,
            details: { reason: cleanReason, restock, restockedUnits, refundId },
            result: { restockedUnits, refundId },
        };
    });
}

/** The shop has given a returned COD customer their money back (cash, UPI or bank transfer). */
export function recordCashRefunded({ orderNumber, adminUserId = null }) {
    return updateOrder({ orderNumber, adminUserId, action: 'COD_CASH_REFUNDED' }, async (client, order) => {
        if (order.payment_method !== 'COD') {
            throw fail(400, 'NOT_COD_ORDER', 'Online payments are refunded from Refunds.');
        }
        if (order.status === 'returned' && order.payment_status === 'refunded') {
            throw fail(409, 'CASH_ALREADY_REFUNDED', `The refund for order ${order.order_number} has already been recorded.`);
        }
        if (order.status !== 'returned' || order.payment_status !== 'refund_pending') {
            throw fail(400, 'NO_CASH_TO_REFUND', `Order ${order.order_number} has no cash waiting to be given back.`);
        }
        await client.query(`UPDATE orders SET payment_status = 'refunded', updated_at = NOW() WHERE id = $1`, [order.id]);
        await client.query(
            `UPDATE payments SET status = 'refunded', gateway_status = 'COD_REFUNDED', updated_at = NOW()
              WHERE order_id = $1 AND gateway_status = 'COD_COLLECTED'`,
            [order.id]
        );
        const amount = Number(order.total_amount);
        return { history: 'cash_refunded', note: `Money given back: ₹${amount.toFixed(2)}`, details: { amount } };
    });
}
