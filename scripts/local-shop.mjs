// Runs the whole shop on this computer: http://localhost:4201 (admin: /admin).
//   node scripts/local-shop.mjs
// The first run creates the local database crunchy_heart_local from database/ and fills it with
// database/content/catalogue-snapshot.json. Later runs keep whatever was changed.
// The website must be built once, and again after client changes:
//   cd client && npx ng build --configuration development --output-path ../.local-shop/site
// The admin login is generated and kept in .local-shop/settings.json (never committed).
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = path.join(ROOT, '.local-shop');
const SITE = path.join(HOME, 'site/browser');
const MEDIA = path.join(HOME, 'media');
const SERVER = 'postgresql://postgres:postgres@127.0.0.1:5432/';
const NAME = 'crunchy_heart_local';
const ORIGIN = 'http://localhost:4201';
const pg = createRequire(path.join(ROOT, 'server/package.json'))('pg');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

if (!fs.existsSync(path.join(SITE, 'index.html'))) {
    console.error('Build the website first:\n  cd client && npx ng build --configuration development --output-path ../.local-shop/site');
    process.exit(1);
}
fs.mkdirSync(MEDIA, { recursive: true });
const settingsFile = path.join(HOME, 'settings.json');
const secret = () => crypto.randomBytes(32).toString('hex');
if (!fs.existsSync(settingsFile)) {
    fs.writeFileSync(settingsFile, JSON.stringify({
        adminEmail: 'owner@local.test', adminPassword: crypto.randomBytes(9).toString('base64url'), session: secret(), order: secret(),
    }, null, 2));
}
const settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));

// Set explicitly so that .env.local, which holds live keys, is never read.
Object.assign(process.env, {
    DATABASE_URL: SERVER + NAME, DATABASE_URL_UNPOOLED: SERVER + NAME, NODE_ENV: 'development', HOST: '127.0.0.1', PORT: '5000',
    CLIENT_URL: ORIGIN, SITE_URL: ORIGIN, STOREFRONT_INDEX: path.join(SITE, 'index.html'), MEDIA_DIR: MEDIA,
    OWNER_SESSION_SECRET: settings.session, ORDER_TOKEN_SECRET: settings.order,
});
const load = f => import(pathToFileURL(path.join(ROOT, 'server/src', f)).href);

async function fill(db) {
    await db.query(read('database/schema.sql'));
    const later = 'add_product_content_and_gallery.sql';
    // These only edit the old live catalogue, which the snapshot below already includes.
    const skip = [later, 'add_cheese_herbs_and_stock.sql', 'add_dry_fruits_and_spices.sql', 'add_festive_and_bulk_products.sql',
        'add_missing_product_images.sql', 'update_bulk_suta_grades.sql'];
    for (const f of fs.readdirSync(path.join(ROOT, 'database/migrations')).filter(x => x.endsWith('.sql') && !skip.includes(x)).sort()) {
        try { await db.query(read(`database/migrations/${f}`)); } catch (e) { throw new Error(`${f}: ${e.message}`); }
    }
    await db.query('BEGIN');
    await db.query('DELETE FROM products');
    const idOf = async (sql, args) => (await db.query(sql, args)).rows[0]?.id;
    for (const [order, p] of JSON.parse(read('database/content/catalogue-snapshot.json')).entries()) {
        const c = p.category, s = p.subcategory;
        const category = await idOf('SELECT id FROM categories WHERE slug = $1', [c.slug])
            ?? await idOf('INSERT INTO categories (name, slug, is_active) VALUES ($1, $2, TRUE) RETURNING id', [c.name, c.slug]);
        const subcategory = s?.slug ? await idOf('SELECT id FROM subcategories WHERE slug = $1 AND category_id = $2', [s.slug, category])
            ?? await idOf('INSERT INTO subcategories (category_id, name, slug) VALUES ($1, $2, $3) RETURNING id', [category, s.name, s.slug]) : null;
        await db.query(`INSERT INTO products (id, category_id, subcategory_id, name, slug, description, short_description, brand, is_active, is_featured, sort_order)
                        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$10)`,
            [p.id, category, subcategory, p.name, p.slug, p.description, p.shortDescription, p.brand, p.featured, order]);
        for (const [i, m] of p.media.entries()) {
            await db.query(`INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary) VALUES ($1,$2,$3,$4,$5)`, [p.id, m.url, m.alt, i, i === 0]);
        }
        for (const [i, v] of p.variants.entries()) {
            await db.query(`INSERT INTO product_variants (id, product_id, sku, variant_name, weight_grams, flavor, mrp, selling_price, tax_rate, badge, tone, sort_order)
                            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
                [v.id, p.id, v.sku, v.name, v.weightGrams, v.flavor, v.mrp, v.sellingPrice, v.taxRate, v.badge, v.tone, i]);
            await db.query('INSERT INTO inventory (variant_id, quantity_on_hand) VALUES ($1, $2)', [v.id, v.inventory.quantityOnHand]);
        }
    }
    await db.query('COMMIT');
    await db.query(read(`database/migrations/${later}`));
    const { hashPassword } = await load('utils/admin-token.js');
    await db.query(`INSERT INTO admin_users (email, password_hash, full_name, role, is_active) VALUES ($1, $2, 'Local Owner', 'ADMIN', TRUE)`,
        [settings.adminEmail, hashPassword(settings.adminPassword)]);
}

const connect = async name => { const c = new pg.Client({ connectionString: SERVER + name, connectionTimeoutMillis: 300000 }); await c.connect(); return c; };
const main = await connect('postgres');
const exists = (await main.query('SELECT 1 FROM pg_database WHERE datname = $1', [NAME])).rowCount > 0;
if (!exists) {
    console.log('Creating the local shop database...');
    await main.query(`CREATE DATABASE ${NAME}`);
    const db = await connect(NAME);
    try {
        await fill(db);
        await db.end();
    } catch (error) {
        await db.end();
        await main.query(`DROP DATABASE ${NAME}`); // only the half-made one from this run
        throw error;
    }
}
await main.end();
await load('server.js');

// Same routing as deploy/nginx/thecrunchyheart.conf: these pages come from the API, the rest is static.
const PAGE = /^\/((product\/[^/]+|category\/[^/]+|shop|bulk|faq|our-story|gifting|quality)\/?)?$/;
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml' };
http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400).end(); return; }
    const shell = code => { res.writeHead(code, { 'content-type': 'text/html' }); fs.createReadStream(path.join(SITE, 'index.html')).pipe(res); };
    if (PAGE.test(p)) {
        http.get({ host: '127.0.0.1', port: 5000, path: req.url }, r => {
            if (r.statusCode >= 500) { r.resume(); shell(200); return; }
            res.writeHead(r.statusCode, r.headers); r.pipe(res);
        }).on('error', () => shell(200));
        return;
    }
    const file = path.join(SITE, path.normalize(p));
    if (file.startsWith(SITE + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
        fs.createReadStream(file).pipe(res);
        return;
    }
    shell(path.extname(p) ? 404 : 200);
}).listen(4201, '127.0.0.1', () => console.log(`Shop ready: ${ORIGIN}  (admin login is in .local-shop/settings.json)`));
