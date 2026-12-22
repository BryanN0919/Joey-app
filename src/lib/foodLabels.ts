// Reading food barcodes: parsing Open Food Facts results and checking allergens against this
// baby's past reactions. Pure logic (no React Native), unit-tested.
import type { Entry, SolidFood } from '@/data/types';

export type ScannedProduct = {
  barcode: string;
  /** Short name for the food list, e.g. "Sweet potato & apple". */
  name: string;
  brand?: string;
  /** Plain allergen names, e.g. ["milk", "eggs"]. */
  allergens: string[];
  /** "May contain" allergens. */
  traces: string[];
  ingredients?: string;
  quantity?: string;
  imageUrl?: string;
};

/** Retail barcodes we accept: EAN-13, EAN-8, UPC-A, UPC-E (digits only, 8–14 long). */
export function isFoodBarcode(code: string): boolean {
  return /^\d{8,14}$/.test(code.trim());
}

const tagName = (t: string) => t.replace(/^[a-z]{2}:/, '').replace(/-/g, ' ').trim();
const unique = (xs: string[]) => [...new Set(xs.filter(Boolean))];

type OffResponse = {
  status?: number;
  product?: {
    product_name?: string;
    product_name_en?: string;
    generic_name?: string;
    brands?: string;
    allergens_tags?: string[];
    traces_tags?: string[];
    ingredients_text?: string;
    ingredients_text_en?: string;
    quantity?: string;
    image_front_small_url?: string;
  };
};

/** Turns an Open Food Facts v2 product response into what Joey needs, or null when it's unknown. */
export function parseOffProduct(barcode: string, json: unknown): ScannedProduct | null {
  const r = json as OffResponse | null;
  const p = r?.product;
  if (!r || r.status !== 1 || !p) return null;
  const name = (p.product_name_en || p.product_name || p.generic_name || '').trim();
  if (!name) return null;
  const brand = p.brands?.split(',')[0]?.trim() || undefined;
  return {
    barcode,
    name: name.length > 60 ? `${name.slice(0, 57)}…` : name,
    brand,
    allergens: unique((p.allergens_tags ?? []).map(tagName)),
    traces: unique((p.traces_tags ?? []).map(tagName)),
    ingredients: (p.ingredients_text_en || p.ingredients_text || '').trim() || undefined,
    quantity: p.quantity?.trim() || undefined,
    imageUrl: p.image_front_small_url || undefined,
  };
}

/** What gets added to the meal: the product name, plus the barcode and allergens for later checks. */
export function foodFromProduct(p: ScannedProduct): SolidFood {
  return { name: p.name, barcode: p.barcode, ...(p.allergens.length ? { allergens: p.allergens } : {}) };
}

// "eggs" should match a past food called "Egg", "milk" should match "Milk" or "Cow's milk", and so on.
const stem = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/(es|s)\b/g, '').trim();
const mentions = (food: string, allergen: string) => {
  const a = stem(allergen);
  return !!a && stem(food).split(' ').some((w) => w === a || w.startsWith(a));
};

export type AllergenWarning = { food: string; allergen: string | null; when: number };

/**
 * Past allergic reactions that this product could relate to:
 * the same product (barcode or name) caused a reaction before, or it contains an allergen that a
 * food with a reaction also contained (or is named after, e.g. a reaction to "Egg" and a product
 * with eggs). Most recent first, one warning per past food.
 */
export function allergenWarnings(p: Pick<ScannedProduct, 'barcode' | 'name' | 'allergens' | 'traces'>, meals: Entry<'solids'>[]): AllergenWarning[] {
  const contains = unique([...p.allergens, ...p.traces]);
  const out: AllergenWarning[] = [];
  const sorted = [...meals].sort((a, b) => b.startTime - a.startTime);
  for (const m of sorted) {
    for (const f of m.data.foods) {
      if (!f.allergic || out.some((w) => w.food.toLowerCase() === f.name.toLowerCase())) continue;
      if ((f.barcode && f.barcode === p.barcode) || f.name.toLowerCase() === p.name.toLowerCase()) {
        out.push({ food: f.name, allergen: null, when: m.startTime });
        continue;
      }
      const shared = contains.find((a) => (f.allergens ?? []).some((b) => stem(b) === stem(a)) || mentions(f.name, a));
      if (shared) out.push({ food: f.name, allergen: shared, when: m.startTime });
    }
  }
  return out;
}
