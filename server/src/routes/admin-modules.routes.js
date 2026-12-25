import express, { Router } from 'express';
import {
    getProductMedia,
    postProductMedia,
    deleteProductMediaItem,
    putProductMediaOrder,
    getPairs,
    putPairs,
    getReviews,
    postApproveReview,
    postRejectReview,
}from '../controllers/admin-modules.controller.js';
import { MEDIA_LIMITS } from '../services/product-media.service.js';
import { SOCIAL_MEDIA_LIMITS } from '../services/social-publishing.service.js';
import {
    getDashboard,
    getProducts,
    getProduct,
    putProduct,
    putProductRatePerKg,
    putVariant,
    getInventory,
    getCoupons,
    postCoupon,
    putCoupon,
    getCustomers,
    getIntegrations,
    getBusinessSettingsCtl,
    putBusinessSettings,
    getSocialDrafts,
    postSocialDraft,
    putSocialDraft,
    postPublishSocialDraft,
    postApproveSocialDraft,
    postRejectSocialDraft,
    postUnscheduleSocialDraft,
    postSocialMedia,
    getExportCatalogueCsv,
    postImportCatalogueCsv,
} from '../controllers/admin-modules.controller.js';

/*
 * Mounted AFTER requireAdminAuth in admin.routes.js, so every route here is authenticated.
 * The services also check for an active ADMIN account.
 */
const router = Router();

router.use((req, res, next) => {
    if (!req.admin?.id) {
        return res.status(401).json({ success: false, code: 'UNAUTHENTICATED', message: 'Authentication required.' });
    }
    return next();
});

router.get('/dashboard', getDashboard);
router.get('/catalogue/export', getExportCatalogueCsv);
router.post('/catalogue/import', postImportCatalogueCsv);
router.get('/catalogue/products', getProducts);
router.get('/catalogue/products/:productId', getProduct);
router.put('/catalogue/products/:productId', putProduct);
router.put('/catalogue/products/:productId/rate-per-kg', putProductRatePerKg);
// Product media: the file is the raw request body. The size cap here is the largest allowed file (a video);
// the service applies the exact per-type and per-product limits.
const rawMedia = express.raw({ type: () => true, limit: MEDIA_LIMITS.maxVideoBytes + 64 * 1024 });
router.get('/catalogue/products/:productId/media', getProductMedia);
router.post('/catalogue/products/:productId/media', rawMedia, postProductMedia);
router.put('/catalogue/products/:productId/media/order', putProductMediaOrder);
router.delete('/catalogue/products/:productId/media/:mediaId', deleteProductMediaItem);
router.get('/catalogue/products/:productId/pairs', getPairs);
router.put('/catalogue/products/:productId/pairs', putPairs);
router.put('/catalogue/variants/:variantId', putVariant);
router.get('/catalogue/inventory', getInventory);
router.get('/catalogue/coupons', getCoupons);
router.post('/catalogue/coupons', postCoupon);
router.put('/catalogue/coupons/:couponId', putCoupon);
router.get('/customers', getCustomers);
router.get('/reviews', getReviews);
router.post('/reviews/:reviewId/approve', postApproveReview);
router.post('/reviews/:reviewId/reject', postRejectReview);
router.get('/integrations', getIntegrations);
router.get('/settings/business', getBusinessSettingsCtl);
router.put('/settings/business', putBusinessSettings);

router.get('/social/drafts', getSocialDrafts);
router.post('/social/drafts', postSocialDraft);
router.put('/social/drafts/:draftId', putSocialDraft);
router.post('/social/drafts/:draftId/publish', postPublishSocialDraft);
router.post('/social/drafts/:draftId/approve', postApproveSocialDraft);
router.post('/social/drafts/:draftId/reject', postRejectSocialDraft);
router.post('/social/drafts/:draftId/unschedule', postUnscheduleSocialDraft);
router.post('/social/media', express.raw({ type: () => true, limit: SOCIAL_MEDIA_LIMITS.maxVideoBytes + 64 * 1024 }), postSocialMedia);

export default router;
