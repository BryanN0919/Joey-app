import type { Units } from '../data/types';

const KG_PER_LB = 0.45359237;
const CM_PER_IN = 2.54;

/** Reads what someone typed. Accepts a decimal comma; null when it isn't a number of zero or more. */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(',', '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null;
}

/** Drops trailing zeros: 4.50 → "4.5". */
export const trim = (n: number, places: number) => String(Number(n.toFixed(places)));

export const kgFromLbOz = (lb: number, oz: number) => (lb + oz / 16) * KG_PER_LB;

export function lbOzFromKg(kg: number): { lb: number; oz: number } {
  const tenths = Math.round((kg / KG_PER_LB) * 160); // whole tenths of an ounce, so 15.96 oz becomes 1 lb
  return { lb: Math.floor(tenths / 160), oz: (tenths % 160) / 10 };
}

export const cmFrom = (n: number, unit: Units['length']) => (unit === 'cm' ? n : n * CM_PER_IN);
export const cmTo = (cm: number, unit: Units['length']) => (unit === 'cm' ? cm : cm / CM_PER_IN);

export function formatWeight(kg: number, unit: Units['weight']): string {
  if (unit === 'kg') return `${trim(kg, 2)} kg`;
  const { lb, oz } = lbOzFromKg(kg);
  return `${lb} lb ${oz} oz`;
}

export const formatLength = (cm: number, unit: Units['length']) => `${trim(cmTo(cm, unit), 1)} ${unit}`;

export function toTemp(value: number, from: 'F' | 'C', to: 'F' | 'C'): number {
  if (from === to) return value;
  return from === 'F' ? (value - 32) / 1.8 : value * 1.8 + 32;
}

export const formatTemp = (value: number, from: 'F' | 'C', to: 'F' | 'C') => `${toTemp(value, from, to).toFixed(1)} °${to}`;
