/*
|--------------------------------------------------------------------------
| COD order cancellation
|--------------------------------------------------------------------------
| A Cash on Delivery order may be cancelled by the customer or an admin
| until it is dispatched. Nothing has been paid, so cancelling only releases
| the stock reserved at checkout and marks the order cancelled.
*/

import { withTransaction } from '../db/transaction.js';
import { releaseOrderInventoryReservations } from './inventory.service.js';
import { releaseCouponRedemption } from './coupon.service.js';

const CANCELLABLE_STATUSES = new Set(['pending', 'confirmed', 'processing']);

function fail(statusCode, code, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    error.code = code;
    return error;
}

/**
 * Cancel a COD order that has not shipped.
 *
 * @param {object} params
 * @param {string} params.orderNumber
 * @param {'customer'|'admin'} params.actor
 * @param {string} [params.reason]
 * @param {(order: object) => boolean} [params.authorize] customer-side ownership check
 */
export async function cancelCodOrder({ orderNumber, actor, reason = null, authorize = null }) {
    if (!orderNumber || typeof orderNumber !== 'string') {
        throw fail(400, 'ORDER_NUMBER_REQUIRED', 'A valid order number is required.');
    }
    const cleanReason = reason ? String(reason).trim().slice(0, 300) : null;

    return withTransaction(async (client) => {
        const res = await client.query(
            `SELECT id, order_number, status, payment_status, payment_method, phone, customer_id, total_amount, notes
             FROM orders WHERE order_number = $1 FOR UPDATE`,
            [orderNumber.trim()]
        );
        if (!res.rows.length) {
            throw fail(404, 'ORDER_NOT_FOUND', `Order ${orderNumber} was not found.`);
        }
        const order = res.rows[0];

        if (authorize && !(await authorize(order))) {
            throw fail(403, 'NOT_ORDER_OWNER', 'You are not allowed to cancel this order.');
        }
        if (order.payment_method !== 'COD') {
            throw fail(400, 'NOT_COD_ORDER', 'Only Cash on Delivery orders can be cancelled here. Paid orders need a refund.');
        }
        if (order.status === 'cancelled') {
            return { orderNumber: order.order_number, status: 'cancelled', alreadyCancelled: true };
        }
        if (!CANCELLABLE_STATUSES.has(order.status)) {
            throw fail(409, 'ORDER_ALREADY_SHIPPED',
                `Order ${order.order_number} is '${order.status}' and can no longer be cancelled.`);
        }

        await releaseOrderInventoryReservations(client, {
            orderId: order.id,
            notes: `COD order ${order.order_number} cancelled by ${actor}`,
        });

        await releaseCouponRedemption(client, order.id);

        const note = `[CANCELLED by ${actor}${cleanReason ? `: ${cleanReason}` : ''}]`;
        const updated = await client.query(
            `UPDATE orders
             SET status = 'cancelled',
                 notes = CASE WHEN notes IS NULL OR notes = '' THEN $2 ELSE notes || E'\n' || $2 END,
                 updated_at = NOW()
             WHERE id = $1
             RETURNING order_number, status`,
            [order.id, note]
        );

        return { orderNumber: updated.rows[0].order_number, status: updated.rows[0].status, alreadyCancelled: false };
    });
}

/*
|--------------------------------------------------------------------------
| Admin: cancel a paid ONLINE order and refund it in full
|--------------------------------------------------------------------------
| 1. A full refund intent is recorded through createRefundIntent, which keeps
|    its own over-refund and idempotency guards (one refund per order).
| 2. One transaction cancels the order, releases stock and coupon, marks the
|    payment refund_pending and approves the refund in the admin's name.
| 3. The refund is submitted to Cashfree straight away. If the outcome is not
|    final, the refund sweep keeps reconciling it; nothing is resubmitted.
| Allowed until the order is dispatched. Dispatched orders need a return.
*/
export async function cancelAndRefundOnlineOrder({ orderNumber, actor, reason = null, provider }) {
    const { assertActiveAdmin } = await import('./admin-refund.service.js');
    const { createRefundIntent, processRefund, refundProvider } = await import('./refund.service.js');
    await assertActiveAdmin(actor);

    if (!orderNumber || typeof orderNumber !== 'string') {
        throw fail(400, 'ORDER_NUMBER_REQUIRED', 'A valid order number is required.');
    }
    const cleanReason = reason ? String(reason).trim().slice(0, 300) : null;

    const lookup = await withTransaction(async (client) => {
        const res = await client.query(
            `SELECT o.id, o.order_number, o.status, o.payment_status, o.payment_method,
                    p.id AS payment_id, p.amount, p.currency
             FROM orders o
             LEFT JOIN payments p ON p.order_id = o.id AND p.status = 'paid'
             WHERE o.order_number = $1
             ORDER BY p.updated_at DESC NULLS LAST
             LIMIT 1`,
            [orderNumber.trim()]
        );
        return res.rows[0] || null;
    });

    if (!lookup) {
        throw fail(404, 'ORDER_NOT_FOUND', `Order ${orderNumber} was not found.`);
    }
    if (lookup.payment_method !== 'ONLINE') {
        throw fail(400, 'NOT_ONLINE_ORDER', 'Use Cancel COD Order for Cash on Delivery orders.');
    }

    const idempotencyKey = `admin-cancel-refund:${lookup.id}`;

    // A repeat click after the order was already cancelled returns the existing refund.
    if (lookup.status === 'cancelled') {
        const existing = await withTransaction((client) => client.query(
            `SELECT id, status FROM refunds WHERE idempotency_key = $1`, [idempotencyKey]));
        if (existing.rows.length) {
            return { orderNumber: lookup.order_number, status: 'cancelled', refundId: existing.rows[0].id,
                     refundStatus: existing.rows[0].status, alreadyCancelled: true };
        }
        throw fail(409, 'ORDER_ALREADY_CANCELLED', `Order ${lookup.order_number} is already cancelled.`);
    }
    if (!CANCELLABLE_STATUSES.has(lookup.status)) {
        throw fail(409, 'ORDER_ALREADY_SHIPPED',
            `Order ${lookup.order_number} is '${lookup.status}' and can no longer be cancelled. Handle it as a return.`);
    }
    if (lookup.payment_status !== 'paid' || !lookup.payment_id) {
        throw fail(409, 'ORDER_NOT_PAID', `Order ${lookup.order_number} has no settled payment to refund.`);
    }

    const intent = await createRefundIntent({
        orderId: lookup.id,
        paymentId: lookup.payment_id,
        amount: Number(lookup.amount),
        currency: lookup.currency,
        reason: cleanReason ? `Order cancelled by admin: ${cleanReason}` : 'Order cancelled by admin',
        origin: 'operator',
        idempotencyKey,
        actorAdminId: actor.id,
    });

    await withTransaction(async (client) => {
        const res = await client.query(
            `SELECT id, order_number, status, payment_status FROM orders WHERE id = $1 FOR UPDATE`,
            [lookup.id]
        );
        const order = res.rows[0];
        if (!CANCELLABLE_STATUSES.has(order.status)) {
            throw fail(409, 'ORDER_ALREADY_SHIPPED',
                `Order ${order.order_number} is '${order.status}' and can no longer be cancelled.`);
        }

        await releaseOrderInventoryReservations(client, {
            orderId: order.id,
            notes: `Online order ${order.order_number} cancelled and refunded by admin`,
        });
        await releaseCouponRedemption(client, order.id);

        const note = `[CANCELLED and REFUND started by admin${cleanReason ? `: ${cleanReason}` : ''}]`;
        await client.query(
            `UPDATE orders
             SET status = 'cancelled',
                 payment_status = 'refund_pending',
                 notes = CASE WHEN notes IS NULL OR notes = '' THEN $2 ELSE notes || E'\n' || $2 END,
                 updated_at = NOW()
             WHERE id = $1`,
            [order.id, note]
        );

        const approved = await client.query(
            `UPDATE refunds
             SET status = 'approved', approved_by_admin_id = $2, approved_at = NOW(), next_attempt_at = NOW()
             WHERE id = $1 AND status = 'pending'
             RETURNING id`,
            [intent.refundId, actor.id]
        );

        await client.query(
            `INSERT INTO admin_audit_logs (admin_user_id, action, entity_type, entity_id, details)
             VALUES ($1, 'order.cancelled_with_refund', 'order', $2, $3::jsonb)`,
            [actor.id, String(order.id), JSON.stringify({
                orderNumber: order.order_number,
                refundId: intent.refundId,
                refundApproved: approved.rows.length > 0,
                reason: cleanReason,
            })]
        );
    });

    // Submit now. Any non-final outcome is left for the refund sweep to reconcile.
    let refundStatus = 'approved';
    try {
        const result = await processRefund({ refundId: intent.refundId, provider: provider || refundProvider });
        if (result?.outcome && !['not_claimed', 'lease_lost'].includes(result.outcome)) {
            refundStatus = result.outcome;
        }
    } catch (error) {
        console.error('Immediate refund submission failed; the refund sweep will retry.', {
            refundId: intent.refundId,
            code: error.code,
        });
    }

    return {
        orderNumber: lookup.order_number,
        status: 'cancelled',
        refundId: intent.refundId,
        refundStatus,
        alreadyCancelled: false,
    };
}
