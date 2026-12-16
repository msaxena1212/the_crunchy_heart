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
| A Telegram bot sends each new post to the approvers ONCE for all its platforms: the image or
| the reel itself (playable in the chat) with the caption and buttons on that same message:
| Approve all / one platform, Post all now (confirm), Edit caption, Reject all. Every action uses the same service functions as the admin console,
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


const CAPTION_MAX = 1024; // Telegram limit for a photo/video caption
const ORDER = ['instagram', 'facebook', 'x', 'pinterest', 'tiktok', 'youtube'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const label = p => PLATFORM_LABEL[p] || p;
const byPlatform = (a, b) => ORDER.indexOf(a.platform) - ORDER.indexOf(b.platform);

/** Posts that share a batch and media are one post going to several platforms. */
export function groupDrafts(drafts) {
    const groups = new Map();
    for (const d of drafts) {
        const key = `${d.batchId || ''}|${d.mediaUrl || d.id}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(d);
    }
    return [...groups.values()].map(g => g.sort(byPlatform));
}

async function loadGroup(anchorId) {
    const { rows } = await query(`SELECT * FROM social_post_drafts WHERE id = $1`, [anchorId]);
    if (!rows.length) return [];
    const a = rows[0];
    if (!a.batch_id || !a.media_url) return [toDraft(a)];
    const sib = await query(
        `SELECT * FROM social_post_drafts WHERE batch_id = $1 AND media_url = $2`, [a.batch_id, a.media_url]);
    return sib.rows.map(toDraft).sort(byPlatform);
}

function statusOf(d) {
    switch (d.status) {
        case 'approved': return `✅ ${formatIst(d.scheduledFor)}`;
        case 'publishing': return '⏳ posting';
        case 'published': return '🎉 posted';
        case 'rejected': return '❌ rejected';
        case 'failed': return `⚠️ failed`;
        default: return '🕒 waiting';
    }
}

/** Caption + per-platform status, kept under Telegram's caption limit. */
export function groupText(group, note) {
    const main = group.find(d => d.platform === 'instagram') || group[0];
    const head = `<b>${esc(main.title || 'New post')}</b> · ${main.mediaType === 'video' ? 'Reel' : 'Image'}`;
    const platforms = group.map(d => `${label(d.platform)}: ${statusOf(d)}`).join('\n');
    const tail = `\n\n${platforms}${note ? `\n\n${note}` : ''}\n<code>${main.id.slice(0, 8)}</code>`;
    const room = CAPTION_MAX - head.length - tail.length - 10;
    let body = esc(main.body);
    if (body.length > room) body = `${body.slice(0, Math.max(0, room - 1))}…`;
    return `${head}\n\n${body}${tail}`;
}

export function groupButtons(group) {
    const open = group.filter(d => ['draft', 'review', 'failed'].includes(d.status));
    if (!open.length) return { inline_keyboard: [] };
    const anchor = group[0].id;
    const rows = [];
    if (open.length > 1) rows.push([{ text: `✅ Approve all ${open.length} (next slot)`, callback_data: `A:${anchor}` }]);
    rows.push(open.map(d => ({ text: `✅ ${label(d.platform)} only`, callback_data: `o:${d.id}` })).slice(0, 3));
    if (open.length > 3) rows.push(open.slice(3).map(d => ({ text: `✅ ${label(d.platform)} only`, callback_data: `o:${d.id}` })));
    rows.push([{ text: '🚀 Post now', callback_data: `P:${anchor}` }, { text: '✏️ Edit caption', callback_data: `E:${anchor}` }]);
    rows.push([{ text: open.length > 1 ? '❌ Reject all' : '❌ Reject', callback_data: `R:${anchor}` }]);
    return { inline_keyboard: rows };
}

async function readLocal(url) {
    try {
        return url ? await readFile(localMediaPath(url)) : null;
    } catch {
        return null;
    }
}

/** One message per post: the media itself (reels stream in the chat) carrying caption + buttons. */
export async function sendGroupForReview(chatId, group, e = process.env) {
    const main = group[0];
    const caption = groupText(group);
    const markup = groupButtons(group);
    if (!main.mediaUrl) {
        return tg('sendMessage', { chat_id: chatId, text: caption, parse_mode: 'HTML', reply_markup: markup }, e);
    }
    const isVideo = main.mediaType === 'video';
    const file = await readLocal(main.mediaUrl);
    if (!file) {
        const field = isVideo ? { video: main.mediaUrl, supports_streaming: true } : { photo: main.mediaUrl };
        return tg(isVideo ? 'sendVideo' : 'sendPhoto',
            { chat_id: chatId, ...field, caption, parse_mode: 'HTML', reply_markup: markup }, e);
    }
    const form = new FormData();
    form.set('chat_id', String(chatId));
    form.set('caption', caption);
    form.set('parse_mode', 'HTML');
    form.set('reply_markup', JSON.stringify(markup));
    if (isVideo) {
        form.set('video', new Blob([file], { type: 'video/mp4' }), 'reel.mp4');
        form.set('supports_streaming', 'true');
        form.set('width', '1080');
        form.set('height', '1920');
        const cover = await readLocal(main.coverUrl);
        if (cover) form.set('thumbnail', new Blob([cover], { type: 'image/jpeg' }), 'cover.jpg');
        return tg('sendVideo', form, e);
    }
    form.set('photo', new Blob([file], { type: main.mediaUrl.endsWith('.png') ? 'image/png' : 'image/jpeg' }), 'post.jpg');
    return tg('sendPhoto', form, e);
}

export async function notifyNewDrafts(drafts, e = process.env) {
    const cfg = telegramConfig(e);
    if (!cfg.enabled || !drafts?.length) return { sent: 0 };
    const groups = groupDrafts(drafts);
    let sent = 0;
    for (const chatId of cfg.approvers.keys()) {
        await tg('sendMessage', { chat_id: chatId, text: `🆕 ${groups.length} new post${groups.length > 1 ? 's' : ''} to review` }, e);
        for (const group of groups) {
            try {
                await sendGroupForReview(chatId, group, e);
                sent += 1;
            } catch (err) {
                console.error('[telegram] could not send post', group[0].id, err?.message || err);
            }
        }
    }
    return { sent };
}

export async function notifyPublishResults(posts, e = process.env) {
    const cfg = telegramConfig(e);
    if (!cfg.enabled || !posts?.length) return { sent: 0 };
    const lines = posts.map(p => {
        const name = `${label(p.platform)}${p.title ? ` · ${esc(p.title)}` : ''}`;
        return p.status === 'published'
            ? `✅ Posted: ${name}${p.permalink ? `\n${esc(p.permalink)}` : ''}`
            : `❌ Failed: ${name}\n${esc(p.lastError || 'Unknown error')}\nOpen Admin → Social to retry.`;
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

/** Handles one Telegram update. Never throws: errors are shown to the approver instead. */
export async function handleTelegramUpdate(update, e = process.env) {
    if (!telegramConfig(e).enabled) return { ignored: 'disabled' };
    if (update?.callback_query) return handleCallback(update.callback_query, e);
    if (update?.message) return handleMessage(update.message, e);
    return { ignored: 'type' };
}

/** Runs fn on each open post of the group; one platform failing (e.g. not connected) doesn't stop the others. */
async function eachOpen(group, fn) {
    const notes = [];
    let ok = 0;
    for (const d of group) {
        if (!['draft', 'review', 'failed'].includes(d.status)) continue;
        try {
            await fn(d);
            ok += 1;
        } catch (err) {
            notes.push(`${label(d.platform)}: ${err?.message || err}`);
        }
    }
    return { ok, notes };
}

async function handleCallback(cb, e) {
    const answer = (text, alert = false) => tg('answerCallbackQuery', { callback_query_id: cb.id, text: String(text).slice(0, 190), show_alert: alert }, e).catch(() => {});
    const actor = await actorForTelegramUser(cb.from?.id, e);
    if (!actor) {
        await answer('You are not allowed to approve posts.', true);
        return { ignored: 'not_approver' };
    }
    const [action, id] = String(cb.data || '').split(':');
    if (!UUID.test(id || '')) {
        await answer('This button is no longer valid.');
        return { ignored: 'bad_data' };
    }
    const chatId = cb.message?.chat?.id;
    const messageId = cb.message?.message_id;
    const hasMedia = Boolean(cb.message?.video || cb.message?.photo);
    const refresh = async (note, markup) => {
        const group = await loadGroup(id);
        if (!group.length) return;
        const payload = {
            chat_id: chatId, message_id: messageId, parse_mode: 'HTML',
            reply_markup: markup || groupButtons(group),
        };
        if (hasMedia) await tg('editMessageCaption', { ...payload, caption: groupText(group, note) }, e).catch(() => {});
        else await tg('editMessageText', { ...payload, text: groupText(group, note) }, e).catch(() => {});
    };
    const summary = (verb, { ok, notes }) => {
        const msg = ok ? `${verb} ${ok} platform${ok > 1 ? 's' : ''}` : `Nothing ${verb.toLowerCase()}`;
        return notes.length ? `${msg}. ${notes.join(' ')}` : msg;
    };

    try {
        if (action === 'A' || action === 'a') {
            const res = await eachOpen(await loadGroup(id), d => approveSocialDraft({ actor, draftId: d.id }));
            const note = res.notes.length ? `⚠️ ${esc(res.notes.join('\n'))}` : null;
            await refresh(note);
            await answer(summary('Approved', res), res.notes.length > 0);
            return { done: 'approved', ...res };
        }
        if (action === 'o') {
            const { draft } = await approveSocialDraft({ actor, draftId: id });
            await refresh();
            await answer(`${label(draft.platform)} approved for ${formatIst(draft.scheduledFor)}`);
            return { done: 'approved_one', draft };
        }
        if (action === 'P' || action === 'n') {
            await refresh('⚠️ <b>Post to all waiting platforms now?</b> They go live within a minute.', {
                inline_keyboard: [[{ text: '🚀 Yes, post now', callback_data: `Q:${id}` }, { text: '↩️ Back', callback_data: `b:${id}` }]],
            });
            await answer('Confirm to post now');
            return { done: 'confirm_now' };
        }
        if (action === 'Q' || action === 'N') {
            const res = await eachOpen(await loadGroup(id), d => publishSocialDraft({ actor, draftId: d.id }));
            await refresh(res.notes.length ? `⚠️ ${esc(res.notes.join('\n'))}` : '🚀 Posting now… you will get a message when it is live.');
            await answer(summary('Posting', res), res.notes.length > 0);
            return { done: 'publish_now', ...res };
        }
        if (action === 'b') {
            await refresh();
            await answer('OK');
            return { done: 'back' };
        }
        if (action === 'R' || action === 'r') {
            const res = await eachOpen(await loadGroup(id), d => rejectSocialDraft({ actor, draftId: d.id, reason: 'Rejected on Telegram' }));
            await refresh();
            await answer(summary('Rejected', res));
            return { done: 'rejected', ...res };
        }
        if (action === 'E' || action === 'e') {
            await tg('sendMessage', {
                chat_id: chatId,
                text: `Send the new caption as a reply to this message. It replaces the caption on every platform still waiting (X is limited to 280 characters).\n${EDIT_MARK}${id}`,
                reply_markup: { force_reply: true, input_field_placeholder: 'New caption' },
            }, e);
            await answer('Reply with the new caption');
            return { done: 'edit_prompt' };
        }
        await answer('This button is no longer valid.');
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
        const group = await loadGroup(id);
        if (!group.length) throw new Error('This post no longer exists.');
        const res = await eachOpen(group, d => updateSocialDraft({
            actor, draftId: d.id,
            input: {
                platform: d.platform, title: d.title, body: caption, mediaUrl: d.mediaUrl,
                mediaType: d.mediaType, coverUrl: d.coverUrl, altText: d.altText,
            },
        }));
        if (!res.ok) throw new Error(res.notes.join(' ') || 'Nothing could be edited.');
        const fresh = await loadGroup(id);
        const note = `✏️ Caption updated${res.notes.length ? `\n⚠️ ${esc(res.notes.join('\n'))}` : ''}. Approve it?`;
        await sendGroupForReview(chatId, fresh.map(d => d), e).catch(async () => {
            await tg('sendMessage', { chat_id: chatId, text: groupText(fresh, note), parse_mode: 'HTML', reply_markup: groupButtons(fresh) }, e);
        });
        return { done: 'edited', ...res };
    } catch (err) {
        await tg('sendMessage', { chat_id: chatId, text: `Could not update the caption: ${err?.message || err}` }, e).catch(() => {});
        return { error: err?.message };
    }
}
