// Sets up the shop's database, or brings an existing one up to date. deploy/deploy.sh runs it on every deploy.
//   DATABASE_URL=postgresql://... node database/shop-database.mjs
// An empty database gets the schema, every migration and the catalogue snapshot.
// After that, only migrations not yet listed in schema_migrations are applied.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pg = createRequire(path.join(ROOT, 'server/package.json'))('pg');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const migrations = () => fs.readdirSync(path.join(ROOT, 'database/migrations')).filter(f => f.endsWith('.sql')).sort();

// Needs the catalogue to be there first.
const AFTER_CATALOGUE = 'add_product_content_and_gallery.sql';
// These only edit the old live catalogue, which the snapshot already includes.
const IN_SNAPSHOT = ['add_cheese_herbs_and_stock.sql', 'add_dry_fruits_and_spices.sql', 'add_festive_and_bulk_products.sql',
    'add_missing_product_images.sql', 'update_bulk_suta_grades.sql'];

async function apply(db, file) {
    try { await db.query(read(`database/migrations/${file}`)); } catch (e) { throw new Error(`${file}: ${e.message}`); }
}

async function record(db, files) {
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    await db.query('INSERT INTO schema_migrations (name) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING', [files]);
}

export async function fillNewDatabase(db) {
    await db.query(read('database/schema.sql'));
    for (const f of migrations()) if (f !== AFTER_CATALOGUE && !IN_SNAPSHOT.includes(f)) await apply(db, f);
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
    await apply(db, AFTER_CATALOGUE);
    await record(db, migrations());
}

async function main() {
    if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL first.');
    const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    try {
        const has = async t => (await db.query('SELECT to_regclass($1) IS NOT NULL AS yes', [`public.${t}`])).rows[0].yes;
        if (await has('schema_migrations')) {
            const done = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map(r => r.name));
            const todo = migrations().filter(f => !done.has(f));
            for (const f of todo) { await apply(db, f); await record(db, [f]); console.log(`Applied ${f}`); }
            if (!todo.length) console.log('Database is up to date.');
        } else if ((await db.query(`SELECT 1 FROM pg_tables WHERE schemaname = 'public'`)).rowCount) {
            throw new Error('This database already has tables but no list of applied migrations, so nothing was changed. '
                + 'If an earlier setup stopped halfway, empty the database and run this again.');
        } else {
            await fillNewDatabase(db);
            console.log(`New database ready with ${(await db.query('SELECT COUNT(*) FROM products')).rows[0].count} products.`);
        }
    } finally { await db.end(); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
    main().catch(e => { console.error(e.message); process.exit(1); });
}
