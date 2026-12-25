import { getBusinessSettings, updateBusinessSettings } from '../services/store-settings.service.js';
import {
    dashboardSummary,
    listProducts,
    listInventory,
    listCoupons,
    createCoupon,
    updateCoupon,
    listCustomers,
    integrationsStatus,
    listSocialDrafts,
    createSocialDraft,
    updateSocialDraft,
    publishSocialDraft,
    approveSocialDraft,
    rejectSocialDraft,
    unscheduleSocialDraft,
    uploadSocialMediaAdmin,
} from '../services/admin-modules.service.js';
import {
    getAdminProduct,
    updateAdminProduct,
    updateAdminVariant,
    setAdminProductRatePerKg,
    exportAdminCatalogueCsv,
    importAdminCatalogueCsv,
} from '../services/admin-catalogue.service.js';

import {
    listProductMedia,
    uploadProductMedia,
    deleteProductMedia,
    reorderProductMedia,
} from '../services/product-media.service.js';

import { listReviewsAdmin, moderateReview } from '../services/review.service.js';
import { getProductPairs, setProductPairs } from '../services/related-products.service.js';

// Identity comes from the authenticated session (req.admin), never from the request body.
const actorOf = req => req.admin;

const handler = fn => async (req, res, next) => {
    try {
        return res.json({ success: true, ...(await fn(req)) });
    } catch (error) {
        next(error);
    }
};

export const getDashboard = handler(req => dashboardSummary({ actor: actorOf(req) }));
export const getProducts = handler(req => listProducts({ actor: actorOf(req), search: req.query?.search, limit: req.query?.limit, category: req.query?.category }));
export const getProduct = handler(req => getAdminProduct({ actor: actorOf(req), productId: req.params.productId }));
export const putProduct = handler(req => updateAdminProduct({ actor: actorOf(req), productId: req.params.productId, input: req.body || {} }));
export const putProductRatePerKg = handler(req => setAdminProductRatePerKg({ actor: actorOf(req), productId: req.params.productId, ratePerKg: req.body?.ratePerKg }));
export const putVariant = handler(req => updateAdminVariant({ actor: actorOf(req), variantId: req.params.variantId, input: req.body || {} }));
export const getInventory = handler(req => listInventory({ actor: actorOf(req), lowStockOnly: req.query?.lowStock === 'true', limit: req.query?.limit }));
export const postCoupon = handler(req => createCoupon({ actor: actorOf(req), input: req.body || {} }));
export const putCoupon = handler(req => updateCoupon({ actor: actorOf(req), couponId: req.params.couponId, input: req.body || {} }));
export const getCoupons = handler(req => listCoupons({ actor: actorOf(req), limit: req.query?.limit }));
export const getCustomers = handler(req => listCustomers({ actor: actorOf(req), search: req.query?.search, limit: req.query?.limit }));
export const getBusinessSettingsCtl = handler(() => getBusinessSettings());
export const putBusinessSettings = handler(req => {
    const b = req.body || {};
    return updateBusinessSettings({
        fssaiLicenseNumber: b.fssaiLicenseNumber,
        gstin: b.gstin,
        legalEntityName: b.legalEntityName,
        registeredAddress: b.registeredAddress,
        grievanceOfficerEmail: b.grievanceOfficerEmail,
        claims: b.claims,
    });
});
export const getIntegrations = handler(req => integrationsStatus({ actor: actorOf(req) }));
export const getSocialDrafts = handler(req => listSocialDrafts({ actor: actorOf(req), platform: req.query?.platform, status: req.query?.status }));
export const postSocialDraft = handler(req => createSocialDraft({ actor: actorOf(req), input: req.body || {} }));
export const putSocialDraft = handler(req => updateSocialDraft({ actor: actorOf(req), draftId: req.params.draftId, input: req.body || {} }));
export const postPublishSocialDraft = handler(req => publishSocialDraft({ actor: actorOf(req), draftId: req.params.draftId }));
export const postApproveSocialDraft = handler(req => approveSocialDraft({ actor: actorOf(req), draftId: req.params.draftId, scheduledFor: req.body?.scheduledFor }));
export const postRejectSocialDraft = handler(req => rejectSocialDraft({ actor: actorOf(req), draftId: req.params.draftId, reason: req.body?.reason }));
export const postUnscheduleSocialDraft = handler(req => unscheduleSocialDraft({ actor: actorOf(req), draftId: req.params.draftId }));
export const postSocialMedia = handler(req => uploadSocialMediaAdmin({ actor: actorOf(req), buffer: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0) }));

export const getExportCatalogueCsv = async (req, res, next) => {
    try {
        const csv = await exportAdminCatalogueCsv({ actor: actorOf(req) });
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="the-crunchy-heart-catalogue.csv"');
        return res.send(csv);
    } catch (error) {
        next(error);
    }
};

export const postImportCatalogueCsv = handler(req =>
    importAdminCatalogueCsv({
        actor: actorOf(req),
        csvText: req.body?.csvText,
        dryRun: Boolean(req.body?.dryRun),
    })
);

// ?variantId=<uuid> works on one variant's own photos; without it, on the photos shared by the whole product.
const mediaScope = req => ({ actor: actorOf(req), productId: req.params.productId, variantId: req.query?.variantId || null });
export const getProductMedia = handler(req => listProductMedia(mediaScope(req)));
export const postProductMedia = handler(req => uploadProductMedia({ ...mediaScope(req), buffer: Buffer.isBuffer(req.body) ? req.body : null }));
export const deleteProductMediaItem = handler(req => deleteProductMedia({ ...mediaScope(req), mediaId: req.params.mediaId }));
export const putProductMediaOrder = handler(req => reorderProductMedia({ ...mediaScope(req), ids: req.body?.ids }));

export const getPairs = handler(req => getProductPairs({ actor: actorOf(req), productId: req.params.productId }));
export const putPairs = handler(req => setProductPairs({ actor: actorOf(req), productId: req.params.productId, ids: req.body?.ids }));

export const getReviews = handler(req => listReviewsAdmin({ actor: actorOf(req), status: req.query?.status, limit: req.query?.limit }));
export const postApproveReview = handler(req => moderateReview({ actor: actorOf(req), reviewId: req.params.reviewId, status: 'approved', updatedAt: req.body?.updatedAt }));
export const postRejectReview = handler(req => moderateReview({ actor: actorOf(req), reviewId: req.params.reviewId, status: 'rejected', updatedAt: req.body?.updatedAt }));
