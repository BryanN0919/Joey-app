import "./expo-stubs";
import { test } from "node:test";
import assert from 'node:assert/strict';
import type { ActiveTimer, AnyEntry, Baby, Reminder, Settings } from '../src/data/types';
import { DEFAULT_SETTINGS } from '../src/data/repo';
import { afterQuiet, describeReminder, isForMe, MAX_PENDING, nextTimes, parseTime, planNotifications } from '../src/lib/reminders';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const mia: Baby = { id: 'mia', familyId: 'f', name: 'Mia', birthDate: '2026-08-01', sex: null };
const leo: Baby = { id: 'leo', familyId: 'f', name: 'Leo', birthDate: '2026-08-01', sex: null };
const S: Settings = { ...DEFAULT_SETTINGS };
let n = 0;
const rem = (p: Partial<Reminder>): Reminder => ({ id: `r${n++}`, babyId: 'mia', type: 'feed', data: {}, recipients: [], enabled: true, createdById: 'me', updatedAt: 0, ...p });
const entry = (p: Partial<AnyEntry> & Pick<AnyEntry, 'type' | 'startTime' | 'data'>): AnyEntry =>
  ({ id: `e${n++}`, babyId: 'mia', endTime: null, notes: null, createdBy: 'Dad', updatedBy: 'Dad', createdById: 'dad', createdAt: 0, updatedAt: 0, deletedAt: null, version: 1, ...p }) as AnyEntry;
const plan = (o: { reminders: Reminder[]; entries?: AnyEntry[]; timers?: ActiveTimer[]; settings?: Partial<Settings>; now: number; me?: string }) =>
  planNotifications({ babies: [mia, leo], entries: o.entries ?? [], timers: o.timers ?? [], meId: o.me ?? 'me', settings: { ...S, ...o.settings }, now: o.now, reminders: o.reminders });

test('reminders: times and quiet hours', () => {
  assert.equal(parseTime('8:05'), 485);
  assert.equal(parseTime('24:00'), null);
  const quiet = { quietHours: true, quietStart: '22:00', quietEnd: '06:00' };
  assert.equal(afterQuiet(at(3, 23), quiet), at(4, 6));
  assert.equal(afterQuiet(at(4, 2), quiet), at(4, 6));
  assert.equal(afterQuiet(at(4, 12), quiet), at(4, 12));
  assert.equal(afterQuiet(at(4, 13), { quietHours: true, quietStart: '12:30', quietEnd: '14:00' }), at(4, 14));
  assert.equal(afterQuiet(at(3, 23), { ...quiet, quietHours: false }), at(3, 23));
});

test('reminders: a feed reminder counts from the latest feed by anyone, for that baby only', () => {
  const r = rem({ type: 'feed', data: { every: 3 } });
  const entries = [
    entry({ type: 'bottle', startTime: at(3, 9), data: { amount: 4, unit: 'oz', contents: 'formula' } }),
    entry({ type: 'breast', startTime: at(3, 10), endTime: at(3, 10, 20), data: { leftSeconds: 1200, rightSeconds: 0, lastSide: 'left' } }),
    entry({ type: 'bottle', startTime: at(3, 11), babyId: 'leo', data: { amount: 4, unit: 'oz', contents: 'formula' } }),
  ];
  const [p] = plan({ reminders: [r], entries, now: at(3, 11) });
  assert.equal(p.at, at(3, 13, 20)); // 3h after the breastfeed ended
  assert.equal(p.title, 'Mia may be hungry');
  assert.match(p.body, /Last feed at 10:20 AM: Breastfeed · 20m/);
  assert.equal(p.category, 'feed');
  assert.deepEqual(plan({ reminders: [r], entries, now: at(3, 14) }), []); // already passed: nothing to nag about
  assert.deepEqual(plan({ reminders: [r], now: at(3, 11) }), []); // nothing logged yet
});

test('reminders: medicine follows its own doses and ignores quiet hours', () => {
  const r = rem({ type: 'medicine', data: { every: 6, medicine: { name: 'Ibuprofen', dose: 2.5, unit: 'ml' } } });
  const dose = (name: string, h: number) => entry({ type: 'medicine', startTime: at(3, h), data: { name, dose: 2.5, unit: 'ml' } });
  const [p] = plan({ reminders: [r], entries: [dose('ibuprofen', 19), dose('Vitamin D', 20)], settings: { quietHours: true }, now: at(3, 20) });
  assert.equal(p.at, at(4, 1)); // inside quiet hours, still on time
  assert.equal(p.channel, 'medicine');
  assert.equal(p.category, 'medicine');
  const feed = rem({ type: 'feed', data: { every: 6 } });
  const [q] = plan({ reminders: [feed], entries: [entry({ type: 'bottle', startTime: at(3, 19), data: { amount: 4, unit: 'oz', contents: 'formula' } })], settings: { quietHours: true }, now: at(3, 20) });
  assert.equal(q.at, at(4, 6)); // a feed reminder waits
});

test('reminders: daily times, days of the week, one-off and nap window', () => {
  const daily = rem({ type: 'custom', data: { title: 'Vitamin D', times: ['08:00', '20:00'] } });
  assert.deepEqual(nextTimes(daily, { entries: [], timers: [], baby: mia, now: at(3, 12) }), [at(3, 20), at(4, 8), at(4, 20), at(5, 8)]);
  const weekdays = rem({ type: 'custom', data: { times: ['09:00'], days: [5] } }); // Dec 4 2026 is a Friday
  assert.deepEqual(nextTimes(weekdays, { entries: [], timers: [], baby: mia, now: at(3, 12) }), [at(4, 9)]);
  const appt = rem({ type: 'appointment', data: { title: 'Checkup', at: at(4, 9) } });
  assert.equal(plan({ reminders: [appt], now: at(3, 12) })[0].at, at(4, 9));
  const nap = rem({ type: 'nap', data: { lead: 10 } }); // Mia is ~4 months: window opens 90 min after waking
  const slept = entry({ type: 'sleep', startTime: at(3, 9), endTime: at(3, 10), data: { kind: 'nap' } });
  assert.equal(plan({ reminders: [nap], entries: [slept], now: at(3, 10, 5) })[0].at, at(3, 11, 20));
  const asleep: ActiveTimer = { id: 't', babyId: 'mia', type: 'sleep', segments: [{ start: at(3, 10, 30) }], startedBy: 'me', updatedAt: 0 };
  assert.deepEqual(plan({ reminders: [nap], entries: [slept], timers: [asleep], settings: { timerAlerts: false }, now: at(3, 10, 40) }), []);
});

test('reminders: only the chosen caregivers, only when on, and timer alerts', () => {
  const forDad = rem({ type: 'custom', data: { times: ['09:00'] }, recipients: ['dad'] });
  assert.equal(isForMe(forDad, 'me'), false);
  assert.equal(isForMe(forDad, 'dad'), true);
  assert.equal(isForMe({ ...forDad, enabled: false }, 'dad'), false);
  assert.deepEqual(plan({ reminders: [forDad], now: at(3, 12) }), []);
  const sleep: ActiveTimer = { id: 't', babyId: 'leo', type: 'sleep', segments: [{ start: at(3, 10) }], startedBy: 'dad', updatedAt: 0 };
  const [p] = plan({ reminders: [], timers: [sleep], now: at(3, 11) });
  assert.deepEqual([p.at, p.title, p.category], [at(3, 14), "Leo's sleep timer has run 4h 00m", 'sleepTimer']);
  const paused = { ...sleep, segments: [{ start: at(3, 10), end: at(3, 10, 30) }] };
  assert.deepEqual(plan({ reminders: [], timers: [paused], now: at(3, 11) }), []);
  assert.deepEqual(plan({ reminders: [], timers: [sleep], settings: { timerAlerts: false }, now: at(3, 11) }), []);
});

test('reminders: never more than the phone can hold, soonest first, and plain descriptions', () => {
  const many = Array.from({ length: 30 }, (_, i) => rem({ type: 'custom', data: { times: [`${String(i % 24).padStart(2, '0')}:15`] } }));
  const p = plan({ reminders: many, now: at(3, 0) });
  assert.equal(p.length, MAX_PENDING);
  assert.ok(p.every((x, i) => i === 0 || p[i - 1].at <= x.at));
  assert.equal(describeReminder(rem({ type: 'feed', data: { every: 3 } })), 'Feed · 3h after the last feed');
  assert.equal(describeReminder(rem({ type: 'custom', data: { title: 'Vitamin D', times: ['08:00'], days: [1, 3] } })), 'Vitamin D · daily at 08:00 (Mon, Wed)');
  assert.equal(describeReminder(rem({ type: 'nap', data: { lead: 15 } })), 'Nap window · 15 min before it opens');
});
