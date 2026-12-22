import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { BabySwitcher } from '@/components/BabyPicker';
import { Icon } from '@/components/Icon';
import { useTabPad } from '@/components/TimerPill';
import { useToast } from '@/components/Toast';
import { EmptyState } from '@/components/EmptyState';
import { RollingText } from '@/components/RollingText';
import { Card, IconButton, Row, Screen, T } from '@/components/ui';
import { TimeField } from '@/components/TimeField';
import { useOpenEntry } from '@/components/useOpenEntry';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { useLiveQuery, useNow } from '@/data/hooks';
import { deleteEntry, entriesBetween, restoreEntry } from '@/data/repo';
import type { AnyEntry, EntryType } from '@/data/types';
import { canEdit, canLog } from '@/lib/permissions';
import { describeEntry, formatAmount, summarizeDay } from '@/lib/summary';
import { DAY, HOUR, addDays, dayLabel, formatClock, formatDuration, formatLongDate, startOfDay } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import type { CategoryKey } from '@/theme/tokens';

const FILTERS: { key: string; label: string; types: EntryType[] | null }[] = [
  { key: 'all', label: 'All', types: null },
  { key: 'sleep', label: 'Sleep', types: ['sleep'] },
  { key: 'feeding', label: 'Feeding', types: ['breast', 'bottle', 'solids'] },
  { key: 'diaper', label: 'Diaper', types: ['diaper'] },
  { key: 'pump', label: 'Pump', types: ['pump'] },
  { key: 'health', label: 'Health', types: ['growth', 'medicine', 'temperature', 'symptom', 'doctor'] },
  { key: 'activity', label: 'Activity', types: ['activity'] },
  { key: 'notes', label: 'Notes', types: ['note', 'milestone'] },
];

/** Joey's empty state for each filter: what he holds up, and what to say. */
const EMPTY: Record<string, { prop: CategoryKey; today: string; past: string; hint: string; action?: string; route?: Href }> = {
  all: { prop: 'note', today: 'Nothing logged yet today', past: 'Nothing logged', hint: 'Tap + to add a feed, diaper or nap. It shows up here right away.', action: 'Add an entry', route: '/quick-add' },
  sleep: { prop: 'sleep', today: 'No sleep logged yet today', past: 'No sleep logged', hint: 'Start the sleep timer when your baby drifts off, or add a nap you missed.', action: 'Log sleep', route: '/log/sleep' },
  feeding: { prop: 'bottle', today: 'No feeds yet today', past: 'No feeds logged', hint: 'Log a breastfeed, bottle or solids to see the day take shape.', action: 'Log a bottle', route: '/log/bottle' },
  diaper: { prop: 'diaper', today: 'No diapers yet today', past: 'No diapers logged', hint: 'Wet and dirty counts help spot patterns, especially in the newborn weeks.', action: 'Log a diaper', route: '/log/diaper' },
  pump: { prop: 'pump', today: 'No pumping yet today', past: 'No pumping logged', hint: 'Track each session and where the milk went.', action: 'Log pumping', route: '/log/pump' },
  health: { prop: 'medicine', today: 'No health entries today', past: 'No health entries', hint: 'Growth, medicine, temperature, symptoms and doctor visits show up here.', action: 'Add from +', route: '/quick-add' },
  activity: { prop: 'activity', today: 'No activities yet today', past: 'No activities logged', hint: 'Tummy time, baths and play add up. Time them here.', action: 'Log an activity', route: '/log/activity' },
  notes: { prop: 'milestone', today: 'No notes or milestones today', past: 'No notes or milestones', hint: 'Jot something down, or celebrate a first with Joey.', action: 'Log a milestone', route: '/log/milestone' },
};

/** S-TL-01 Timeline — Day View (list + 24h bars). */
export default function Timeline() {
  const db = useSQLiteContext();
  const toast = useToast();
  const baby = useBaby();
  const { settings } = useApp();
  const tabPad = useTabPad();
  const { c, cat, dark } = useTheme();
  const now = useNow(30_000);
  const today = startOfDay(now);
  const [day, setDay] = useState(today);
  const router = useRouter();
  const [filter, setFilter] = useState('all');
  const [view, setView] = useState<'list' | 'bars'>('list');
  const [picking, setPicking] = useState(false);

  const entries = useLiveQuery((d) => entriesBetween(d, baby.id, day, day + DAY), ['entries'], [baby.id, day]) ?? [];
  const f = FILTERS.find((x) => x.key === filter)!;
  const shown = f.types ? entries.filter((e) => f.types!.includes(e.type)) : entries;
  const sum = summarizeDay(entries, day, day + DAY, now, settings.units);

  const me = useMe();
  const open = useOpenEntry();
  const remove = async (e: AnyEntry) => {
    await deleteEntry(db, e.id);
    toast({ text: `${describeEntry(e, settings).title} deleted`, actionLabel: 'Undo', onAction: () => restoreEntry(db, e.id) });
  };
  const menu = (e: AnyEntry) =>
    Alert.alert(describeEntry(e, settings).title, formatClock(e.startTime, settings.use24h), [
      { text: 'Edit', onPress: () => open(e) },
      { text: 'Delete', style: 'destructive', onPress: () => remove(e) },
      { text: 'Cancel', style: 'cancel' },
    ]);

  return (
    <Screen bottomPad={tabPad}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T size={24} weight="800">
          Timeline
        </T>
        <Row gap={8}>
          <IconButton icon="chart" label="Insights and charts" onPress={() => router.push('/insights')} />
          <IconButton icon="calendar" label="Pick a date" onPress={() => setPicking((p) => !p)} />
        </Row>
      </Row>
      <BabySwitcher />

      {picking ? (
        <Card style={{ paddingVertical: 2 }}>
          <TimeField label="Go to date" mode="date" value={day} maximum={now} onChange={(t) => setDay(startOfDay(t))} last />
        </Card>
      ) : null}

      <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => setDay(addDays(day, -1))} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="chevronLeft" size={20} color={c.primary} strokeWidth={2.4} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Jump to today" onPress={() => setDay(today)} style={{ alignItems: 'center', minHeight: 48, justifyContent: 'center' }}>
          <T size={16} weight="800">
            {dayLabel(day, now)}
          </T>
          <T size={12} muted>
            {formatLongDate(day)}
          </T>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next day"
          disabled={day >= today}
          onPress={() => setDay(addDays(day, 1))}
          style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: day >= today ? 0.3 : 1 }}
        >
          <Icon name="chevronRight" size={20} color={c.primary} strokeWidth={2.4} />
        </Pressable>
      </Card>

      <Row gap={8}>
        <SumTile k="sleep" label="Sleep" value={formatDuration(sum.sleepMs)} />
        <SumTile k="breast" label="Feeds" value={sum.bottleAmount ? `${sum.feeds} · ${formatAmount(sum.bottleAmount, settings.units)}` : String(sum.feeds)} />
        <SumTile k="diaper" label="Diapers" value={`${sum.wet} wet · ${sum.dirty}`} />
      </Row>

      <Row style={{ justifyContent: 'space-between' }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6 }}>
          {FILTERS.map((x) => {
            const on = x.key === filter;
            return (
              <Pressable
                key={x.key}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setFilter(x.key)}
                style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: 20, justifyContent: 'center', backgroundColor: on ? c.primary : c.surface, borderWidth: on ? 0 : 1, borderColor: c.chipOff }}
              >
                <T size={13} weight="800" color={on ? c.onPrimary : c.ink}>
                  {x.label}
                </T>
              </Pressable>
            );
          })}
        </ScrollView>
        <Row gap={0} style={{ backgroundColor: c.segmentTrack, borderRadius: 12, padding: 3 }}>
          {(['list', 'bars'] as const).map((v) => (
            <Pressable
              key={v}
              accessibilityRole="radio"
              accessibilityLabel={v === 'list' ? 'List view' : '24-hour bar view'}
              accessibilityState={{ checked: view === v }}
              onPress={() => setView(v)}
              style={{ width: 40, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: view === v ? c.surface : 'transparent' }}
            >
              <Icon name={v === 'list' ? 'list' : 'bars'} size={18} color={view === v ? c.ink : c.muted} strokeWidth={2.4} />
            </Pressable>
          ))}
        </Row>
      </Row>

      {shown.length === 0 ? (
        <EmptyState
          prop={EMPTY[filter].prop}
          title={day === today ? EMPTY[filter].today : EMPTY[filter].past}
          text={day === today && canLog(me) ? EMPTY[filter].hint : 'Nothing was logged on this day.'}
          action={day === today && canLog(me) && EMPTY[filter].route ? { label: EMPTY[filter].action!, onPress: () => router.push(EMPTY[filter].route!) } : undefined}
        />
      ) : view === 'list' ? (
        <View style={{ gap: 8 }}>
          {shown.map((e) => {
            const d = describeEntry(e, settings);
            const k = cat(e.type);
            return (
              <Pressable
                key={e.id}
                accessibilityRole="button"
                accessibilityLabel={`${formatClock(e.startTime, settings.use24h)}, ${d.title}. ${d.detail}. Logged by ${e.createdBy}.${canEdit(me, e.createdById) ? ' Tap to edit, long-press for more' : ' Tap for details'}`}
                onPress={() => open(e)}
                onLongPress={() => (canEdit(me, e.createdById) ? menu(e) : open(e))}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 64,
                  padding: 10,
                  paddingLeft: 12,
                  backgroundColor: c.surface,
                  borderWidth: 1,
                  borderColor: c.line,
                  borderRadius: 18,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <T size={13} weight="800" muted style={{ width: 62, fontVariant: ['tabular-nums'] }}>
                  {formatClock(e.startTime, settings.use24h)}
                </T>
                <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: k.tile, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={e.type} size={20} color={k.icon} strokeWidth={2.2} />
                </View>
                <View style={{ flex: 1 }}>
                  <T size={15} weight="800" numberOfLines={1}>
                    {d.title}
                  </T>
                  {d.detail ? (
                    <T size={13} weight="600" muted numberOfLines={1}>
                      {d.detail}
                    </T>
                  ) : null}
                </View>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: dark ? c.chipOff : '#FBE2CE', alignItems: 'center', justifyContent: 'center' }}>
                  <T size={12} weight="800" color={dark ? c.ink : '#8A4210'}>
                    {e.createdBy.slice(0, 1).toUpperCase()}
                  </T>
                </View>
              </Pressable>
            );
          })}
          <T size={12} muted style={{ textAlign: 'center' }}>
            {me.permission === 'view' ? 'Tap an entry for details' : 'Tap an entry to edit · long-press to delete'}
          </T>
        </View>
      ) : (
        <DayColumn entries={shown} day={day} now={now} use24h={settings.use24h} onOpen={open} />
      )}
    </Screen>
  );
}

function SumTile({ k, label, value }: { k: 'sleep' | 'breast' | 'diaper'; label: string; value: string }) {
  const { cat } = useTheme();
  const t = cat(k);
  return (
    <View style={{ flex: 1, backgroundColor: t.tile, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 12 }}>
      <T size={12} weight="800" color={t.ink}>
        {label}
      </T>
      <RollingText size={17} weight="800" numberOfLines={1}>
        {value}
      </RollingText>
    </View>
  );
}

/** 24-hour vertical view: sleep as blocks, then markers for feeds, diapers and everything else. */
function DayColumn({ entries, day, now, use24h, onOpen }: { entries: AnyEntry[]; day: number; now: number; use24h: boolean; onOpen: (e: AnyEntry) => void }) {
  const { c, cat } = useTheme();
  const H = 30; // px per hour
  const y = (t: number) => ((Math.max(day, Math.min(day + DAY, t)) - day) / HOUR) * H;
  return (
    <Card style={{ flexDirection: 'row', padding: 12 }}>
      <View style={{ width: 52, height: 24 * H }}>
        {Array.from({ length: 25 }, (_, h) => (
          <View key={h} style={{ position: 'absolute', top: Math.max(0, h * H - 8) }}>
            {h % 3 === 0 ? (
              <T size={11} muted>
                {formatClock(day + h * HOUR, use24h).replace(':00', '')}
              </T>
            ) : null}
          </View>
        ))}
      </View>
      <View style={{ flex: 1, height: 24 * H, borderLeftWidth: 1, borderLeftColor: c.line }}>
        {Array.from({ length: 25 }, (_, h) => (
          <View key={h} style={{ position: 'absolute', left: 0, right: 0, top: h * H, height: 1, backgroundColor: h % 6 === 0 ? c.line : c.segmentTrack }} />
        ))}
        {entries.map((e) => {
          const k = cat(e.type);
          if (e.type === 'sleep') {
            const top = y(e.startTime);
            const h = Math.max(6, y(e.endTime ?? now) - top);
            return (
              <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`Sleep from ${formatClock(e.startTime, use24h)}`} onPress={() => onOpen(e)} style={{ position: 'absolute', left: 8, width: '45%', top, height: h, borderRadius: 8, backgroundColor: k.tile, borderWidth: 1, borderColor: k.icon }} />
            );
          }
          const left = e.type === 'diaper' ? '74%' : e.type === 'breast' || e.type === 'bottle' || e.type === 'solids' ? '58%' : '90%';
          return (
            <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${k.label} at ${formatClock(e.startTime, use24h)}`} onPress={() => onOpen(e)} hitSlop={8} style={{ position: 'absolute', left, top: y(e.startTime) - 7, width: 14, height: 14, borderRadius: 7, backgroundColor: k.icon }} />
          );
        })}
        {now >= day && now < day + DAY ? <View style={{ position: 'absolute', left: 0, right: 0, top: y(now), height: 2, backgroundColor: c.ink }} /> : null}
      </View>
    </Card>
  );
}
