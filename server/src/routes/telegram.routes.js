import express, { Router } from 'express';
import { handleTelegramUpdate, webhookSecretValid } from '../services/telegram-approval.service.js';

/*
 * Telegram bot webhook (approve / reject / edit social posts from Telegram).
 * Telegram sends TELEGRAM_WEBHOOK_SECRET in X-Telegram-Bot-Api-Secret-Token; anything else is refused.
 * Always answers 200 to genuine updates (Telegram retries otherwise); errors are shown in the chat.
 */
const router = Router();

router.post('/webhook', express.json({ limit: '256kb' }), async (req, res) => {
    if (!webhookSecretValid(req.get('x-telegram-bot-api-secret-token'))) {
        return res.status(401).json({ success: false, code: 'UNAUTHENTICATED' });
    }
    try {
        await handleTelegramUpdate(req.body || {});
    } catch (err) {
        console.error('[telegram] update failed:', err?.message || err);
    }
    return res.json({ ok: true });
});

export default router;
