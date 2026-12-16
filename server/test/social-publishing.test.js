/*
 * Social publishing: review -> approve -> scheduled publish.
 * Runs only against the local crunchy_heart_test database. Platform calls are replaced by fakes:
 * no network request is made.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, existsSync } from 'node:fs';

const TEST_DB_URL = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/crunchy_heart_test';
if (TEST_DB_URL.includes('neon.tech') || !TEST_DB_URL.includes('crunchy_heart_test')) {
    throw new Error('FATAL SAFETY VIOLATION: social tests must run against crunchy_heart_test only.');
}
process.env.DATABASE_URL = TEST_DB_URL;
process.env.DATABASE_URL_UNPOOLED = TEST_DB_URL;
process.env.NODE_ENV = 'test';
process.env.CASHFREE_CLIENT_ID = 'TEST_SOCIAL_CLIENT_ID';
process.env.CASHFREE_CLIENT_SECRET = 'TEST_SOCIAL_SECRET_KEY_1234567890abcdef';
process.env.CASHFREE_ENVIRONMENT = 'sandbox';
process.env.ORDER_TOKEN_SECRET = 'TEST_SOCIAL_ORDER_TOKEN_SECRET_0123456789abcdef';
process.env.OWNER_SESSION_SECRET = 'TEST_SOCIAL_OWNER_SESSION_SECRET_0123456789ab';
process.env.RECOVERY_CODE_SECRET = 'TEST_SOCIAL_RECOVERY_CODE_SECRET_0123456789abcdef';
process.env.MEDIA_DIR = mkdtempSync(path.join(os.tmpdir(), 'tch-social-'));
process.env.PUBLIC_MEDIA_BASE_URL = 'https://api.example.test/media';
// Fake credentials so instagram and facebook count as connected (no real call is made).
process.env.META_PAGE_ACCESS_TOKEN = 'TEST_META_TOKEN';
process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '1';
process.env.FACEBOOK_PAGE_ID = '2';

const { query, pool } = await import('../src/db/pool.js');
const social = await import('../src/services/social-publishing.service.js');

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const rand = () => Math.random().toString(36).slice(2, 9);
const adminIds = [];
const batchIds = [];

async function createAdmin() {
    const { rows } = await query(
        `INSERT INTO admin_users (email, password_hash, full_name, role, is_active)
         VALUES ($1, 'x', 'Social Test Admin', 'ADMIN', true) RETURNING id, role`,
        [`social-${rand()}@example.test`]
    );
    adminIds.push(rows[0].id);
    return rows[0];
}

async function reviewDraft(overrides = {}) {
    const media = await social.saveSocialMedia(JPEG);
    const res = await social.ingestSocialDrafts({
        input: {
            brief: { idea: 'Evening chai' },
            posts: [{ platform: 'instagram', title: 'Chai time', body: 'Evening chai deserves a crunch.', mediaUrl: media.url, altText: 'A bowl of makhana', ...overrides }],
        },
    });
    batchIds.push(res.batchId);
    return res.drafts[0];
}

describe('Social publishing', () => {
    before(async () => {
        // Clear any approved test posts left by an earlier run so the sweep sees only ours.
        await query(`UPDATE social_post_drafts SET status = 'rejected' WHERE status = 'approved' AND source = 'claude' AND title LIKE 'Chai%'`);
    });

    after(async () => {
        if (batchIds.length) await query(`DELETE FROM social_post_drafts WHERE batch_id = ANY($1::uuid[])`, [batchIds]);
        for (const id of adminIds) {
            await query(`DELETE FROM social_post_drafts WHERE created_by = $1`, [id]);
            await query(`DELETE FROM admin_audit_logs WHERE admin_user_id = $1`, [id]);
            await query(`DELETE FROM admin_users WHERE id = $1`, [id]);
        }
        await pool.end().catch(() => {});
    });

    test('1. The ingest token is required and must be long', () => {
        assert.equal(social.ingestTokenValid('Bearer anything', {}), false, 'disabled without a token');
        assert.equal(social.ingestTokenValid('Bearer short', { SOCIAL_INGEST_TOKEN: 'short' }), false, 'short tokens are refused');
        const token = 'a'.repeat(40);
        assert.equal(social.ingestTokenValid(`Bearer ${token}`, { SOCIAL_INGEST_TOKEN: token }), true);
        assert.equal(social.ingestTokenValid(`Bearer ${token}x`, { SOCIAL_INGEST_TOKEN: token }), false);
    });

    test('2. Media is identified by its bytes and stored under /media/social', async () => {
        const saved = await social.saveSocialMedia(JPEG);
        assert.match(saved.url, /^https:\/\/api\.example\.test\/media\/social\/[0-9a-f-]{36}\.jpg$/);
        assert.ok(existsSync(path.join(process.env.MEDIA_DIR, 'social', saved.url.split('/').pop())));
        await assert.rejects(() => social.saveSocialMedia(Buffer.from('<svg>not an image</svg>      ')), err => err.statusCode === 415);
    });

    test('3. Ingested posts land in review and cannot point at outside media', async () => {
        const draft = await reviewDraft();
        assert.equal(draft.status, 'review');
        assert.equal(draft.source, 'claude');
        assert.equal(draft.mediaType, 'image');
        await assert.rejects(
            () => social.ingestSocialDrafts({ input: { posts: [{ platform: 'instagram', title: 't', body: 'b', mediaUrl: 'https://evil.example/a.jpg' }] } }),
            err => err.statusCode === 400
        );
        await assert.rejects(
            () => social.ingestSocialDrafts({ input: { posts: [{ platform: 'x', title: 't', body: 'x'.repeat(281) }] } }),
            err => err.statusCode === 400 && /280/.test(err.message),
            'X captions are limited to 280 characters'
        );
    });

    test('4. Instagram needs a JPEG; PNG is refused at approval', async () => {
        const admin = await createAdmin();
        const png = await social.saveSocialMedia(PNG);
        const draft = await reviewDraft({ mediaUrl: png.url });
        await assert.rejects(() => social.approveSocialDraft({ actor: admin, draftId: draft.id }), err => /JPEG/.test(err.message));
    });

    test('5. Approval without a time takes the next free slot; a second post takes the next one', async () => {
        const admin = await createAdmin();
        const a = await social.approveSocialDraft({ actor: admin, draftId: (await reviewDraft()).id });
        const b = await social.approveSocialDraft({ actor: admin, draftId: (await reviewDraft()).id });
        assert.equal(a.draft.status, 'approved');
        assert.ok(new Date(a.draft.scheduledFor) > new Date());
        assert.notEqual(new Date(a.draft.scheduledFor).getTime(), new Date(b.draft.scheduledFor).getTime());
        // Slots are 09:00/13:00/19:00 IST.
        const ist = new Date(new Date(a.draft.scheduledFor).getTime() + 330 * 60000);
        assert.ok(['09:00', '13:00', '19:00'].includes(ist.toISOString().slice(11, 16)));
        // Approved posts are not editable; unschedule returns it to review.
        await assert.rejects(() => social.updateSocialDraft({ actor: admin, draftId: a.draft.id, input: { platform: 'instagram', title: 't', body: 'b' } }), err => err.statusCode === 409);
        const back = await social.unscheduleSocialDraft({ actor: admin, draftId: a.draft.id });
        assert.equal(back.draft.status, 'review');
        await social.rejectSocialDraft({ actor: admin, draftId: b.draft.id });
    });

    test('6. The sweep publishes only approved posts that are due, and records failures', async () => {
        const admin = await createAdmin();
        const due = await reviewDraft();
        const notApproved = await reviewDraft();
        const failing = await reviewDraft({ platform: 'facebook' });
        await social.approveSocialDraft({ actor: admin, draftId: due.id, now: true });
        await social.approveSocialDraft({ actor: admin, draftId: failing.id, now: true });

        const calls = [];
        const adapters = {
            instagram: async post => { calls.push(post.id); return { id: 'IG123', permalink: 'https://instagram.example/p/1' }; },
            facebook: async () => { throw new Error('Meta: token expired'); },
        };
        const result = await social.runSocialPublishSweep({ limit: 10, adapters });
        assert.ok(result.published >= 1 && result.failed >= 1);
        assert.deepEqual(calls.filter(id => id === notApproved.id), [], 'a post in review is never published');

        const rows = await query(`SELECT id, status, external_post_id, last_error FROM social_post_drafts WHERE id = ANY($1::uuid[])`, [[due.id, notApproved.id, failing.id]]);
        const byId = Object.fromEntries(rows.rows.map(r => [r.id, r]));
        assert.equal(byId[due.id].status, 'published');
        assert.equal(byId[due.id].external_post_id, 'IG123');
        assert.equal(byId[notApproved.id].status, 'review');
        assert.equal(byId[failing.id].status, 'failed');
        assert.match(byId[failing.id].last_error, /token expired/);

        // A failed post can be edited (back to review) and approved again.
        const edited = await social.updateSocialDraft({ actor: admin, draftId: failing.id, input: { platform: 'facebook', title: 'Retry', body: 'Again' } });
        assert.equal(edited.draft.status, 'review');
    });

    test('7. A post stuck in publishing is failed, never re-published automatically', async () => {
        const draft = await reviewDraft();
        await query(`UPDATE social_post_drafts SET status = 'publishing', publish_started_at = NOW() - INTERVAL '2 hours' WHERE id = $1`, [draft.id]);
        let called = false;
        await social.runSocialPublishSweep({ adapters: { instagram: async () => { called = true; return { id: 'x' }; } } });
        const { rows } = await query(`SELECT status, last_error FROM social_post_drafts WHERE id = $1`, [draft.id]);
        assert.equal(rows[0].status, 'failed');
        assert.match(rows[0].last_error, /may already be posted/);
        assert.equal(called, false);
    });

    test('8. Slot times are computed in India time', () => {
        const from = new Date('2026-12-15T10:00:00Z'); // 15:30 IST
        const [first, second] = social.slotTimesUtc(from, 2, ['09:00', '13:00', '19:00']);
        assert.equal(first.toISOString(), '2026-12-15T03:30:00.000Z');
        assert.equal(second.toISOString(), '2026-12-15T07:30:00.000Z');
    });
});
