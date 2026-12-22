import type { AnyEntry, BottleData, Units } from '../data/types';
import { ALLERGY, DESTINATIONS, MEALS, MILESTONE_CATEGORIES, REACTIONS, SEVERITY, TEMP_METHODS, VISITS, activityLabel, labelOf } from './options';
import { formatDuration, formatShortDate, overlapMs, parseISODate } from './time';
import { formatLength, formatTemp, formatWeight } from './units';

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
    // Every feeding counts: breastfeeds, bottles and solids meals (the Timeline's Feeding filter).
    if (e.type === 'breast' || e.type === 'solids') s.feeds += 1;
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

const join = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');

export function describeEntry(e: AnyEntry, units: Units): { title: string; detail: string } {
  const unit = units.units;
  const length = e.endTime && e.endTime > e.startTime ? formatDuration(e.endTime - e.startTime) : null;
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
    case 'solids': {
      const allergic = e.data.foods.filter((f) => f.allergic);
      const signs = [...new Set(allergic.flatMap((f) => f.symptoms ?? []))].map((x) => labelOf(ALLERGY, x)?.toLowerCase());
      return {
        title: `${labelOf(MEALS, e.data.meal) ?? 'Solids'} · ${e.data.foods.map((f) => f.name).join(', ')}`,
        detail: join([
          allergic.length > 0 && `Possible allergy: ${allergic.map((f) => f.name).join(', ')}${signs.length ? ` (${signs.join(', ')})` : ''}`,
          e.data.foods.some((f) => f.firstTime) && `First time: ${e.data.foods.filter((f) => f.firstTime).map((f) => f.name).join(', ')}`,
          e.data.foods.length === 1 && labelOf(REACTIONS, e.data.foods[0].reaction),
        ]),
      };
    }
    case 'pump': {
      const l = toUnit(e.data.leftAmount, e.data.unit, unit);
      const r = toUnit(e.data.rightAmount, e.data.unit, unit);
      return {
        title: `Pumped · ${formatAmount(l + r, unit)}`,
        detail: join([`Left ${formatAmount(l, unit)}`, `Right ${formatAmount(r, unit)}`, length, labelOf(DESTINATIONS, e.data.destination)]),
      };
    }
    case 'growth':
      return {
        title: join([
          'Growth',
          e.data.weightKg !== undefined && formatWeight(e.data.weightKg, units.weight),
        ]),
        detail: join([
          e.data.lengthCm !== undefined && `Length ${formatLength(e.data.lengthCm, units.length)}`,
          e.data.headCm !== undefined && `Head ${formatLength(e.data.headCm, units.length)}`,
          e.data.measuredAt && (e.data.measuredAt === 'doctor' ? "At the doctor's" : 'At home'),
        ]),
      };
    case 'medicine':
      return { title: `${e.data.name} · ${e.data.dose} ${e.data.unit}`, detail: e.data.minHours ? `At least ${e.data.minHours}h between doses` : '' };
    case 'temperature':
      return { title: `Temperature · ${formatTemp(e.data.value, e.data.unit, units.temperature)}`, detail: labelOf(TEMP_METHODS, e.data.method) ?? '' };
    case 'symptom':
      return { title: e.data.symptoms.join(', '), detail: join([labelOf(SEVERITY, e.data.severity), e.notes]) };
    case 'doctor': {
      const next = e.data.followUpDate ? parseISODate(e.data.followUpDate) : null;
      return {
        title: join([labelOf(VISITS, e.data.visitType), e.data.provider]),
        detail: join([e.data.vaccines?.length ? `Vaccines: ${e.data.vaccines.join(', ')}` : null, next && `Follow-up ${formatShortDate(next.getTime())}`]),
      };
    }
    case 'activity':
      return { title: join([activityLabel(e.data), length]), detail: e.notes ?? '' };
    case 'note':
      return { title: e.data.tag ?? 'Note', detail: e.notes ?? '' };
    case 'milestone':
      return { title: e.data.name, detail: join([`${labelOf(MILESTONE_CATEGORIES, e.data.category)} milestone`, e.notes]) };
  }
}
