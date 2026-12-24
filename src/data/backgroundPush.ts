// When a push arrives while Joey is in the background (or closed, if iOS allows it), sync and
// re-plan this phone's reminders, so a feed reminder moves when another caregiver logs a feed.
// Must be imported at the top level of the app, so the task is defined before iOS calls it.
import { AppState, Platform } from 'react-native';
import { openDatabaseAsync } from 'expo-sqlite';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { DATABASE_NAME, migrateDbIfNeeded } from './db';
import { isExpoGo } from './push';
import { refreshRemindersFromDb } from './reminderRefresh';
import { getMe } from './repo';
import { supabase } from './supabase';
import { supabaseApi } from './sync/api';
import { syncOnce } from './sync/engine';

export const BACKGROUND_PUSH_TASK = 'joey-background-push';

TaskManager.defineTask(BACKGROUND_PUSH_TASK, async () => {
  // The open app already syncs on the server's ping and re-plans by itself.
  if (AppState.currentState === 'active') return;
  const db = await openDatabaseAsync(DATABASE_NAME);
  try {
    await migrateDbIfNeeded(db);
    const { data } = await supabase.auth.getSession();
    const me = await getMe(db);
    // Same rule as the app: only sync this account's own family.
    if (data.session && me?.accountId === data.session.user.id) await syncOnce(db, supabaseApi, data.session.user.id);
    await refreshRemindersFromDb(db);
  } catch (err) {
    console.info('[joey] background refresh failed', (err as Error)?.message ?? err);
  } finally {
    await db.closeAsync().catch(() => {});
  }
});

/** Registers the task with iOS/Android. Not in Expo Go, which can't receive Joey's pushes. */
export function registerBackgroundPush() {
  if (Platform.OS === 'web' || isExpoGo()) return;
  Notifications.registerTaskAsync(BACKGROUND_PUSH_TASK).catch((err) => console.info('[joey] background task not registered', err?.message ?? err));
}
