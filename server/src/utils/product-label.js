/*
| Product label details (FSSAI labelling): ingredients, nutrition, allergens, veg mark,
| shelf life, storage, manufacturer/packer and country of origin.
| Stored as one JSONB value in products.label_details. Values come from the pack label.
*/

export const NUTRIENTS = [
    'energyKcal', 'proteinG', 'carbohydrateG', 'totalSugarsG', 'addedSugarsG',
    'totalFatG', 'saturatedFatG', 'transFatG', 'fibreG', 'sodiumMg',
];

/** Fields a product must have before its label section counts as complete. */
export const REQUIRED_LABEL_FIELDS = ['ingredients', 'allergens', 'shelfLifeMonths', 'storage', 'manufacturer', 'nutrition'];

function text(value, max) {
    const s = String(value ?? '').trim();
    return s ? s.slice(0, max) : null;
}

function number(value, field) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100000) {
        const error = new Error(`${field} must be a non-negative number.`);
        error.statusCode = 400;
        error.code = 'INVALID_LABEL_DETAILS';
        throw error;
    }
    return Math.round(n * 100) / 100;
}

/** Validates and normalises admin input. Returns null when nothing is filled in. */
export function normaliseLabelDetails(input) {
    if (!input || typeof input !== 'object') return null;
    const nutrition = {};
    let hasNutrition = false;
    for (const key of NUTRIENTS) {
        const v = number(input.nutrition?.[key], `Nutrition ${key}`);
        nutrition[key] = v;
        if (v !== null) hasNutrition = true;
    }
    const veg = input.veg === 'veg' || input.veg === 'non-veg' ? input.veg : null;
    const out = {
        ingredients: text(input.ingredients, 2000),
        allergens: text(input.allergens, 500),
        veg,
        shelfLifeMonths: number(input.shelfLifeMonths, 'Shelf life'),
        storage: text(input.storage, 500),
        manufacturer: text(input.manufacturer, 500),
        countryOfOrigin: text(input.countryOfOrigin, 80),
        servingSizeG: number(input.servingSizeG, 'Serving size'),
        nutrition: hasNutrition ? nutrition : null,
    };
    return Object.values(out).some(v => v !== null) ? out : null;
}

export function missingLabelFields(details) {
    if (!details) return [...REQUIRED_LABEL_FIELDS];
    return REQUIRED_LABEL_FIELDS.filter(f => details[f] === null || details[f] === undefined || details[f] === '');
}
