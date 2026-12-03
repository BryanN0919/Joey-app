import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Haptics from 'expo-haptics';
import { useApp, useMe } from '@/data/AppState';
import { stopSleep, undoStopSleep } from '@/data/actions';
import { useNow } from '@/data/hooks';
import { canLog } from '@/lib/permissions';
import { activityLabel } from '@/lib/options';
import { elapsed, isRunning, runningSide, timedActivity } from '@/lib/timer';
import { formatTimer } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { Icon } from './Icon';
import { useToast } from './Toast';
import { T } from './ui';

/** Floating pill above the tab bar while any timer exists (spec §1). */
export function TimerPill({ bottom }: { bottom: number }) {
  const { timers } = useApp();
  const person = useMe();
  const me = person.id;
  const mayLog = canLog(person);
  const { c, cat, dark } = useTheme();
  const router = useRouter();
  const db = useSQLiteContext();
  const toast = useToast();
  const now = useNow();

  const timer = (['breast', 'pump', 'activity', 'sleep'] as const).map((type) => timers.find((t) => t.type === type)).find(Boolean);
  if (!timer) return null;

  const key = timer.type;
  const k = cat(key);
  const running = isRunning(timer.segments);
  const side = runningSide(timer.segments);
  const label =
    timer.type === 'sleep'
      ? running
        ? 'Sleeping'
        : 'Sleep paused'
      : timer.type === 'breast'
        ? running
          ? `Feeding · ${side === 'left' ? 'Left' : 'Right'}`
          : 'Feed paused'
        : `${timer.type === 'pump' ? 'Pumping' : activityLabel(timedActivity(timer.segments))}${running ? '' : ' · paused'}`;

  const onStop = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    if (timer.type !== 'sleep') {
      router.push(`/log/${timer.type}`); // finished on its own sheet
      return;
    }
    const snapshot = timer;
    const id = await stopSleep(db, timer, me);
    toast({ text: 'Sleep saved', actionLabel: 'Undo', onAction: () => undoStopSleep(db, id, snapshot, me) });
  };

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom }}>
      <View
        style={{
          minHeight: 64,
          borderRadius: 22,
          backgroundColor: dark ? c.surface : '#FFFFFF',
          borderWidth: 1,
          borderColor: c.line,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingLeft: 12,
          paddingRight: 8,
          shadowColor: '#000',
          shadowOpacity: dark ? 0.5 : 0.12,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 6 },
          elevation: 8,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}, ${formatTimer(elapsed(timer.segments, now))}.${mayLog ? ' Open timer' : ''}`}
          disabled={!mayLog}
          onPress={() => router.push(`/log/${timer.type}`)}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}
        >
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: k.tile, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={key} size={20} color={k.icon} strokeWidth={2.2} />
          </View>
          <View>
            <T size={13} weight="800" color={k.ink}>
              {label}
            </T>
            <T size={20} weight="800" style={{ fontVariant: ['tabular-nums'] }}>
              {formatTimer(elapsed(timer.segments, now))}
            </T>
          </View>
        </Pressable>
        {mayLog ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={timer.type === 'sleep' ? 'Stop sleep and save' : `Finish ${k.label.toLowerCase()}`}
            onPress={onStop}
            style={({ pressed }) => ({
              minHeight: 48,
              paddingHorizontal: 18,
              borderRadius: 16,
              backgroundColor: dark ? c.primary : k.icon,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <T size={15} weight="800" color={dark ? c.onPrimary : '#FFFFFF'}>
              {timer.type === 'sleep' ? 'Stop' : 'Finish'}
            </T>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
