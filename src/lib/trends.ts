// Weekly and monthly trends, and the breast milk stash. Pure functions, unit-tested in Node.
import type { AnyEntry, Entry } from '../data/types';
import { summarizeDay, toUnit, type DaySummary } from './summary';
import { DAY, HOUR, addDays } from './time';

export type DayPoint = DaySummary & { day: number };

/** One point per day for `days` days starting at `firstDay` (a start-of-day). */
export function dailySeries(entries: AnyEntry[], firstDay: number, days: number, now: number, unit: 'oz' | 'ml'): DayPoint[] {
  const out: DayPoint[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(firstDay, i);
    if (day > now) break;
    out.push({ day, ...summarizeDay(entries, day, addDays(day, 1), now, unit) });
  }
  return out;
}

/** Average over days that have anything logged for this measure, so empty days don't drag it down. */
export function averageOf(points: DayPoint[], pick: (p: DayPoint) => number): number | null {
  const vals = points.map(pick).filter((v) => v > 0);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

// ---------- milk stash ----------

/** How long stored breast milk keeps (CDC guidance): fridge 4 days; freezer best within 6 months. */
export const KEEPS = { fridge: 4 * DAY, freezer: 182 * DAY };

export type StashBatch = { id: string; where: 'fridge' | 'freezer'; amount: number; pumpedAt: number; expiresAt: number };
export type Stash = {
  fridge: number;
  freezer: number;
  batches: StashBatch[];
  /** Still good, but expiring within a day. */
  expiringSoon: StashBatch[];
  /** Past the guideline: use with care or toss. Not counted in the totals. */
  expired: StashBatch[];
};

const pumped = (e: Entry<'pump'>, unit: 'oz' | 'ml') => toUnit(e.data.leftAmount + e.data.rightAmount, e.data.unit, unit);

/**
 * What's in the fridge and freezer: pumps saved there, minus breast milk bottles, taken from the
 * batch that expires first. A bottle soon after a "fed straight away" pump is that milk, not the stash.
 */
export function milkStash(entries: AnyEntry[], now: number, unit: 'oz' | 'ml'): Stash {
  const live = entries.filter((e) => !e.deletedAt).sort((a, b) => a.startTime - b.startTime);
  const batches: StashBatch[] = [];
  const fresh: { amount: number; at: number }[] = []; // pumped and fed straight away

  for (const e of live) {
    if (e.type === 'pump') {
      const amount = pumped(e, unit);
      if (e.data.destination === 'fridge' || e.data.destination === 'freezer') {
        batches.push({ id: e.id, where: e.data.destination, amount, pumpedAt: e.startTime, expiresAt: e.startTime + KEEPS[e.data.destination] });
      } else if (e.data.destination === 'fed') {
        fresh.push({ amount, at: e.startTime });
      }
      continue;
    }
    if (e.type !== 'bottle' || e.data.contents === 'formula') continue;
    let need = toUnit(e.data.amount, e.data.unit, unit) * (e.data.contents === 'mixed' ? 0.5 : 1);
    for (const f of fresh) {
      if (need <= 0) break;
      if (f.amount <= 0 || f.at > e.startTime || e.startTime - f.at > 3 * HOUR) continue;
      const take = Math.min(f.amount, need);
      f.amount -= take;
      need -= take;
    }
    const usable = batches.filter((b) => b.amount > 0 && b.pumpedAt <= e.startTime && b.expiresAt > e.startTime).sort((a, b) => a.expiresAt - b.expiresAt);
    for (const b of usable) {
      if (need <= 0) break;
      const take = Math.min(b.amount, need);
      b.amount -= take;
      need -= take;
    }
  }

  const left = batches.filter((b) => b.amount > 0.05);
  const good = left.filter((b) => b.expiresAt > now);
  const total = (w: 'fridge' | 'freezer') => good.filter((b) => b.where === w).reduce((s, b) => s + b.amount, 0);
  return {
    fridge: total('fridge'),
    freezer: total('freezer'),
    batches: good.sort((a, b) => a.expiresAt - b.expiresAt),
    expiringSoon: good.filter((b) => b.expiresAt - now < DAY),
    expired: left.filter((b) => b.expiresAt <= now && now - b.expiresAt < 14 * DAY),
  };
}
