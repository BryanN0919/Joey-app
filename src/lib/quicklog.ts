// One-tap logging shared by the Home screen, Shortcuts/Siri links, widgets, the lock-screen timer
// and voice logging. Pure: works out what an action means; src/data/quicklog.ts does it.
import type { AnyEntry, BottleData, DiaperData, Side, Units } from '../data/types';
import { formatAmount, toUnit } from './summary';

export type QuickAction = 'wet' | 'dirty' | 'both' | 'feed-again' | 'sleep' | 'sleep-start' | 'sleep-stop' | 'breast-left' | 'breast-right';

export const QUICK_ACTIONS: { action: QuickAction; label: string; siri: string }[] = [
  { action: 'wet', label: 'Wet diaper', siri: 'Log a wet diaper' },
  { action: 'dirty', label: 'Dirty diaper', siri: 'Log a dirty diaper' },
  { action: 'both', label: 'Wet + dirty diaper', siri: 'Log a wet and dirty diaper' },
  { action: 'feed-again', label: 'Repeat last feed', siri: 'Log the same feed again' },
  { action: 'sleep', label: 'Start or stop sleep', siri: 'Baby sleep' },
  { action: 'breast-left', label: 'Breastfeed, left side', siri: 'Start left side' },
  { action: 'breast-right', label: 'Breastfeed, right side', siri: 'Start right side' },
];

export const isQuickAction = (a: unknown): a is QuickAction => typeof a === 'string' && ['wet', 'dirty', 'both', 'feed-again', 'sleep', 'sleep-start', 'sleep-stop', 'breast-left', 'breast-right'].includes(a);

export const DIAPER: Partial<Record<QuickAction, DiaperData['kind']>> = { wet: 'wet', dirty: 'dirty', both: 'both' };

/** What "the same feed again" does: log the same bottle now, or start the breast timer on the other side. */
export type RepeatPlan = { kind: 'bottle'; data: BottleData } | { kind: 'breast'; side: Side } | null;

export function repeatPlan(lastFeed: AnyEntry | null | undefined): RepeatPlan {
  if (!lastFeed) return null;
  if (lastFeed.type === 'bottle') {
    const d = lastFeed.data;
    return { kind: 'bottle', data: { amount: d.amount, unit: d.unit, contents: d.contents } };
  }
  if (lastFeed.type === 'breast') return { kind: 'breast', side: lastFeed.data.lastSide === 'left' ? 'right' : 'left' };
  return null;
}

/** Short label for the button: "4 oz again", "Right side". */
export function repeatLabel(plan: RepeatPlan, units: Pick<Units, 'units'>): string | null {
  if (!plan) return null;
  if (plan.kind === 'breast') return plan.side === 'left' ? 'Left side' : 'Right side';
  return `${formatAmount(toUnit(plan.data.amount, plan.data.unit, units.units), units.units)} again`;
}
