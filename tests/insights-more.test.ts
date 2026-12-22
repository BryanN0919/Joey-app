import './expo-stubs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartAge, curveLines, growthPoints, lmsAt, normalCdf, percentileFor, percentileLabel, valueAtZ } from '../src/lib/growth';
import { afterQuietHours, caregiverAlert, inQuietHours, planReminders } from '../src/lib/reminders';
import { averageOf, dailySeries, milkStash } from '../src/lib/trends';
import { DAY, HOUR, MIN } from '../src/lib/time';
import type { AnyEntry, ReminderPrefs } from '../src/data/types';
import { DEFAULT_REMINDERS } from '../src/data/repo';

const day = (d: number, h: number, m = 0) => new Date(2026, 11, 22 - d, h, m).getTime();
let n = 0;
function entry(p: Partial<AnyEntry> & Pick<AnyEntry, 'type' | 'startTime' | 'data'>): AnyEntry {
  return { id: `e${n++}`, babyId: 'b', endTime: null, notes: null, createdBy: 'Alex', updatedBy: 'Alex', createdAt: 0, updatedAt: 0, deletedAt: null, version: 1, ...p } as AnyEntry;
}

test('growth percentiles match the WHO tables', () => {
  // WHO boys weight-for-age at birth: median 3.3464 kg, 97.7th 4.419354, 2.3rd 2.459312.
  assert.ok(Math.abs(percentileFor('boy', 'weight', 0, 3.3464)! - 50) < 0.01);
  assert.ok(Math.abs(percentileFor('boy', 'weight', 0, 4.419354)! - 97.7) < 0.1);
  assert.ok(Math.abs(percentileFor('boy', 'weight', 0, 2.459312)! - 2.3) < 0.1);
  // Girls at 2 months: median 5.1? From the table, M at month 2.
  const lms = lmsAt('girl', 'weight', 2)!;
  assert.ok(Math.abs(percentileFor('girl', 'weight', 2, lms.M)! - 50) < 0.01);
  // Interpolates between months, and round-trips value <-> z.
  const mid = lmsAt('boy', 'length', 1.5)!;
  assert.ok(mid.M > lmsAt('boy', 'length', 1)!.M && mid.M < lmsAt('boy', 'length', 2)!.M);
  assert.ok(Math.abs(percentileFor('boy', 'length', 1.5, valueAtZ(1, mid))! - 84.13) < 0.05);
  // CDC takes over after 24 months; head stops at 24.
  assert.ok(lmsAt('girl', 'weight', 36));
  assert.equal(lmsAt('girl', 'head', 30), null);
  assert.ok(Math.abs(normalCdf(1.96) - 0.975) < 1e-4);
  assert.equal(percentileLabel(62.4), '62nd');
  assert.equal(percentileLabel(11), '11th');
  assert.equal(percentileLabel(0.4), 'under the 1st');
  assert.equal(curveLines('boy', 'weight', 0, 6).length, 5);
});

test('adjusted age for babies born early, until 2 years', () => {
  const at = new Date(2026, 11, 1).getTime();
  const term = chartAge('2026-09-01', at, null);
  assert.equal(term.adjusted, false);
  const early = chartAge('2026-09-01', at, 32); // 8 weeks early
  assert.equal(early.adjusted, true);
  assert.ok(Math.abs(term.months - early.months - (56 / 30.4375)) < 0.01);
  assert.equal(chartAge('2026-09-01', at, 38).adjusted, false, '37+ weeks is full term');
  assert.equal(chartAge('2024-01-01', at, 30).adjusted, false, 'no adjusting after 2 years');

  const g = entry({ type: 'growth', startTime: at, data: { weightKg: 4.5 } });
  const [pt] = growthPoints([g], 'weight', '2026-09-01', 'girl', 32);
  assert.ok(pt.percentile! > percentileFor('girl', 'weight', term.months, 4.5)!, 'compared with younger babies, an early baby ranks higher');
});

test('daily series and averages skip days with nothing logged', () => {
  const entries = [
    entry({ type: 'bottle', startTime: day(2, 9), data: { amount: 4, unit: 'oz', contents: 'formula' } }),
    entry({ type: 'bottle', startTime: day(2, 12), data: { amount: 4, unit: 'oz', contents: 'formula' } }),
    entry({ type: 'bottle', startTime: day(0, 9), data: { amount: 4, unit: 'oz', contents: 'formula' } }),
  ];
  const s = dailySeries(entries, day(6, 0), 7, day(0, 12), 'oz');
  assert.equal(s.length, 7);
  assert.equal(s[4].feeds, 2);
  assert.equal(averageOf(s, (p) => p.feeds), 1.5);
  assert.equal(averageOf(s, (p) => p.wet), null);
});

test('milk stash: oldest milk first, fresh pumps fed directly, expiry', () => {
  const now = day(0, 12);
  const pump = (t: number, oz: number, destination: 'fridge' | 'freezer' | 'fed') => entry({ type: 'pump', startTime: t, data: { leftAmount: oz / 2, rightAmount: oz / 2, unit: 'oz', destination } });
  const bottle = (t: number, oz: number, contents: 'breast_milk' | 'formula' | 'mixed' = 'breast_milk') => entry({ type: 'bottle', startTime: t, data: { amount: oz, unit: 'oz', contents } });
  const entries = [
    pump(day(40, 8), 10, 'freezer'),
    pump(day(3, 8), 6, 'fridge'),
    pump(day(1, 8), 4, 'fridge'),
    pump(day(0, 8), 3, 'fed'),
    bottle(day(0, 9), 3), // the fresh pump, not the stash
    bottle(day(0, 10), 4), // from the fridge milk expiring first (day 3)
    bottle(day(0, 11), 4, 'formula'),
    bottle(day(0, 11, 30), 2, 'mixed'), // 1 oz of breast milk
    pump(day(10, 8), 5, 'fridge'), // past 4 days
  ];
  const s = milkStash(entries, now, 'oz');
  assert.equal(s.freezer, 10);
  assert.equal(s.fridge, 5); // 6 - 4 - 1 = 1, plus 4
  assert.equal(s.expired.length, 1);
  assert.equal(s.expiringSoon.length, 1, 'the day-3 fridge batch expires within a day');
});

const prefs = (p: Partial<ReminderPrefs>): ReminderPrefs => ({ ...DEFAULT_REMINDERS, ...p });

test('reminders: feeds, pumping, medicine and visits, moved out of quiet hours', () => {
  const now = day(0, 14);
  const entries = [
    entry({ type: 'bottle', startTime: day(0, 13), data: { amount: 4, unit: 'oz', contents: 'formula' } }),
    entry({ type: 'pump', startTime: day(0, 12), endTime: day(0, 12, 20), data: { leftAmount: 2, rightAmount: 2, unit: 'oz' } }),
    entry({ type: 'medicine', startTime: day(0, 11), data: { name: 'Infant Tylenol', dose: 2.5, unit: 'ml', minHours: 4 } }),
    entry({ type: 'medicine', startTime: day(3, 11), data: { name: 'Vitamin D', dose: 1, unit: 'ml', minHours: 24 } }),
    entry({ type: 'doctor', startTime: day(5, 10), data: { visitType: 'sick', provider: 'Dr. Lee', followUpDate: '2026-12-24' } }),
  ];
  const plan = planReminders({
    entries,
    prefs: prefs({ feed: { on: true, hours: 3 }, pump: { on: true, hours: 3 }, medicine: true, visits: true }),
    now,
    babyName: 'Mia',
    birthISO: '2026-08-20',
    use24h: false,
  });
  const by = Object.fromEntries(plan.map((p) => [p.key, p]));
  assert.equal(by.feed.at, day(0, 16));
  assert.equal(by.pump.at, day(0, 15, 20));
  assert.equal(by['med-infant-tylenol'].at, day(0, 15));
  assert.match(by['med-infant-tylenol'].body, /Only if needed/);
  assert.equal(by['med-vitamin-d'], undefined, 'doses older than a day are not reminded');
  assert.equal(by[`visit-${entries[4].id}-eve`].at, day(-1, 18));
  assert.equal(by[`visit-${entries[4].id}-day`].at, day(-2, 8));
  assert.equal(by['checkup-4'], undefined, 'a follow-up booked near the 4-month mark counts as booked');
  const checkup = planReminders({ entries: entries.slice(0, 1), prefs: prefs({ visits: true }), now, babyName: 'Mia', birthISO: '2026-08-20', use24h: false });
  assert.equal(checkup.length, 1);
  assert.match(checkup[0].title, /4-month checkup/);
  assert.equal(checkup[0].at, day(-1, 9), 'due now, so reminded at the next 9 AM');

  // Quiet hours 10 PM – 6 AM: a 1 AM feed reminder moves to 6 AM.
  const quiet = { on: true, start: 22 * 60, end: 6 * 60 };
  assert.ok(inQuietHours(day(0, 23), quiet));
  assert.ok(inQuietHours(day(0, 1), quiet));
  assert.ok(!inQuietHours(day(0, 6), quiet));
  assert.equal(afterQuietHours(day(0, 23), quiet), day(-1, 6));
  assert.equal(afterQuietHours(day(0, 1), quiet), day(0, 6));
  const night = planReminders({ entries: [entries[0]], prefs: prefs({ feed: { on: true, hours: 12 }, quiet }), now, babyName: 'Mia', birthISO: '2026-08-20', use24h: false });
  assert.equal(night[0].at, day(-1, 6));

  // Nothing on means nothing planned, and past times are dropped.
  assert.deepEqual(planReminders({ entries, prefs: DEFAULT_REMINDERS, now, babyName: 'Mia', birthISO: '2026-08-20', use24h: false }), []);
  assert.equal(planReminders({ entries, prefs: prefs({ feed: { on: true, hours: 0.5 } }), now, babyName: 'Mia', birthISO: '2026-08-20', use24h: false }).length, 0);
});

test('caregiver alerts follow each caregiver’s choices', () => {
  const on = { on: true, types: ['bottle', 'diaper'] as AnyEntry['type'][] };
  assert.deepEqual(caregiverAlert([{ type: 'bottle', createdBy: 'Alex' }], on, 'Mia'), { title: 'Alex logged a bottle', body: 'For Mia. Tap to see the timeline.' });
  assert.equal(caregiverAlert([{ type: 'sleep', createdBy: 'Alex' }], on, 'Mia'), null);
  assert.equal(caregiverAlert([{ type: 'bottle', createdBy: 'Alex' }], { ...on, on: false }, 'Mia'), null);
  const many = caregiverAlert(
    [
      { type: 'bottle', createdBy: 'Alex' },
      { type: 'diaper', createdBy: 'Sam' },
    ],
    on,
    'Mia',
  )!;
  assert.equal(many.title, 'Alex and Sam logged 2 entries');
  assert.match(many.body, /bottle, diaper/);
  void HOUR;
  void MIN;
  void DAY;
});

test('pediatrician report and CSV export', async () => {
  const { buildReportHtml, entriesToCsv } = await import('../src/lib/report');
  const { sampleHistory } = await import('../src/lib/sampleData');
  const now = day(0, 15);
  const units = { units: 'oz' as const, weight: 'lb' as const, length: 'in' as const, temperature: 'F' as const, use24h: false };
  const baby = { id: 'b', familyId: 'f', name: 'Mia <3', birthDate: '2026-07-17', sex: 'girl' as const, weeksAtBirth: 34 };
  const entries: AnyEntry[] = [
    ...sampleHistory('2026-07-17', now).map((e, i) => entry({ ...(e as Pick<AnyEntry, 'type' | 'startTime' | 'data'>), id: `s${i}` })),
    entry({ type: 'growth', startTime: day(30, 10), data: { weightKg: 6.2, lengthCm: 62 } }),
    entry({ type: 'growth', startTime: day(2, 10), data: { weightKg: 6.9, lengthCm: 64.5, headCm: 41 } }),
    entry({ type: 'medicine', startTime: day(1, 20), data: { name: 'Infant Tylenol', dose: 2.5, unit: 'ml', minHours: 4 } }),
    entry({ type: 'temperature', startTime: day(1, 19), data: { value: 101.2, unit: 'F' } }),
    entry({ type: 'solids', startTime: day(3, 12), data: { foods: [{ name: 'Egg', firstTime: true, allergic: true, symptoms: ['hives'] }] } }),
    entry({ type: 'milestone', startTime: day(4, 12), data: { name: 'Rolled over', category: 'motor' } }),
  ];
  const html = buildReportHtml({ baby, entries, firstDay: day(6, 0), days: 7, now, units, preparedBy: 'Sam' });
  assert.match(html, /Mia &lt;3 · 7-day summary/, 'names are escaped');
  assert.equal((html.match(/<tr><td>/g) ?? []).length, 7, 'one row per day');
  assert.match(html, /Daily average/);
  assert.match(html, /adjusted age/);
  assert.match(html, /Weight: 15 lb 3\.4 oz|Weight: 15\.\d lb/);
  assert.match(html, /percentile/);
  assert.match(html, /Infant Tylenol: 1 dose/);
  assert.match(html, /outside normal: 101\.2 °F/);
  assert.match(html, /Possible reactions:<\/strong> Egg/);
  assert.match(html, /Rolled over/);
  assert.doesNotMatch(html, /undefined|NaN/);

  const csv = entriesToCsv(
    [
      entry({ type: 'note', startTime: day(0, 9, 5), notes: 'Said "ba", then laughed, a lot', data: {} }),
      entry({ type: 'sleep', startTime: day(1, 20), endTime: day(0, 6), data: { kind: 'night' } }),
    ],
    units,
    'Mia',
  );
  const lines = csv.replace('﻿', '').trim().split('\r\n');
  assert.equal(lines[0], 'Baby,Date,Start,End,Minutes,Type,Summary,Details,Notes,Logged by');
  assert.equal(lines[1], 'Mia,2026-12-21,20:00,2026-12-22 06:00,600,sleep,Night sleep · 10h 00m,,,Alex');
  assert.match(lines[2], /,"Said ""ba"", then laughed, a lot",Alex$/);
});
