import { View } from 'react-native';
import type { AnyEntry } from '@/data/types';
import { DAY } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { T } from './ui';

/** Horizontal 24h bar: sleep blocks, feed ticks, diaper dots and a "now" line (spec S-HOME-01). */
export function DayBar({ entries, dayStart, now }: { entries: AnyEntry[]; dayStart: number; now: number }) {
  const { c, cat, night } = useTheme();
  const pct = (t: number) => `${Math.min(100, Math.max(0, ((t - dayStart) / DAY) * 100))}%` as const;
  const sleepColor = night ? cat('sleep').icon : '#8E92DE';

  return (
    <View style={{ gap: 6 }}>
      <View
        accessibilityLabel="Today at a glance"
        style={{ height: 30, borderRadius: 8, backgroundColor: night ? c.segmentTrack : '#F1EEE8', overflow: 'hidden' }}
      >
        {entries
          .filter((e) => e.type === 'sleep')
          .map((e) => {
            const start = Math.max(e.startTime, dayStart);
            const end = Math.min(e.endTime ?? now, dayStart + DAY);
            const w = ((end - start) / DAY) * 100;
            return <View key={e.id} style={{ position: 'absolute', top: 0, bottom: 0, left: pct(start), width: `${Math.max(0.6, w)}%`, backgroundColor: sleepColor }} />;
          })}
        {entries
          .filter((e) => e.type === 'breast' || e.type === 'bottle')
          .map((e) => (
            <View key={e.id} style={{ position: 'absolute', top: 5, bottom: 5, width: 3, borderRadius: 2, left: pct(e.startTime), backgroundColor: cat(e.type).icon }} />
          ))}
        {entries
          .filter((e) => e.type === 'diaper')
          .map((e) => (
            <View key={e.id} style={{ position: 'absolute', bottom: 3, width: 6, height: 6, borderRadius: 3, left: pct(e.startTime), backgroundColor: cat('diaper').icon }} />
          ))}
        {now >= dayStart && now < dayStart + DAY ? (
          <View style={{ position: 'absolute', top: 0, bottom: 0, width: 2, left: pct(now), backgroundColor: c.ink }} />
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {['12a', '6a', '12p', '6p', '12a'].map((l, i) => (
          <T key={i} size={11} muted>
            {l}
          </T>
        ))}
      </View>
    </View>
  );
}
