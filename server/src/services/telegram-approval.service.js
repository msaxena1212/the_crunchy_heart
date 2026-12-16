import { readFile } from 'node:fs/promises';
import { timingSafeEqual, createHash } from 'node:crypto';
import { query } from '../db/pool.js';
import { localMediaPath } from './social-platforms.js';
import {
    approveSocialDraft, publishSocialDraft, rejectSocialDraft, updateSocialDraft, toDraft,
} from './social-publishing.service.js';

/*
|--------------------------------------------------------------------------
| Telegram approval
|--------------------------------------------------------------------------
| A Telegram bot sends each new draft to the approvers (image, or the reel as a playable,
| streamable video) with buttons: Approve (next slot), Post now (asks to confirm), Reject,
| Edit caption. Every action goes through the same service functions as the admin console,
| as the admin account mapped to that Telegram user, so the same checks and audit apply.
|
| Config (all required to enable):
|   TELEGRAM_BOT_TOKEN       from @BotFather
|   TELEGRAM_WEBHOOK_SECRET  32+ chars; Telegram sends it back in X-Telegram-Bot-Api-Secret-Token
|   TELEGRAM_APPROVERS       "<telegram user id>:<admin email>[,<id>:<email>...]"
| Updates from anyone not listed are ignored.
|--------------------------------------------------------------------------
*/

const API = 'https://api.telegram.org';
const IST_OFFSET_MS = 330 * 60 * 1000;
const PLATFORM_LABEL = { instagram: 'Instagram', facebook: 'Facebook', x: 'X', pinterest: 'Pinterest', tiktok: 'TikTok', youtube: 'YouTube' };
const EDIT_MARK = '#edit ';

export function telegramConfig(e = process.env) {
    const token = String(e.TELEGRAM_BOT_TOKEN || '').trim();
    const secret = String(e.TELEGRAM_WEBHOOK_SECRET || '').trim();
    const approvers = new Map();
    for (const pair of String(e.TELEGRAM_APPROVERS || '').split(',')) {
        const [id, email] = pair.split(':').map(x => (x || '').trim());
        if (/^\d{3,20}$/.test(id) && email && email.includes('@')) approvers.set(id, email.toLowerCase());
    }
    return { token, secret, approvers, enabled: Boolean(token && secret.length >= 32 && approvers.size) };
}

export function webhookSecretValid(header, e = process.env) {
    const { secret } = telegramConfig(e);
    if (secret.length < 32 || typeof header !== 'string') return false;
    const a = createHash('sha256').update(header).digest();
    const b = createHash('sha256').update(secret).digest();
    return timingSafeEqual(a, b);
}

async function tg(method, payload, e = process.env) {
    const { token } = telegramConfig(e);
    const isForm = payload instanceof FormData;
    const res = await fetch(`${API}/bot${token}/${method}`, {
        method: 'POST',
        headers: isForm ? undefined : { 'content-type': 'application/json' },
        body: isForm ? payload : JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) throw new Error(`Telegram ${method} failed: ${data.description || res.status}`);
    return data.result;
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function formatIst(date) {
    if (!date) return '';
    const d = new Date(new Date(date).getTime() + IST_OFFSET_MS);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let h = d.getUTCHours();
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${d.getUTCDate()} ${months[d.getUTCMonth()]}, ${h}:${String(d.getUTCMinutes()).padStart(2, '0')} ${ampm} IST`;
}

function postText(post, statusLine) {
    const label = PLATFORM_LABEL[post.platform] || post.platform;
    return [
        `<b>${esc(label)}</b> · ${post.mediaType === 'video' ? 'Reel' : 'Image'}${post.title ? ` · ${esc(post.title)}` : ''}`,
        '',
        esc(post.body).slice(0, 3500),
        '',
        statusLine || '🕒 Waiting for your approval',
        `<code>${post.id.slice(0, 8)}</code>`,
    ].join('\n');
}

export function reviewButtons(id) {
    return {
        inline_keyboard: [
            [{ text: '✅ Approve (next slot)', callback_data: `a:${id}` }, { text: '🚀 Post now', callback_data: `n:${id}` }],
            [{ text: '✏️ Edit caption', callback_data: `e:${id}` }, { text: '❌ Reject', callback_data: `r:${id}` }],
        ],
    };
}

/** Sends the media itself so it plays inside Telegram: reels as streamable videos, not links. */
async function sendMedia(chatId, post, e) {
    if (!post.mediaUrl) return;
    const caption = `${PLATFORM_LABEL[post.platform] || post.platform}${post.title ? ` · ${post.title}` : ''}`.slice(0, 1000);
    let file = null;
    try {
        file = await readFile(localMediaPath(post.mediaUrl));
    } catch {
        file = null; // not on this server's disk: let Telegram fetch the public URL
    }
    const isVideo = post.mediaType === 'video';
    if (file) {
        const form = new FormData();
        form.set('chat_id', String(chatId));
        form.set('caption', caption);
        if (isVideo) {
            form.set('video', new Blob([file], { type: 'video/mp4' }), 'reel.mp4');
            form.set('supports_streaming', 'true');
            form.set('width', '1080');
            form.set('height', '1920');
            if (post.coverUrl) {
                try {
                    form.set('thumbnail', new Blob([await readFile(localMediaPath(post.coverUrl))], { type: 'image/jpeg' }), 'cover.jpg');
                } catch { /* no cover on disk: Telegram picks a frame */ }
            }
            return tg('sendVideo', form, e);
        }
        form.set('photo', new Blob([file], { type: post.mediaUrl.endsWith('.png') ? 'image/png' : 'image/jpeg' }), 'post.jpg');
        return tg('sendPhoto', form, e);
    }
    return isVideo
        ? tg('sendVideo', { chat_id: chatId, video: post.mediaUrl, caption, supports_streaming: true }, e)
        : tg('sendPhoto', { chat_id: chatId, photo: post.mediaUrl, caption }, e);
}

export async function sendDraftForReview(chatId, post, e = process.env) {
    await sendMedia(chatId, post, e);
    return tg('sendMessage', {
        chat_id: chatId, text: postText(post), parse_mode: 'HTML',
        reply_markup: reviewButtons(post.id), link_preview_options: { is_disabled: true },
    }, e);
}

export async function notifyNewDrafts(drafts, e = process.env) {
    const cfg = telegramConfig(e);
    if (!cfg.enabled || !drafts?.length) return { sent: 0 };
    let sent = 0;
    for (const chatId of cfg.approvers.keys()) {
        await tg('sendMessage', { chat_id: chatId, text: `🆕 ${drafts.length} new post${drafts.length > 1 ? 's' : ''} to review` }, e);
        for (const post of drafts) {
            try {
                await sendDraftForReview(chatId, post, e);
                sent += 1;
            } catch (err) {
                console.error('[telegram] could not send draft', post.id, err?.message || err);
            }
        }
    }
    return { sent };
}

export async function notifyPublishResults(posts, e = process.env) {
    const cfg = telegramConfig(e);
    if (!cfg.enabled || !posts?.length) return { sent: 0 };
    const lines = posts.map(p => {
        const label = `${PLATFORM_LABEL[p.platform] || p.platform}${p.title ? ` · ${esc(p.title)}` : ''}`;
        return p.status === 'published'
            ? `✅ Posted: ${label}${p.permalink ? `\n${esc(p.permalink)}` : ''}`
            : `❌ Failed: ${label}\n${esc(p.lastError || 'Unknown error')}\nOpen Admin → Social to retry.`;
    });
    for (const chatId of cfg.approvers.keys()) {
        await tg('sendMessage', { chat_id: chatId, text: lines.join('\n\n'), parse_mode: 'HTML', link_preview_options: { is_disabled: true } }, e);
    }
    return { sent: cfg.approvers.size };
}

/** The admin account a Telegram user acts as. Null if not listed or the admin is not active. */
export async function actorForTelegramUser(userId, e = process.env) {
    const email = telegramConfig(e).approvers.get(String(userId));
    if (!email) return null;
    const { rows } = await query(
        `SELECT id, role FROM admin_users WHERE lower(email) = $1 AND is_active = true LIMIT 1`, [email]
    );
    return rows.length ? { id: rows[0].id, role: rows[0].role, via: 'telegram' } : null;
}

async function loadDraft(id) {
    const { rows } = await query(`SELECT * FROM social_post_drafts WHERE id = $1`, [id]);
    return rows.length ? toDraft(rows[0]) : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Handles one Telegram update. Never throws: errors are shown to the approver instead. */
export async function handleTelegramUpdate(update, e = process.env) {
    if (!telegramConfig(e).enabled) return { ignored: 'disabled' };
    if (update?.callback_query) return handleCallback(update.callback_query, e);
    if (update?.message) return handleMessage(update.message, e);
    return { ignored: 'type' };
}

async function handleCallback(cb, e) {
    const answer = (text, alert = false) => tg('answerCallbackQuery', { callback_query_id: cb.id, text: text.slice(0, 190), show_alert: alert }, e).catch(() => {});
    const actor = await actorForTelegramUser(cb.from?.id, e);
    if (!actor) {
        await answer('You are not allowed to approve posts.', true);
        return { ignored: 'not_approver' };
    }
    const [action, id] = String(cb.data || '').split(':');
    if (!UUID.test(id || '')) {
        await answer('Unknown button.');
        return { ignored: 'bad_data' };
    }
    const chatId = cb.message?.chat?.id;
    const messageId = cb.message?.message_id;
    const edit = async (post, statusLine, markup) => tg('editMessageText', {
        chat_id: chatId, message_id: messageId, text: postText(post, statusLine), parse_mode: 'HTML',
        reply_markup: markup || { inline_keyboard: [] }, link_preview_options: { is_disabled: true },
    }, e).catch(() => {});

    try {
        if (action === 'a') {
            const { draft } = await approveSocialDraft({ actor, draftId: id });
            await edit(draft, `✅ Approved for ${formatIst(draft.scheduledFor)}`);
            await answer(`Approved for ${formatIst(draft.scheduledFor)}`);
            return { done: 'approved', draft };
        }
        if (action === 'n') {
            const post = await loadDraft(id);
            if (!post) throw new Error('This post no longer exists.');
            await edit(post, '⚠️ Post this now? It goes live within a minute.', {
                inline_keyboard: [[{ text: '🚀 Yes, post now', callback_data: `N:${id}` }, { text: '↩️ Back', callback_data: `b:${id}` }]],
            });
            await answer('Confirm to post now');
            return { done: 'confirm_now' };
        }
        if (action === 'N') {
            const { draft } = await publishSocialDraft({ actor, draftId: id });
            await edit(draft, '🚀 Posting now… you will get a message when it is live.');
            await answer('Posting now');
            return { done: 'publish_now', draft };
        }
        if (action === 'b') {
            const post = await loadDraft(id);
            if (!post) throw new Error('This post no longer exists.');
            await edit(post, null, reviewButtons(id));
            await answer('OK');
            return { done: 'back' };
        }
        if (action === 'r') {
            const { draft } = await rejectSocialDraft({ actor, draftId: id, reason: 'Rejected on Telegram' });
            await edit(draft, '❌ Rejected');
            await answer('Rejected');
            return { done: 'rejected', draft };
        }
        if (action === 'e') {
            await tg('sendMessage', {
                chat_id: chatId,
                text: `Send the new caption as a reply to this message.\n${EDIT_MARK}${id}`,
                reply_markup: { force_reply: true, input_field_placeholder: 'New caption' },
            }, e);
            await answer('Reply with the new caption');
            return { done: 'edit_prompt' };
        }
        await answer('Unknown button.');
        return { ignored: 'bad_action' };
    } catch (err) {
        const msg = err?.message || 'Something went wrong.';
        await answer(msg, true);
        return { error: msg, code: err?.code };
    }
}

async function handleMessage(msg, e) {
    const chatId = msg.chat?.id;
    const actor = await actorForTelegramUser(msg.from?.id, e);
    if (!actor) {
        // Tell people their id so the owner can add them; nothing else is revealed or done.
        await tg('sendMessage', { chat_id: chatId, text: `This bot is private. Your Telegram id is ${msg.from?.id}.` }, e).catch(() => {});
        return { ignored: 'not_approver' };
    }
    const prompt = msg.reply_to_message?.text || '';
    const at = prompt.lastIndexOf(EDIT_MARK);
    const id = at >= 0 ? prompt.slice(at + EDIT_MARK.length).trim() : '';
    if (!UUID.test(id)) {
        await tg('sendMessage', { chat_id: chatId, text: 'Use the buttons under each post. To change a caption, tap ✏️ Edit caption.' }, e).catch(() => {});
        return { ignored: 'no_command' };
    }
    const caption = String(msg.text || '').trim();
    try {
        if (!caption) throw new Error('Send the caption as text.');
        const post = await loadDraft(id);
        if (!post) throw new Error('This post no longer exists.');
        const { draft } = await updateSocialDraft({
            actor, draftId: id,
            input: {
                platform: post.platform, title: post.title, body: caption, mediaUrl: post.mediaUrl,
                mediaType: post.mediaType, coverUrl: post.coverUrl, altText: post.altText,
            },
        });
        await tg('sendMessage', {
            chat_id: chatId, text: postText(draft, '✏️ Caption updated. Approve it?'), parse_mode: 'HTML',
            reply_markup: reviewButtons(id), link_preview_options: { is_disabled: true },
        }, e);
        return { done: 'edited', draft };
    } catch (err) {
        await tg('sendMessage', { chat_id: chatId, text: `Could not update the caption: ${err?.message || err}` }, e).catch(() => {});
        return { error: err?.message };
    }
}
