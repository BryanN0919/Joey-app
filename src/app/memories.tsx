import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { Photo } from '@/components/PhotoField';
import { Card, IconButton, Row, Screen, SectionLabel, T } from '@/components/ui';
import { useLiveQuery } from '@/data/hooks';
import { memories } from '@/data/repo';
import type { AnyEntry } from '@/data/types';
import { describeEntry } from '@/lib/summary';
import { formatAge, formatShortDate } from '@/lib/time';
import { useApp, useBaby } from '@/data/AppState';
import { useTheme } from '@/theme/theme';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Memories: milestones and every entry with a photo, by month, newest first. */
export default function Memories() {
  const router = useRouter();
  const baby = useBaby();
  const { settings } = useApp();
  const { c, cat } = useTheme();
  const items = useLiveQuery((d) => memories(d, baby.id), ['entries'], [baby.id]);

  const groups: { label: string; items: AnyEntry[] }[] = [];
  for (const e of items ?? []) {
    const d = new Date(e.startTime);
    const label = `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    const g = groups.at(-1);
    if (g?.label === label) g.items.push(e);
    else groups.push({ label, items: [e] });
  }

  const open = (e: AnyEntry) =>
    e.type === 'milestone' ? router.push({ pathname: '/milestone-card', params: { id: e.id } }) : router.push({ pathname: `/log/${e.type}`, params: { id: e.id } } as never);

  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/more'))} />
        <T size={24} weight="800" style={{ flex: 1 }} numberOfLines={1}>
          Memories
        </T>
      </Row>
      {items && !items.length ? (
        <EmptyState
          prop="milestone"
          title={`${baby.name}'s firsts live here`}
          text="Log a milestone, or add a photo to any entry, and it shows up here. Milestones can be shared as a card."
          action={{ label: 'Log a milestone', onPress: () => router.push('/log/milestone') }}
        />
      ) : null}
      {groups.map((g) => (
        <View key={g.label} style={{ gap: 10 }}>
          <SectionLabel>{g.label}</SectionLabel>
          {g.items.map((e) => {
            const photos = (e.data as { photos?: string[] }).photos ?? [];
            const k = cat(e.type);
            const title = e.type === 'milestone' ? e.data.name : describeEntry(e, settings).title;
            return (
              <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${title}, ${formatShortDate(e.startTime)}`} onPress={() => open(e)}>
                <Card style={{ gap: 10, padding: photos.length ? 10 : 16 }}>
                  {photos.length ? (
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {photos.slice(0, 3).map((p) => (
                        <View key={p} style={{ flex: 1, aspectRatio: photos.length === 1 ? 4 / 3 : 1 }}>
                          <Photo name={p} size="fill" radius={12} />
                        </View>
                      ))}
                    </View>
                  ) : null}
                  <Row gap={10} style={{ paddingHorizontal: photos.length ? 6 : 0, paddingBottom: photos.length ? 4 : 0 }}>
                    <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: k.tile, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name={e.type} size={18} color={k.ink} strokeWidth={2.2} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T size={15} weight="800" numberOfLines={2}>
                        {title}
                      </T>
                      <T size={12} muted>{`${formatShortDate(e.startTime)} · ${formatAge(baby.birthDate, e.startTime)} old`}</T>
                    </View>
                    {e.type === 'milestone' ? <Icon name="share" size={18} color={c.muted} strokeWidth={2.2} /> : null}
                  </Row>
                </Card>
              </Pressable>
            );
          })}
        </View>
      ))}
      {items?.length ? (
        <T size={11} muted style={{ textAlign: 'center' }}>
          Photos are shared privately with your family's caregivers.
        </T>
      ) : null}
    </Screen>
  );
}
