import path from 'node:path';
import { TwitterApi } from 'twitter-api-v2';
import { env as appEnv } from '../config/env.js';

/*
|--------------------------------------------------------------------------
| Social platform adapters
|--------------------------------------------------------------------------
| One function per platform: (post, env) -> { id, permalink? }. Throw to fail the post.
| Instagram, Facebook and Pinterest fetch media from our public /media/social/ URL.
| X receives the file from disk.
| Credentials come from the environment; only their NAMES are ever reported.
|--------------------------------------------------------------------------
*/

export const PLATFORM_ENV = Object.freeze({
    instagram: ['META_PAGE_ACCESS_TOKEN', 'INSTAGRAM_BUSINESS_ACCOUNT_ID'],
    facebook: ['META_PAGE_ACCESS_TOKEN', 'FACEBOOK_PAGE_ID'],
    x: ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_SECRET'],
    pinterest: ['PINTEREST_ACCESS_TOKEN', 'PINTEREST_BOARD_ID'],
    tiktok: ['TIKTOK_ACCESS_TOKEN'],
    youtube: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN'],
});

// TikTok (app audit required) and YouTube (OAuth upload) are not wired yet.
const SUPPORTED = new Set(['instagram', 'facebook', 'x', 'pinterest']);

export function platformStatus(platform, e = process.env) {
    const names = PLATFORM_ENV[platform] || [];
    const missing = names.filter(n => !e[n] || !String(e[n]).trim());
    const supported = SUPPORTED.has(platform);
    return { supported, connected: supported && missing.length === 0, missingConfig: missing };
}

const graphBase = e => `https://graph.facebook.com/${e.META_GRAPH_VERSION || 'v23.0'}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function graph(e, pathname, params, method = 'POST') {
    const body = new URLSearchParams({ ...params, access_token: e.META_PAGE_ACCESS_TOKEN });
    const url = `${graphBase(e)}/${pathname}`;
    const res = method === 'GET' ? await fetch(`${url}?${body}`) : await fetch(url, { method, body });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) throw new Error(`Meta: ${json.error?.message || `HTTP ${res.status}`}`);
    return json;
}

export async function publishInstagram(post, e) {
    const ig = e.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    const params = post.mediaType === 'video'
        ? { media_type: 'REELS', video_url: post.mediaUrl, caption: post.body, share_to_feed: 'true', ...(post.coverUrl ? { cover_url: post.coverUrl } : {}) }
        : { image_url: post.mediaUrl, caption: post.body, ...(post.altText ? { alt_text: post.altText } : {}) };
    const container = await graph(e, `${ig}/media`, params);
    // Reels are processed asynchronously; wait up to ~5 minutes.
    for (let i = 0; i < 60; i += 1) {
        const { status_code: code } = await graph(e, container.id, { fields: 'status_code' }, 'GET');
        if (code === 'FINISHED') break;
        if (code === 'ERROR' || code === 'EXPIRED') throw new Error(`Instagram could not process the media (${code}).`);
        if (i === 59) throw new Error('Instagram is still processing the media after 5 minutes.');
        await sleep(5000);
    }
    const { id } = await graph(e, `${ig}/media_publish`, { creation_id: container.id });
    const info = await graph(e, id, { fields: 'permalink' }, 'GET').catch(() => ({}));
    return { id, permalink: info.permalink || null };
}

export async function publishFacebook(post, e) {
    const page = e.FACEBOOK_PAGE_ID;
    let r;
    if (post.mediaType === 'video') r = await graph(e, `${page}/videos`, { file_url: post.mediaUrl, description: post.body });
    else if (post.mediaUrl) r = await graph(e, `${page}/photos`, { url: post.mediaUrl, caption: post.body });
    else r = await graph(e, `${page}/feed`, { message: post.body });
    const id = r.post_id || r.id;
    return { id, permalink: `https://www.facebook.com/${id}` };
}

/** Our public media URL -> the file on disk (only files under MEDIA_DIR/social). */
export function localMediaPath(url) {
    const name = String(url || '').split('/social/').pop();
    if (!/^[0-9a-f-]{36}\.(jpg|png|mp4)$/i.test(name)) throw new Error('Media file is not a social upload.');
    return path.join(appEnv.mediaDir, 'social', name);
}

export async function publishX(post, e) {
    const client = new TwitterApi({
        appKey: e.X_API_KEY,
        appSecret: e.X_API_SECRET,
        accessToken: e.X_ACCESS_TOKEN,
        accessSecret: e.X_ACCESS_SECRET,
    });
    const payload = {};
    if (post.mediaUrl) {
        const isVideo = post.mediaType === 'video';
        const mediaId = await client.v2.uploadMedia(localMediaPath(post.mediaUrl), {
            media_type: isVideo ? 'video/mp4' : (/\.png$/i.test(post.mediaUrl) ? 'image/png' : 'image/jpeg'),
            media_category: isVideo ? 'tweet_video' : 'tweet_image',
        });
        if (!isVideo && post.altText) {
            await client.v2.createMediaMetadata(mediaId, { alt_text: { text: post.altText.slice(0, 1000) } }).catch(() => {});
        }
        payload.media = { media_ids: [mediaId] };
    }
    const { data } = await client.v2.tweet(post.body, payload);
    return { id: data.id, permalink: `https://x.com/i/web/status/${data.id}` };
}

export async function publishPinterest(post, e) {
    const res = await fetch('https://api.pinterest.com/v5/pins', {
        method: 'POST',
        headers: { Authorization: `Bearer ${e.PINTEREST_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            board_id: e.PINTEREST_BOARD_ID,
            title: post.title.slice(0, 100),
            description: post.body.slice(0, 800),
            link: e.PINTEREST_LINK || 'https://thecrunchyheart.com',
            alt_text: post.altText ? post.altText.slice(0, 500) : undefined,
            media_source: { source_type: 'image_url', url: post.mediaUrl },
        }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Pinterest: ${json.message || `HTTP ${res.status}`}`);
    return { id: json.id, permalink: `https://www.pinterest.com/pin/${json.id}/` };
}

export const PLATFORM_ADAPTERS = Object.freeze({
    instagram: publishInstagram,
    facebook: publishFacebook,
    x: publishX,
    pinterest: publishPinterest,
});
