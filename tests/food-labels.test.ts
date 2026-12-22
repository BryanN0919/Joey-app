// Barcode scanning: reading Open Food Facts results and warning about past reactions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Entry, SolidFood } from '../src/data/types';
import { allergenWarnings, foodFromProduct, isFoodBarcode, parseOffProduct } from '../src/lib/foodLabels';
import { cleanSolids } from '../src/lib/health';

const off = (product: object, status = 1) => ({ status, product });

test('labels: only retail barcodes are looked up', () => {
  assert.equal(isFoodBarcode('0123456789012'), true); // EAN-13
  assert.equal(isFoodBarcode('12345670'), true); // EAN-8
  assert.equal(isFoodBarcode('https://example.com'), false); // a QR code's text
  assert.equal(isFoodBarcode('123'), false);
});

test('labels: parses a product with allergens, traces and brand', () => {
  const p = parseOffProduct('3017620422003', off({
    product_name: 'Sweet potato & apple',
    brands: 'Little Spoon, Other',
    allergens_tags: ['en:milk', 'en:eggs', 'en:milk'],
    traces_tags: ['en:nuts'],
    ingredients_text: 'Sweet potato, apple',
    quantity: '120 g',
  }))!;
  assert.deepEqual(
    { name: p.name, brand: p.brand, allergens: p.allergens, traces: p.traces, quantity: p.quantity },
    { name: 'Sweet potato & apple', brand: 'Little Spoon', allergens: ['milk', 'eggs'], traces: ['nuts'], quantity: '120 g' },
  );
  assert.deepEqual(foodFromProduct(p), { name: 'Sweet potato & apple', barcode: '3017620422003', allergens: ['milk', 'eggs'] });
});

test('labels: unknown or nameless products are treated as not found', () => {
  assert.equal(parseOffProduct('1', off({}, 0)), null);
  assert.equal(parseOffProduct('1', off({ brands: 'X' })), null);
  assert.equal(parseOffProduct('1', null), null);
  assert.equal(parseOffProduct('1', off({ product_name: 'x'.repeat(80) }))!.name.length, 58); // shortened with an ellipsis
});

let n = 0;
const meal = (t: number, foods: SolidFood[]): Entry<'solids'> =>
  ({ id: `m${++n}`, babyId: 'b', type: 'solids', startTime: t, endTime: null, notes: null, data: { foods }, createdBy: '', updatedBy: '', createdById: '', createdAt: t, updatedAt: t, deletedAt: null }) as Entry<'solids'>;

test('labels: warns about the same product, shared allergens, and allergen-named foods', () => {
  const meals = [
    meal(100, [{ name: 'Egg', allergic: true }]),
    meal(200, [{ name: 'Yogurt melts', barcode: '555', allergens: ['milk'], allergic: true }]),
    meal(300, [{ name: 'Banana' }]), // no reaction: never a warning
  ];
  const product = { barcode: '999', name: 'Pancake bites', allergens: ['eggs', 'milk'], traces: [] };
  const w = allergenWarnings(product, meals);
  assert.deepEqual(w.map((x) => [x.food, x.allergen]), [['Yogurt melts', 'milk'], ['Egg', 'eggs']]); // newest first
  assert.deepEqual(allergenWarnings({ barcode: '555', name: 'Other name', allergens: [], traces: [] }, meals).map((x) => [x.food, x.allergen]), [['Yogurt melts', null]]);
  assert.deepEqual(allergenWarnings({ barcode: '1', name: 'Apple puree', allergens: [], traces: [] }, meals), []);
});

test('labels: a scanned food keeps its barcode and allergens when the meal is saved', () => {
  const saved = cleanSolids({ foods: [{ name: 'Pancake bites', barcode: '999', allergens: ['eggs'], reaction: 'liked' }] }, [], 1000);
  assert.deepEqual(saved.foods[0], { name: 'Pancake bites', amount: undefined, reaction: 'liked', firstTime: true, barcode: '999', allergens: ['eggs'] });
});
