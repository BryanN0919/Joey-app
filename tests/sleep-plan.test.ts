import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPlan,
  checkInDue,
  compareStats,
  dailySchedule,
  formatMinutes,
  isCheckInReady,
  methodFor,
  planNotes,
  QUESTIONS,
  recommend,
  recordCheckIn,
  sleepStats,
  type PlanAnswers,
} from '../src/lib/sleepPlan';
import { sampleHistory } from '../src/lib/sampleData';
import { DAY, HOUR, MIN, formatDuration } from '../src/lib/time';
import type { AnyEntry } from '../src/data/types';

const day = (d: number, h: number, m = 0) => new Date(2026, 11, 22 - d, h, m).getTime();
const NOW = day(0, 12);
const OLD = '2026-07-17'; // about 5 months
const YOUNG = '2026-10-20'; // about 2 months

const answers: PlanAnswers = { goal: 'nights', fallAsleep: 'feed', wakings: '2-3', approach: 'checks', wakeTime: 7 * 60, where: 'crib-shared' };

let n = 0;
const sleep = (start: number, end: number, kind: 'nap' | 'night') =>
  ({ id: `s${n++}`, babyId: 'b', type: 'sleep', startTime: start, endTime: end, data: { kind }, notes: null, deletedAt: null }) as unknown as AnyEntry;

test('every question has options and a title', () => {
  assert.equal(QUESTIONS.length, 6);
  for (const q of QUESTIONS) {
    assert.ok(q.options.length >= 2);
    assert.ok(q.title('Mia').length > 5);
  }
  assert.equal(formatMinutes(7.5 * 60), '7:30 AM');
  assert.equal(formatMinutes(19 * 60 + 15), '7:15 PM');
});

test('no sleep training under 4 months, whatever approach is picked', () => {
  assert.equal(methodFor(answers, YOUNG, NOW), 'foundations');
  assert.equal(methodFor(answers, OLD, NOW), 'checks');
  assert.equal(methodFor({ ...answers, approach: 'gentle' }, OLD, NOW), 'chair');
  assert.equal(methodFor({ ...answers, approach: 'middle' }, OLD, NOW), 'pick-up');

  const young = buildPlan({ babyId: 'b', name: 'Mia', birthISO: YOUNG, answers, entries: [], now: NOW });
  const text = young.weeks.flatMap((w) => w.steps).join(' ');
  assert.doesNotMatch(text, /check in after 3 minutes|leave the room/);
  assert.match(text, /No crying it out at this age/);
  assert.match(planNotes('Mia', young)[0], /under 4 months/);
});

test('the plan follows the answers', () => {
  const plan = buildPlan({ babyId: 'b', name: 'Mia', birthISO: OLD, answers, entries: [], now: NOW });
  assert.equal(plan.weeks.length, 4);
  assert.equal(plan.week, 0);
  assert.match(plan.weeks[0].steps[0], /7:00 AM/);
  assert.match(plan.weeks[0].steps[1], /Move the feed to the start/, 'fed to sleep: feed moves earlier');
  assert.match(plan.weeks[1].steps.join(' '), /3 minutes, then 5, then 10/);
  assert.equal(plan.weeks[2].title, 'Fewer night wakings');

  const naps = buildPlan({ babyId: 'b', name: 'Mia', birthISO: OLD, answers: { ...answers, goal: 'naps', fallAsleep: 'own' }, entries: [], now: NOW });
  assert.equal(naps.weeks[2].title, 'Better naps');
  assert.doesNotMatch(naps.weeks[0].steps[1], /Move the feed/);

  // Safe sleep note only when bed-sharing; the doctor note always.
  assert.equal(planNotes('Mia', plan).some((x) => /Safe sleep/.test(x)), false);
  assert.ok(planNotes('Mia', { ...plan, answers: { ...answers, where: 'bed' } }).some((x) => /Safe sleep/.test(x)));
  assert.ok(planNotes('Mia', plan).some((x) => /Talk to your doctor/.test(x)));
});

test('daily schedule chains naps from the wake time and lands bedtime in the evening', () => {
  const s = dailySchedule(7 * 60, { mid: 150, napMin: 75 });
  assert.equal(s[0].label, 'Wake up');
  assert.equal(s[1].at, 9 * 60);
  assert.equal(s.at(-1)!.kind, 'bedtime');
  assert.equal(s.at(-1)!.at, 19 * 60);
  // The last nap ends well before bed.
  assert.ok(s.at(-2)!.at + 75 <= 19 * 60 - 120);
  assert.equal(dailySchedule(8 * 60, { mid: 150, napMin: 75 }).at(-1)!.at, 20 * 60, 'bedtime never past 8 PM');
  assert.equal(s.filter((x) => x.kind === 'nap').length, 3);
  // A newborn rhythm gives more naps.
  assert.ok(dailySchedule(7 * 60, { mid: 60, napMin: 45 }).filter((x) => x.kind === 'nap').length >= 5);
});

test('sleep stats count night wakings, longest stretch and bedtime spread', () => {
  const entries: AnyEntry[] = [];
  for (let d = 7; d >= 1; d--) {
    // Bedtime alternates 7:00 and 8:00 PM; one waking at 1 AM each night.
    entries.push(sleep(day(d, d % 2 ? 19 : 20), day(d - 1, 1), 'night'));
    entries.push(sleep(day(d - 1, 1, 30), day(d - 1, 7), 'night'));
    entries.push(sleep(day(d, 10), day(d, 11), 'nap'));
  }
  const s = sleepStats(entries, day(7, 0), day(0, 12));
  assert.equal(s.nights, 7);
  assert.equal(s.nightWakings, 1);
  assert.ok(s.longestMs! >= 5 * HOUR && s.longestMs! <= 6 * HOUR);
  assert.equal(s.napMs, HOUR);
  assert.ok(s.bedtimeSpreadMin! >= 25 && s.bedtimeSpreadMin! <= 35, String(s.bedtimeSpreadMin));

  const empty = sleepStats([], day(7, 0), NOW);
  assert.deepEqual(empty, { nights: 0, nightWakings: null, longestMs: null, sleepPerDayMs: null, napMs: null, bedtimeSpreadMin: null });
});

test('check-ins compare with the start, suggest what is next, and move the plan along', () => {
  const plan = buildPlan({ babyId: 'b', name: 'Mia', birthISO: OLD, answers, entries: [], now: NOW });
  assert.equal(checkInDue(plan), NOW + 7 * DAY);
  assert.equal(isCheckInReady(plan, NOW + 6 * DAY), false);
  assert.equal(isCheckInReady(plan, NOW + 7 * DAY), true);

  const base = { nights: 7, nightWakings: 2.4, longestMs: 4 * HOUR, sleepPerDayMs: 13 * HOUR, napMs: 50 * MIN, bedtimeSpreadMin: 40 };
  const after = { nights: 7, nightWakings: 1, longestMs: 6 * HOUR, sleepPerDayMs: 13 * HOUR + 5 * MIN, napMs: 70 * MIN, bedtimeSpreadMin: 12 };
  const rows = compareStats(base, after, formatDuration);
  const better = Object.fromEntries(rows.map((r) => [r.label, r.better]));
  assert.deepEqual(better, { 'Night wakings': true, 'Longest night stretch': true, 'Sleep a day': null, 'Average nap': true, 'Bedtime varies by': true });

  assert.equal(recommend(plan, 'better', 'most'), 'next');
  assert.equal(recommend(plan, 'harder', 'most'), 'repeat');
  assert.equal(recommend(plan, 'same', 'rarely'), 'repeat');

  let p = recordCheckIn(plan, { feeling: 'better', stuck: 'most', decision: 'next', stats: after, now: NOW + 7 * DAY });
  assert.equal(p.week, 1);
  assert.equal(p.weekStartedAt, NOW + 7 * DAY);
  p = recordCheckIn(p, { feeling: 'harder', stuck: 'some', decision: 'repeat', stats: after, now: NOW + 14 * DAY });
  assert.equal(p.week, 1, 'repeat stays on the week');
  p = recordCheckIn(p, { feeling: 'better', stuck: 'most', decision: 'next', stats: after, now: NOW + 21 * DAY });
  p = recordCheckIn(p, { feeling: 'better', stuck: 'most', decision: 'next', stats: after, now: NOW + 28 * DAY });
  assert.equal(p.week, 3);
  assert.equal(recommend(p, 'better', 'most'), 'finish');
  p = recordCheckIn(p, { feeling: 'better', stuck: 'most', decision: 'finish', stats: after, now: NOW + 35 * DAY });
  assert.equal(p.finishedAt, NOW + 35 * DAY);
  assert.equal(isCheckInReady(p, NOW + 100 * DAY), false);
  assert.equal(p.checkIns.length, 5);
});

test('the baseline comes from the week before the plan, using sample history', () => {
  const entries = sampleHistory(OLD, NOW).map((e, i) => ({ id: String(i), babyId: 'b', notes: null, deletedAt: null, endTime: null, ...e }) as AnyEntry);
  const plan = buildPlan({ babyId: 'b', name: 'Mia', birthISO: OLD, answers, entries, now: NOW });
  assert.equal(plan.baseline.nights, 7);
  assert.equal(plan.baseline.nightWakings, 0);
  assert.ok(plan.baseline.napMs! > 60 * MIN && plan.baseline.napMs! < 80 * MIN);
});
