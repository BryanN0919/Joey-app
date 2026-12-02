import type { AnyEntry, BottleData } from '../data/types';
import { overlapMs } from './time';

export const OZ_TO_ML = 29.5735;

export function toUnit(amount: number, from: 'oz' | 'ml', to: 'oz' | 'ml'): number {
  if (from === to) return amount;
  return from === 'oz' ? amount * OZ_TO_ML : amount / OZ_TO_ML;
}

export function formatAmount(amount: number, unit: 'oz' | 'ml'): string {
  if (unit === 'ml') return `${Math.round(amount)} ml`;
  const r = Math.round(amount * 10) / 10;
  return `${Number.isInteger(r) ? r : r.toFixed(1)} oz`;
}

export function bottleConsumed(d: BottleData): number {
  return Math.max(0, d.amount - (d.leftover ?? 0));
}

export type DaySummary = {
  sleepMs: number;
  naps: number;
  feeds: number;
  bottleAmount: number; // in the display unit
  wet: number;
  dirty: number;
};

/** Totals for one day. Sleep counts only the part that falls inside the day. */
export function summarizeDay(entries: AnyEntry[], dayStart: number, dayEnd: number, now: number, unit: 'oz' | 'ml'): DaySummary {
  const s: DaySummary = { sleepMs: 0, naps: 0, feeds: 0, bottleAmount: 0, wet: 0, dirty: 0 };
  for (const e of entries) {
    if (e.deletedAt) continue;
    if (e.type === 'sleep') {
      s.sleepMs += overlapMs(e.startTime, e.endTime ?? now, dayStart, dayEnd);
      if (e.data.kind === 'nap' && e.startTime >= dayStart && e.startTime < dayEnd) s.naps += 1;
      continue;
    }
    if (e.startTime < dayStart || e.startTime >= dayEnd) continue;
    if (e.type === 'breast') s.feeds += 1;
    if (e.type === 'bottle') {
      s.feeds += 1;
      s.bottleAmount += toUnit(bottleConsumed(e.data), e.data.unit, unit);
    }
    if (e.type === 'diaper') {
      if (e.data.kind === 'wet' || e.data.kind === 'both') s.wet += 1;
      if (e.data.kind === 'dirty' || e.data.kind === 'both') s.dirty += 1;
    }
  }
  return s;
}

export function describeEntry(e: AnyEntry, unit: 'oz' | 'ml'): { title: string; detail: string } {
  switch (e.type) {
    case 'sleep': {
      const mins = e.endTime ? Math.round((e.endTime - e.startTime) / 60000) : null;
      const len = mins === null ? 'in progress' : mins >= 60 ? `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m` : `${mins}m`;
      return {
        title: `${e.data.kind === 'night' ? 'Night sleep' : 'Nap'} · ${len}`,
        detail: [e.data.location, e.data.fellAsleepHow, e.data.wakeMood && `woke ${e.data.wakeMood}`].filter(Boolean).join(' · '),
      };
    }
    case 'breast': {
      const l = Math.round(e.data.leftSeconds / 60);
      const r = Math.round(e.data.rightSeconds / 60);
      const parts = [l ? `Left ${l}m` : null, r ? `Right ${r}m` : null].filter(Boolean);
      return { title: `Breastfeed · ${l + r}m`, detail: `${parts.join(' · ')} · next side ${e.data.lastSide === 'left' ? 'Right' : 'Left'}` };
    }
    case 'bottle': {
      const amt = formatAmount(toUnit(bottleConsumed(e.data), e.data.unit, unit), unit);
      const what = { formula: 'Formula', breast_milk: 'Breast milk', mixed: 'Mixed' }[e.data.contents];
      return { title: `Bottle · ${amt}`, detail: what };
    }
    case 'diaper': {
      const k = { wet: 'Wet diaper', dirty: 'Dirty diaper', both: 'Wet + dirty', dry: 'Dry diaper' }[e.data.kind];
      const extra = [e.data.color, e.data.consistency, e.data.size?.toUpperCase(), e.data.rash && 'rash', e.data.blowout && 'blowout']
        .filter(Boolean)
        .join(' · ');
      return { title: k, detail: extra };
    }
  }
}
