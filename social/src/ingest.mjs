// Hands generated media and posts to the server as drafts in "review".
// It can never approve or publish: that happens in the admin Social page.
//
//   node src/ingest.mjs recent                 -> recent and scheduled posts (to avoid repeats)
//   node src/ingest.mjs upload <file>          -> uploads a JPEG/PNG/MP4, prints its public URL
//   node src/ingest.mjs drafts <batch.json>    -> uploads any local media in the batch, creates review drafts
//
// batch.json: { "brief": {...}, "posts": [ { "platform", "title", "body", "altText",
//                "media": "work/2026-12-16/chai.jpg", "cover": "work/.../cover.jpg" } ] }
// "media"/"cover" may be local paths (uploaded once, reused across platforms) or URLs already uploaded.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.SOCIAL_API_BASE || 'https://api.thecrunchyheart.com').replace(/\/+$/, '');
const TOKEN = process.env.SOCIAL_INGEST_TOKEN || '';
if (TOKEN.length < 32) {
    console.error('Set SOCIAL_INGEST_TOKEN (32+ characters) in social/.env. It must match the server.');
    process.exit(1);
}

async function call(method, route, body, contentType = 'application/json') {
    const res = await fetch(`${BASE}/api/social/ingest${route}`, {
        method,
        headers: { Authorization: `Bearer ${TOKEN}`, ...(body ? { 'Content-Type': contentType } : {}) },
        body,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) throw new Error(`${res.status}: ${json.message || 'request failed'}`);
    return json;
}

const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' };

async function upload(file) {
    const type = MIME[path.extname(file).toLowerCase()];
    if (!type) throw new Error(`${file}: only .jpg, .png and .mp4 can be uploaded`);
    const { media } = await call('POST', '/media', fs.readFileSync(file), type);
    return media.url;
}

const [cmd, arg] = process.argv.slice(2);
try {
    if (cmd === 'recent') {
        console.log(JSON.stringify(await call('GET', '/recent?days=21'), null, 2));
    } else if (cmd === 'upload' && arg) {
        console.log(await upload(arg));
    } else if (cmd === 'drafts' && arg) {
        const batch = JSON.parse(fs.readFileSync(arg, 'utf8'));
        const dir = path.dirname(path.resolve(arg));
        const uploaded = new Map();
        const resolve = async ref => {
            if (!ref) return null;
            if (/^https:\/\//.test(ref)) return ref;
            const file = path.resolve(dir, ref);
            if (!uploaded.has(file)) uploaded.set(file, await upload(file));
            return uploaded.get(file);
        };
        const posts = [];
        for (const p of batch.posts) {
            posts.push({
                platform: p.platform, title: p.title, body: p.body, altText: p.altText,
                mediaUrl: await resolve(p.media), coverUrl: await resolve(p.cover),
            });
        }
        const res = await call('POST', '/drafts', JSON.stringify({ brief: batch.brief, posts }));
        console.log(`Created ${res.drafts.length} drafts for review (batch ${res.batchId}).`);
        for (const d of res.drafts) console.log(`  ${d.platform.padEnd(10)} ${d.title}`);
    } else {
        console.log('Usage: node src/ingest.mjs recent | upload <file> | drafts <batch.json>');
        process.exit(1);
    }
} catch (err) {
    console.error(err.message);
    process.exit(1);
}
