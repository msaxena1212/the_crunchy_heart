# The Crunchy Heart — Multi-category copy audit & image prompt pack

The catalogue now has **makhana (raw, 8 flavours, bulk), dry fruits (almonds, cashews, walnuts, raisins, pistachios, dates & figs), seeds & superfoods, whole/ground spices & masalas, grains & millets (quinoa, foxtail millet), and gift boxes**. A lot of the storefront still talks only about makhana. Below: every place to change, then the image prompts.

Priority: **P1** = first thing shoppers/Google see · **P2** = visible on main pages · **P3** = minor/edge.

---

## Part A — Copy & layout changes

### 1. Site-wide (SEO, titles, nav, footer)

| # | File | Current | Change to | P |
|---|------|---------|-----------|---|
| 1 | `client/src/index.html:8` | "Premium Pantry — Makhana, Dry Fruits & Spices" | "The Crunchy Heart \| Makhana, Dry Fruits, Spices & Superfoods" | P1 |
| 2 | `client/src/index.html:15` meta description | makhana-led | "Mithila makhana, grade-sorted dry fruits, single-origin spices, seeds, millets and gift hampers — freshly packed for your everyday pantry." | P1 |
| 3 | `client/src/app/app.routes.ts:8` | "Premium Makhana & Heritage Pantry" | "Premium Makhana, Dry Fruits & Spices" | P1 |
| 4 | `client/src/app/app.routes.ts:49` | "Bulk & Wholesale Makhana" | "Bulk & Wholesale — Makhana, Dry Fruits & Spices" | P2 |
| 5 | `storefront-header.html:39` | "Makhana (Flagship)" | "Makhana" (all categories equal) | P2 |
| 6 | `storefront-header.html:150-151` (mobile menu) | Only makhana links | Add Dry Fruits, Seeds & Superfoods, Spices, Grains & Millets, Gifting, to match desktop dropdown | P1 |
| 7 | `storefront-header.html` dropdown footer | "complete 10-category pantry catalogue" | Check the real count, or just "Explore the complete pantry →" | P3 |
| 8 | `storefront-footer.html:10` | "Good snacks." | "Good food." / "Good pantry." | P2 |
| 9 | `storefront-footer.html:71-72` | Only Raw / Flavoured Makhana links | Add Dry Fruits, Spices, Seeds & Superfoods, Grains & Millets, Gift Boxes, Bulk | P1 |

### 2. Home page (`client/src/app/app.component.html` + `home.component.ts`)

| # | Location | Current | Change to | P |
|---|----------|---------|-----------|---|
| 10 | Hero CTA, line 26-27 | "Shop Makhana" → scrolls to raw makhana | Primary "Shop All" → `/category/all`; secondary "Shop Makhana" | P1 |
| 11 | Hero image alt, line 56 | "premium makhana" | "The Crunchy Heart makhana, dry fruits and spices" | P2 |
| 12 | Hero trust strip, line 85 | "Fluffiest, export-grade lotus seeds" | Make it cross-category, e.g. "Grade-sorted, freshly packed, zero fillers" | P1 |
| 13 | Home sections order | Raw Makhana → Flavoured Makhana → Festive → Bulk; dry fruits/spices only appear as a category tile | Add a **"Dry Fruits bestsellers"** and **"Spices bestsellers"** product row (4-8 cards each) after the makhana rows, linking to the category page | P1 |
| 14 | Bulk section, line 721 | "Makhana by the tonne, straight from Mithila." | "Bulk makhana, dry fruits & spices — straight from source." | P2 |
| 15 | "Why us" cards, lines 760-787 | "Carefully selected makhana…", "naturally light snack…", "so your makhana…", "better everyday snacking" | Generalise: "Carefully selected, grade-sorted produce", "Packed fresh for aroma and crunch", "Better everyday food" | P1 |
| 16 | Our Story, lines 828-843 | "A snack with a little more heart", "good snacks don't need to be complicated" | "A pantry with a little more heart"; story should mention the move from makhana into dry fruits, spices and superfoods | P1 |
| 17 | Line 818 story CTA | scrolls to raw makhana | → `/category/all` | P3 |
| 18 | Guarantee, line 983 | "Every single fox nut is hand-sorted…" | Cover all ranges: makhana Suta grading + dry fruit grade sorting + spices with no fillers | P2 |
| 19 | Line 1001 | "Loved by mindful snackers…" | "…mindful snackers, home cooks, fitness enthusiasts and gifting families" | P3 |
| 20 | Newsletter, line 1067 | "new flavour launches" | "new arrivals, seasonal harvests and offers" | P3 |
| 21 | `home.component.ts:361-381` FAQs | All 5 are about makhana | Keep 2-3 makhana ones; add: dry fruit grades (Mamra vs Gurbandi vs California), how spices are packed/stored, shelf life, gift box customisation | P2 |
| 22 | `home.component.ts:409-417` testimonials | All makhana | Add 2 for dry fruits / spices **only once you have real customer reviews** — don't invent them | P2 |
| 23 | `home.component.ts:450-495` social/Instagram gallery | All makhana images | Swap 2-3 tiles for the new dry fruit / spice images (prompts below) | P2 |
| 24 | `home.component.ts:774-782` category tiles | Makhana tile only one with a lifestyle photo | Give every tile matching-style images (category prompts below); add Seeds & Superfoods, Grains & Millets, Gifting tiles | P2 |

### 3. Category page (`client/src/app/category/category.component.ts`)

| # | Line | Issue | Fix | P |
|---|------|-------|-----|---|
| 25 | 25-26 ("all") | "Complete Mithila Makhana, Dry Fruits & Spices Store" | "The complete Crunchy Heart pantry" + blurb listing all ranges | P2 |
| 26 | 75, 83 (seeds & superfoods) | Uses the **dry-fruits** banner | New `assets/categories/seeds-superfoods.webp` | P1 |
| 27 | 123, 131 (grains & millets) | Uses the **bulk makhana** banner — wrong product | New `assets/categories/grains-millets.webp` | P1 |
| 28 | 147, 155 (bulk) | Bulk makhana banner but blurb covers dry fruits & spices | New `assets/categories/bulk-wholesale.webp` showing all three | P2 |
| 29 | 99/107/115 (whole/ground/masalas) | All share one spices banner | Optional: separate banners (prompts below) | P3 |
| 30 | 114 blended masalas blurb | mentions "Chaat, and Chole masalas" | Only Garam Masala, Kitchen King and Pav Bhaji exist — remove products you don't sell | P1 |
| 31 | `category.component.html:45-46` empty state | "explore our makhana" | "explore our full pantry" → `/category/all` | P3 |

### 4. Product page (`client/src/app/product-detail/`)

| # | Location | Issue | Fix | P |
|---|----------|-------|-----|---|
| 32 | `.ts:49,52` default title/description | "Premium Makhana" / "raw and flavoured makhana" | Neutral: "Premium Pantry Essentials \| The Crunchy Heart" | P1 |
| 33 | `.ts:327` meta description for every product | "Discover thoughtfully packed makhana…" — shown on almond, cardamom etc. pages in Google | Use `product.short_description`, or build per category ("…grade-sorted dry fruits", "…freshly packed spices") | **P1** |
| 34 | `.ts:222` image fallback | Any product without an image shows **raw makhana 100g** | Fall back per category (category banner) or a neutral brand placeholder | P1 |
| 35 | `.html:68, 303-335` feature badges | Two-way split: makhana vs "everything else" with cooking copy — wrong for dry fruits, seeds and gift boxes ("Everyday Kitchen Essential" on almonds) | Add per-category badge sets: dry fruits ("Grade-sorted", "Naturally sweet / no added sugar", "Snack or gift"), seeds/superfoods, gift boxes | P2 |

### 5. Cart & mini-cart

| # | File | Fix | P |
|---|------|-----|---|
| 36 | `cart.component.html:54`, `mini-cart-drawer.component.html:57` | OK as written (mentions all three); optionally add "seeds & superfoods" | P3 |
| 37 | `cart.service.ts:825-842` | Hard-coded image maps for makhana SKUs only; other products rely on DB `image_url` — fine, but keep in mind with item 34 | P3 |

### 6. Data / admin
- **Blended masalas**: copy promises Chaat & Chole masala — either add them to `database/catalogue/catalogue_data.py` or remove from copy (item 30).
- Prices in `add_dry_fruits_and_spices.sql` are marked **indicative placeholders** — check every price in Admin > Products before promoting these ranges.
- Several product images were auto-generated by `database/catalogue/build_images.py` — replace with the photography below.

---

## Part B — Image prompts

### How to use
- Paste **the style block + one prompt** into your image tool (Midjourney, Firefly, Ideogram, ChatGPT/DALL·E, etc.).
- Save as `.webp` at the filename shown (under `client/src/assets/`) and the site picks it up with no code change. For new category banners, a small code change in `category.component.ts` is needed (items 26-28).
- Sizes: **product** 1200×1200 (1:1) · **category banner** 2400×1000 (12:5) · **hero** 2000×1600 (5:4) · **social/Instagram** 1080×1350 (4:5).
- AI tools can't print exact text on packs. Generate the pouch **blank** and add the logo/label in Canva/Photoshop.

### Style block (prefix every prompt)
> Premium Indian food brand photography for "The Crunchy Heart". Warm natural daylight from the left, soft shadows, shallow depth of field. Palette: warm cream background (#FBF7EF / #F4E6D1), deep forest green (#14563C) and caramel brown (#9A6039) accents. Props: handmade terracotta or brass bowls, light jute or unbleached linen, pale sheesham wood. Clean, uncluttered, editorial, appetising, photorealistic, high detail. No text, no logos, no people's faces unless stated, no plastic.

### B1. Site-wide images

| File | Prompt |
|------|--------|
| `hero-image.webp` (replace) | Overhead-angled still life on cream linen: a central brass bowl of puffed white makhana, surrounded by smaller terracotta bowls of whole almonds, cashews, golden raisins, green cardamom pods, cinnamon sticks, star anise and bright turmeric powder, a few scattered pistachios and walnut halves, a blank kraft stand-up pouch with a forest-green band standing at the back right. Abundant, festive yet minimal, generous empty space on the left for headline text. |
| `our-story.webp` (replace) | Rustic Bihar farm-to-pantry scene: a lotus wetland at golden hour in soft focus in the background; in the foreground, on a wooden table, open jute sacks of makhana, almonds and whole red chillies, and a hand-woven bamboo basket of spices. Warm, honest, documentary feel. |
| `everyday-crunch.webp` (makhana category tile) | Close three-quarter shot of a terracotta bowl overflowing with roasted golden makhana dusted with spices, a few pieces on cream linen. |
| `categories/dry-fruits.webp` (tile + banner, wide 12:5) | Wide banner: a row of five small brass bowls on pale wood — whole almonds, cashews, walnut halves, golden raisins, green pistachios — with a few Medjool dates and dried figs between them. Empty cream space on the left third. |
| `categories/spices.webp` (wide) | Wide banner: spoons and small bowls of turmeric, Kashmiri red chilli powder, coriander powder, cumin seeds, whole cloves, green cardamom, cinnamon sticks, star anise and bay leaves, arranged in a soft arc on dark sheesham wood, a little powder dusted on the surface. Empty space left third. |
| `categories/seeds-superfoods.webp` **(new)** | Wide banner: small ceramic dishes of black chia seeds, pumpkin seeds, sunflower seeds, brown flax seeds and sabja (basil) seeds, plus a glass jar of a seed-and-nut trail mix, on a cream marble surface with a sprig of mint. Fresh, healthy, airy light. |
| `categories/grains-millets.webp` **(new)** | Wide banner: wooden scoops of white quinoa and golden foxtail millet spilling out of small jute sacks, a few dry millet stalks laid across, on light wood. Earthy, heritage farm feel. |
| `categories/bulk-wholesale.webp` **(new)** | Wide banner: large open 10 kg jute and kraft sacks filled with makhana, whole almonds and dried red chillies, a steel trade scoop resting on top, in a clean bright warehouse with soft daylight. Professional B2B feel, no people. |
| `categories/whole-spices.webp` (optional) | Whole spices only: cloves, black cardamom, green cardamom, cinnamon, star anise, bay leaf, black peppercorns, dried Byadgi chillies in a brass thali. |
| `categories/ground-spices.webp` (optional) | Three neat mounds of turmeric, red chilli and coriander powder side by side on dark wood with small wooden spoons. |
| `categories/blended-masalas.webp` (optional) | Small brass bowls of rich brown garam masala and red-orange kitchen king masala with the whole spices that go into them scattered around. |
| `festive-box.webp` (replace) | Open premium gift hamper in deep green with a gold ribbon, holding small kraft pouches and glass jars of makhana, almonds, cashews, dates and pistachios, with marigold flowers and a lit diya beside it. Festive, warm, luxurious. |

### B2. Product images (1:1, cream background, consistent framing)
**Product prefix (add after the style block):**
> Square product shot, plain warm cream background, product centred in a small handmade terracotta bowl, with a little spill of the product in front, 45-degree angle, same lighting and scale in every image of the series.

Use `Product: <description>` with these descriptions. File = `client/src/assets/products/<file>.webp`.

**Dry fruits**
| File | Product description |
|------|---------------------|
| premium-almond | large whole Californian almonds, uniform, glossy brown skins |
| regular-almond | medium whole Californian almonds |
| mamra-almond | small, curved, darker Mamra almonds with a rough skin, slightly oily look |
| gurbandi-almond | small, rounded Gurbandi almonds with darker wrinkled skins |
| cashew-jumbo / -large / -medium / -small | whole white cashew kernels, size: jumbo (W180) / large (W240) / medium (W320) / small (W450) — keep the bowl the same size so the nut size difference shows |
| walnut-kashmiri | light golden Kashmiri walnut halves |
| walnut-chilean | extra-light, pale Chilean walnut halves |
| whole-in-shell-walnut | whole Kashmiri walnuts in their shells, one cracked open |
| kishmish-indian | small golden-green Indian raisins |
| kishmish-kandhari | dark brown-black Kandhari raisins |
| kishmish-long | long slender green raisins |
| pistachio-kernels | shelled bright green pistachio kernels |
| pistachio-roasted-salted | roasted salted pistachios in half-open shells, light salt crystals |
| medjool-dates / royal-medjool-dates | plump glossy Medjool dates (royal: larger, on a brass plate) |
| khajur-kimia | soft dark Kimia dates, very glossy |
| anjeer-dried-fig | dried figs, one split open to show seeds |
| apricot-khubani | whole dried Khubani apricots, golden brown |
| prunes-dried-plum | glossy dark pitted prunes |
| dried-cranberry | deep red sweetened dried cranberries |
| royal-superfood-trail-mix | a mix of almonds, cashews, pistachios, cranberries, pumpkin and sunflower seeds |

**Seeds, superfoods & grains**
| File | Product description |
|------|---------------------|
| chia-seeds-raw | black chia seeds, a wooden spoon resting in them |
| flax-seeds-raw | glossy brown flax seeds |
| pumpkin-seeds | green shelled pumpkin seeds |
| sunflower-seeds | grey shelled sunflower kernels |
| sweet-basil-seeds-sabja | tiny black sabja seeds, plus a small glass of water with swollen seeds beside |
| daily-nutrition-seven-seed-mix | a seven-seed mix: pumpkin, sunflower, flax, chia, sesame, melon, watermelon seeds |
| royal-white-quinoa | white quinoa grains |
| foxtail-millet-unpolished | small golden-yellow unpolished foxtail millet |

**Spices**
| File | Product description |
|------|---------------------|
| turmeric-powder | bright yellow turmeric powder in a neat mound, with a dried turmeric root |
| lakadong-turmeric-powder | deep orange-yellow Lakadong turmeric powder with fresh turmeric root, richer colour than regular |
| kashmiri-chilli-powder | vivid deep red Kashmiri chilli powder with two dried Kashmiri chillies |
| coriander-powder | light brown coriander powder with whole coriander seeds |
| garam-masala | rich brown garam masala with whole cinnamon, clove, cardamom around |
| royal-kitchen-king-masala | reddish-brown kitchen king masala with a few whole spices |
| mumbai-pav-bhaji-masala | deep red-brown pav bhaji masala, a small pat of butter in the background |
| cumin-seeds | whole cumin (jeera) seeds |
| mustard-seeds | small black-brown mustard seeds |
| fennel-seeds | green fennel (saunf) seeds |
| fenugreek-seeds | golden-yellow fenugreek (methi) seeds |
| ajwain | small grey-brown carom (ajwain) seeds |
| black-pepper | whole black peppercorns |
| malabar-black-peppercorns-bold | large bold Malabar black peppercorns, very uniform |
| green-cardamom | green cardamom pods, one split open |
| green-cardamom-bold-8mm | large bold bright green Idukki cardamom pods |
| black-cardamom | large smoky black cardamom pods |
| cloves | whole cloves |
| cinnamon-sticks | rolled cinnamon sticks tied with jute twine |
| star-anise | whole star anise pods |
| bay-leaf | dried bay leaves (tej patta) |
| byadgi-chilli-whole | whole wrinkled dark red Byadgi chillies |

**Gift boxes**
| File | Product description |
|------|---------------------|
| festive-discovery-box | an open forest-green gift box holding 8 small blank kraft pouches of flavoured makhana in a row, gold ribbon |
| heritage-mithila-royal-pantry-box | a premium wooden gift box with compartments of makhana, almonds, cashews, dates and cardamom, with a Madhubani-style folk-art pattern carved on the lid (pattern only, no text) |

> Makhana raw / flavoured / bulk images already exist and match the brand — keep them. Create the new ones in the same style so the grid looks consistent.

### B3. Social & Instagram (4:5) — for the home page gallery and Instagram

| Suggested file | Prompt |
|----------------|--------|
| `social-chai-dry-fruits.webp` | Evening chai on a wooden windowsill: a glass of masala chai, a small brass bowl of almonds, cashews and raisins beside it, soft golden window light, a book half open. |
| `social-kitchen-spices.webp` | Home kitchen counter mid-cooking: a steel masala dabba open showing turmeric, chilli, cumin, mustard seeds and coriander, a hand (no face) sprinkling spice into a kadhai, steam rising. |
| `social-breakfast-seeds.webp` | Bright morning breakfast: yoghurt bowl topped with chia, pumpkin seeds, sliced fruit and walnuts, glass of sabja lemonade, cream marble table. |
| `social-festive-gifting.webp` | Diwali gifting: hands (no faces) exchanging a green Crunchy Heart gift hamper, diyas, marigolds and rangoli softly blurred behind. |
| `instagram-pantry-flatlay.webp` | Overhead flat lay of the whole range in a grid of small bowls: makhana, 4 dry fruits, 4 seeds, 4 spices, quinoa — cream background, perfectly organised, like a colour palette. |
| `instagram-macro-spice.webp` | Extreme macro of a split green cardamom pod with seeds spilling out, dust of spice in raking light. |
