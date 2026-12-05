// Food scanning, phase A: nutrition maths, allergens, and the food-lookup server function with sample answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Entry, FoodProduct } from '../src/data/types';
import { cleanSolids } from '../src/lib/health';
import { allergensOf, cleanProduct, eaten, formatNutrient, mealTotals, newAllergens, portions, productTitle } from '../src/lib/nutrition';
import { countUnit, fromOff, fromUsda, lookUp } from '../supabase/functions/food-lookup/index';

const pouch: FoodProduct = {
  source: 'off',
  code: '0012345678905',
  name: 'Sweet Potato & Apple',
  brand: 'Tiny Spoons',
  per100g: { kcal: 60, protein: 1, iron: 0.4, fiber: 2 },
  serving: { grams: 113, label: '1 pouch' },
};

const meal = (id: string, startTime: number, foods: Entry<'solids'>['data']['foods']): Entry<'solids'> =>
  ({ id, babyId: 'b', type: 'solids', startTime, endTime: null, notes: null, data: { foods }, createdBy: 'Mom', createdById: 'c', updatedBy: 'Mom', updatedAt: startTime, deletedAt: null }) as unknown as Entry<'solids'>;

test('nutrition: amounts eaten, meal totals and display', () => {
  assert.deepEqual(eaten({ product: pouch, grams: 50 }), { kcal: 30, protein: 0.5, iron: 0.2, fiber: 1 });
  assert.equal(eaten({ product: pouch }), null);
  assert.equal(eaten({ grams: 50 }), null);
  const { totals, counted } = mealTotals([{ name: 'a', product: pouch, grams: 113 }, { name: 'b', product: pouch, grams: 56.5 }, { name: 'Banana' }]);
  assert.equal(counted, 2);
  assert.equal(Math.round(totals.kcal!), 102);
  assert.equal(formatNutrient('iron', 0.678), '0.7 mg');
  assert.equal(formatNutrient('kcal', 101.7), '102 kcal');
  assert.equal(formatNutrient('protein', 12.4), '12 g');
  assert.deepEqual(portions(pouch).slice(0, 3), [
    { label: '¼ 1 pouch', grams: 28.3 },
    { label: '½ 1 pouch', grams: 56.5 },
    { label: 'All of 1 pouch', grams: 113 },
  ]);
  assert.equal(portions().length, 4); // spoonfuls only
  assert.equal(productTitle(pouch), 'Sweet Potato & Apple (Tiny Spoons)');
  assert.equal(productTitle({ name: 'Tiny Spoons Pears', brand: 'Tiny Spoons' }), 'Tiny Spoons Pears');
});

test('nutrition: allergens from the label or the name, and the first time each one appears', () => {
  assert.deepEqual(allergensOf({ name: 'Scrambled egg' }), ['egg']);
  assert.deepEqual(allergensOf({ name: 'Greek yogurt' }), ['milk']);
  assert.deepEqual(allergensOf({ name: 'Oat bites', product: { ...pouch, allergens: ['wheat', 'milk'] } }), ['milk', 'wheat']);
  assert.deepEqual(allergensOf({ name: 'Eggplant' }), []);
  const past = [meal('m1', 1000, [{ name: 'Yogurt' }]), meal('m2', 5000, [{ name: 'Egg' }])];
  // At t=3000 egg is still new (the egg meal is later); milk is not.
  assert.deepEqual(newAllergens({ name: 'Egg and cheese muffin' }, past, 3000), ['egg']);
  assert.deepEqual(newAllergens({ name: 'Egg' }, past, 9000), []);
  // Editing the egg meal itself doesn't count it as before.
  assert.deepEqual(newAllergens({ name: 'Egg' }, past, 9000, 'm2'), ['egg']);
});

test('nutrition: saved meals keep a small, clean copy of the product and the amount', () => {
  const messy = { ...pouch, name: 'x'.repeat(300), per100g: { kcal: 60, iron: -1, zinc: NaN }, allergens: ['egg', 'gluten'] } as unknown as FoodProduct;
  const clean = cleanProduct(messy);
  assert.equal(clean.name.length, 100);
  assert.deepEqual(clean.per100g, { kcal: 60 });
  assert.deepEqual(clean.allergens, ['egg']);
  const saved = cleanSolids({ foods: [{ name: 'Pouch', product: messy, grams: 56.54 }, { name: 'Banana', grams: 0 }] }, [], 1000);
  assert.equal(saved.foods[0].grams, 56.5);
  assert.deepEqual(saved.foods[0].product?.per100g, { kcal: 60 });
  assert.equal('grams' in saved.foods[1], false);
  assert.ok(JSON.stringify(saved).length < 1000);
});

// ---------- the server function ----------

const OFF_PRODUCT = {
  status: 1,
  code: '0012345678905',
  product: {
    product_name: 'Sweet Potato & Apple',
    brands: 'Tiny Spoons, Tiny Co',
    serving_size: '1 pouch (113 g)',
    serving_quantity: '113',
    allergens_tags: ['en:milk', 'en:gluten', 'en:mustard'],
    nutriments: { 'energy-kcal_100g': 60, proteins_100g: 1, carbohydrates_100g: 13, fat_100g: 0.2, sodium_100g: 0.01, iron_100g: 0.0004, 'vitamin-d_100g': 0.000001 },
  },
};

const USDA_BRANDED = {
  fdcId: 111,
  description: 'ORGANIC BABY OATMEAL CEREAL',
  brandOwner: 'GOOD GRAINS INC',
  gtinUpc: '012345678905',
  ingredients: 'Whole grain oat flour, soy lecithin, iron (electrolytic iron)',
  servingSize: 15,
  servingSizeUnit: 'g',
  householdServingFullText: '1/4 cup',
  foodNutrients: [
    { nutrientNumber: '208', value: 400 },
    { nutrientNumber: '203', value: 13.3 },
    { nutrientNumber: '303', value: 45 },
    { nutrientNumber: '309', value: 3 },
  ],
};

test('food-lookup: Open Food Facts and USDA answers become Joey products', () => {
  assert.deepEqual(fromOff(OFF_PRODUCT), {
    source: 'off',
    code: '0012345678905',
    name: 'Sweet Potato & Apple',
    brand: 'Tiny Spoons',
    per100g: { kcal: 60, protein: 1, fat: 0.2, carbs: 13, sodium: 10, iron: 0.4, vitaminD: 1 },
    serving: { grams: 113, label: '1 pouch' },
    allergens: ['milk', 'wheat'],
  });
  assert.equal(fromOff({ status: 0 }), null);
  assert.equal(fromOff({ status: 1, product: { serving_size: '100 g', serving_quantity: 100, nutriments: { proteins_100g: 2 }, product_name: 'X' } })!.serving!.label, 'serving');

  const u = fromUsda(USDA_BRANDED, '012345678905');
  assert.deepEqual(u, {
    source: 'usda',
    code: '012345678905',
    name: 'Organic baby oatmeal cereal',
    brand: 'Good grains inc',
    per100g: { kcal: 400, protein: 13.3, iron: 45, zinc: 3 },
    serving: { grams: 15, label: '1/4 cup' },
    allergens: ['soy'],
  });
  // Generic foods give energy only as an Atwater figure.
  assert.equal(fromUsda({ fdcId: 2, description: 'Sweet potato, cooked', foodNutrients: [{ nutrientNumber: '958', value: 76 }] }, 'fdc:2').per100g.kcal, 76);
});

function fakeFetch(answers: Record<string, unknown>) {
  const asked: string[] = [];
  const fetch = async (url: string) => {
    asked.push(url);
    const key = Object.keys(answers).find((k) => url.includes(k));
    if (!key) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => answers[key] };
  };
  return { fetch, asked };
}

test('food-lookup: barcode goes to Open Food Facts, then USDA when OFF is thin; search uses USDA generic foods', async () => {
  let f = fakeFetch({ openfoodfacts: OFF_PRODUCT });
  let out = await lookUp({ barcode: '0012345678905' }, { fetch: f.fetch, fdcKey: 'k' });
  assert.equal(out.status, 200);
  assert.equal((out.body as { products: FoodProduct[] }).products[0].source, 'off');
  assert.equal(f.asked.length, 1);
  assert.match(f.asked[0], /api\/v2\/product\/0012345678905\.json/);

  // OFF has only a name: USDA Branded, matched by barcode ignoring leading zeros.
  f = fakeFetch({ openfoodfacts: { status: 1, code: '0012345678905', product: { product_name: 'Oat cereal', nutriments: {} } }, 'api.nal.usda.gov': { foods: [{ ...USDA_BRANDED, gtinUpc: '999' }, USDA_BRANDED] } });
  out = await lookUp({ barcode: '0012345678905' }, { fetch: f.fetch, fdcKey: 'k' });
  assert.equal((out.body as { products: FoodProduct[] }).products[0].name, 'Organic baby oatmeal cereal');
  assert.match(f.asked[1], /dataType=Branded/);

  // Without a USDA key, OFF's thin answer is still better than nothing.
  out = await lookUp({ barcode: '0012345678905' }, { fetch: f.fetch });
  assert.equal((out.body as { products: FoodProduct[] }).products[0].name, 'Oat cereal');

  // Unknown everywhere.
  out = await lookUp({ barcode: '12345678' }, { fetch: fakeFetch({}).fetch, fdcKey: 'k' });
  assert.deepEqual(out.body, { products: [] });

  f = fakeFetch({ 'api.nal.usda.gov': { foods: [USDA_BRANDED, { fdcId: 3, description: 'Water', foodNutrients: [] }] } });
  out = await lookUp({ query: 'oatmeal' }, { fetch: f.fetch, fdcKey: 'k' });
  assert.deepEqual((out.body as { products: FoodProduct[] }).products.map((p) => p.code), ['fdc:111']);
  assert.match(f.asked[0], /dataType=Foundation%2CSR\+Legacy/);

  for (const bad of [{ barcode: 'abc' }, { barcode: '123' }, { query: 'x' }, {}, null]) assert.equal((await lookUp(bad, { fetch: fakeFetch({}).fetch })).status, 400);
  await assert.rejects(lookUp({ barcode: '12345678' }, { fetch: async () => ({ ok: false, status: 500, json: async () => ({}) }) }), /lookup 500/);
});

test('food-lookup: whole foods get a countable piece, so amounts read "1 egg" instead of spoonfuls', () => {
  const sr = [
    { amount: 1, modifier: 'cup (4.86 large eggs)', gramWeight: 243 },
    { amount: 1, modifier: 'large', gramWeight: 50 },
    { amount: 1, modifier: 'medium', gramWeight: 44 },
    { amount: 1, modifier: 'NLEA serving', gramWeight: 50 },
  ];
  assert.deepEqual(countUnit('Egg, whole, raw, fresh', sr), { grams: 44, label: 'medium egg' });
  assert.deepEqual(countUnit('Eggs, Grade A, Large, egg whole', [{ amount: 1, modifier: 'whole without shell', gramWeight: 50.3, measureUnit: { name: 'egg' } }, { amount: 1, gramWeight: 50, measureUnit: { name: 'RACC' } }]), { grams: 50.3, label: 'egg' });
  assert.deepEqual(countUnit('Bananas, raw', [{ amount: 1, modifier: 'cup, sliced', gramWeight: 150 }, { amount: 1, modifier: 'medium (7" to 7-7/8" long)', gramWeight: 118 }]), { grams: 118, label: 'medium banana' });
  assert.equal(countUnit('Cereals, oats, cooked', [{ amount: 1, modifier: 'cup', gramWeight: 234 }, { amount: 1, modifier: 'tbsp', gramWeight: 15 }]), null);

  const egg = { ...pouch, serving: undefined, unit: { grams: 50, label: 'large egg' } };
  assert.deepEqual(portions(egg).map((p) => [p.label, p.grams]), [
    ['¼ large egg', 12.5],
    ['½ large egg', 25],
    ['1 large egg', 50],
    ['2 large eggs', 100],
  ]);
  assert.deepEqual(cleanProduct(egg).unit, { grams: 50, label: 'large egg' });
});
