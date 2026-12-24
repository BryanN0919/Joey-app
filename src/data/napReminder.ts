// "Nap window opens in 15 min" as a local notification. Scheduled on this phone only, so each
// caregiver chooses for themselves. Local notifications work in Expo Go; no push server is needed.
import { useEffect } from 'react';
import { Alert, Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { REMIND_BEFORE_MIN } from '@/lib/insights';
import { formatClock } from '@/lib/time';

// Show the reminder even when Joey is open on screen.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

const idFor = (babyId: string) => `nap-window-${babyId}`;

/** Asks for permission if needed. Returns false, after explaining how to fix it, when it's off. */
export async function allowNapReminders(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = current.canAskAgain ? await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } }) : current;
  if (asked.granted) return true;
  Alert.alert('Notifications are off', 'To get reminders, allow notifications for Joey in Settings.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => Linking.openSettings() },
  ]);
  return false;
}

export async function cancelNapReminder(babyId: string) {
  await Notifications.cancelScheduledNotificationAsync(idFor(babyId)).catch(() => {});
}

/**
 * Keeps one reminder scheduled per baby for the predicted window. `at` is when it should fire, or
 * null to cancel (reminders off, baby asleep, or the moment has passed). Rescheduling uses the same
 * identifier, so it replaces the old one rather than piling up.
 */
export function useNapReminder(opts: { enabled: boolean; babyId: string; babyName: string; at: number | null; windowStart: number | null; use24h: boolean }) {
  const { enabled, babyId, babyName, at, windowStart, use24h } = opts;
  // Re-run only when the time moves by a minute or more, not on every render.
  const atMinute = at === null ? null : Math.round(at / 60_000);
  useEffect(() => {
    scheduleNapReminder(babyId, babyName, enabled && atMinute !== null ? atMinute * 60_000 : null, windowStart, use24h);
  }, [enabled, babyId, babyName, atMinute, windowStart, use24h]);
}

/** Schedules (or with `at` null, cancels) the nap window reminder. Also used by the background task. */
export async function scheduleNapReminder(babyId: string, babyName: string, at: number | null, windowStart: number | null, use24h: boolean) {
  if (Platform.OS === 'web') return;
  if (at === null || windowStart === null) return cancelNapReminder(babyId);
  await Notifications.scheduleNotificationAsync({
    identifier: idFor(babyId),
    content: {
      title: `Nap window opens in ${REMIND_BEFORE_MIN} min`,
      body: `${babyName}'s window opens at ${formatClock(windowStart, use24h)}. A good time to start winding down.`,
      sound: true,
      data: { url: '/sleep' },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
  }).catch((err) => console.warn('[joey] nap reminder failed', err));
}

/** Tapping a reminder opens its screen: the Sleep tab, or the sleep plan check-in. */
export function useOpenFromNapReminder(open: (path: '/sleep' | '/sleep-plan/check-in') => void) {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const id = r.notification.request.identifier;
      if (id.startsWith('nap-window-')) open('/sleep');
      else if (id.startsWith('sleep-plan-')) open('/sleep-plan/check-in');
    });
    return () => sub.remove();
  }, [open]);
}

const checkInId = (babyId: string) => `sleep-plan-${babyId}`;

/**
 * "Week 1 check-in is ready" on the morning it's due. Only if notifications are already allowed:
 * the plan never asks for permission on its own.
 */
export async function scheduleCheckInReminder(babyId: string, babyName: string, week: number, due: number) {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(checkInId(babyId)).catch(() => {});
  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  if (!perm?.granted) return;
  const morning = new Date(due);
  morning.setHours(10, 0, 0, 0);
  const at = Math.max(due, morning.getTime());
  if (at <= Date.now()) return;
  await Notifications.scheduleNotificationAsync({
    identifier: checkInId(babyId),
    content: { title: `Sleep plan: week ${week + 1} check-in`, body: `See how ${babyName}'s sleep changed this week and choose what's next.`, data: { url: '/sleep-plan/check-in' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
  }).catch((err) => console.warn('[joey] check-in reminder failed', err));
}

export async function cancelCheckInReminder(babyId: string) {
  await Notifications.cancelScheduledNotificationAsync(checkInId(babyId)).catch(() => {});
}
