// Two weeks of made-up history for trying Joey's insights in development: a steady nap rhythm,
// a longer night last night, a growth spurt (feeds every 2h for the last 3 days) and few wet
// diapers today. Pure, so it can be unit-tested. Never shown in release builds.
import type { EntryDataMap, EntryType } from '../data/types';
import { DAY, HOUR, MIN, startOfDay } from './time';
import { wakeWindowFor } from './sleep';

export type SampleEntry = { [T in EntryType]: { type: T; startTime: number; endTime?: number | null; data: EntryDataMap[T] } }[EntryType];

/** Small seeded random, so the same day always looks the same. */
function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SAMPLE_DAYS = 14;

export function sampleHistory(birthISO: string, now: number): SampleEntry[] {
  const rand = random(Math.floor(now / DAY));
  const jitter = (mins: number) => (rand() * 2 - 1) * mins * MIN;
  const band = wakeWindowFor(birthISO, now);
  // A bit longer than the age range, so the learned window visibly differs from it.
  const wakeWindow = ((band.min + band.max) / 2 + 25) * MIN;
  const napLen = 70 * MIN;
  const latest = now - 30 * MIN; // the baby woke 30 min ago, so the next window is still ahead
  const today = startOfDay(now);
  const out: SampleEntry[] = [];

  for (let d = SAMPLE_DAYS; d >= 0; d--) {
    const day = today - d * DAY;
    // Last night's bedtime is an hour early, so the daily recap shows "more than the weekly average".
    const bedHour = d === 1 ? 18.5 : 19.5;
    const bedtime = day + bedHour * HOUR + jitter(10);
    const wake = Math.min(day + 6.75 * HOUR + jitter(10), latest);
    if (wake <= day) continue;

    // Last night, ending this morning.
    out.push({ type: 'sleep', startTime: day - DAY + (d === 0 ? 18.5 : 19.5) * HOUR + jitter(10), endTime: wake, data: { kind: 'night' } });

    // Naps, chained from the morning wake.
    let awakeSince = wake;
    for (let i = 0; i < 5; i++) {
      const start = awakeSince + wakeWindow + jitter(8);
      const end = start + napLen + jitter(12);
      if (end > bedtime - 60 * MIN) break;
      if (d === 0 && end > latest - 120 * MIN) break; // leave room for the last nap below
      out.push({ type: 'sleep', startTime: start, endTime: end, data: { kind: 'nap' } });
      awakeSince = end;
    }
    // Today's last nap ends 30 min ago, so the next window (and its reminder) is still ahead.
    if (d === 0 && latest - awakeSince >= 90 * MIN) {
      out.push({ type: 'sleep', startTime: latest - 60 * MIN, endTime: latest, data: { kind: 'nap' } });
    }

    // Feeds: every 3h, every 2h for the last 3 days (the "growth spurt").
    const spurt = d <= 2;
    const every = (spurt ? 2 : 3) * HOUR;
    for (let t = wake + 10 * MIN; t < bedtime && t < now; t += every) {
      out.push({ type: 'bottle', startTime: t + jitter(6), data: { amount: spurt ? 3 : 4, unit: 'oz', contents: 'formula' } });
    }

    // Diapers: about 7 wet and 2 dirty a day, but only one wet so far today.
    if (d === 0) {
      const t = wake + 20 * MIN;
      if (t < now) out.push({ type: 'diaper', startTime: t, data: { kind: 'wet' } });
    } else {
      for (let h = 7; h <= 19; h += 2) out.push({ type: 'diaper', startTime: day + h * HOUR + jitter(15), data: { kind: h === 9 || h === 15 ? 'both' : 'wet' } });
    }
  }
  return out.filter((e) => e.startTime < now);
}
