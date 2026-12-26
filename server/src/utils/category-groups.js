// Category links that differ from the stored slug, or that cover several stored categories.
const RENAMED = {
    'seeds-superfoods': 'seeds-and-superfoods',
    'grains-millets': 'grains-and-millets',
    'bulk': 'bulk-wholesale',
    'bulk-and-wholesale': 'bulk-wholesale',
};

const GROUPS = {
    'makhana': ['raw-makhana', 'flavoured-makhana'],
    'spices': ['spices', 'whole-spices', 'ground-spices', 'blended-masalas'],
    'festive-gifting': ['festive-gifting', 'gifting-and-hampers'],
};

const pick = (map, slug) => (Object.hasOwn(map, slug) ? map[slug] : undefined);

/** The stored slug for a category link. */
export const storedCategorySlug = slug => pick(RENAMED, slug) ?? slug;

/** Every stored category whose products belong on this category page. */
export const categorySlugsFor = slug => pick(GROUPS, slug) ?? [storedCategorySlug(slug)];
