# Benchmark: mukejamakhana.in vs thecrunchyheart.com

*Reviewed 21 Dec 2026 from the public homepage, one product page (Peri Peri 70 g) and the blog index. Their numbers (ratings, review counts, Instagram likes) are as shown on their site and are not verified.*

## 1. Bottom line

Mukeja is a **small, makhana-only store** with 10 SKUs. It's simpler than ours, but it does five things better that we should adopt:

1. **A tight homepage:** a trust ticker, featured products, a combo builder with a fixed bundle price, then social proof. You can see everything in about four scrolls.
2. **Product pages built to convert:** a 3-image gallery including the back-of-pack label, MRP with % off, a delivery estimate, the free-shipping threshold, four icon highlights, a ratings breakdown (5★…1★ counts) and "You May Also Like".
3. **SEO metadata per product:** e.g. *"MUKEJA Peri Peri Roasted Makhana 70g | Tangy & Spicy Healthy Snack"*, with a matching description that's already in the HTML when the page loads.
4. **A blog live from day one:** 2 articles on wellness and origin, with date and read time.
5. **Low-friction checkout entry:** "Guest login" asks for just name and phone, and the session is saved to the phone number.

What **we already do better**: a much bigger catalogue (dry fruits, spices, seeds, millets, gifting), a real bulk page with an MOQ and rate cards, legal and FSSAI disclosure, product label and nutrition data, Grievance, FAQ, Our Story and Quality pages, a real 404, a live sitemap, coupons, an admin console, order tracking and cancellation.

**Things they do that we should *not* copy:** the footer Facebook link goes to `facebook.com/` (the bare homepage, not their page). Their Instagram "feed" shows like counts that are hardcoded and repeated. The same 3 testimonials loop. They claim a "Google rating 4.9" while their badge says 5.0. There's no FSSAI number, GSTIN or ingredients visible. Pinch-zoom is disabled (`user-scalable=no`, which fails accessibility). A full login/signup modal sits inside every page.

## 2. Side-by-side

| Area | Mukeja | The Crunchy Heart (live) | Verdict |
|---|---|---|---|
| Catalogue | 10 makhana SKUs (raw 100 g/200 g/1 kg, bulk, 6 flavours) | 185 variant rows across 9+ categories | **Ours stronger** |
| Raw makhana price | 100 g ₹229 · 200 g ₹399 · 1 kg ₹1,649 | 100 g ₹229 · 200 g ₹399 · 500 g ₹899 · 1 kg ₹1,649 | Same price points; we also have 500 g |
| Flavoured 70 g price | ₹179 (Bihari Chaat ₹189), MRP ₹249, "28% OFF" | ₹199 (Bihari Chat ₹229, Cream & Onion ₹195), MRP ₹220 | **They're ₹20 cheaper** and show a bigger discount; our ₹195 is inconsistent |
| Combo / bundle | 10 slots × 70 g → fixed **₹1,799** (₹180 each) | 4-flavour custom box + free gift, volume % off | They show one simple price for the bundle; ours is %-based |
| Free shipping | Above ₹599 | ₹499 and above (₹149 below) | **Ours better**, so say it louder |
| Delivery promise | "2 to 3 days" on the product page | Dispatch 1–2 business days + delivery 3–7 days | Theirs is simpler; ours is safer but looks slower |
| Product gallery | Front, back (label), 3rd shot | Mostly 1 image | **Gap**: we need the label shot (TCH-033) |
| Product page highlights | 4 icon bullets (non-fried, palm-oil free, protein, on-the-go) | "Why You'll Love It" grid + new label section | Similar; tighten our copy into 4 icon bullets |
| Reviews | Score, count and 5★…1★ breakdown on each product page | None on product pages; homepage stories only | **Gap**: build reviews (TCH-034/073) using real reviews only |
| Cross-sell | "You May Also Like" on the product page | No related products on the product page | **Gap** |
| SEO title/meta per product | Unique, keyword-rich, in the HTML at load | Set by JavaScript after the page loads | **Gap** (TCH-021): render metadata on the server or pre-build it |
| Blog | /blogs, 2 articles, date + read time | None | **Gap** (TCH-069) |
| Guest checkout | Name + phone "guest login" | Guest checkout + phone OTP account | Similar; copy their "saved to your phone" wording |
| B2B | "Partner With Us" goes to WhatsApp; bulk card says "Get Quote" | /bulk page with MOQ, grades, rate card | **Ours stronger** |
| Trust signals | Marquee: 6+ Suta, export quality, no broken pieces, no black shell, hygienic | Heritage strip + badges | Copy the ticker format with *our* claims, and only ones with evidence |
| Payment icons | Paytm, PhonePe, GPay, Debit cards in the footer | Not shown | Add (Cashfree supports UPI/cards) |
| Google reviews | Badge linking to their Google Business profile | None | Add once our Google Business profile has real reviews |
| Legal / compliance | Phone + city only; no FSSAI, GSTIN or ingredients | Full legal block, FSSAI, grievance, label data | **Ours stronger** |
| Accessibility | Zoom disabled, buttons without links | Real links, zoom allowed | **Ours stronger** |

## 3. What to build, end to end

Grouped into phases. Each item gives what to do, where it goes in our code, and the QA checklist ID it closes where one applies.

### Phase 1: Conversion quick wins (about 1 week)

1. **Pricing review (owner decision):** decide whether flavoured 70 g packs move to ₹179–₹189 to match the market, or stay at ₹199 with a clearer reason to pay more ("8 flavours, Himalayan Salt & Cheese & Herbs exclusive"). Fix the Cream & Onion ₹195 inconsistency either way. Raise MRP display only if the pack MRP really is higher; never inflate it to show a bigger "% OFF". *Admin → Products.*
2. **Delivery estimate on the product page:** replace the separate dispatch and delivery lines with a single "Delivered in X–Y days", calculated from `DISPATCH_SLA + DELIVERY_WINDOW` in `store-policy.ts`. Add a pincode check later (TCH-036).
3. **Trust ticker:** a scrolling strip under the header listing our verified claims ("Grade-sorted 6+ Suta", "No broken pieces", "Slow-roasted, zero palm oil", "Free shipping ₹499+", "FSSAI licensed"). Feed it from `STORE_POLICY` plus the verified claims in admin, so it can never show an unproven claim. *`storefront-header`.*
4. **Fixed-price combo:** add a "Fill 8 for ₹X" or "Fill 10 for ₹Y" tier to the existing box builder, next to the % discounts. Show "₹/pack" so the saving is obvious. *`home.component.ts` combo builder.*
5. **Payment icons in the footer:** UPI (GPay, PhonePe, Paytm), cards and netbanking, matching what Cashfree actually has enabled.
6. **Product highlights as 4 icon bullets**, one line each, with copy taken from the label data (non-fried, zero palm oil, protein + fibre, pack size use case).

### Phase 2: Product page parity (2–3 weeks)

7. **Gallery per variant:** front, back/label (legible), contents/bowl shot, and lifestyle or in-hand scale. Thumbnails, swipe and zoom. *Admin media manager already exists; link images to `variant_id`* (TCH-033).
8. **Reviews engine:** request a review after delivery by WhatsApp or email, show a verified-buyer badge from the order match, moderate in admin, show the score, count, 5★…1★ bars and photos on the product page. Add `AggregateRating` schema **only from real data** (TCH-034, TCH-073). *New `reviews` table, `/api/products/:slug/reviews`, admin queue.*
9. **"You May Also Like" + "Pairs well with"** on product pages: same category plus manually pinned pairs (TCH-035).
10. **SEO metadata in the page HTML:** add Angular SSR or pre-rendering for `/`, `/shop`, `/category/*`, `/product/*`, `/faq`, `/our-story`, `/gifting`. Unique title and description per product, using the template `"{Name} {Flavour} {Weight} | Roasted Makhana | The Crunchy Heart"` (TCH-021, TCH-016).

### Phase 3: Content & social proof (ongoing)

11. **Blog (`/blog`):** 6 launch articles. Suggested topics: makhana vs chips, Suta grading explained, Mithila origin story, vrat snacking guide, makhana for fitness, gifting guide. Each article has a date, read time, links to products and a newsletter CTA. Add an admin editor (markdown) (TCH-069).
12. **Google Business profile + badge:** set up or claim the profile, collect real reviews, then link the badge in the footer. Don't show any number until it comes from the profile.
13. **Instagram section:** use real posts from `@thcrunchyheart_official` via the API or a curated list in admin. **No hardcoded likes** (TCH-074).
14. **"Partner With Us" in the header:** link to `/bulk` (which already has the form) plus WhatsApp.

### Phase 4: Lower-friction accounts

15. **Guest login by phone:** at checkout, "Continue with phone" saves the session to the phone number (we already have OTP). Copy their reassurance line: "Your orders will be saved to your phone number."
16. **Wishlist + recently viewed** (TCH-042, TCH-078).

## 4. Homepage structure (target)

1. Announcement bar (free shipping ₹499+), then the header with search (TCH-022)
2. **Trust ticker** (new)
3. Hero, with one H1 that includes the keywords (TCH-053)
4. **Bestsellers rail** (raw 100 g/200 g/1 kg + top 4 flavours), with variant links
5. Shop by category (keep, since it's our advantage over Mukeja)
6. **Combo builder** with a fixed-price tier
7. Gifting teaser → `/gifting`
8. Bulk/B2B teaser → `/bulk`
9. Reviews (real) + Google badge
10. Instagram (real posts)
11. Why us (4 icons) + Our Story teaser → `/our-story`
12. FAQ teaser → `/faq`
13. Newsletter
14. Footer: links, payment icons, legal block

## 5. What the owner needs to supply

- A pricing decision for flavoured 70 g packs and the combo tier price.
- Product photos: front, back label and lifestyle shot, for every variant.
- Real reviews to seed from: past order list or WhatsApp feedback screenshots (with customer consent).
- A Google Business profile, and the Instagram account login for the feed.
- Blog topics approved, or drafts.
- Evidence for every claim that goes in the trust ticker (Admin → Settings → Claims & evidence).

## 6. How we'll measure it

Track before and after, in GA4 (TCH-062):
- Product page → add-to-cart rate
- Add-to-cart → purchase conversion
- Average order value (the combo tier should raise it)
- Organic sessions to product pages (expected to rise after SSR and the blog)
