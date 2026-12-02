import type { Segment } from '../data/types';
import { firstStart } from './timer';

/** Two phones started the same timer: the earliest start wins, then the lower id (same rule as the server). */
export function timerWins(a: { id: string; segments: Segment[] }, b: { id: string; segments: Segment[] }): boolean {
  const sa = firstStart(a.segments) ?? Infinity;
  const sb = firstStart(b.segments) ?? Infinity;
  return sa === sb ? a.id < b.id : sa < sb;
}

/** Wait after the nth failure in a row: 5s, 10s, 20s… up to 5 minutes. */
export const retryDelay = (failures: number) => Math.min(5000 * 2 ** Math.max(0, failures - 1), 300_000);
