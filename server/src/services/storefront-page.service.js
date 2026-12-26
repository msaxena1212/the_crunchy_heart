import { readFile, stat } from 'node:fs/promises';
import { query } from '../db/pool.js';
import { getReviewSummary } from './review.service.js';
import { storedCategorySlug } from '../utils/category-groups.js';

/*
|--------------------------------------------------------------------------
| Per-page metadata in the served HTML
|--------------------------------------------------------------------------
| The storefront is a client-rendered Angular app, so its HTML has one generic title.
| Search engines and link previews (WhatsApp, Instagram, Facebook) often read only that
| HTML. This fills in the title, description, canonical link, Open Graph tags and product
| structured data before the page is sent. The visible content still renders in the browser.
|--------------------------------------------------------------------------
*/

const BRAND = 'The Crunchy Heart';

// Keep the titles in step with client/src/app/app.routes.ts.
const STATIC_PAGES = {
    '/': ['The Crunchy Heart | Premium Makhana, Dry Fruits & Spices', 'Mithila makhana, grade-sorted dry fruits, single-origin spices, seeds, millets and gift hampers, freshly packed for your everyday pantry.'],
    '/shop': ['All Products | The Crunchy Heart', 'Shop Mithila makhana, dry fruits, spices, seeds, millets and gift boxes from The Crunchy Heart, freshly packed and delivered across India.'],
    '/bulk': ['Bulk & Wholesale Makhana, Dry Fruits & Spices | The Crunchy Heart', 'Wholesale makhana, dry fruits and spices for retailers, caterers and offices. See grades and pack sizes, and ask for a quote.'],
    '/faq': ['FAQs | The Crunchy Heart', 'Answers about The Crunchy Heart makhana, sourcing, shipping, returns, GST, bulk orders and gifting.'],
    '/our-story': ['Our Story | The Crunchy Heart', 'The story of The Crunchy Heart: Mithila makhana from the wetlands of Bihar, grade-sorted dry fruits and pure spices.'],
    '/gifting': ['Gifting & Hampers | The Crunchy Heart', 'Makhana and dry fruit gift boxes and hampers for festivals, weddings and corporate gifting from The Crunchy Heart.'],
    '/quality': ['Quality & Certifications | The Crunchy Heart', 'Certificates, lab reports and licences behind The Crunchy Heart quality claims.'],
};

// Pages that group several categories, so they have no row of their own.
const GROUP_CATEGORIES = {
    makhana: ['Makhana (Fox Nuts)', 'Raw and flavoured Mithila makhana from The Crunchy Heart, freshly packed and delivered across India.'],
    spices: ['Spices & Seasonings', 'Whole spices, ground spices and blended masalas from The Crunchy Heart, freshly packed and delivered across India.'],
};

const escapeHtml = value => String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const clean = value => String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const weightLabel = grams => (!grams ? '' : grams >= 1000 ? `${grams / 1000} kg` : `${grams} g`);

/** Same wording as variantTitleLabel() in product-detail.component.ts. */
export function variantTitleLabel(variant) {
    return [variant.flavor, weightLabel(Number(variant.weight_grams))].filter(Boolean).join(' ') || variant.variant_name || '';
}

/** Replaces the generic <title> and description in the app shell and adds the page's own tags. */
export function renderHead(shell, { title, description, canonical, image, type = 'website', jsonLd }) {
    const t = escapeHtml(title);
    const d = escapeHtml(description);
    const c = escapeHtml(canonical);
    const tags = [
        `<link rel="canonical" href="${c}">`,
        `<meta property="og:site_name" content="${BRAND}">`,
        `<meta property="og:type" content="${type}">`,
        `<meta property="og:title" content="${t}">`,
        `<meta property="og:description" content="${d}">`,
        `<meta property="og:url" content="${c}">`,
        `<meta name="twitter:card" content="summary_large_image">`,
        `<meta name="twitter:title" content="${t}">`,
        `<meta name="twitter:description" content="${d}">`,
    ];
    if (image) tags.push(`<meta property="og:image" content="${escapeHtml(image)}">`);
    if (jsonLd) {
        // "<" is escaped so product text can never close the script tag.
        tags.push(`<script type="application/ld+json" data-tch-product-jsonld="true">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`);
    }
    // Function replacements: "$" in product text must not be read as a replacement pattern.
    return shell
        .replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${t}</title>`)
        .replace(/<meta\s+name="description"[^>]*>/i, () => `<meta name="description" content="${d}">`)
        .replace(/<\/head>/i, () => `${tags.join('\n')}\n</head>`);
}

async function productPage(slug, wantedSku, siteUrl) {
    const { rows } = await query(
        `SELECT p.id, p.name, p.slug, p.description, p.short_description, p.brand, c.name AS category_name,
                v.sku, v.variant_name, v.weight_grams, v.flavor, v.selling_price,
                COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0) AS available,
                (SELECT pi.image_url FROM product_images pi
                  WHERE pi.product_id = p.id AND pi.media_type = 'image' AND (pi.variant_id = v.id OR pi.variant_id IS NULL)
                  ORDER BY (pi.variant_id IS NOT NULL) DESC, pi.is_primary DESC, pi.sort_order LIMIT 1) AS image_url
           FROM products p
           JOIN categories c ON c.id = p.category_id AND c.is_active = TRUE
           JOIN product_variants v ON v.product_id = p.id AND v.is_active = TRUE
           LEFT JOIN inventory i ON i.variant_id = v.id
          WHERE p.slug = $1 AND p.is_active = TRUE
          ORDER BY v.sort_order, v.weight_grams`,
        [slug]
    );
    if (!rows.length) return null;

    const product = rows[0];
    const wanted = wantedSku ? rows.find(r => r.sku.toLowerCase() === wantedSku.toLowerCase()) : null;
    // One page per product: only a linked variant (or the only one) belongs in the title.
    const titled = wanted ?? (rows.length === 1 ? product : null);
    const label = titled ? variantTitleLabel(titled) : '';
    const title = `${[product.name, label].filter(Boolean).join(' ')} | ${BRAND}`;
    const description = (clean(product.short_description || product.description)
        || `${product.name} from ${BRAND}, freshly packed for your everyday pantry.`).slice(0, 300);
    const canonical = `${siteUrl}/product/${encodeURIComponent(product.slug)}`;
    const imagePath = (wanted ?? product).image_url;
    const image = imagePath ? new URL(imagePath, `${siteUrl}/`).toString() : null;

    const offer = r => ({
        '@type': 'Offer',
        sku: r.sku,
        name: `${product.name} - ${r.variant_name}`,
        url: `${canonical}?variant=${encodeURIComponent(r.sku.toLowerCase())}`,
        priceCurrency: 'INR',
        price: Number(r.selling_price).toFixed(2),
        availability: Number(r.available) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        itemCondition: 'https://schema.org/NewCondition',
    });
    const priced = rows.filter(r => Number(r.selling_price) > 0);
    const prices = priced.map(r => Number(r.selling_price));
    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        description,
        ...(image ? { image: [image] } : {}),
        url: canonical,
        brand: { '@type': 'Brand', name: product.brand || BRAND },
        category: product.category_name,
    };
    if (priced.length === 1) jsonLd.offers = offer(priced[0]);
    if (priced.length > 1) {
        jsonLd.offers = {
            '@type': 'AggregateOffer',
            url: canonical,
            priceCurrency: 'INR',
            lowPrice: Math.min(...prices).toFixed(2),
            highPrice: Math.max(...prices).toFixed(2),
            offerCount: priced.length,
            offers: priced.map(offer),
        };
    }
    // Only ever from approved, verified-buyer reviews.
    const reviews = await getReviewSummary(product.id);
    if (reviews.count > 0) {
        jsonLd.aggregateRating = { '@type': 'AggregateRating', ratingValue: reviews.average, reviewCount: reviews.count, bestRating: 5, worstRating: 1 };
    }
    return { title, description, canonical, image, type: 'product', jsonLd };
}

async function categoryPage(requestedSlug, siteUrl) {
    const slug = storedCategorySlug(requestedSlug);
    const { rows } = await query(`SELECT name, description FROM categories WHERE slug = $1 AND is_active = TRUE`, [slug]);
    const [name, blurb] = rows.length ? [rows[0].name, rows[0].description] : GROUP_CATEGORIES[slug] ?? [];
    if (!name) return null;
    return {
        title: `${name} | ${BRAND}`,
        description: (clean(blurb) || `Shop ${name} from ${BRAND}, freshly packed and delivered across India.`).slice(0, 300),
        canonical: `${siteUrl}/category/${encodeURIComponent(slug)}`,
    };
}

export function createStorefrontPageHandler({ indexPath, siteUrl }) {
    let cached = { mtimeMs: 0, html: '' };

    // Re-read only when a deploy replaces the file.
    async function loadShell() {
        const { mtimeMs } = await stat(indexPath);
        if (mtimeMs !== cached.mtimeMs) cached = { mtimeMs, html: await readFile(indexPath, 'utf8') };
        return cached.html;
    }

    return async function storefrontPage(req, res) {
        try {
            const shell = await loadShell();
            const { slug } = req.params;
            let status = 200;
            let meta;
            if (req.path.startsWith('/product/')) {
                const variant = typeof req.query.variant === 'string' ? req.query.variant : '';
                meta = await productPage(slug, variant, siteUrl);
                if (!meta) status = 404;
            } else if (req.path.startsWith('/category/')) {
                // An unknown category gets the plain shell.
                meta = await categoryPage(slug, siteUrl);
            } else {
                const path = req.path.replace(/\/+$/, '') || '/';
                const [title, description] = STATIC_PAGES[path];
                meta = { title, description, canonical: siteUrl + path };
            }
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
            return res.status(status).send(meta ? renderHead(shell, meta) : shell);
        } catch (error) {
            // nginx turns a 503 from here into the plain app shell.
            console.error('Storefront page rendering failed:', error.message);
            return res.status(503).type('text/plain').send('Page metadata unavailable.');
        }
    };
}
