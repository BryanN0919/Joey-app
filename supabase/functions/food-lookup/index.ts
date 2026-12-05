// Supabase Edge Function: looks a food up by barcode or name and answers in Joey's own shape.
//   POST { barcode: "0123456789012" }  → packaged food: Open Food Facts first, then USDA Branded Foods.
//   POST { query: "sweet potato" }     → generic foods from USDA (Foundation, SR Legacy), for homemade meals.
//   Answer: { products: FoodProduct[] }  (FoodProduct as in src/data/types.ts; nutrients per 100 g)
// Only the barcode or the search words leave Supabase; nothing about the family or the baby.
// Secrets: FDC_API_KEY (free from https://fdc.nal.usda.gov/api-key-signup). Without it only Open Food Facts is used.
// Deploy: npx supabase functions deploy food-lookup  (signed-in callers only: the JWT check stays on).
// One file with no imports, so it can also be pasted into the dashboard editor, and the tests can load it.

type NutrientKey = 'kcal' | 'protein' | 'fat' | 'carbs' | 'sugars' | 'fiber' | 'sodium' | 'iron' | 'zinc' | 'calcium' | 'vitaminC' | 'vitaminD';
type Allergen = 'milk' | 'egg' | 'peanut' | 'treeNut' | 'soy' | 'wheat' | 'fish' | 'shellfish' | 'sesame';
export type Product = {
  source: 'off' | 'usda';
  code: string;
  name: string;
  brand?: string;
  per100g: Partial<Record<NutrientKey, number>>;
  serving?: { grams: number; label: string };
  unit?: { grams: number; label: string };
  allergens?: Allergen[];
};
type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const USER_AGENT = 'Joey baby tracker/1.0 (app.joeytracker.mobile)';
const round = (n: number) => Math.round(n * 1000) / 1000;
const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN);

// ---------- Open Food Facts ----------

/** OFF's per-100 g fields are in grams (kcal for energy); Joey keeps mg and µg for small amounts. */
const OFF_FIELDS: [NutrientKey, string, number][] = [
  ['kcal', 'energy-kcal_100g', 1],
  ['protein', 'proteins_100g', 1],
  ['fat', 'fat_100g', 1],
  ['carbs', 'carbohydrates_100g', 1],
  ['sugars', 'sugars_100g', 1],
  ['fiber', 'fiber_100g', 1],
  ['sodium', 'sodium_100g', 1000],
  ['iron', 'iron_100g', 1000],
  ['zinc', 'zinc_100g', 1000],
  ['calcium', 'calcium_100g', 1000],
  ['vitaminC', 'vitamin-c_100g', 1000],
  ['vitaminD', 'vitamin-d_100g', 1_000_000],
];

const OFF_ALLERGENS: Record<string, Allergen> = {
  'en:milk': 'milk',
  'en:eggs': 'egg',
  'en:peanuts': 'peanut',
  'en:nuts': 'treeNut',
  'en:soybeans': 'soy',
  'en:gluten': 'wheat', // OFF folds wheat into gluten; close enough for "first time with wheat"
  'en:fish': 'fish',
  'en:crustaceans': 'shellfish',
  'en:molluscs': 'shellfish',
  'en:sesame-seeds': 'sesame',
};

/** "1 pouch (113 g)" → "1 pouch"; "113 g" → "serving". */
function servingLabel(text: unknown): string {
  const t = typeof text === 'string' ? text.trim() : '';
  const before = t.split('(')[0].trim();
  return before && !/^\d+([.,]\d+)?\s*(g|ml|oz)$/i.test(before) ? before.toLowerCase() : 'serving';
}

export function fromOff(json: unknown): Product | null {
  const j = json as { status?: number; code?: string; product?: Record<string, unknown> };
  const p = j?.product;
  if (j?.status !== 1 || !p) return null;
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const per100g: Product['per100g'] = {};
  for (const [key, field, scale] of OFF_FIELDS) {
    const v = num(n[field]);
    if (Number.isFinite(v) && v >= 0) per100g[key] = round(v * scale);
  }
  const grams = num(p.serving_quantity);
  const allergens = [...new Set(((p.allergens_tags as string[]) ?? []).map((t) => OFF_ALLERGENS[t]).filter(Boolean))];
  const name = String(p.product_name ?? '').trim();
  if (!name && !Object.keys(per100g).length) return null;
  return {
    source: 'off',
    code: String(j.code ?? p.code ?? ''),
    name: name || 'Packaged food',
    ...(p.brands ? { brand: String(p.brands).split(',')[0].trim() } : {}),
    per100g,
    ...(Number.isFinite(grams) && grams > 0 ? { serving: { grams, label: servingLabel(p.serving_size) } } : {}),
    ...(allergens.length ? { allergens } : {}),
  };
}

// ---------- USDA FoodData Central ----------

/** USDA nutrient numbers. Branded and generic foods are per 100 g, in these units already. */
const USDA_NUMBERS: Record<string, NutrientKey> = {
  '208': 'kcal',
  '203': 'protein',
  '204': 'fat',
  '205': 'carbs',
  '269': 'sugars',
  '291': 'fiber',
  '307': 'sodium',
  '303': 'iron',
  '309': 'zinc',
  '301': 'calcium',
  '401': 'vitaminC',
  '328': 'vitaminD',
};
/** Newer generic foods give energy only as Atwater figures. */
const USDA_ENERGY_FALLBACK = ['958', '957'];

/** USDA has no allergen list; read the ingredients. */
const INGREDIENT_ALLERGENS: [Allergen, RegExp][] = [
  ['milk', /\b(milk|whey|casein|cream|butter|cheese|yogurt|lactose)\b/i],
  ['egg', /\beggs?\b/i],
  ['peanut', /\bpeanuts?\b/i],
  ['treeNut', /\b(almonds?|cashews?|walnuts?|pecans?|hazelnuts?|pistachios?|macadamias?)\b/i],
  ['soy', /\b(soy|soya|soybeans?)\b/i],
  ['wheat', /\bwheat\b/i],
  ['fish', /\b(fish|salmon|cod|tuna|anchov(y|ies)|sardines?)\b/i],
  ['shellfish', /\b(shrimp|crab|lobster|shellfish|prawns?)\b/i],
  ['sesame', /\b(sesame|tahini)\b/i],
];

type UsdaFood = {
  fdcId: number;
  description?: string;
  brandName?: string;
  brandOwner?: string;
  gtinUpc?: string;
  ingredients?: string;
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
  foodNutrients?: { nutrientNumber?: string; value?: number }[];
};

const sentence = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export function fromUsda(f: UsdaFood, code: string): Product {
  const per100g: Product['per100g'] = {};
  const byNumber = new Map((f.foodNutrients ?? []).map((n) => [String(n.nutrientNumber ?? ''), num(n.value)]));
  for (const [number, key] of Object.entries(USDA_NUMBERS)) {
    const v = byNumber.get(number);
    if (v !== undefined && Number.isFinite(v) && v >= 0) per100g[key] = round(v);
  }
  if (per100g.kcal === undefined) {
    const v = USDA_ENERGY_FALLBACK.map((n) => byNumber.get(n)).find((x) => x !== undefined && Number.isFinite(x));
    if (v !== undefined) per100g.kcal = round(v);
  }
  const unit = (f.servingSizeUnit ?? '').toLowerCase();
  const grams = unit === 'g' || unit === 'grm' || unit === 'ml' || unit === 'mlt' ? num(f.servingSize) : NaN;
  const allergens = f.ingredients ? INGREDIENT_ALLERGENS.filter(([, re]) => re.test(f.ingredients!)).map(([a]) => a) : [];
  const desc = (f.description ?? '').trim();
  const brand = (f.brandName || f.brandOwner || '').trim();
  return {
    source: 'usda',
    code,
    name: desc === desc.toUpperCase() ? sentence(desc) : desc || 'Food',
    ...(brand ? { brand: brand === brand.toUpperCase() ? sentence(brand) : brand } : {}),
    per100g,
    ...(Number.isFinite(grams) && grams > 0 ? { serving: { grams, label: (f.householdServingFullText ?? '').trim().toLowerCase() || 'serving' } } : {}),
    ...(allergens.length ? { allergens } : {}),
  };
}

/** A food's portions, from USDA's food details (the search answer has none). */
type UsdaPortion = { amount?: number; modifier?: string | null; portionDescription?: string | null; gramWeight?: number; measureUnit?: { name?: string } };

/** "Bananas, raw" → "banana"; "Egg, whole, raw, fresh" → "egg". */
function noun(description: string): string {
  const w = description.split(',')[0].trim().toLowerCase();
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (/(oes|ches|shes)$/.test(w)) return w.slice(0, -2);
  return w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
}

const MEASURES = /\b(cup|cups|tbsp|tablespoons?|tsp|teaspoons?|oz|fl oz|ounces?|nlea|serving|racc|lb|pounds?|pieces? \(|grams?|ml|quart|pint)\b/i;
const SIZES = ['medium', 'large', 'small', 'extra large', 'whole'];

/** One countable piece, preferring a medium one: { grams: 118, label: 'medium banana' }. Null for foods eaten by the spoonful. */
export function countUnit(description: string, portions: UsdaPortion[]): { grams: number; label: string } | null {
  const thing = noun(description);
  const options: { grams: number; label: string; rank: number }[] = [];
  for (const p of portions) {
    const amount = p.amount && p.amount > 0 ? p.amount : 1;
    const grams = (p.gramWeight ?? 0) / amount;
    const unitName = (p.measureUnit?.name ?? '').toLowerCase();
    const text = (p.portionDescription || p.modifier || '').toLowerCase().replace(/\s*\(.*\)\s*/g, ' ').trim();
    if (!(grams > 0) || MEASURES.test(text) || MEASURES.test(unitName)) continue;
    if (unitName && unitName !== 'undetermined') {
      // Foundation foods name the piece: measureUnit "egg".
      options.push({ grams, label: unitName, rank: 0 });
      continue;
    }
    const size = SIZES.find((s) => text === s || text.startsWith(`${s} `) || text.startsWith(`${s},`));
    if (size) options.push({ grams, label: size === 'whole' ? thing : `${size} ${thing}`, rank: SIZES.indexOf(size) + 1 });
    else if (/^[a-z]+$/.test(text) && text.length <= 12) options.push({ grams, label: text, rank: 9 }); // "leaf", "slice", "strip"
  }
  options.sort((a, b) => a.rank - b.rank);
  return options[0] ? { grams: Math.round(options[0].grams * 10) / 10, label: options[0].label } : null;
}

// ---------- the request ----------

const digits = (s: string) => s.replace(/^0+/, '');

export async function lookUp(body: unknown, deps: { fetch: Fetch; fdcKey?: string }): Promise<{ status: number; body: unknown }> {
  const { barcode, query } = (body ?? {}) as { barcode?: unknown; query?: unknown };
  const get = async (url: string) => {
    const res = await deps.fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`lookup ${res.status}`);
    return res.json();
  };
  const usda = (params: Record<string, string>) =>
    get(`https://api.nal.usda.gov/fdc/v1/foods/search?${new URLSearchParams({ ...params, api_key: deps.fdcKey! })}`) as Promise<{ foods?: UsdaFood[] } | null>;

  if (typeof barcode === 'string') {
    if (!/^\d{8,14}$/.test(barcode)) return { status: 400, body: { error: 'bad_barcode' } };
    const off = fromOff(await get(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=code,product_name,brands,nutriments,serving_size,serving_quantity,allergens_tags`));
    // Open Food Facts often lacks iron and zinc for US products; USDA Branded usually has them.
    if (off && Object.keys(off.per100g).length >= 4) return { status: 200, body: { products: [off] } };
    if (deps.fdcKey) {
      const found = (await usda({ query: barcode, dataType: 'Branded', pageSize: '10' }))?.foods ?? [];
      const match = found.find((f) => f.gtinUpc && digits(f.gtinUpc) === digits(barcode));
      if (match) return { status: 200, body: { products: [fromUsda(match, barcode)] } };
    }
    return { status: 200, body: { products: off ? [off] : [] } };
  }

  if (typeof query === 'string') {
    const q = query.trim();
    if (q.length < 2 || q.length > 60) return { status: 400, body: { error: 'bad_query' } };
    if (!deps.fdcKey) return { status: 200, body: { products: [] } };
    const found = ((await usda({ query: q, dataType: 'Foundation,SR Legacy', pageSize: '15' }))?.foods ?? []).filter((f) => f.fdcId);
    // Search answers have no portions; one more call fetches them for all results, for "1 egg" instead of grams.
    const details = found.length
      ? ((await get(`https://api.nal.usda.gov/fdc/v1/foods?${new URLSearchParams({ fdcIds: found.map((f) => f.fdcId).join(','), api_key: deps.fdcKey })}`).catch(() => null)) as
          | { fdcId: number; foodPortions?: UsdaPortion[] }[]
          | null)
      : null;
    const portionsOf = new Map((Array.isArray(details) ? details : []).map((d) => [d.fdcId, d.foodPortions ?? []]));
    const products = found.map((f) => {
      const p = fromUsda(f, `fdc:${f.fdcId}`);
      const unit = countUnit(f.description ?? '', portionsOf.get(f.fdcId) ?? []);
      return unit ? { ...p, unit } : p;
    });
    return { status: 200, body: { products: products.filter((p) => Object.keys(p.per100g).length) } };
  }

  return { status: 400, body: { error: 'barcode_or_query' } };
}

// ---------- Deno entry (skipped when the tests load this file) ----------

type DenoLike = { env: { get(k: string): string | undefined }; serve(h: (req: Request) => Promise<Response>): void };
const deno = (globalThis as unknown as { Deno?: DenoLike }).Deno;
if (deno) {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };
  deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    try {
      const out = await lookUp(await req.json().catch(() => null), { fetch: fetch as unknown as Fetch, fdcKey: deno.env.get('FDC_API_KEY') });
      return new Response(JSON.stringify(out.body), { status: out.status, headers: { ...cors, 'Content-Type': 'application/json' } });
    } catch (err) {
      console.error('food-lookup failed', err);
      return new Response(JSON.stringify({ error: 'lookup_failed' }), { status: 502, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
  });
}
