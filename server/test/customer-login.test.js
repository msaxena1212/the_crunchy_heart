/** Customer login codes: test mode, real codes, limits and the SMS request. No SMS is ever sent. */
import { test, describe, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';

const TEST_DB_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/crunchy_heart_test';
if (!/@(127\.0\.0\.1|localhost):\d+\/crunchy_heart_test/.test(TEST_DB_URL)) {
    throw new Error('Tests only run against the local crunchy_heart_test database.');
}
process.env.DATABASE_URL = TEST_DB_URL;
process.env.DATABASE_URL_UNPOOLED = TEST_DB_URL;
process.env.NODE_ENV = 'test';
process.env.ORDER_TOKEN_SECRET = 'TEST_LOGIN_ORDER_TOKEN_SECRET_0123456789abcdef';

const { query, pool } = await import('../src/db/pool.js');
const { sendCustomerOtp, verifyCustomerOtp, OTP_MAX_PER_HOUR } = await import('../src/services/customer-auth.service.js');
const { sendLoginCode, TEST_LOGIN_CODE } = await import('../src/services/login-code.service.js');

const phones = [];
const newPhone = () => {
    const phone = `7${Math.floor(Math.random() * 1e9).toString().padStart(9, '0')}`;
    phones.push(phone);
    return phone;
};
const live = () => Object.assign(process.env, { LOGIN_CODE_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'test-key', MSG91_TEMPLATE_ID: 'test-template' });
const recorder = () => { const sent = []; return { sent, send: async m => { sent.push(m); } }; };
const wrongFor = code => (code === '000000' ? '000001' : '000000');
const age = phone => query(`UPDATE customer_otps SET created_at = created_at - INTERVAL '1 minute' WHERE phone = $1`, [phone]);

describe('Customer login codes', () => {
    beforeEach(() => { for (const k of ['LOGIN_CODE_PROVIDER', 'MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID']) delete process.env[k]; });
    after(async () => {
        await query(`DELETE FROM customer_otps WHERE phone = ANY($1)`, [phones]);
        await query(`DELETE FROM customers WHERE phone = ANY($1)`, [phones]);
        await pool.end();
    });

    test('1. Test mode sends nothing and signs in with the test code', async () => {
        const phone = newPhone();
        const { sent, send } = recorder();
        const res = await sendCustomerOtp({ phone, send });
        assert.equal(res.mockCode, TEST_LOGIN_CODE);
        assert.equal(sent.length, 0);
        assert.ok((await verifyCustomerOtp({ phone, otp: TEST_LOGIN_CODE })).token);
    });

    test('2. A real code is sent, never returned, and works once', async () => {
        live();
        const phone = newPhone();
        const { sent, send } = recorder();
        const res = await sendCustomerOtp({ phone, send });
        assert.equal(sent.length, 1);
        assert.match(sent[0].code, /^\d{6}$/);
        assert.ok(!JSON.stringify(res).includes(sent[0].code) && !('mockCode' in res));
        assert.ok((await verifyCustomerOtp({ phone, otp: sent[0].code })).token);
        await assert.rejects(verifyCustomerOtp({ phone, otp: sent[0].code }), /expired or was not requested/);
    });

    test('3. The test code is refused when real codes are on', async () => {
        live();
        const phone = newPhone();
        await assert.rejects(verifyCustomerOtp({ phone, otp: TEST_LOGIN_CODE }), /expired or was not requested/);
        let code;
        do {
            await query(`DELETE FROM customer_otps WHERE phone = $1`, [phone]);
            await sendCustomerOtp({ phone, send: async m => { code = m.code; } });
        } while (code === TEST_LOGIN_CODE);
        await assert.rejects(verifyCustomerOtp({ phone, otp: TEST_LOGIN_CODE }), /Incorrect/);
    });

    test('4. Three wrong tries lock the code, even for the right one', async () => {
        live();
        const phone = newPhone();
        const { sent, send } = recorder();
        await sendCustomerOtp({ phone, send });
        for (const left of [2, 1, 0]) {
            await assert.rejects(verifyCustomerOtp({ phone, otp: wrongFor(sent[0].code) }), new RegExp(`${left} attempt`));
        }
        await assert.rejects(verifyCustomerOtp({ phone, otp: sent[0].code }), e => e.statusCode === 429);
    });

    test('5. Limits: no quick resend, simultaneous requests send once, and an hourly cap', async () => {
        live();
        const phone = newPhone();
        const { sent, send } = recorder();
        const results = await Promise.allSettled([1, 2, 3].map(() => sendCustomerOtp({ phone, send })));
        assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
        assert.equal(sent.length, 1);
        for (let i = 1; i < OTP_MAX_PER_HOUR; i++) { await age(phone); await sendCustomerOtp({ phone, send }); }
        await age(phone);
        await assert.rejects(sendCustomerOtp({ phone, send }), e => e.statusCode === 429 && /hour/.test(e.message));
        assert.equal(sent.length, OTP_MAX_PER_HOUR);
    });

    test('6. A newer code replaces the older one', async () => {
        live();
        const phone = newPhone();
        const { sent, send } = recorder();
        do { await query(`DELETE FROM customer_otps WHERE phone = $1`, [phone]); sent.length = 0;
            await sendCustomerOtp({ phone, send }); await age(phone); await sendCustomerOtp({ phone, send });
        } while (sent[0].code === sent[1].code);
        await assert.rejects(verifyCustomerOtp({ phone, otp: sent[0].code }), /Incorrect/);
        assert.ok((await verifyCustomerOtp({ phone, otp: sent[1].code })).token);
    });

    test('7. A failed send cancels the code', async () => {
        live();
        const phone = newPhone();
        let code;
        await assert.rejects(sendCustomerOtp({ phone, send: async m => { code = m.code; throw new Error('down'); } }), /down/);
        await assert.rejects(verifyCustomerOtp({ phone, otp: code }), /expired or was not requested/);
    });

    test('8. Wrong settings refuse sign-in instead of using the test code', async () => {
        const phone = newPhone();
        for (const settings of [{ LOGIN_CODE_PROVIDER: 'mgs91' }, { LOGIN_CODE_PROVIDER: 'msg91' }]) {
            Object.assign(process.env, settings);
            await assert.rejects(sendCustomerOtp({ phone }), e => e.statusCode === 503);
            await assert.rejects(verifyCustomerOtp({ phone, otp: TEST_LOGIN_CODE }), e => e.statusCode === 503);
        }
    });

    test('9. The SMS request matches the MSG91 documentation, and refusals are errors', async () => {
        const env = { MSG91_AUTH_KEY: 'k', MSG91_TEMPLATE_ID: 't' };
        const calls = [];
        const reply = (status, body) => async (url, options) => { calls.push({ url: new URL(url), options }); return new Response(JSON.stringify(body), { status }); };
        const args = { phone: '9876543210', code: '012345', expiryMinutes: 10, env };
        await sendLoginCode({ ...args, fetchImpl: reply(200, { type: 'success' }) });
        const { url, options } = calls[0];
        assert.equal(url.origin + url.pathname, 'https://control.msg91.com/api/v5/otp');
        assert.deepEqual([url.searchParams.get('mobile'), url.searchParams.get('otp'), url.searchParams.get('template_id')], ['919876543210', '012345', 't']);
        assert.equal(options.method, 'POST');
        assert.equal(options.headers.authkey, 'k');
        assert.ok(!url.search.includes('authkey'));
        await assert.rejects(sendLoginCode({ ...args, fetchImpl: reply(200, { type: 'error', message: 'bad template' }) }), e => e.statusCode === 502);
        await assert.rejects(sendLoginCode({ ...args, fetchImpl: reply(401, {}) }), e => e.statusCode === 502);
        await assert.rejects(sendLoginCode({ ...args, fetchImpl: async () => { throw new TypeError('x'); } }), e => e.statusCode === 502);
    });
});
