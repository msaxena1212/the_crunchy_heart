/*
 * Telegram approval: drafts go to approvers with playable media and buttons; button taps run the
 * same approval logic as the admin console. Runs only against crunchy_heart_test. Telegram is a fake
 * (global fetch is replaced): no network request is made.
 */
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync } from 'node:fs';

const TEST_DB_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/crunchy_heart_test';
if (TEST_DB_URL.includes('neon.tech') || !TEST_DB_URL.includes('crunchy_heart_test')) {
    throw new Error('FATAL SAFETY VIOLATION: telegram tests must run against crunchy_heart_test only.');
}
process.env.DATABASE_URL = TEST_DB_URL;
process.env.DATABASE_URL_UNPOOLED = TEST_DB_URL;
process.env.NODE_ENV = 'test';
process.env.CASHFREE_CLIENT_ID = 'TEST_TG_CLIENT_ID';
process.env.CASHFREE_CLIENT_SECRET = 'TEST_TG_SECRET_KEY_1234567890abcdef';
process.env.CASHFREE_ENVIRONMENT = 'sandbox';
process.env.ORDER_TOKEN_SECRET = 'TEST_TG_ORDER_TOKEN_SECRET_0123456789abcdef';
process.env.OWNER_SESSION_SECRET = 'TEST_TG_OWNER_SESSION_SECRET_0123456789abcd';
process.env.RECOVERY_CODE_SECRET = 'TEST_TG_RECOVERY_CODE_SECRET_0123456789abcdef';
process.env.MEDIA_DIR = mkdtempSync(path.join(os.tmpdir(), 'tch-tg-'));
process.env.PUBLIC_MEDIA_BASE_URL = 'https://api.example.test/media';
process.env.META_PAGE_ACCESS_TOKEN = 'TEST_META_TOKEN';
process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '1';
process.env.FACEBOOK_PAGE_ID = '2';

const rand = () => Math.random().toString(36).slice(2, 9);
const APPROVER_ID = '111222333';
const adminEmail = `tg-${rand()}@example.test`;
process.env.TELEGRAM_BOT_TOKEN = '123:TEST';
process.env.TELEGRAM_WEBHOOK_SECRET = 'S'.repeat(40);
process.env.TELEGRAM_APPROVERS = `${APPROVER_ID}:${adminEmail}`;

// Fake Telegram: records every call.
const calls = [];
globalThis.fetch = async (url, init) => {
    const method = String(url).split('/').pop();
    const body = init.body instanceof FormData ? Object.fromEntries(init.body.entries()) : JSON.parse(init.body);
    calls.push({ method, body });
    return { status: 200, json: async () => ({ ok: true, result: { message_id: calls.length } }) };
};

const { query, pool } = await import('../src/db/pool.js');
const social = await import('../src/services/social-publishing.service.js');
const tg = await import('../src/services/telegram-approval.service.js');

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom'), Buffer.alloc(64)]);
const batchIds = [];
let adminId;

async function draft(kind = 'image') {
    const media = await social.saveSocialMedia(kind === 'video' ? MP4 : JPEG);
    const cover = kind === 'video' ? await social.saveSocialMedia(JPEG) : null;
    const res = await social.ingestSocialDrafts({
        input: { posts: [{ platform: 'instagram', title: 'Chai time', body: 'Evening chai deserves a crunch.', mediaUrl: media.url, coverUrl: cover?.url, altText: 'Makhana' }] },
    });
    batchIds.push(res.batchId);
    return res.drafts[0];
}
const status = async id => (await query(`SELECT status, body, scheduled_for FROM social_post_drafts WHERE id = $1`, [id])).rows[0];
const tap = (data, from = APPROVER_ID) => tg.handleTelegramUpdate({
    callback_query: { id: 'cb1', from: { id: Number(from) }, data, message: { chat: { id: Number(from) }, message_id: 5 } },
});

describe('Telegram approval', () => {
    before(async () => {
        const { rows } = await query(
            `INSERT INTO admin_users (email, password_hash, full_name, role, is_active) VALUES ($1, 'x', 'TG Admin', 'ADMIN', true) RETURNING id`,
            [adminEmail]);
        adminId = rows[0].id;
    });
    beforeEach(() => { calls.length = 0; });
    after(async () => {
        await new Promise(r => setTimeout(r, 300)); // let fire-and-forget notifications finish
        if (batchIds.length) await query(`DELETE FROM social_post_drafts WHERE batch_id = ANY($1::uuid[])`, [batchIds]);
        await query(`DELETE FROM admin_audit_logs WHERE admin_user_id = $1`, [adminId]);
        await query(`DELETE FROM admin_users WHERE id = $1`, [adminId]);
        await pool.end().catch(() => {});
    });

    test('config and webhook secret', () => {
        assert.equal(tg.telegramConfig().enabled, true);
        assert.equal(tg.telegramConfig({ ...process.env, TELEGRAM_WEBHOOK_SECRET: 'short' }).enabled, false);
        assert.equal(tg.webhookSecretValid('S'.repeat(40)), true);
        assert.equal(tg.webhookSecretValid('S'.repeat(39)), false);
        assert.equal(tg.webhookSecretValid(undefined), false);
    });

    test('a reel is sent as a streamable video with its cover, then the caption with buttons', async () => {
        const post = await draft('video');
        calls.length = 0;
        await tg.notifyNewDrafts([post]);
        const video = calls.find(c => c.method === 'sendVideo');
        assert.ok(video, 'sendVideo was called');
        assert.equal(video.body.supports_streaming, 'true');
        assert.ok(video.body.video instanceof Blob && video.body.video.type === 'video/mp4');
        assert.ok(video.body.thumbnail instanceof Blob);
        const msg = calls.filter(c => c.method === 'sendMessage').pop();
        assert.match(msg.body.text, /Evening chai deserves a crunch/);
        const buttons = msg.body.reply_markup.inline_keyboard.flat().map(b => b.callback_data);
        assert.deepEqual(buttons, [`a:${post.id}`, `n:${post.id}`, `e:${post.id}`, `r:${post.id}`]);
    });

    test('Approve schedules the next slot as the mapped admin, audited via telegram', async () => {
        const post = await draft();
        const res = await tap(`a:${post.id}`);
        assert.equal(res.done, 'approved');
        const row = await status(post.id);
        assert.equal(row.status, 'approved');
        assert.ok(new Date(row.scheduled_for) > new Date());
        const { rows } = await query(
            `SELECT details FROM admin_audit_logs WHERE entity_id = $1 AND action = 'social_post.approved'`, [post.id]);
        assert.equal(rows[0].details.via, 'telegram');
        assert.ok(calls.some(c => c.method === 'editMessageText' && /Approved for/.test(c.body.text)));
    });

    test('someone not in TELEGRAM_APPROVERS cannot approve', async () => {
        const post = await draft();
        const res = await tap(`a:${post.id}`, '999999999');
        assert.equal(res.ignored, 'not_approver');
        assert.equal((await status(post.id)).status, 'review');
    });

    test('Post now asks to confirm first, then approves for now', async () => {
        const post = await draft();
        assert.equal((await tap(`n:${post.id}`)).done, 'confirm_now');
        assert.equal((await status(post.id)).status, 'review');
        assert.equal((await tap(`N:${post.id}`)).done, 'publish_now');
        const row = await status(post.id);
        assert.equal(row.status, 'approved');
        assert.ok(new Date(row.scheduled_for) <= new Date());
    });

    test('Edit caption: a reply to the prompt updates the caption', async () => {
        const post = await draft();
        await tap(`e:${post.id}`);
        const prompt = calls.find(c => c.method === 'sendMessage' && c.body.reply_markup?.force_reply);
        assert.ok(prompt.body.reply_markup.force_reply);
        const res = await tg.handleTelegramUpdate({
            message: { from: { id: Number(APPROVER_ID) }, chat: { id: Number(APPROVER_ID) }, text: 'Chai + makhana = perfect evening.', reply_to_message: { text: prompt.body.text } },
        });
        assert.equal(res.done, 'edited');
        assert.equal((await status(post.id)).body, 'Chai + makhana = perfect evening.');
    });

    test('Reject, and a second action on a rejected post shows an error instead of throwing', async () => {
        const post = await draft();
        assert.equal((await tap(`r:${post.id}`)).done, 'rejected');
        assert.equal((await status(post.id)).status, 'rejected');
        const again = await tap(`a:${post.id}`);
        assert.ok(again.error);
        assert.ok(calls.some(c => c.method === 'answerCallbackQuery' && c.body.show_alert));
    });

    test('publish results are announced', async () => {
        await tg.notifyPublishResults([
            { platform: 'instagram', title: 'Chai', status: 'published', permalink: 'https://instagram.com/p/x' },
            { platform: 'x', title: 'Spices', status: 'failed', lastError: 'Rate limited' },
        ]);
        const text = calls.find(c => c.method === 'sendMessage' && /Posted/.test(c.body.text)).body.text;
        assert.match(text, /Posted: Instagram/);
        assert.match(text, /Failed: X/);
    });
});
