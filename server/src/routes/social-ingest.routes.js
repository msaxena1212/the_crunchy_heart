import express, { Router } from 'express';
import { ingestTokenValid, ingestSocialDrafts, saveSocialMedia, recentSocialPosts, SOCIAL_MEDIA_LIMITS } from '../services/social-publishing.service.js';

/*
 * Used by the Claude generation routine (social/ingest.mjs). Bearer SOCIAL_INGEST_TOKEN.
 * It can only upload media and create drafts in 'review'. Approving and publishing need an
 * administrator in the admin console. Disabled unless SOCIAL_INGEST_TOKEN (32+ chars) is set.
 */
const router = Router();

router.use((req, res, next) => {
    if (!ingestTokenValid(req.get('authorization'))) {
        return res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Invalid ingest token.' });
    }
    return next();
});

const wrap = fn => async (req, res, next) => {
    try {
        res.json({ success: true, ...(await fn(req)) });
    } catch (err) {
        next(err);
    }
};

router.post('/media',
    express.raw({ type: () => true, limit: SOCIAL_MEDIA_LIMITS.maxVideoBytes + 64 * 1024 }),
    wrap(async req => ({ media: await saveSocialMedia(Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)) })));

router.get('/recent', wrap(req => recentSocialPosts({ days: req.query?.days })));

router.post('/drafts', wrap(req => ingestSocialDrafts({ input: req.body || {} })));

export default router;
