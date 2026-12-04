// General guidance only. Every screen that shows these adds "General information only, not medical advice."
import { cleanProduct } from './nutrition';
import type { Entry, MedicineData, SolidFood, SolidsData, TemperatureData } from '../data/types';
import { HOUR, parseISODate } from './time';
import { toTemp } from './units';

export type TempLevel = 'low' | 'normal' | 'fever' | 'urgent';

/** Colour and tip for a temperature. Under 3 months, any fever or low reading needs a call. */
export function tempGuide(t: Pick<TemperatureData, 'value' | 'unit'>, birthISO: string, at: number): { level: TempLevel; tip: string } {
  const c = Math.round(toTemp(t.value, t.unit, 'C') * 100) / 100;
  const b = parseISODate(birthISO);
  const young = b ? at < new Date(b.getFullYear(), b.getMonth() + 3, b.getDate()).getTime() : true;
  if (young && c >= 38) return { level: 'urgent', tip: 'A fever under 3 months old needs attention right away. Call your pediatrician now, day or night.' };
  if (young && c < 36) return { level: 'urgent', tip: 'A low temperature under 3 months old needs attention. Check it again and call your pediatrician now.' };
  if (c >= 40) return { level: 'urgent', tip: 'This is a high fever. Call your pediatrician now.' };
  if (c >= 38) {
    return { level: 'fever', tip: 'This is a fever. Call your pediatrician if your baby seems very unwell, is drinking little, or the fever lasts. Get emergency help for trouble breathing or a baby who is hard to wake.' };
  }
  if (c < 36) return { level: 'low', tip: 'Lower than usual. Check it again, and call your pediatrician if it stays low or your baby seems unwell.' };
  return { level: 'normal', tip: 'Below the usual fever mark of 38 °C (100.4 °F). Call your pediatrician if your baby seems unwell.' };
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Each medicine once, as it was last logged. Expects newest first. */
export function savedMedicines(doses: Entry<'medicine'>[]): MedicineData[] {
  const out: MedicineData[] = [];
  for (const d of doses) if (!out.some((m) => same(m.name, d.data.name))) out.push(d.data);
  return out;
}

/**
 * Compares a dose with every other dose of the same medicine, whoever logged it.
 * `tooSoon` also looks at later doses, for when a past dose is added.
 */
export function checkDose(doses: Entry<'medicine'>[], name: string, time: number, minHours: number | undefined, excludeId?: string) {
  const others = doses.filter((d) => d.id !== excludeId && same(d.data.name, name));
  const last = others.filter((d) => d.startTime <= time).reduce<Entry<'medicine'> | null>((a, d) => (!a || d.startTime > a.startTime ? d : a), null);
  const gap = (minHours ?? 0) * HOUR;
  return {
    last,
    notBefore: last && gap ? last.startTime + gap : null,
    tooSoon: gap > 0 && others.some((d) => Math.abs(d.startTime - time) < gap),
  };
}

/** Food names already tried, newest first, each once. */
export function triedFoods(meals: Entry<'solids'>[]): string[] {
  const out: string[] = [];
  for (const m of meals) for (const f of m.data.foods) if (!out.some((n) => same(n, f.name))) out.push(f.name);
  return out;
}

/** True when no other meal before `time` had this food. */
export function isFirstTime(meals: Entry<'solids'>[], name: string, time: number, excludeId?: string): boolean {
  return !meals.some((m) => m.id !== excludeId && m.startTime < time && m.data.foods.some((f) => same(f.name, name)));
}

export function cleanSolids(data: SolidsData, meals: Entry<'solids'>[], time: number, excludeId?: string): SolidsData {
  const foods = data.foods.map(
    (f): SolidFood => ({
      name: f.name,
      amount: f.amount,
      reaction: f.reaction,
      firstTime: isFirstTime(meals, f.name, time, excludeId) || undefined,
      ...(f.product ? { product: cleanProduct(f.product) } : {}),
      ...(f.grams && f.grams > 0 ? { grams: Math.round(f.grams * 10) / 10 } : {}),
      ...(f.allergic ? { allergic: true, symptoms: f.symptoms, severity: f.severity } : {}),
    }),
  );
  return { meal: data.meal, foods };
}

export const hasFood = (foods: SolidFood[], name: string) => foods.some((f) => same(f.name, name));
