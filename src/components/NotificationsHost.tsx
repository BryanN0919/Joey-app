import { useEffect, useRef, useState } from 'react';
import { AppState as Native } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Notifications from 'expo-notifications';
import { stopSleep, startSleep } from '@/data/actions';
import { useApp, useMe } from '@/data/AppState';
import { useLiveQuery, useNow } from '@/data/hooks';
import { applySchedule } from '@/data/notifications';
import { addEntry, deleteEntry, entriesSince, getReminders, selectBaby } from '@/data/repo';
import { canLog } from '@/lib/permissions';
import { planNotifications } from '@/lib/reminders';
import { DAY } from '@/lib/time';
import { useToast } from './Toast';

/**
 * Keeps this phone's notifications in step with the family's reminders and logs, and handles taps
 * on them. Mounted only while someone is signed in with a baby. Another caregiver's log moves a
 * reminder once this phone syncs; a server push will do that in the background later.
 */
export function NotificationsHost() {
  const db = useSQLiteContext();
  const router = useRouter();
  const toast = useToast();
  const { babies, timers, settings } = useApp();
  const me = useMe();
  const [tick, setTick] = useState(0);
  const ids = babies.map((b) => b.id);
  const today = Math.floor(useNow(60 * 60_000) / DAY) * DAY;
  const since = today - 7 * DAY;
  const reminders = useLiveQuery(getReminders, ['reminders', 'babies', 'family'], []);
  const entries = useLiveQuery((d) => entriesSince(d, ids, since), ['entries'], [ids.join(), since]);

  // Coming back to Joey: times that passed while away drop out, so plan again.
  useEffect(() => {
    const sub = Native.addEventListener('change', (s) => s === 'active' && setTick((t) => t + 1));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!reminders || !entries || !me.id) return;
    const t = setTimeout(() => {
      applySchedule(planNotifications({ reminders, babies, entries, timers, meId: me.id, settings, now: Date.now() }));
    }, 500); // a sync brings many changes at once
    return () => clearTimeout(t);
  }, [reminders, entries, babies, timers, settings, me.id, tick]);

  // Taps and buttons. Kept in refs so the listener is added once.
  const ctx = useRef({ babies, timers, reminders, me });
  useEffect(() => {
    ctx.current = { babies, timers, reminders, me };
  });
  const handled = useRef(new Set<string>());
  useEffect(() => {
    const handle = async (res: Notifications.NotificationResponse) => {
      const key = `${res.notification.request.identifier}:${res.actionIdentifier}`;
      if (handled.current.has(key)) return;
      handled.current.add(key);
      Notifications.clearLastNotificationResponse();
      const { babyId, reminderId, category } = (res.notification.request.content.data ?? {}) as { babyId?: string; reminderId?: string; category?: string };
      const { babies: list, timers: running, reminders: all, me: person } = ctx.current;
      const baby = list.find((b) => b.id === babyId);
      if (!baby) return; // another family, or removed
      await selectBaby(db, baby);
      if (!canLog(person)) return router.navigate('/');
      const action = res.actionIdentifier;
      if (action === 'log-bottle') return router.push('/log/bottle');
      if (action === 'log-breast') return router.push('/log/breast');
      if (action === 'start-sleep') {
        if (!running.some((t) => t.babyId === baby.id && t.type === 'sleep')) await startSleep(db, baby.id, person.id);
        toast({ text: `${baby.name}'s sleep started` });
        return router.navigate('/');
      }
      if (action === 'stop-sleep') {
        const timer = running.find((t) => t.babyId === baby.id && t.type === 'sleep');
        if (timer) {
          await stopSleep(db, timer, person.id);
          toast({ text: `${baby.name}'s sleep saved` });
        }
        return router.navigate('/');
      }
      const m = all?.find((r) => r.id === reminderId)?.data.medicine;
      if (action === 'mark-given' && m) {
        const id = await addEntry(db, { babyId: baby.id, type: 'medicine', startTime: Date.now(), data: { name: m.name, dose: m.dose, unit: m.unit, minHours: all?.find((r) => r.id === reminderId)?.data.every } }, person.id);
        toast({ text: `${m.name} logged for ${baby.name}`, actionLabel: 'Undo', onAction: () => deleteEntry(db, id) });
        return router.navigate('/');
      }
      // A plain tap: the most useful screen for it.
      if (category === 'medicine') return router.push('/log/medicine');
      if (action === 'open-breast' || category === 'breastTimer') return router.push('/log/breast');
      if (category === 'sleepTimer') return router.push('/log/sleep');
      router.navigate('/');
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) handle(last); // Joey was opened by the tap
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, [db, router, toast]);

  return null;
}
