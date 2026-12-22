// Hands a scanned food from the scanner screen back to the Solids sheet underneath it.
import type { SolidFood } from './types';

let pending: SolidFood | null = null;

export function setScannedFood(food: SolidFood) {
  pending = food;
}

/** The scanned food, once; null if nothing was scanned. */
export function takeScannedFood(): SolidFood | null {
  const f = pending;
  pending = null;
  return f;
}
