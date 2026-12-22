// Keeps this phone's scheduled reminders matching the log, and posts "Alex logged a bottle" when
// another caregiver's entry arrives by sync. Renders nothing; mounted once inside the tabs.
import { useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Notifications from 'expo-notifications';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { subscribe } from '@/data/events';
import { useLiveQuery, useNow } from '@/data/hooks';
import { arrivedFromOthers, entriesBetween, entriesOfType, maxEntryRowid } from '@/data/repo';
import type { AnyEntry } from '@/data/types';
import { caregiverAlert, inQuietHours, planReminders, type Planned } from '@/lib/reminders';
import { DAY } from '@/lib/time';

const PREFIX = 'rem-';
const ROWID_KEY = 'alertsSeenRowid';

async function allowed() {
  if (Platform.OS === 'web') return false;
  const p = await Notifications.getPermissionsAsync().catch(() => null);
  return !!p?.granted;
}

/** Replaces this baby's scheduled reminders with `planned`, touching only what changed. */
async function syncScheduled(babyId: string, planned: Planned[]) {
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
  if (!(await allowed())) return;
  for (const [id, p] of want) {
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title: p.title, body: p.body, sound: true, data: { url: p.url, at: p.at } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(p.at) },
    }).catch((err) => console.warn('[joey] reminder failed', err));
  }
}

export function ReminderScheduler() {
  const db = useSQLiteContext();
  const router = useRouter();
  const baby = useBaby();
  const me = useMe();
  const { settings, babies } = useApp();
  const prefs = settings.reminders;
  const now = useNow(5 * 60_000); // re-plan every 5 minutes as well as on every change
  const day = Math.floor(now / DAY);

  const recent = useLiveQuery((d) => entriesBetween(d, baby.id, day * DAY - 2 * DAY, day * DAY + 2 * DAY), ['entries'], [baby.id, day]);
  const visits = useLiveQuery((d) => entriesOfType(d, baby.id, 'doctor'), ['entries'], [baby.id]);

  const planned = useMemo(() => {
    if (!recent || !visits) return null;
    const all: AnyEntry[] = [...recent.filter((e) => e.type !== 'doctor'), ...visits];
    return planReminders({ entries: all, prefs, now, babyName: baby.name, birthISO: baby.birthDate, use24h: settings.use24h });
  }, [recent, visits, prefs, now, baby.name, baby.birthDate, settings.use24h]);

  const lastSig = useRef('');
  useEffect(() => {
    if (!planned || Platform.OS === 'web') return;
    const sig = baby.id + JSON.stringify(planned);
    if (sig === lastSig.current) return;
    lastSig.current = sig;
    syncScheduled(baby.id, planned);
  }, [planned, baby.id]);

  // Caregiver alerts: look at what sync just brought in.
  const latest = useRef({ prefs: prefs.caregivers, quiet: prefs.quiet, babies, me: me.id });
  useEffect(() => {
    latest.current = { prefs: prefs.caregivers, quiet: prefs.quiet, babies, me: me.id };
  }, [prefs.caregivers, prefs.quiet, babies, me.id]);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let seen: number | null = null;
    let running = false;
    const check = async () => {
      if (running || !latest.current.me) return;
      running = true;
      try {
        if (seen === null) {
          const stored = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', ROWID_KEY);
          // First run on this phone: start from now, so a fresh sign-in doesn't announce the whole history.
          seen = stored ? Number(JSON.parse(stored.value)) : await maxEntryRowid(db);
          if (!stored) await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ROWID_KEY, JSON.stringify(seen));
        }
        const { rowid, entries } = await arrivedFromOthers(db, seen, latest.current.me);
        if (rowid === seen) return;
        seen = rowid;
        await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ROWID_KEY, JSON.stringify(rowid));
        const { prefs: cp, quiet, babies: kids } = latest.current;
        if (!cp.on || inQuietHours(Date.now(), quiet) || !(await allowed())) return;
        // Only fresh news: skip old entries that arrive late (a phone that was offline for a day).
        const fresh = entries.filter((e) => Date.now() - e.createdAt < 6 * 60 * 60_000);
        for (const kid of kids) {
          const alert = caregiverAlert(fresh.filter((e) => e.babyId === kid.id), cp, kid.name);
          if (!alert) continue;
          await Notifications.scheduleNotificationAsync({
            identifier: `alert-${kid.id}-${rowid}`,
            content: { title: alert.title, body: alert.body, data: { url: '/timeline' } },
            trigger: null,
          });
        }
      } catch (err) {
        console.warn('[joey] caregiver alert failed', err);
      } finally {
        running = false;
      }
    };
    check();
    return subscribe((topic) => {
      if (topic === 'entries') check();
    });
  }, [db]);

  // Tapping a reminder or alert opens its screen.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const id = r.notification.request.identifier;
      const url = (r.notification.request.content.data as { url?: string } | undefined)?.url;
      if (!url || !(id.startsWith(PREFIX) || id.startsWith('alert-'))) return;
      if (url === '/timeline') router.navigate('/timeline');
      else router.push(url as '/log/bottle');
    });
    return () => sub.remove();
  }, [router]);

  return null;
}
