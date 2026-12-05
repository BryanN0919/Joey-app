// Nutrients of scanned or searched foods: how much was eaten, meal totals, and allergens met for
// the first time. Pure, so it can be tested. Spec: food scanning, phase A (no targets or advice yet).
import type { Allergen, Entry, FoodProduct, NutrientKey, Nutrients, SolidFood } from '../data/types';

export const NUTRIENTS: { key: NutrientKey; label: string; unit: 'kcal' | 'g' | 'mg' | 'µg' }[] = [
  { key: 'kcal', label: 'Energy', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'sugars', label: 'Sugars', unit: 'g' },
  { key: 'fiber', label: 'Fiber', unit: 'g' },
  { key: 'iron', label: 'Iron', unit: 'mg' },
  { key: 'zinc', label: 'Zinc', unit: 'mg' },
  { key: 'calcium', label: 'Calcium', unit: 'mg' },
  { key: 'vitaminC', label: 'Vitamin C', unit: 'mg' },
  { key: 'vitaminD', label: 'Vitamin D', unit: 'µg' },
  { key: 'sodium', label: 'Sodium', unit: 'mg' },
];

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  milk: 'milk',
  egg: 'egg',
  peanut: 'peanut',
  treeNut: 'tree nuts',
  soy: 'soy',
  wheat: 'wheat',
  fish: 'fish',
  shellfish: 'shellfish',
  sesame: 'sesame',
};

/** Words in a food's name that mean it holds an allergen, for foods typed in by hand. */
const ALLERGEN_WORDS: Record<Allergen, RegExp> = {
  milk: /\b(milk|yogh?urt|cheese|butter|cream|kefir|dairy|ricotta|cottage)\b/i,
  egg: /\beggs?\b/i,
  peanut: /\bpeanuts?\b/i,
  treeNut: /\b(almond|cashew|walnut|pecan|hazelnut|pistachio|macadamia|brazil nut)s?\b/i,
  soy: /\b(soy|soya|tofu|edamame|tempeh)\b/i,
  wheat: /\b(wheat|bread|pasta|couscous|semolina|cracker|toast)s?\b/i,
  fish: /\b(fish|salmon|cod|tuna|sardines?|trout|haddock|tilapia)\b/i,
  shellfish: /\b(shrimp|prawns?|crab|lobster|shellfish|mussels?|clams?|oysters?|scallops?)\b/i,
  sesame: /\b(sesame|tahini|hummus)\b/i,
};

/** Allergens of a food: from its label when scanned, otherwise guessed from its name. */
export function allergensOf(f: Pick<SolidFood, 'name' | 'product'>): Allergen[] {
  const found = new Set<Allergen>(f.product?.allergens ?? []);
  for (const [a, re] of Object.entries(ALLERGEN_WORDS) as [Allergen, RegExp][]) if (re.test(f.name)) found.add(a);
  return (Object.keys(ALLERGEN_LABELS) as Allergen[]).filter((a) => found.has(a));
}

/** Allergens in this food the baby hasn't had in any earlier meal. */
export function newAllergens(food: Pick<SolidFood, 'name' | 'product'>, meals: Entry<'solids'>[], time: number, excludeId?: string): Allergen[] {
  const had = new Set<Allergen>();
  for (const m of meals) {
    if (m.id === excludeId || m.deletedAt || m.startTime >= time) continue;
    for (const f of m.data.foods) for (const a of allergensOf(f)) had.add(a);
  }
  return allergensOf(food).filter((a) => !had.has(a));
}

export type Portion = { label: string; grams: number };

const plural = (label: string) => (/(s|ch|sh|x)$/.test(label) ? `${label}es` : /[^aeiou]y$/.test(label) ? `${label.slice(0, -1)}ies` : `${label}s`);

/**
 * Quick amounts to tap. Whole foods with a countable piece (an egg, a banana) go by count; packaged
 * food by parts of its serving, then spoonfuls; anything else by spoonfuls. Grams are approximate.
 */
export function portions(product?: FoodProduct): Portion[] {
  const out: Portion[] = [];
  const u = product?.unit;
  if (u && u.grams > 0) {
    return [
      { label: `¼ ${u.label}`, grams: u.grams / 4 },
      { label: `½ ${u.label}`, grams: u.grams / 2 },
      { label: `1 ${u.label}`, grams: u.grams },
      { label: `2 ${plural(u.label)}`, grams: u.grams * 2 },
    ].map((p) => ({ ...p, grams: Math.round(p.grams * 10) / 10 }));
  }
  const s = product?.serving;
  if (s && s.grams > 0) {
    out.push({ label: `¼ ${s.label}`, grams: s.grams / 4 }, { label: `½ ${s.label}`, grams: s.grams / 2 }, { label: `All of ${s.label}`, grams: s.grams });
  }
  out.push({ label: '1 tsp', grams: 5 }, { label: '1 tbsp', grams: 15 }, { label: '2 tbsp', grams: 30 }, { label: '¼ cup', grams: 60 });
  return out.map((p) => ({ ...p, grams: Math.round(p.grams * 10) / 10 }));
}

/** Nutrients in what was eaten; null without both a product and an amount. */
export function eaten(f: Pick<SolidFood, 'product' | 'grams'>): Nutrients | null {
  if (!f.product || !f.grams || f.grams <= 0) return null;
  const out: Nutrients = {};
  for (const [k, v] of Object.entries(f.product.per100g) as [NutrientKey, number][]) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = (v * f.grams) / 100;
  }
  return out;
}

/** Sum of every food with an amount. `counted` says how many foods that was. */
export function mealTotals(foods: SolidFood[]): { totals: Nutrients; counted: number } {
  const totals: Nutrients = {};
  let counted = 0;
  for (const f of foods) {
    const n = eaten(f);
    if (!n) continue;
    counted++;
    for (const [k, v] of Object.entries(n) as [NutrientKey, number][]) totals[k] = (totals[k] ?? 0) + v;
  }
  return { totals, counted };
}

/** "2.1 mg", "45 kcal", "0.3 g". Small amounts keep one decimal. */
export function formatNutrient(key: NutrientKey, value: number): string {
  const unit = NUTRIENTS.find((n) => n.key === key)!.unit;
  const n = value >= 10 || unit === 'kcal' ? Math.round(value) : Math.round(value * 10) / 10;
  return `${n} ${unit}`;
}

/** The few nutrients worth a glance on a meal, in this order, when present. */
export const KEY_NUTRIENTS: NutrientKey[] = ['kcal', 'protein', 'iron', 'zinc', 'fiber'];

/** Keeps a product small and well-formed before it's saved in an entry (the server caps entry size). */
export function cleanProduct(p: FoodProduct): FoodProduct {
  const per100g: Nutrients = {};
  for (const n of NUTRIENTS) {
    const v = p.per100g?.[n.key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) per100g[n.key] = Math.round(v * 1000) / 1000;
  }
  const serving = p.serving && p.serving.grams > 0 && p.serving.grams < 2000 ? { grams: p.serving.grams, label: p.serving.label.slice(0, 40) } : undefined;
  const unit = p.unit && p.unit.grams > 0 && p.unit.grams < 2000 ? { grams: p.unit.grams, label: p.unit.label.slice(0, 40) } : undefined;
  const allergens = (p.allergens ?? []).filter((a) => a in ALLERGEN_LABELS);
  return {
    source: p.source,
    code: p.code.slice(0, 40),
    name: p.name.slice(0, 100),
    ...(p.brand ? { brand: p.brand.slice(0, 60) } : {}),
    per100g,
    ...(serving ? { serving } : {}),
    ...(unit ? { unit } : {}),
    ...(allergens.length ? { allergens } : {}),
  };
}

/** The name to show for a product: "Banana & Mango (Brand)", short enough for the log. */
export function productTitle(p: Pick<FoodProduct, 'name' | 'brand'>): string {
  const name = p.name.trim() || 'Food';
  return (p.brand && !name.toLowerCase().includes(p.brand.toLowerCase()) ? `${name} (${p.brand})` : name).slice(0, 60);
}
