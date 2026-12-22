// Looks up a scanned barcode in Open Food Facts (free, open database; no account or key).
// Only the barcode number is sent, nothing about the baby or the family.
import { isFoodBarcode, parseOffProduct, type ScannedProduct } from '@/lib/foodLabels';

const FIELDS = 'product_name,product_name_en,generic_name,brands,allergens_tags,traces_tags,ingredients_text,ingredients_text_en,quantity,image_front_small_url';
const cache = new Map<string, ScannedProduct | null>();

export type LookupResult = { status: 'found'; product: ScannedProduct } | { status: 'not_found' } | { status: 'offline' };

export async function lookupBarcode(code: string, timeoutMs = 8000): Promise<LookupResult> {
  const barcode = code.trim();
  if (!isFoodBarcode(barcode)) return { status: 'not_found' };
  if (cache.has(barcode)) {
    const hit = cache.get(barcode)!;
    return hit ? { status: 'found', product: hit } : { status: 'not_found' };
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=${FIELDS}`, {
      // Open Food Facts asks apps to identify themselves.
      headers: { 'User-Agent': 'Joey baby tracker/1.0 (iOS/Android app)', Accept: 'application/json' },
      signal: ctrl.signal,
    });
    if (res.status === 404) {
      cache.set(barcode, null);
      return { status: 'not_found' };
    }
    if (!res.ok) return { status: 'offline' };
    const product = parseOffProduct(barcode, await res.json());
    cache.set(barcode, product);
    return product ? { status: 'found', product } : { status: 'not_found' };
  } catch {
    return { status: 'offline' };
  } finally {
    clearTimeout(t);
  }
}
