// Schedules this phone's reminders from the database: feed, pump, medicine, visits and the nap
// window. Used by the open app and by the background task a push wakes, so both plan the same way.
import { Platform } from 'react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import * as Notifications from 'expo-notifications';
import { learnRhythm, napReminderAt, predictNap } from '@/lib/insights';
import { planReminders, type Planned } from '@/lib/reminders';
import { DAY } from '@/lib/time';
import { scheduleNapReminder } from './napReminder';
import { entriesBetween, entriesOfType, getBaby, getSettings, getTimers, lastEntryOfTypes } from './repo';
import type { AnyEntry } from './types';

const PREFIX = 'rem-';

export async function notificationsAllowed() {
  if (Platform.OS === 'web') return false;
  const p = await Notifications.getPermissionsAsync().catch(() => null);
  return !!p?.granted;
}

/** Replaces this baby's scheduled reminders with `planned`, touching only what changed. */
export async function syncScheduled(babyId: string, planned: Planned[]) {
  const mine = `${PREFIX}${babyId}-`;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  const want = new Map(planned.map((p) => [mine + p.key, p]));
  for (const s of scheduled) {
    if (!s.identifier.startsWith(mine)) continue;
    const p = want.get(s.identifier);
    const same = p && (s.content.data as { at?: number } | undefined)?.at === p.at && s.content.body === p.body;
    if (same) want.delete(s.identifier);
    else await Notifications.cancelScheduledNotificationAsync(s.identifier).catch(() => {});
  }
  if (!(await notificationsAllowed())) return;
  for (const [id, p] of want) {
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title: p.title, body: p.body, sound: true, data: { url: p.url, at: p.at } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.at) },
    }).catch((err) => console.warn('[joey] reminder failed', err));
  }
}

/** Everything the reminders need, straight from the database. */
export async function refreshRemindersFromDb(db: SQLiteDatabase, now = Date.now()) {
  const [settings, baby] = await Promise.all([getSettings(db), getBaby(db)]);
  if (!baby) return;
  const day = Math.floor(now / DAY) * DAY;
  const [recent, visits, history, timers, lastSleep] = await Promise.all([
    entriesBetween(db, baby.id, day - 2 * DAY, day + 2 * DAY),
    entriesOfType(db, baby.id, 'doctor'),
    entriesBetween(db, baby.id, day - 14 * DAY, day + DAY),
    getTimers(db, baby.id),
    lastEntryOfTypes(db, baby.id, ['sleep']),
  ]);
  const entries: AnyEntry[] = [...recent.filter((e) => e.type !== 'doctor'), ...visits];
  await syncScheduled(baby.id, planReminders({ entries, prefs: settings.reminders, now, babyName: baby.name, birthISO: baby.birthDate, use24h: settings.use24h }));

  // The nap window, as Home schedules it.
  const asleep = timers.some((t) => t.type === 'sleep');
  const lastWake = lastSleep?.endTime ?? null;
  if (!settings.napReminders || settings.nightMode || asleep || !lastWake) return scheduleNapReminder(baby.id, baby.name, null, null, settings.use24h);
  const nap = predictNap(lastWake, learnRhythm(history, baby.birthDate, now, lastWake));
  await scheduleNapReminder(baby.id, baby.name, napReminderAt(nap, now), nap.start, settings.use24h);
}
