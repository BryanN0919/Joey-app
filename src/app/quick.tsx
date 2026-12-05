import { useEffect, useRef } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Haptics from 'expo-haptics';
import { useToast } from '@/components/Toast';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { runQuickAction } from '@/data/quicklog';
import { selectBaby } from '@/data/repo';
import { canLog } from '@/lib/permissions';
import { isQuickAction } from '@/lib/quicklog';
import { useTheme } from '@/theme/theme';

/** The last link handled, so the same link opened twice in a row (or a remount) logs once. */
let last = { key: '', at: 0 };

/**
 * joey://quick?action=wet[&baby=Mia] — one-tap logging from Shortcuts, Siri, widgets and the
 * lock-screen timer. Logs for the named baby (or the one shown), says what it did, and goes Home.
 */
export default function Quick() {
  const { action, baby: babyParam } = useLocalSearchParams<{ action?: string; baby?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const toast = useToast();
  const { babies, settings } = useApp();
  const shown = useBaby();
  const me = useMe();
  const { c } = useTheme();
  const done = useRef(false);

  useEffect(() => {
    if (done.current || !me.id || !shown.id) return;
    done.current = true;
    (async () => {
      const wanted = babyParam?.trim().toLowerCase();
      const baby = wanted ? babies.find((b) => b.id === babyParam || b.name.trim().toLowerCase() === wanted) : shown;
      const key = `${action}:${baby?.id}`;
      if (!isQuickAction(action)) toast({ text: "Joey didn't recognise that shortcut" });
      else if (!baby) toast({ text: `No baby called ${babyParam} in this family` });
      else if (!canLog(me)) toast({ text: 'You can view this family but not log' });
      else if (!(last.key === key && Date.now() - last.at < 3000)) {
        last = { key, at: Date.now() };
        if (baby.id !== shown.id) await selectBaby(db, baby);
        const r = await runQuickAction(db, action, baby, me.id, settings);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        toast({ text: r.text, ...(r.undo ? { actionLabel: 'Undo', onAction: () => r.undo!() } : {}) });
      }
      router.replace('/');
    })().catch((err) => {
      console.warn('[joey] quick action failed', err);
      toast({ text: "That didn't save. Please try again." });
      router.replace('/');
    });
  }, [action, babyParam, babies, db, me, router, settings, shown, toast]);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.ground }}>
      <ActivityIndicator color={c.primary} />
    </View>
  );
}
