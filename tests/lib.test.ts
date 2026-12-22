import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatAge, formatAgo, formatClock, formatDuration, formatTimer, overlapMs, startOfDay, HOUR, MIN, DAY } from '../src/lib/time';
import { elapsed, firstStart, isRunning, lastUsedSide, pause, resume, runningSide, setStart, toggleSide } from '../src/lib/timer';
import { nextNapWindow, planRestOfDay, suggestSleepKind, wakeWindowFor } from '../src/lib/sleep';
import { formatAmount, summarizeDay, toUnit, describeEntry } from '../src/lib/summary';
import type { AnyEntry } from '../src/data/types';

const at = (h: number, m = 0) => new Date(2026, 11, 1, h, m).getTime();

test('durations and clocks', () => {
  assert.equal(formatDuration(102 * MIN), '1h 42m');
  assert.equal(formatDuration(12 * MIN), '12m');
  assert.equal(formatDuration(8 * MIN + 42_000, { seconds: true }), '8m 42s');
  assert.equal(formatTimer(24 * MIN + 18_000), '24:18');
  assert.equal(formatTimer(HOUR + 2 * MIN + 3000), '1:02:03');
  assert.equal(formatClock(at(13, 5), false), '1:05 PM');
  assert.equal(formatClock(at(0, 30), false), '12:30 AM');
  assert.equal(formatClock(at(13, 5), true), '13:05');
  assert.equal(formatAgo(at(9, 30), at(11, 40)), '2h 10m ago');
  assert.equal(formatAgo(at(11, 39, ), at(11, 39) + 20_000), 'just now');
});

test('age', () => {
  assert.equal(formatAge('2026-07-17', at(12)), '4 mo 2 wk');
  assert.equal(formatAge('2026-11-24', at(12)), '1 wk');
  assert.equal(formatAge('2026-11-28', at(12)), '3 d');
  assert.equal(formatAge('2024-09-01', at(12)), '2 yr 3 mo');
});

test('overlap', () => {
  assert.equal(overlapMs(0, 10, 5, 20), 5);
  assert.equal(overlapMs(0, 10, 10, 20), 0);
});

test('breastfeeding dual timer', () => {
  let s = toggleSide([], 'left', 0);
  assert.equal(runningSide(s), 'left');
  s = toggleSide(s, 'right', 5 * MIN); // switching pauses left
  assert.equal(runningSide(s), 'right');
  assert.equal(elapsed(s, 8 * MIN, 'left'), 5 * MIN);
  assert.equal(elapsed(s, 8 * MIN, 'right'), 3 * MIN);
  s = toggleSide(s, 'right', 9 * MIN); // tapping running side pauses it
  assert.equal(isRunning(s), false);
  assert.equal(elapsed(s, 60 * MIN), 9 * MIN);
  assert.equal(lastUsedSide(s), 'right');
});

test('sleep timer pause/resume/start edit', () => {
  let s = resume([], 0);
  s = pause(s, 10 * MIN);
  s = resume(s, 15 * MIN);
  assert.equal(elapsed(s, 20 * MIN), 15 * MIN);
  s = setStart(s, -5 * MIN, 20 * MIN);
  assert.equal(firstStart(s), -5 * MIN);
  assert.equal(elapsed(s, 20 * MIN), 20 * MIN);
});

test('sleep guidance', () => {
  assert.equal(suggestSleepKind(at(19, 45)), 'night');
  assert.equal(suggestSleepKind(at(3)), 'night');
  assert.equal(suggestSleepKind(at(13)), 'nap');
  const band = wakeWindowFor('2026-07-17', at(12)); // ~4.5 months
  assert.deepEqual([band.min, band.max], [90, 150]);
  const w = nextNapWindow(at(10), '2026-07-17', at(11));
  assert.equal(w.start, at(11, 30));
  assert.equal(w.end, at(12, 30));
  const plan = planRestOfDay(at(10), '2026-07-17', at(11));
  assert.equal(plan[plan.length - 1].kind, 'bedtime');
  assert.ok(plan.length >= 2);
});

test('units', () => {
  assert.equal(Math.round(toUnit(4, 'oz', 'ml')), 118);
  assert.equal(formatAmount(3.5, 'oz'), '3.5 oz');
  assert.equal(formatAmount(4, 'oz'), '4 oz');
  assert.equal(formatAmount(118.3, 'ml'), '118 ml');
});

const US = { units: 'oz', weight: 'lb', length: 'in', temperature: 'F' } as const;

function entry(p: Partial<AnyEntry> & Pick<AnyEntry, 'type' | 'startTime' | 'data'>): AnyEntry {
  return {
    id: Math.random().toString(36),
    babyId: 'b',
    endTime: null,
    notes: null,
    createdBy: 'Alex',
    updatedBy: 'Alex',
    createdAt: 0,
    updatedAt: 0,
    deletedAt: null,
    version: 1,
    ...p,
  } as AnyEntry;
}

test('day summary', () => {
  const day = startOfDay(at(12));
  const entries: AnyEntry[] = [
    entry({ type: 'sleep', startTime: day - 4 * HOUR, endTime: day + 6.5 * HOUR, data: { kind: 'night' } }),
    entry({ type: 'sleep', startTime: at(8, 30), endTime: at(10), data: { kind: 'nap' } }),
    entry({ type: 'bottle', startTime: at(7), data: { amount: 4, unit: 'oz', contents: 'breast_milk', leftover: 0.5 } }),
    entry({ type: 'breast', startTime: at(10, 5), data: { leftSeconds: 720, rightSeconds: 0, lastSide: 'left' } }),
    entry({ type: 'solids', startTime: at(11, 30), data: { foods: [{ name: 'Avocado' }] } }),
    entry({ type: 'diaper', startTime: at(6, 40), data: { kind: 'both' } }),
    entry({ type: 'diaper', startTime: at(11, 16), data: { kind: 'wet' } }),
    entry({ type: 'diaper', startTime: at(11, 20), data: { kind: 'wet' }, deletedAt: 1 }),
  ];
  const s = summarizeDay(entries, day, day + DAY, at(12), 'oz');
  assert.equal(s.sleepMs, 8 * HOUR); // 6.5h of the night inside today + 1.5h nap
  assert.equal(s.naps, 1);
  assert.equal(s.feeds, 3); // bottle, breastfeed and the solids meal
  assert.equal(s.bottleAmount, 3.5);
  assert.equal(s.wet, 2);
  assert.equal(s.dirty, 1);
  assert.equal(describeEntry(entries[3], US).title, 'Breastfeed · 12m');
  assert.equal(describeEntry(entries[2], US).title, 'Bottle · 3.5 oz');
});

test('start-up without a session: offline keeps you in, a dead session asks you to sign in again', async () => {
  const { rememberedAccount } = await import('../src/lib/stage');
  const me = { id: 'u1' };
  assert.deepEqual(rememberedAccount(me, true), { account: me, ended: false }); // expired, offline
  assert.deepEqual(rememberedAccount(me, false), { account: null, ended: true }); // gone
  assert.deepEqual(rememberedAccount(null, false), { account: null, ended: false }); // never signed in
});
