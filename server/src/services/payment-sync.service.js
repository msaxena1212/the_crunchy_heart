/*
|--------------------------------------------------------------------------
| Customer-triggered payment sync
|--------------------------------------------------------------------------
| The Cashfree webhook is the normal way an online order becomes paid. When
| it is late or never arrives, the order page stayed "Payment Pending" even
| though the customer had paid. This asks Cashfree directly (server to
| server, so the answer can be trusted) about every open attempt of an
| order and settles it through the same hardened reconciler the admin
| tools use: amounts, currency and identity are all re-validated there.
*/

import { query } from '../db/pool.js';
import { getCashfreePayments, resolveCashfreePaymentStatus } from './cashfree.service.js';
import { reconcilePaymentAttempt } from './reconciliation.service.js';

/**
 * @param {number|string} orderId local orders.id
 * @returns {Promise<{ settled: boolean, gatewayPending: boolean }>}
 */
export async function syncOrderPaymentsWithGateway(orderId) {
    const attempts = await query(
        `SELECT provider_order_id, status
         FROM payments
         WHERE order_id = $1 AND provider = 'cashfree' AND provider_order_id IS NOT NULL
         ORDER BY created_at DESC`,
        [orderId]
    );

    let settled = false;
    let gatewayPending = false;

    for (const attempt of attempts.rows) {
        if (attempt.status === 'paid' || attempt.status === 'refunded') continue;

        let gatewayStatus = 'UNKNOWN';
        try {
            gatewayStatus = resolveCashfreePaymentStatus(await getCashfreePayments(attempt.provider_order_id));
        } catch (error) {
            if (error.statusCode !== 404) {
                // Could not reach the gateway: treat as unresolved, never as unpaid.
                gatewayPending = true;
                console.warn('Payment sync: gateway lookup failed', { providerOrderId: attempt.provider_order_id, code: error.code });
            }
            continue;
        }

        if (gatewayStatus === 'PENDING') {
            gatewayPending = true;
            continue;
        }

        if (gatewayStatus === 'SUCCESS' || gatewayStatus === 'FAILED') {
            try {
                const result = await reconcilePaymentAttempt({ providerOrderId: attempt.provider_order_id });
                if (gatewayStatus === 'SUCCESS') {
                    if (result?.reconciled || result?.action === 'ALREADY_SETTLED') {
                        settled = true;
                    } else {
                        // A success the reconciler would not settle needs a human; never let it be cancelled as unpaid.
                        gatewayPending = true;
                    }
                }
            } catch (error) {
                if (gatewayStatus === 'SUCCESS') gatewayPending = true;
                console.error('Payment sync: reconcile failed', { providerOrderId: attempt.provider_order_id, message: error.message });
            }
        }
    }

    return { settled, gatewayPending };
}
