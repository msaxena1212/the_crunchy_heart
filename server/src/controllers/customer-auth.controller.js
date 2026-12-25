import {
    sendCustomerOtp,
    verifyCustomerOtp,
    getSessionCustomer,
    logoutCustomer,
    getCustomerOrders,
    updateCustomerProfile
} from '../services/customer-auth.service.js';
import { cancelCodOrder } from '../services/order-cancellation.service.js';
import { normalizePhone } from '../services/customer-auth.service.js';
import { addReviewPhoto, deleteReviewPhoto, getReviewableProducts, submitReview } from '../services/review.service.js';
import { parseCookies } from '../middleware/admin-auth.js';

const CUSTOMER_COOKIE_NAME = 'tch_customer_session';
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

function extractCustomerToken(req) {
    const cookies = req.cookies || parseCookies(req.headers.cookie);
    if (cookies && cookies[CUSTOMER_COOKIE_NAME]) {
        return cookies[CUSTOMER_COOKIE_NAME];
    }
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
        const bearer = authHeader.slice(7).trim();
        if (bearer && bearer !== 'null' && bearer !== 'undefined') {
            return bearer;
        }
    }
    return null;
}

function setCustomerSessionCookie(res, token) {
    const isSecure = process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'staging' || (process.env.CLIENT_URL || '').startsWith('https://');
    const parts = [
        `${CUSTOMER_COOKIE_NAME}=${encodeURIComponent(token)}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    ];
    if (isSecure) {
        parts.push('Secure');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
}

function clearCustomerSessionCookie(res) {
    const isSecure = process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'staging' || (process.env.CLIENT_URL || '').startsWith('https://');
    const parts = [
        `${CUSTOMER_COOKIE_NAME}=`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=0',
    ];
    if (isSecure) {
        parts.push('Secure');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
}

export async function requestOtpController(req, res, next) {
    try {
        const { phone, channel, purpose } = req.body;
        const result = await sendCustomerOtp({ phone, channel, purpose });
        return res.json(result);
    } catch (error) {
        return res.status(error.statusCode || 400).json({
            success: false,
            message: error.message
        });
    }
}

export async function verifyOtpController(req, res, next) {
    try {
        const { phone, otp } = req.body;
        const ipAddress = req.ip || req.connection?.remoteAddress;
        const userAgent = req.headers['user-agent'] || '';

        const result = await verifyCustomerOtp({
            phone,
            otp,
            ipAddress,
            userAgent
        });

        if (result?.success && result?.token) {
            setCustomerSessionCookie(res, result.token);
        }

        return res.json(result);
    } catch (error) {
        return res.status(error.statusCode || 400).json({
            success: false,
            message: error.message
        });
    }
}

export async function getMeController(req, res, next) {
    try {
        // Anonymous visitors are normal: answer 200 with no customer so the browser console stays clean.
        const token = extractCustomerToken(req);

        if (!token) {
            return res.json({ success: true, customer: null });
        }

        const customer = await getSessionCustomer(token);
        if (!customer) {
            clearCustomerSessionCookie(res);
            return res.json({ success: true, customer: null });
        }

        return res.json({ success: true, customer });
    } catch (error) {
        next(error);
    }
}

export async function getOrdersController(req, res, next) {
    try {
        const token = extractCustomerToken(req);

        if (!token) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }

        const customer = await getSessionCustomer(token);
        if (!customer) {
            clearCustomerSessionCookie(res);
            return res.status(401).json({ success: false, message: 'Session expired or invalid.' });
        }

        const orders = await getCustomerOrders(customer.id, customer.phone);
        return res.json({ success: true, orders });
    } catch (error) {
        next(error);
    }
}

export async function updateProfileController(req, res, next) {
    try {
        const token = extractCustomerToken(req);

        if (!token) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }

        const customer = await getSessionCustomer(token);
        if (!customer) {
            clearCustomerSessionCookie(res);
            return res.status(401).json({ success: false, message: 'Session expired or invalid.' });
        }

        const updated = await updateCustomerProfile(customer.id, req.body || {});
        return res.json({ success: true, customer: updated });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
}

export async function logoutController(req, res, next) {
    try {
        const token = extractCustomerToken(req);
        if (token) {
            await logoutCustomer(token);
        }
        clearCustomerSessionCookie(res);
        return res.json({ success: true, message: 'Logged out successfully.' });
    } catch (error) {
        next(error);
    }
}

/** Runs `fn(customer)` for a signed-in customer; answers 401 otherwise. */
const withCustomer = fn => async (req, res, next) => {
    try {
        const token = extractCustomerToken(req);
        const customer = token ? await getSessionCustomer(token) : null;
        if (!customer) {
            if (token) clearCustomerSessionCookie(res);
            return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
        }
        return res.json({ success: true, ...(await fn(customer, req)) });
    } catch (error) {
        next(error);
    }
};

export const getReviewableController = withCustomer(async customer => ({ products: await getReviewableProducts(customer) }));
export const submitReviewController = withCustomer((customer, req) => submitReview({ customer, input: req.body || {} }));
export const addReviewPhotoController = withCustomer((customer, req) => addReviewPhoto({
    customer, productId: req.params.productId, buffer: Buffer.isBuffer(req.body) ? req.body : null,
}));
export const deleteReviewPhotoController = withCustomer((customer, req) => deleteReviewPhoto({ customer, photoId: req.params.photoId }));

export async function cancelOrderController(req, res, next) {
    try {
        const token = extractCustomerToken(req);
        if (!token) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }
        const customer = await getSessionCustomer(token);
        if (!customer) {
            clearCustomerSessionCookie(res);
            return res.status(401).json({ success: false, message: 'Session expired or invalid.' });
        }
        const myPhone = customer.phone ? normalizePhone(customer.phone) : null;
        const result = await cancelCodOrder({
            orderNumber: req.params.orderNumber,
            actor: 'customer',
            reason: req.body?.reason,
            authorize: (order) =>
                order.customer_id === customer.id || (myPhone && order.phone === myPhone),
        });
        return res.json({ success: true, message: 'Your order has been cancelled.', ...result });
    } catch (error) {
        next(error);
    }
}
