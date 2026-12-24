// Remote push: registers this phone's Expo push token with the account, with this phone's alert
// choices and quiet hours, so other caregivers' entries reach it even when Joey is closed.
// Needs a development or store build: Expo Go can't receive Joey's pushes.
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import type { ReminderPrefs } from './types';
import { supabase } from './supabase';

let registered: { token: string; sig: string } | null = null;

export type PushState = 'ok' | 'expo-go' | 'no-project' | 'not-allowed' | 'failed';

/** The EAS project this build belongs to; push tokens are issued per project. */
export const easProjectId = (): string | undefined => Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

export const isExpoGo = () => Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/**
 * Registers (or updates) this phone's token. Never asks for permission itself: it waits until
 * the person has allowed notifications by turning on a reminder or alert.
 */
export async function registerPush(prefs: ReminderPrefs): Promise<PushState> {
  if (Platform.OS === 'web') return 'failed';
  if (isExpoGo()) return 'expo-go';
  const projectId = easProjectId();
  if (!projectId) return 'no-project';
  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  if (!perm?.granted) return 'not-allowed';
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const c = prefs.caregivers;
    const q = prefs.quiet;
    const sig = JSON.stringify([c.on, c.types, q.on, q.start, q.end, timeZone]);
    if (registered?.token === token && registered.sig === sig) return 'ok';
    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
      p_alerts_on: c.on,
      p_alert_types: c.types,
      p_quiet_on: q.on,
      p_quiet_start: q.start,
      p_quiet_end: q.end,
      p_time_zone: timeZone,
    });
    if (error) throw error;
    registered = { token, sig };
    return 'ok';
  } catch (err) {
    console.info('[joey] push registration failed', (err as Error)?.message ?? err);
    return 'failed';
  }
}

/** On sign-out, before the session ends: this phone stops getting the account's pushes. */
export async function unregisterPush(): Promise<void> {
  const token = registered?.token;
  registered = null;
  if (!token) return;
  await supabase.rpc('unregister_push_token', { p_token: token }).then(
    () => {},
    () => {},
  );
}
