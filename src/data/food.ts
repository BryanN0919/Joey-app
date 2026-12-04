// Food lookups: the phone's own past meals first, then the food-lookup server function
// (supabase/functions/food-lookup), which asks Open Food Facts and USDA. Only the barcode or the
// search words are sent.
import type { SQLiteDatabase } from 'expo-sqlite';
import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js';
import { cleanProduct } from '@/lib/nutrition';
import { supabase } from './supabase';
import type { FoodProduct, SolidsData } from './types';

export type LookupError = 'offline' | 'unavailable' | 'failed';

export class FoodLookupError extends Error {
  constructor(readonly kind: LookupError) {
    super(kind);
  }
}

async function call(body: { barcode: string } | { query: string }): Promise<FoodProduct[]> {
  const { data, error } = await supabase.functions.invoke<{ products?: FoodProduct[] }>('food-lookup', { body });
  if (error) {
    if (error instanceof FunctionsFetchError) throw new FoodLookupError('offline');
    // 404: the function isn't deployed on this Supabase project yet.
    if (error instanceof FunctionsRelayError || (error instanceof FunctionsHttpError && error.context?.status === 404)) throw new FoodLookupError('unavailable');
    throw new FoodLookupError('failed');
  }
  return (data?.products ?? []).filter((p) => p && typeof p.name === 'string' && p.per100g).map(cleanProduct);
}

/** A product scanned before on this phone, so a second scan works offline and instantly. */
export async function scannedBefore(db: SQLiteDatabase, barcode: string): Promise<FoodProduct | null> {
  const rows = await db.getAllAsync<{ data: string }>(
    `SELECT data FROM entries WHERE type = 'solids' AND deleted_at IS NULL AND data LIKE ? ORDER BY updated_at DESC LIMIT 5`,
    `%"code":"${barcode.replace(/\D/g, '')}"%`,
  );
  for (const r of rows) {
    const found = (JSON.parse(r.data) as SolidsData).foods.find((f) => f.product?.code === barcode)?.product;
    if (found) return found;
  }
  return null;
}

export async function lookUpBarcode(db: SQLiteDatabase, barcode: string): Promise<FoodProduct | null> {
  const known = await scannedBefore(db, barcode);
  if (known) return known;
  return (await call({ barcode }))[0] ?? null;
}

export function searchFoods(query: string): Promise<FoodProduct[]> {
  return call({ query: query.trim() });
}

export function lookupMessage(err: unknown): string {
  const kind = err instanceof FoodLookupError ? err.kind : 'failed';
  if (kind === 'offline') return "No connection. Add the food by name for now; you can scan it next time you're online.";
  if (kind === 'unavailable') return "Food lookup isn't set up on the server yet. Add the food by name for now.";
  return "Couldn't look that up. Please try again, or add the food by name.";
}
