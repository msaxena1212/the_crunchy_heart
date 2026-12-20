import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingLabelFields, normaliseLabelDetails } from '../src/utils/product-label.js';

test('empty label input normalises to null and reports every field missing', () => {
    assert.equal(normaliseLabelDetails({ ingredients: '  ', nutrition: { energyKcal: '' } }), null);
    assert.deepEqual(missingLabelFields(null), ['ingredients', 'allergens', 'shelfLifeMonths', 'storage', 'manufacturer', 'nutrition']);
});

test('label input is trimmed, numbers parsed, veg mark restricted', () => {
    const out = normaliseLabelDetails({
        ingredients: ' Fox nut 100% ', allergens: 'None', veg: 'maybe', shelfLifeMonths: '6',
        storage: 'Cool, dry place', manufacturer: 'X, UP', nutrition: { energyKcal: '347', proteinG: 9.7 },
    });
    assert.equal(out.ingredients, 'Fox nut 100%');
    assert.equal(out.veg, null);
    assert.equal(out.shelfLifeMonths, 6);
    assert.equal(out.nutrition.energyKcal, 347);
    assert.equal(out.nutrition.fatG, undefined);
    assert.deepEqual(missingLabelFields(out), []);
});

test('negative or non-numeric nutrition is rejected with 400', () => {
    assert.throws(() => normaliseLabelDetails({ nutrition: { proteinG: '-1' } }), e => e.statusCode === 400);
    assert.throws(() => normaliseLabelDetails({ shelfLifeMonths: 'abc' }), e => e.code === 'INVALID_LABEL_DETAILS');
});
