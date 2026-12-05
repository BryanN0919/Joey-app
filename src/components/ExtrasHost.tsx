import { useEffect, useRef } from 'react';
import { useApp, useBaby } from '@/data/AppState';
import { useLiveQuery } from '@/data/hooks';
import { syncTimerNotifications } from '@/data/notifications';
import { lastEntryOfTypes } from '@/data/repo';
import { timerGlances, widgetGlance } from '@/lib/glance';
import { repeatLabel, repeatPlan } from '@/lib/quicklog';
import { extras } from '@/native';

/**
 * Keeps what Joey shows outside the app in step with its data: the Live Activity on the lock
 * screen and Dynamic Island (iOS), the ongoing timer notification (Android) and the home-screen
 * widget (iOS). Mounted while someone is signed in with a baby; does nothing where unsupported.
 */
export function ExtrasHost() {
  const { babies, timers, settings } = useApp();
  const baby = useBaby();
  const lastFeed = useLiveQuery((d) => lastEntryOfTypes(d, baby.id, ['breast', 'bottle']), ['entries'], [baby.id]);
  const lastDiaper = useLiveQuery((d) => lastEntryOfTypes(d, baby.id, ['diaper']), ['entries'], [baby.id]);
  const shown = useRef(new Map<string, string>());

  // Timers: Live Activity on iOS, quiet ongoing notification on Android.
  useEffect(() => {
    const glances = timerGlances(timers, babies, Date.now());
    syncTimerNotifications(glances, settings.use24h);
    if (!extras) return;
    const factory = extras.TimerActivity;
    try {
      const live = new Map(factory.getInstances().map((a) => [a.getId(), a] as const));
      const byTimer = shown.current;
      const want = new Set(glances.map((g) => g.id));
      // End activities whose timer stopped (on this phone or another).
      for (const [timerId, activityId] of [...byTimer]) {
        if (want.has(timerId)) continue;
        live.get(activityId)?.end('immediate').catch(() => {});
        byTimer.delete(timerId);
      }
      for (const g of glances) {
        const activityId = byTimer.get(g.id);
        const activity = activityId ? live.get(activityId) : undefined;
        if (activity) activity.update(g).catch(() => {});
        else byTimer.set(g.id, factory.start(g, g.openUrl).getId());
      }
      // Activities left over from before Joey restarted, for timers no longer running.
      const ours = new Set(byTimer.values());
      for (const [id, a] of live) if (!ours.has(id)) a.end('immediate').catch(() => {});
    } catch (err) {
      console.warn('[joey] live activity failed', err);
    }
  }, [timers, babies, settings.use24h]);

  // Home-screen widget: the baby being shown.
  useEffect(() => {
    if (!extras || !baby.id || lastFeed === undefined || lastDiaper === undefined) return;
    try {
      const plan = timers.some((t) => t.babyId === baby.id && t.type === 'breast') ? null : repeatPlan(lastFeed);
      extras.QuickLogWidget.updateSnapshot(widgetGlance(baby, { lastFeed, lastDiaper, timers, repeatLabel: repeatLabel(plan, settings), units: settings }));
    } catch (err) {
      console.warn('[joey] widget update failed', err);
    }
  }, [baby, lastFeed, lastDiaper, timers, settings]);

  // Signed out or no baby: nothing of this family stays on the lock screen.
  useEffect(
    () => () => {
      syncTimerNotifications([], false);
      try {
        for (const a of extras?.TimerActivity.getInstances() ?? []) a.end('immediate').catch(() => {});
      } catch {
        // not supported here
      }
    },
    [],
  );

  return null;
}

