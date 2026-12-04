// Puts the planned reminders (src/lib/reminders.ts) into the phone's notification schedule.
// Only Joey's own notifications ("joey:" ids) are touched, and only what changed.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import type { Planned } from '@/lib/reminders';

const PREFIX = 'joey:';

/** Buttons on each kind of notification. They open Joey, which then does the work. */
const CATEGORIES: Record<Exclude<Planned['category'], 'plain'>, { identifier: string; buttonTitle: string }[]> = {
  feed: [
    { identifier: 'log-bottle', buttonTitle: 'Log bottle' },
    { identifier: 'log-breast', buttonTitle: 'Log breastfeed' },
  ],
  medicine: [{ identifier: 'mark-given', buttonTitle: 'Mark given' }],
  nap: [{ identifier: 'start-sleep', buttonTitle: 'Start sleep' }],
  sleepTimer: [{ identifier: 'stop-sleep', buttonTitle: 'Stop sleep' }],
};

let ready: Promise<void> | null = null;

/** Once per app start: show reminders while Joey is open, and set up Android channels and the buttons. */
export function setUpNotifications(): Promise<void> {
  ready ??= (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
    });
    if (Platform.OS === 'android') {
      // One channel per kind, so people can tune each in the phone's settings (spec S-REM-03).
      await Notifications.setNotificationChannelAsync('reminders', { name: 'Reminders', importance: AndroidImportance.HIGH });
      await Notifications.setNotificationChannelAsync('medicine', { name: 'Medicine', importance: AndroidImportance.MAX });
      await Notifications.setNotificationChannelAsync('timers', { name: 'Timers running long', importance: AndroidImportance.DEFAULT });
    }
    for (const [id, actions] of Object.entries(CATEGORIES)) {
      await Notifications.setNotificationCategoryAsync(
        id,
        actions.map((a) => ({ ...a, options: { opensAppToForeground: true } })),
      );
    }
  })().catch((err) => {
    ready = null;
    console.warn('[joey] notification set-up failed', err);
  });
  return ready;
}

export type Permission = 'granted' | 'undetermined' | 'denied';

export async function notificationPermission(): Promise<Permission> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

/** Asks once; after a "no" the phone's settings are the only way back. */
export async function askForNotifications(): Promise<Permission> {
  const now = await notificationPermission();
  if (now !== 'undetermined') return now;
  const p = await Notifications.requestPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

let queue = Promise.resolve();

/** Makes the phone's schedule match `planned`. Calls run one after another. */
export function applySchedule(planned: Planned[]): Promise<void> {
  queue = queue.then(async () => {
    try {
      await setUpNotifications();
      const granted = (await notificationPermission()) === 'granted';
      const want = new Map(granted ? planned.map((p) => [PREFIX + p.key, p] as const) : []);
      const have = await Notifications.getAllScheduledNotificationsAsync();
      for (const n of have) {
        if (n.identifier.startsWith(PREFIX) && !want.has(n.identifier)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
      }
      const existing = new Set(have.map((n) => n.identifier));
      for (const [identifier, p] of want) {
        if (existing.has(identifier)) continue;
        await Notifications.scheduleNotificationAsync({
          identifier,
          content: {
            title: p.title,
            body: p.body,
            sound: true,
            categoryIdentifier: p.category === 'plain' ? undefined : p.category,
            data: { babyId: p.babyId, reminderId: p.reminderId ?? null, category: p.category },
          },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at, channelId: p.channel },
        });
      }
    } catch (err) {
      console.warn('[joey] scheduling reminders failed', err);
    }
  });
  return queue;
}

/** Signing out: nothing of this family should pop up on the phone any more. */
export async function clearSchedule() {
  await applySchedule([]);
}
