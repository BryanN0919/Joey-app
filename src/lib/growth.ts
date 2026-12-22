// Growth percentiles with the LMS method against WHO (under 2) and CDC (2–5) references, with
// adjusted age for babies born early. Pure, unit-tested. General information, not medical advice.
import type { AnyEntry, BabySex, Entry } from '../data/types';
import { GROWTH_TABLES, type LmsRow } from './growthTables';
import { DAY, parseISODate } from './time';

export type Measure = 'weight' | 'length' | 'head';

const DAYS_PER_MONTH = 30.4375;

export function ageInMonths(birthISO: string, at: number): number {
  const b = parseISODate(birthISO);
  if (!b) return 0;
  return Math.max(0, (at - b.getTime()) / DAY / DAYS_PER_MONTH);
}

/**
 * Age to compare against the charts. Babies born before 37 weeks are compared at their adjusted age
 * (age minus the weeks born early, counted from 40) until 2 years old.
 */
export function chartAge(birthISO: string, at: number, weeksAtBirth: number | null): { months: number; adjusted: boolean } {
  const months = ageInMonths(birthISO, at);
  if (!weeksAtBirth || weeksAtBirth >= 37 || months >= 24) return { months, adjusted: false };
  return { months: Math.max(0, months - ((40 - weeksAtBirth) * 7) / DAYS_PER_MONTH), adjusted: true };
}

/** The reference table's L, M, S at an age, linearly between rows. Null outside the table. */
export function lmsAt(sex: BabySex, measure: Measure, months: number): { L: number; M: number; S: number } | null {
  const rows: LmsRow[] = GROWTH_TABLES[sex][measure];
  if (months < rows[0][0] || months > rows[rows.length - 1][0]) return null;
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i - 1], rows[i]];
    if (months <= b[0]) {
      const f = (months - a[0]) / (b[0] - a[0]);
      return { L: a[1] + (b[1] - a[1]) * f, M: a[2] + (b[2] - a[2]) * f, S: a[3] + (b[3] - a[3]) * f };
    }
  }
  return null;
}

export function zScore(x: number, { L, M, S }: { L: number; M: number; S: number }): number {
  return Math.abs(L) < 1e-9 ? Math.log(x / M) / S : (Math.pow(x / M, L) - 1) / (L * S);
}

export function valueAtZ(z: number, { L, M, S }: { L: number; M: number; S: number }): number {
  return Math.abs(L) < 1e-9 ? M * Math.exp(S * z) : M * Math.pow(1 + L * S * z, 1 / L);
}

/** Standard normal cumulative distribution (Abramowitz–Stegun 7.1.26, error < 1.5e-7). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** z-scores of the curves drawn on the chart: 3rd, 15th, 50th, 85th, 97th. */
export const CURVES: { p: number; z: number }[] = [
  { p: 3, z: -1.8808 },
  { p: 15, z: -1.0364 },
  { p: 50, z: 0 },
  { p: 85, z: 1.0364 },
  { p: 97, z: 1.8808 },
];

export function percentileFor(sex: BabySex, measure: Measure, months: number, value: number): number | null {
  const lms = lmsAt(sex, measure, months);
  if (!lms || value <= 0) return null;
  return normalCdf(zScore(value, lms)) * 100;
}

/** "62nd", "under 1st", "over 99th". */
export function percentileLabel(p: number): string {
  if (p < 1) return 'under the 1st';
  if (p > 99) return 'over the 99th';
  const n = Math.round(p);
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${suffix}`;
}

export const MAX_MONTHS: Record<Measure, number> = { weight: 60, length: 60, head: 24 };

export type GrowthPoint = { at: number; months: number; value: number; percentile: number | null; entry: Entry<'growth'> };

const FIELD: Record<Measure, 'weightKg' | 'lengthCm' | 'headCm'> = { weight: 'weightKg', length: 'lengthCm', head: 'headCm' };

/** The baby's measurements for one chart, oldest first, each with its percentile. */
export function growthPoints(entries: AnyEntry[], measure: Measure, birthISO: string, sex: BabySex | null, weeksAtBirth: number | null): GrowthPoint[] {
  return entries
    .filter((e): e is Entry<'growth'> => e.type === 'growth' && !e.deletedAt && e.data[FIELD[measure]] !== undefined)
    .sort((a, b) => a.startTime - b.startTime)
    .map((e) => {
      const { months } = chartAge(birthISO, e.startTime, weeksAtBirth);
      const value = e.data[FIELD[measure]]!;
      return { at: e.startTime, months, value, percentile: sex ? percentileFor(sex, measure, months, value) : null, entry: e };
    });
}

/** Points for each percentile curve between two ages, for drawing. */
export function curveLines(sex: BabySex, measure: Measure, fromMonths: number, toMonths: number, steps = 40): { p: number; points: [number, number][] }[] {
  return CURVES.map(({ p, z }) => {
    const points: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const m = fromMonths + ((toMonths - fromMonths) * i) / steps;
      const lms = lmsAt(sex, measure, m);
      if (lms) points.push([m, valueAtZ(z, lms)]);
    }
    return { p, points };
  });
}
