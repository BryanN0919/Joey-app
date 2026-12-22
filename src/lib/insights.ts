// Insights that learn from this baby's own log: nap predictions, a daily sleep recap and pattern alerts.
// Pure functions (no React Native), so they can be unit-tested with Node.
// General information only, not medical advice.
import type { AnyEntry, BabySex, Entry } from '../data/types';
import { DAY, HOUR, MIN, formatDuration, overlapMs, startOfDay } from './time';
import { wakeWindowFor } from './sleep';

type Sleep = Entry<'sleep'>;

const done = (e: AnyEntry): e is Sleep => e.type === 'sleep' && !e.deletedAt && !!e.endTime && e.endTime > e.startTime;

// ---------- nap predictions ----------

export type Rhythm = {
  /** Middle of the wake window, in minutes. */
  mid: number;
  /** Half the window's width, in minutes. */
  half: number;
  /** Typical nap length in minutes. */
  napMin: number;
  /** How many of this baby's naps the window learned from. */
  samples: number;
  /** True once there are enough naps that the window is mostly the baby's own, not the age average. */
  personalized: boolean;
  band: ReturnType<typeof wakeWindowFor>;
};

/** Naps needed before the window is called personalized. */
export const LEARN_AFTER = 5;
const LOOKBACK_DAYS = 14;
/** Recent days count more: a sample's weight halves every this many days. */
const HALF_LIFE_DAYS = 4;

const hourOfDay = (t: number) => {
  const d = new Date(t);
  return d.getHours() + d.getMinutes() / 60;
};

/**
 * Learns how long this baby is usually awake before a nap, and how long the naps last.
 * Starts from the age-based range and moves toward the baby's own numbers as naps are logged,
 * weighting recent days, and naps at a similar time of day to `forWake`, more.
 */
export function learnRhythm(entries: AnyEntry[], birthISO: string, now: number, forWake: number = now): Rhythm {
  const band = wakeWindowFor(birthISO, now);
  const ageMid = (band.min + band.max) / 2;
  const ageHalf = (band.max - band.min) / 2;

  const sleeps = entries.filter(done).filter((e) => e.startTime > now - LOOKBACK_DAYS * DAY && e.startTime <= now);
  sleeps.sort((a, b) => a.startTime - b.startTime);

  const wakes: { v: number; w: number }[] = [];
  const naps: { v: number; w: number }[] = [];
  for (let i = 0; i < sleeps.length; i++) {
    const e = sleeps[i];
    if (e.data.kind !== 'nap') continue;
    const age = (now - e.startTime) / DAY;
    const recency = Math.pow(0.5, age / HALF_LIFE_DAYS);
    const len = (e.endTime! - e.startTime) / MIN;
    if (len >= 10 && len <= 4 * 60) naps.push({ v: len, w: recency });
    const prev = sleeps[i - 1];
    if (!prev) continue;
    const awake = (e.startTime - prev.endTime!) / MIN;
    // Skip gaps that are really a missed log, or two logs of one sleep.
    if (awake < 15 || awake > 6 * 60) continue;
    const dh = Math.abs(hourOfDay(prev.endTime!) - hourOfDay(forWake));
    const similar = dh <= 1.5 ? 2 : dh <= 3 ? 1.3 : 1;
    wakes.push({ v: awake, w: recency * similar });
  }

  const n = wakes.length;
  if (n === 0) return { mid: ageMid, half: ageHalf, napMin: typicalNap(naps), samples: 0, personalized: false, band };

  const wsum = wakes.reduce((s, x) => s + x.w, 0);
  const mean = wakes.reduce((s, x) => s + x.v * x.w, 0) / wsum;
  const sd = Math.sqrt(wakes.reduce((s, x) => s + x.w * (x.v - mean) ** 2, 0) / wsum);
  const learnedHalf = clamp(sd, 10, 40);

  // Trust grows with the number of naps: 1 nap ≈ 20%, 5 ≈ 56%, 12 ≈ 75%.
  const k = n / (n + 4);
  return {
    mid: k * mean + (1 - k) * ageMid,
    half: k * learnedHalf + (1 - k) * ageHalf,
    napMin: typicalNap(naps),
    samples: n,
    personalized: n >= LEARN_AFTER,
    band,
  };
}

function typicalNap(naps: { v: number; w: number }[]): number {
  if (naps.length < 3) return 60;
  return Math.round(weightedMedian(naps));
}

function weightedMedian(xs: { v: number; w: number }[]): number {
  const sorted = [...xs].sort((a, b) => a.v - b.v);
  const total = sorted.reduce((s, x) => s + x.w, 0);
  let acc = 0;
  for (const x of sorted) {
    acc += x.w;
    if (acc >= total / 2) return x.v;
  }
  return sorted[sorted.length - 1].v;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export type NapPrediction = { start: number; end: number; rhythm: Rhythm };

export function predictNap(lastWake: number, rhythm: Rhythm): NapPrediction {
  return {
    start: lastWake + (rhythm.mid - rhythm.half) * MIN,
    end: lastWake + (rhythm.mid + rhythm.half) * MIN,
    rhythm,
  };
}

/** Minutes before the window opens that the reminder goes off. */
export const REMIND_BEFORE_MIN = 15;

/** When the "nap window opens in 15 min" reminder should fire, or null if that moment has passed. */
export function napReminderAt(p: NapPrediction, now: number): number | null {
  const at = p.start - REMIND_BEFORE_MIN * MIN;
  return at > now + 30_000 ? at : null;
}

// ---------- daily summary ----------

export type SleepRecap = {
  text: string;
  totalMs: number;
  /** Average of the previous days that have sleep logged, or null with fewer than 3. */
  averageMs: number | null;
  longestMs: number;
};

const possessive = (name: string, sex: BabySex | null) => (sex === 'girl' ? 'her' : sex === 'boy' ? 'his' : `${name}'s`);

/**
 * "Mia slept 13h 20m, 1h 05m more than her weekly average. Longest stretch: 5h 40m."
 * Covers the 24 hours before `now`, compared with each of the 7 days before that.
 */
export function sleepRecap(entries: AnyEntry[], now: number, name: string, sex: BabySex | null): SleepRecap | null {
  const sleeps = entries.filter(done);
  const total = (from: number, to: number) => sleeps.reduce((s, e) => s + overlapMs(e.startTime, e.endTime!, from, to), 0);

  const totalMs = total(now - DAY, now);
  if (totalMs < 30 * MIN) return null;

  const prior: number[] = [];
  for (let i = 1; i <= 7; i++) {
    const t = total(now - (i + 1) * DAY, now - i * DAY);
    // A day with almost nothing logged is a day nobody logged, not a day without sleep.
    if (t >= 3 * HOUR) prior.push(t);
  }
  const averageMs = prior.length >= 3 ? prior.reduce((a, b) => a + b, 0) / prior.length : null;

  const longestMs = sleeps.filter((e) => e.endTime! > now - DAY).reduce((m, e) => Math.max(m, e.endTime! - e.startTime), 0);

  let compare = '';
  if (averageMs !== null) {
    const diff = Math.round((totalMs - averageMs) / (5 * MIN)) * 5 * MIN; // nearest 5 minutes
    const avg = `${possessive(name, sex)} weekly average`;
    compare = Math.abs(diff) < 15 * MIN ? `, about the same as ${avg}` : `, ${formatDuration(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${avg}`;
  }
  const text = `${name} slept ${formatDuration(totalMs)}${compare}. Longest stretch: ${formatDuration(longestMs)}.`;
  return { text, totalMs, averageMs, longestMs };
}

// ---------- pattern alerts ----------

export type PatternAlert = {
  id: 'feeds-closer' | 'wet-down';
  title: string;
  text: string;
  /** When to call the doctor. Always shown with the alert. */
  doctor: string;
};

const isMilkFeed = (e: AnyEntry) => !e.deletedAt && (e.type === 'breast' || e.type === 'bottle');
const isWet = (e: AnyEntry) => !e.deletedAt && e.type === 'diaper' && (e.data.kind === 'wet' || e.data.kind === 'both');

/** Average gap between feeds that start in [from, to), ignoring gaps over 6h (likely a missed log). */
function feedGaps(feeds: AnyEntry[], from: number, to: number): number[] {
  const inRange = feeds.filter((e) => e.startTime >= from && e.startTime < to);
  const gaps: number[] = [];
  for (let i = 1; i < inRange.length; i++) {
    const g = inRange[i].startTime - inRange[i - 1].startTime;
    if (g >= 30 * MIN && g <= 6 * HOUR) gaps.push(g);
  }
  return gaps;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Patterns worth a gentle heads-up. Each needs a steady log to compare against, so a few
 * forgotten entries don't set one off. Never a diagnosis: every alert says when to call the doctor.
 */
export function patternAlerts(entries: AnyEntry[], now: number, name: string): PatternAlert[] {
  const out: PatternAlert[] = [];
  const feeds = entries.filter(isMilkFeed).sort((a, b) => a.startTime - b.startTime);

  // Feeds closer together: last 3 days against the 7 before.
  const recent = feedGaps(feeds, now - 3 * DAY, now);
  const before = feedGaps(feeds, now - 10 * DAY, now - 3 * DAY);
  const daysLogged = new Set(feeds.filter((e) => e.startTime >= now - 10 * DAY && e.startTime < now - 3 * DAY).map((e) => startOfDay(e.startTime))).size;
  if (recent.length >= 10 && before.length >= 15 && daysLogged >= 5) {
    const r = mean(recent);
    const b = mean(before);
    if (r <= b * 0.8 && b - r >= 20 * MIN) {
      out.push({
        id: 'feeds-closer',
        title: 'Feeds are closer together',
        text: `For the last 3 days ${name} has fed about every ${formatDuration(roundTo5(r))}, compared with every ${formatDuration(roundTo5(b))} the week before. This could be a growth spurt, which often brings a few days of extra feeding.`,
        doctor: `Talk to your doctor if ${name} isn't feeding well, has fewer wet diapers, seems unusually sleepy or fussy, or you're worried about weight gain.`,
      });
    }
  }

  // Wet diapers down today: today so far against the same time of day over the last 7 days.
  const today = startOfDay(now);
  const sinceMidnight = now - today;
  const wets = entries.filter(isWet);
  const diaperDays = new Set(entries.filter((e) => !e.deletedAt && e.type === 'diaper' && e.startTime < today && e.startTime >= today - 7 * DAY).map((e) => startOfDay(e.startTime)));
  const feedsToday = feeds.filter((e) => e.startTime >= today && e.startTime < now).length;
  if (new Date(now).getHours() >= 12 && diaperDays.size >= 5 && feedsToday >= 2) {
    const byNow = [...diaperDays].map((d) => wets.filter((e) => e.startTime >= d && e.startTime < d + sinceMidnight).length);
    const usual = mean(byNow);
    const soFar = wets.filter((e) => e.startTime >= today && e.startTime < now).length;
    if (usual >= 3 && soFar <= usual * 0.5) {
      out.push({
        id: 'wet-down',
        title: 'Wet diapers are down today',
        text: `${soFar === 0 ? 'No' : soFar} wet diaper${soFar === 1 ? '' : 's'} logged so far today. By this time ${name} usually has about ${Math.round(usual)}.`,
        doctor: `Fewer wet diapers can mean a baby needs more fluids. Call your doctor if it stays low, or if ${name} has a dry mouth, no tears when crying, a sunken soft spot, or is unusually sleepy.`,
      });
    }
  }
  return out;
}

const roundTo5 = (ms: number) => Math.round(ms / (5 * MIN)) * 5 * MIN;
