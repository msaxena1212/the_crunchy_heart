import crypto from 'node:crypto';
import { query } from '../db/pool.js';
import { withTransaction } from '../db/transaction.js';
import { TEST_LOGIN_CODE, isTestLogin, newLoginCode, sendLoginCode } from './login-code.service.js';

export const OTP_EXPIRY_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 3;
export const OTP_MAX_PER_HOUR = 5;
export const OTP_RESEND_SECONDS = 25; // The website offers "Resend" after 30 seconds.
export const SESSION_DURATION_DAYS = 30;

function hashOtp(phone, otp) {
    return crypto
        .createHash('sha256')
        .update(`${phone}:${otp}:${process.env.ORDER_TOKEN_SECRET || 'tch-salt'}`)
        .digest('hex');
}

/**
 * Normalizes an Indian phone number to 10 digits (without country code)
 */
export function normalizePhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 10) return digits;
    if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
    throw new Error('Please enter a valid 10-digit mobile number.');
}

const failure = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

/**
 * Sends a login code to a mobile number. In test mode nothing is sent and the code is always the test code.
 */
export async function sendCustomerOtp({ phone, channel = 'sms', purpose = 'LOGIN', send = sendLoginCode }) {
    const cleanPhone = normalizePhone(phone);
    const testMode = isTestLogin();
    if (!testMode && !/^[6-9]/.test(cleanPhone)) {
        throw failure('Please enter a valid 10-digit mobile number.');
    }

    // Real codes go out by SMS only.
    const chosenChannel = testMode && channel === 'whatsapp' ? 'whatsapp' : 'sms';
    const otp = testMode ? TEST_LOGIN_CODE : newLoginCode();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    const otpId = await withTransaction(async (client) => {
        // One request at a time per number, so simultaneous requests cannot pass the limits.
        await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`customer_otp:${cleanPhone}`]);

        if (!testMode) {
            const recent = (await client.query(
                `SELECT COUNT(*)::int AS sent,
                        COALESCE(bool_or(created_at > NOW() - make_interval(secs => $2)), false) AS just_sent
                 FROM customer_otps
                 WHERE phone = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
                [cleanPhone, OTP_RESEND_SECONDS]
            )).rows[0];
            if (recent.sent >= OTP_MAX_PER_HOUR) {
                throw failure('Too many codes requested for this number. Please try again in an hour.', 429);
            }
            if (recent.just_sent) {
                throw failure('A code was just sent. Please wait a moment before asking for another.', 429);
            }
        }

        // Only the newest code works.
        await client.query(
            `UPDATE customer_otps SET consumed_at = NOW() WHERE phone = $1 AND consumed_at IS NULL`,
            [cleanPhone]
        );
        const inserted = await client.query(
            `INSERT INTO customer_otps (phone, otp_hash, purpose, channel, max_attempts, expires_at)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
            [cleanPhone, hashOtp(cleanPhone, otp), purpose, chosenChannel, OTP_MAX_ATTEMPTS, expiresAt]
        );
        return inserted.rows[0].id;
    });

    if (!testMode) {
        try {
            await send({ phone: cleanPhone, code: otp, expiryMinutes: OTP_EXPIRY_MINUTES });
        } catch (error) {
            await query(`UPDATE customer_otps SET consumed_at = NOW() WHERE id = $1`, [otpId]);
            throw error;
        }
    }

    return {
        success: true,
        channel: chosenChannel,
        phone: cleanPhone,
        expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
        ...(testMode ? { mockCode: TEST_LOGIN_CODE } : {})
    };
}

/**
 * Verifies the OTP, creates/finds the customer record, and generates a customer session token.
 */
export async function verifyCustomerOtp({ phone, otp, ipAddress = null, userAgent = null }) {
    const cleanPhone = normalizePhone(phone);
    const code = String(otp || '').trim();

    if (!code || !/^\d{6}$/.test(code)) {
        throw new Error('Please enter a valid 6-digit numeric verification code.');
    }

    const isMasterMatch = isTestLogin() && code === TEST_LOGIN_CODE;

    const result = await withTransaction(async (client) => {
        // Find latest active OTP
        const otpResult = await client.query(
            `SELECT * FROM customer_otps
             WHERE phone = $1 AND consumed_at IS NULL AND expires_at > NOW()
             ORDER BY created_at DESC
             LIMIT 1
             FOR UPDATE`,
            [cleanPhone]
        );

        const otpRecord = otpResult.rows[0];

        // Failures are returned, not thrown: throwing here would undo the saved attempt count.
        if (!otpRecord && !isMasterMatch) {
            return { error: failure('Verification code has expired or was not requested. Please request a new code.') };
        }

        if (otpRecord && otpRecord.attempts >= otpRecord.max_attempts) {
            return { error: failure('Too many invalid attempts. Please request a fresh code.', 429) };
        }

        if (otpRecord && hashOtp(cleanPhone, code) !== otpRecord.otp_hash && !isMasterMatch) {
            await client.query(
                `UPDATE customer_otps SET attempts = attempts + 1 WHERE id = $1`,
                [otpRecord.id]
            );
            const remaining = otpRecord.max_attempts - (otpRecord.attempts + 1);
            return { error: failure(`Incorrect verification code. ${remaining} attempt(s) remaining.`) };
        }

        // Consume OTP if record exists
        if (otpRecord) {
            await client.query(
                `UPDATE customer_otps SET consumed_at = NOW() WHERE id = $1`,
                [otpRecord.id]
            );
        }

        // Find or create customer
        let customerRes = await client.query(
            `SELECT * FROM customers WHERE phone = $1`,
            [cleanPhone]
        );

        let customer;
        if (!customerRes.rows.length) {
            const insertRes = await client.query(
                `INSERT INTO customers (phone, first_name, is_guest, is_active)
                 VALUES ($1, 'Crunch Lover', false, true)
                 RETURNING *`,
                [cleanPhone]
            );
            customer = insertRes.rows[0];
        } else {
            customer = customerRes.rows[0];
        }

        // Create 30-day session
        const sessionToken = crypto.randomBytes(32).toString('hex');
        const sessionExpiresAt = new Date(Date.now() + SESSION_DURATION_DAYS * 24 * 60 * 60 * 1000);

        await client.query(
            `INSERT INTO customer_sessions (
                customer_id, session_token, auth_provider, ip_address, user_agent, expires_at
             ) VALUES ($1, $2, 'phone_otp', $3, $4, $5)`,
            [customer.id, sessionToken, ipAddress, userAgent, sessionExpiresAt]
        );

        return {
            success: true,
            token: sessionToken,
            expiresAt: sessionExpiresAt.toISOString(),
            customer: {
                id: customer.id,
                phone: customer.phone,
                name: customer.first_name ? `${customer.first_name} ${customer.last_name || ''}`.trim() : 'Customer',
                email: customer.email
            }
        };
    });

    if (result.error) throw result.error;
    return result;
}

/**
 * Validates a session token and returns the authenticated customer.
 */
export async function getSessionCustomer(token) {
    if (!token) return null;

    const res = await query(
        `SELECT c.id, c.phone, c.first_name, c.last_name, c.email, cs.expires_at, cs.auth_provider
         FROM customer_sessions cs
         JOIN customers c ON cs.customer_id = c.id
         WHERE cs.session_token = $1 AND cs.expires_at > NOW() AND c.is_active = true`,
        [token]
    );

    if (!res.rows.length) return null;
    const row = res.rows[0];
    return {
        id: row.id,
        phone: row.phone,
        name: row.first_name ? `${row.first_name} ${row.last_name || ''}`.trim() : 'Customer',
        email: row.email,
        authProvider: row.auth_provider
    };
}

/**
 * Logs out a customer by terminating their active session.
 */
export async function logoutCustomer(token) {
    if (!token) return;
    await query(`DELETE FROM customer_sessions WHERE session_token = $1`, [token]);
}

/**
 * Returns past orders for a customer (by customer_id or phone number).
 */
export async function getCustomerOrders(customerId, phone) {
    const cleanPhone = phone ? normalizePhone(phone) : null;
    const res = await query(
        `SELECT o.id, o.order_number, o.status, o.payment_status, o.payment_method,
                o.subtotal, o.shipping_amount, o.discount_amount, o.total_amount,
                o.shipping_address, o.created_at,
                COALESCE(
                    json_agg(
                        json_build_object(
                            'id', oi.id,
                            'productName', oi.product_name,
                            'variantName', oi.variant_name,
                            'quantity', oi.quantity,
                            'unitPrice', oi.unit_price,
                            'totalPrice', oi.total_price
                        )
                    ) FILTER (WHERE oi.id IS NOT NULL),
                    '[]'
                ) AS items
         FROM orders o
         LEFT JOIN order_items oi ON oi.order_id = o.id
         WHERE o.customer_id = $1 OR ($2::text IS NOT NULL AND o.phone = $2)
         GROUP BY o.id
         ORDER BY o.created_at DESC`,
        [customerId, cleanPhone]
    );
    return res.rows;
}

/**
 * Updates a customer profile (name, email).
 */
export async function updateCustomerProfile(customerId, { name, email }) {
    const parts = String(name || '').trim().split(/\s+/);
    const firstName = parts[0] || 'Customer';
    const lastName = parts.slice(1).join(' ') || null;
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;

    const res = await query(
        `UPDATE customers
         SET first_name = $1, last_name = $2, email = COALESCE($3, email), updated_at = NOW()
         WHERE id = $4
         RETURNING id, phone, first_name, last_name, email`,
        [firstName, lastName, cleanEmail, customerId]
    );

    if (!res.rows.length) {
        throw new Error('Customer not found.');
    }

    const row = res.rows[0];
    return {
        id: row.id,
        phone: row.phone,
        name: `${row.first_name} ${row.last_name || ''}`.trim(),
        email: row.email
    };
}
