import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SheetBaby } from '@/components/BabyPicker';
import { Icon } from '@/components/Icon';
import { Card, SectionLabel, Sheet, ToggleRow, T } from '@/components/ui';
import { useBaby } from '@/data/AppState';
import { useLiveQuery } from '@/data/hooks';
import { typeCounts } from '@/data/repo';
import type { EntryType } from '@/data/types';
import { DAY } from '@/lib/time';
import { useTheme } from '@/theme/theme';

const ORDER: EntryType[] = [
  'sleep', 'breast', 'bottle', 'solids', 'pump', 'diaper', 'growth',
  'medicine', 'temperature', 'symptom', 'doctor', 'activity', 'note', 'milestone',
];

/** S-HOME-02 Quick Add Sheet */
export default function QuickAdd() {
  const router = useRouter();
  const baby = useBaby();
  const { c, cat } = useTheme();
  const [past, setPast] = useState(false);
  const since = Math.floor(Date.now() / DAY) * DAY - 30 * DAY;
  const counts = useLiveQuery((d) => typeCounts(d, baby.id, since), ['entries'], [baby.id, since]) ?? [];

  const mostUsed: EntryType[] = counts.map((r) => r.type).slice(0, 3);
  for (const fallback of ['bottle', 'diaper', 'sleep'] as EntryType[]) {
    if (mostUsed.length < 3 && !mostUsed.includes(fallback)) mostUsed.push(fallback);
  }

  const open = (k: EntryType) => {
    const route = `/log/${k}` as const;
    router.replace(past ? { pathname: route, params: { manual: '1' } } : route);
  };

  return (
    <Sheet title="Add an entry" icon="plus" color={c.primary} tile={c.segmentTrack}>
      <SheetBaby />
      <Card style={{ paddingVertical: 2 }}>
        <ToggleRow label="Add past entry" value={past} onChange={setPast} color={c.primary} last />
      </Card>

      <SectionLabel>Most used</SectionLabel>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {mostUsed.map((k) => {
          const t = cat(k);
          return (
            <Pressable key={k} accessibilityRole="button" accessibilityLabel={`Log ${t.label}`} onPress={() => open(k)} style={{ flex: 1, minHeight: 88, borderRadius: 22, backgroundColor: t.tile, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Icon name={k} size={30} color={t.ink} />
              <T size={15} weight="800" color={t.ink}>
                {t.label}
              </T>
            </Pressable>
          );
        })}
      </View>

      <SectionLabel>All categories</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
        {ORDER.map((k) => {
          const t = cat(k);
          return (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={`Log ${t.label}`}
              onPress={() => open(k)}
              style={{ width: '25%', alignItems: 'center', gap: 6, minHeight: 88 }}
            >
              <View style={{ width: 58, height: 58, borderRadius: 18, backgroundColor: t.tile, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={k} size={26} color={t.icon} />
              </View>
              <T size={12} weight="800" numberOfLines={1}>
                {t.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}
