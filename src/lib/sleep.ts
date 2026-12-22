// Age-based sleep guidance. General information only, not medical advice.
// Wake windows are typical ranges by age; insights.ts learns the baby's own window from these.
import { MIN, ageInDays } from './time';

type Band = { maxDays: number; min: number; max: number; naps: string };

// Minutes of awake time between sleeps, by age.
const BANDS: Band[] = [
  { maxDays: 30, min: 45, max: 60, naps: '4–6 naps' },
  { maxDays: 60, min: 60, max: 90, naps: '4–5 naps' },
  { maxDays: 120, min: 75, max: 120, naps: '4 naps' },
  { maxDays: 180, min: 90, max: 150, naps: '3 naps' },
  { maxDays: 240, min: 120, max: 180, naps: '2–3 naps' },
  { maxDays: 330, min: 150, max: 210, naps: '2 naps' },
  { maxDays: 450, min: 180, max: 240, naps: '1–2 naps' },
  { maxDays: Infinity, min: 300, max: 360, naps: '1 nap' },
];

export function wakeWindowFor(birthISO: string, now: number): Band {
  const days = ageInDays(birthISO, now);
  return BANDS.find((b) => days < b.maxDays) ?? BANDS[BANDS.length - 1];
}

export function nextNapWindow(lastWake: number, birthISO: string, now: number) {
  const band = wakeWindowFor(birthISO, now);
  return {
    start: lastWake + band.min * MIN,
    end: lastWake + band.max * MIN,
    band,
  };
}

/** Night if it starts between 6:30 PM and 5 AM. */
export function suggestSleepKind(start: number): 'nap' | 'night' {
  const d = new Date(start);
  const mins = d.getHours() * 60 + d.getMinutes();
  return mins >= 18 * 60 + 30 || mins < 5 * 60 ? 'night' : 'nap';
}

export type PlannedSleep = { label: string; start: number; end: number; kind: 'nap' | 'bedtime' };

/**
 * Rough plan for the rest of today: chain naps using the middle of the wake window,
 * stop at bedtime.
 */
export function planRestOfDay(
  lastWake: number,
  birthISO: string,
  now: number,
  bedtimeHour = 19.5,
  /** Learned from the baby's own naps (minutes). Without it, the age range and a 1h nap. */
  learned?: { mid: number; napMin: number },
): PlannedSleep[] {
  const band = wakeWindowFor(birthISO, now);
  const mid = (learned?.mid ?? (band.min + band.max) / 2) * MIN;
  const napLen = (learned?.napMin ?? 60) * MIN;
  const bed = new Date(now);
  bed.setHours(Math.floor(bedtimeHour), Math.round((bedtimeHour % 1) * 60), 0, 0);
  const out: PlannedSleep[] = [];
  let wake = lastWake;
  for (let i = 0; i < 6; i++) {
    const start = wake + mid;
    if (start + 45 * MIN > bed.getTime()) break;
    out.push({ label: 'Nap', start, end: start + napLen, kind: 'nap' });
    wake = start + napLen;
  }
  out.push({ label: 'Bedtime', start: bed.getTime(), end: bed.getTime(), kind: 'bedtime' });
  return out;
}
