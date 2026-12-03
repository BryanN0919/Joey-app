import { Alert, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSQLiteContext } from 'expo-sqlite';
import { useBaby, useMe } from '@/data/AppState';
import { useNow } from '@/data/hooks';
import { clearTimer, saveTimer } from '@/data/repo';
import type { ActiveTimer, ActivityData } from '@/data/types';
import { formatTimer } from '@/lib/time';
import { elapsed, isRunning, pause, resume } from '@/lib/timer';
import { useTheme } from '@/theme/theme';
import { Button, T } from './ui';

/** One big start / pause / resume timer, shared by pumping and activities. */
export function SimpleTimer({ type, timer, activity, disabled }: { type: 'pump' | 'activity'; timer: ActiveTimer | undefined; activity?: ActivityData; disabled?: boolean }) {
  const db = useSQLiteContext();
  const baby = useBaby();
  const { id: me } = useMe();
  const { c, cat, dark } = useTheme();
  const k = cat(type);
  const now = useNow();
  const segs = timer?.segments ?? [];
  const running = isRunning(segs);

  const tap = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const t = Date.now();
    const next = !timer ? [{ start: t, ...(activity ? { activity } : {}) }] : running ? pause(segs, t) : resume(segs, t);
    saveTimer(db, baby.id, type, next, me);
  };

  return (
    <View style={{ backgroundColor: k.tile, borderRadius: 26, padding: 20, gap: 14 }}>
      <T size={52} weight="800" style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>
        {formatTimer(elapsed(segs, now))}
      </T>
      <Button label={!timer ? 'Start' : running ? 'Pause' : 'Resume'} icon={running ? 'pause' : 'play'} big color={k.icon} textColor={dark ? '#0E0A08' : '#FFFFFF'} disabled={disabled} onPress={tap} />
      {timer ? (
        <Button
          label="Discard timer"
          variant="ghost"
          color={c.danger}
          onPress={() =>
            Alert.alert('Discard this timer?', 'Nothing will be saved.', [
              { text: 'Keep', style: 'cancel' },
              { text: 'Discard', style: 'destructive', onPress: () => clearTimer(db, baby.id, type) },
            ])
          }
        />
      ) : null}
    </View>
  );
}
