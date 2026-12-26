import crypto from 'node:crypto';

/*
| How customers receive their login code. LOGIN_CODE_PROVIDER decides:
|   empty or "test" - every code is TEST_LOGIN_CODE and nothing is sent. Not safe for a public shop.
|   "msg91"         - a random code is sent by SMS. Needs MSG91_AUTH_KEY and MSG91_TEMPLATE_ID.
| Any other value, or a missing key, refuses to sign anyone in rather than falling back to the test code.
*/
export const TEST_LOGIN_CODE = '111111';

const MSG91_URL = 'https://control.msg91.com/api/v5/otp';
const SEND_TIMEOUT_MS = 10000;

function sendError(logMessage, statusCode = 503) {
    console.error(`[AUTH] ${logMessage}`);
    return Object.assign(new Error('We could not send your login code right now. Please try again in a few minutes.'), { statusCode });
}

export function isTestLogin(env = process.env) {
    const provider = String(env.LOGIN_CODE_PROVIDER || '').trim().toLowerCase();
    if (provider === '' || provider === 'test') return true;
    if (provider !== 'msg91') throw sendError('LOGIN_CODE_PROVIDER has an unknown value.');
    if (!env.MSG91_AUTH_KEY || !env.MSG91_TEMPLATE_ID) throw sendError('MSG91_AUTH_KEY or MSG91_TEMPLATE_ID is missing.');
    return false;
}

export function newLoginCode() {
    return crypto.randomInt(0, 1000000).toString().padStart(6, '0');
}

/** Sends the code by SMS (https://docs.msg91.com/otp/sendotp). Never logs the code, the number or the key. */
export async function sendLoginCode({ phone, code, expiryMinutes, env = process.env, fetchImpl = fetch }) {
    const params = new URLSearchParams({
        template_id: env.MSG91_TEMPLATE_ID,
        mobile: `91${phone}`,
        otp: code,
        otp_expiry: String(expiryMinutes),
        realTimeResponse: '1',
    });

    let response;
    let body;
    try {
        response = await fetchImpl(`${MSG91_URL}?${params}`, {
            method: 'POST',
            headers: { authkey: env.MSG91_AUTH_KEY, 'content-type': 'application/json' },
            body: '{}',
            signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
        body = await response.json();
    } catch (error) {
        throw sendError(`MSG91 could not be reached (${error.name}).`, 502);
    }
    // MSG91 reports problems such as a wrong template with status 200, so the body decides.
    if (!response.ok || body?.type !== 'success') {
        throw sendError(`MSG91 refused the login code (status ${response.status}).`, 502);
    }
}
