import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learnRhythm, napReminderAt, patternAlerts, predictNap, sleepRecap } from '../src/lib/insights';
import { planRestOfDay } from '../src/lib/sleep';
import { MIN } from '../src/lib/time';
import type { AnyEntry } from '../src/data/types';

const BIRTH = '2026-07-17'; // about 5 months: typical wake window 90–150 min
/** `d` days before 22 Dec 2026, at h:m. */
const day = (d: number, h: number, m = 0) => new Date(2026, 11, 22 - d, h, m).getTime();

let n = 0;
function entry(p: Partial<AnyEntry> & Pick<AnyEntry, 'type' | 'startTime' | 'data'>): AnyEntry {
  return { id: `e${n++}`, babyId: 'b', endTime: null, notes: null, createdBy: 'A', updatedBy: 'A', createdAt: 0, updatedAt: 0, deletedAt: null, version: 1, ...p } as AnyEntry;
}
const sleep = (start: number, end: number, kind: 'nap' | 'night') => entry({ type: 'sleep', startTime: start, endTime: end, data: { kind } });
const feed = (t: number) => entry({ type: 'bottle', startTime: t, data: { amount: 4, unit: 'oz', contents: 'formula' } });
const wet = (t: number) => entry({ type: 'diaper', startTime: t, data: { kind: 'wet' } });

/** A baby who is reliably ready to nap after 2h 45m awake, longer than the age range suggests. */
function steadyDays(days: number): AnyEntry[] {
  const out: AnyEntry[] = [];
  for (let d = days; d >= 1; d--) {
    out.push(sleep(day(d + 1, 20, 30), day(d, 7), 'night'));
    out.push(sleep(day(d, 9, 45), day(d, 11), 'nap'));
    out.push(sleep(day(d, 13, 45), day(d, 15), 'nap'));
    out.push(sleep(day(d, 17, 45), day(d, 18, 30), 'nap'));
  }
  out.push(sleep(day(1, 20, 30), day(0, 7), 'night'));
  return out;
}

test('nap window starts from the age range and learns the baby’s own rhythm', () => {
  const now = day(0, 8);
  const fresh = learnRhythm([], BIRTH, now);
  assert.equal(fresh.personalized, false);
  assert.equal(fresh.mid, 120);
  assert.equal(fresh.napMin, 60);

  const few = learnRhythm(steadyDays(1), BIRTH, now, day(0, 7));
  assert.equal(few.samples, 3);
  assert.equal(few.personalized, false);
  assert.ok(few.mid > 120 && few.mid < 150, `few naps move the window a little (${few.mid})`);

  const many = learnRhythm(steadyDays(10), BIRTH, now, day(0, 7));
  assert.equal(many.personalized, true);
  assert.ok(many.mid > 155 && many.mid <= 165, `mostly the baby’s own 165 min (${many.mid})`);
  assert.ok(many.half < 20, 'a steady baby gets a narrow window');
  assert.equal(many.napMin, 75, 'typical nap length is learned too');

  const p = predictNap(day(0, 7), many);
  assert.ok(p.start > day(0, 9, 20) && p.start < day(0, 9, 45));
  assert.ok(p.end > day(0, 9, 45));

  // The rest of the day uses the learned window and nap length.
  const plan = planRestOfDay(day(0, 7), BIRTH, now, 19.5, many);
  assert.ok(Math.abs(plan[1].start - plan[0].start - (many.mid + 75) * MIN) < 1000);
});

test('missed logs and old naps do not skew the window', () => {
  const now = day(0, 8);
  // A nap 7h after the last logged sleep: really a forgotten nap in between, so it is ignored.
  const entries = [...steadyDays(10), sleep(day(0, 14), day(0, 15), 'nap')];
  const r = learnRhythm(entries, BIRTH, day(0, 16), day(0, 15));
  assert.ok(r.mid > 155 && r.mid < 170, String(r.mid));
  // Naps from three weeks ago are past the lookback.
  assert.equal(learnRhythm(steadyDays(30).filter((e) => e.startTime < day(20, 0)), BIRTH, now).samples, 0);
});

test('reminder goes off 15 minutes before the window, and not once that has passed', () => {
  const r = learnRhythm([], BIRTH, day(0, 8));
  const p = predictNap(day(0, 7), r); // opens 8:30
  assert.equal(napReminderAt(p, day(0, 7, 30)), day(0, 8, 15));
  assert.equal(napReminderAt(p, day(0, 8, 20)), null);
});

test('daily recap compares the last 24 hours with the weekly average', () => {
  const entries: AnyEntry[] = [];
  for (let d = 9; d >= 2; d--) {
    entries.push(sleep(day(d, 19), day(d - 1, 7), 'night'));
    entries.push(sleep(day(d, 13), day(d, 14), 'nap'));
  }
  entries.push(sleep(day(1, 13), day(1, 14), 'nap'));
  entries.push(sleep(day(1, 18), day(0, 7), 'night')); // an hour longer than usual

  const r = sleepRecap(entries, day(0, 8), 'Mia', 'girl');
  assert.ok(r);
  assert.equal(r.text, 'Mia slept 14h 00m, 1h 00m more than her weekly average. Longest stretch: 13h 00m.');
  assert.equal(sleepRecap(entries, day(0, 8), 'Leo', 'boy')!.text.includes('his weekly average'), true);
  assert.equal(sleepRecap(entries, day(0, 8), 'Sam', null)!.text.includes("Sam's weekly average"), true);

  // Without a week to compare with, it still reports the total and longest stretch.
  const short = sleepRecap(entries.slice(-2), day(0, 8), 'Mia', 'girl')!;
  assert.equal(short.averageMs, null);
  assert.equal(short.text, 'Mia slept 14h 00m. Longest stretch: 13h 00m.');
  assert.equal(sleepRecap([], day(0, 8), 'Mia', 'girl'), null);
});

test('alerts when feeds come closer together, with a doctor note', () => {
  const steady: AnyEntry[] = [];
  const spurt: AnyEntry[] = [];
  for (let d = 10; d >= 0; d--) {
    for (let h = 6; h <= 21; h += 3) steady.push(feed(day(d, h)));
    if (d >= 3) for (let h = 6; h <= 21; h += 3) spurt.push(feed(day(d, h)));
    else for (let h = 6; h <= 20; h += 2) spurt.push(feed(day(d, h)));
  }
  const now = day(0, 22);
  assert.deepEqual(patternAlerts(steady, now, 'Mia'), []);
  const [a] = patternAlerts(spurt, now, 'Mia');
  assert.equal(a.id, 'feeds-closer');
  assert.match(a.text, /every 2h 00m, compared with every 3h 00m/);
  assert.match(a.text, /growth spurt/);
  assert.match(a.doctor, /Talk to your doctor/);
  // A couple of days of logging is not enough to compare.
  assert.deepEqual(patternAlerts(spurt.filter((e) => e.startTime > day(4, 0)), now, 'Mia'), []);
});

test('alerts when wet diapers are down today, but not before there is a usual to compare', () => {
  const week: AnyEntry[] = [];
  for (let d = 7; d >= 1; d--) for (let h = 7; h <= 19; h += 2) week.push(wet(day(d, h)));
  const feedsToday = [feed(day(0, 7)), feed(day(0, 11))];
  const now = day(0, 15, 30);

  const [a] = patternAlerts([...week, ...feedsToday, wet(day(0, 8))], now, 'Mia');
  assert.equal(a.id, 'wet-down');
  assert.equal(a.text, '1 wet diaper logged so far today. By this time Mia usually has about 5.');
  assert.match(a.doctor, /Call your doctor/);

  assert.deepEqual(patternAlerts([...week, ...feedsToday, ...[7, 9, 11, 13].map((h) => wet(day(0, h)))], now, 'Mia'), []);
  assert.deepEqual(patternAlerts([...week, ...feedsToday], day(0, 10), 'Mia'), [], 'too early in the day to say');
  assert.deepEqual(patternAlerts(week, now, 'Mia'), [], 'nothing logged today means nobody is logging, not a dry baby');
});

test('sample history shows every insight at once', async () => {
  const { sampleHistory } = await import('../src/lib/sampleData');
  const now = day(0, 15, 30);
  const entries = sampleHistory(BIRTH, now).map((e) => entry(e as Pick<AnyEntry, 'type' | 'startTime' | 'data'>));
  const lastWake = Math.max(...entries.filter((e) => e.type === 'sleep').map((e) => e.endTime!));
  assert.equal(lastWake, now - 30 * MIN);

  const rhythm = learnRhythm(entries, BIRTH, now, lastWake);
  assert.equal(rhythm.personalized, true);
  assert.ok(rhythm.mid > 130, `learned window is longer than the age range (${rhythm.mid})`);
  assert.ok(napReminderAt(predictNap(lastWake, rhythm), now), 'the reminder is still ahead');

  const recap = sleepRecap(entries, now, 'Mia', 'girl')!;
  assert.match(recap.text, /more than her weekly average/);
  assert.deepEqual(patternAlerts(entries, now, 'Mia').map((a) => a.id), ['feeds-closer', 'wet-down']);

  // No two sleeps overlap.
  const sleeps = entries.filter((e) => e.type === 'sleep').sort((a, b) => a.startTime - b.startTime);
  for (let i = 1; i < sleeps.length; i++) assert.ok(sleeps[i].startTime >= sleeps[i - 1].endTime!, `overlap at ${i}`);
});
