import express, { Router } from 'express';
import { REVIEW_LIMITS } from '../services/review.service.js';
import {
    requestOtpController,
    verifyOtpController,
    getMeController,
    getOrdersController,
    updateProfileController,
    logoutController,
    cancelOrderController,
    getReviewableController,
    submitReviewController,
    addReviewPhotoController,
    deleteReviewPhotoController
}from '../controllers/customer-auth.controller.js';

const router = Router();

router.post('/otp/request', requestOtpController);
router.post('/otp/verify', verifyOtpController);
router.get('/me', getMeController);
router.get('/orders', getOrdersController);
router.put('/profile', updateProfileController);
router.post('/logout', logoutController);
router.post('/orders/:orderNumber/cancel', cancelOrderController);
router.get('/reviews', getReviewableController);
router.post('/reviews', submitReviewController);
router.post('/reviews/:productId/photos',
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: REVIEW_LIMITS.photoBytes }), addReviewPhotoController);
router.delete('/reviews/photos/:photoId', deleteReviewPhotoController);

export default router;
