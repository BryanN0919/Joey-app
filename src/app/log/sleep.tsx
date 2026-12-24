import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Haptics from 'expo-haptics';
import { SheetBaby } from '@/components/BabyPicker';
import { Icon } from '@/components/Icon';
import { Ring } from '@/components/Ring';
import { TimeField } from '@/components/TimeField';
import { useSaved } from '@/components/Toast';
import { PhotoField, useEntryPhotos } from '@/components/PhotoField';
import { Button, Card, ChipGroup, LoggedBy, NotesField, Row, Segmented, SectionLabel, Sheet, T, ToggleRow } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { editEntry, logEntry, startSleep, stopSleep, undoStopSleep, type Undo } from '@/data/actions';
import { useLiveQuery, useNow } from '@/data/hooks';
import { clearTimer, deleteEntry, getEntry, saveTimer, sleepOverlaps } from '@/data/repo';
import type { SleepData } from '@/data/types';
import { suggestSleepKind } from '@/lib/sleep';
import { HOUR, formatClock, formatDuration, formatTimer } from '@/lib/time';
import { elapsed, firstStart, isRunning, pause, resume, setStart } from '@/lib/timer';
import { useTheme } from '@/theme/theme';

const LOCATIONS = ['Crib', 'Bassinet', 'Bed', 'Stroller', 'Car', 'Carrier', 'Contact / arms', 'Other'].map((l) => ({ value: l, label: l }));
const HOW = ['Independently', 'Fed', 'Rocked', 'Held', 'Pacifier', 'Other'].map((l) => ({ value: l, label: l }));
const MOODS = [
  { value: 'happy' as const, label: 'Happy' },
  { value: 'neutral' as const, label: 'Neutral' },
  { value: 'fussy' as const, label: 'Fussy' },
];

/** S-LOG-SLEEP — timer, manual and edit modes. */
export default function LogSleep() {
  const { id, manual } = useLocalSearchParams<{ id?: string; manual?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const saved = useSaved();
  const pics = useEntryPhotos();
  const loadPhotos = pics.load;
  const baby = useBaby();
  const { settings, timer } = useApp();
  const { c, cat, dark } = useTheme();
  const k = cat('sleep');
  const now = useNow();
  const { id: me, name: myName } = useMe();
  const sleepTimer = timer('sleep');

  const [mode, setMode] = useState<'timer' | 'manual'>(id || manual ? 'manual' : 'timer');
  const [start, setStartTime] = useState(() => Date.now() - HOUR);
  const [end, setEnd] = useState(() => Date.now());
  const [still, setStill] = useState(false);
  const [kind, setKind] = useState<SleepData['kind'] | undefined>();
  const [location, setLocation] = useState<string>();
  const [how, setHow] = useState<string>();
  const [mood, setMood] = useState<SleepData['wakeMood']>();
  const [notes, setNotes] = useState('');
  const [meta, setMeta] = useState<{ createdBy: string; updatedBy: string; updatedAt: number } | null>(null);

  // Edit mode: load the entry.
  useEffect(() => {
    if (!id) return;
    getEntry(db, id).then((e) => {
      if (!e || e.type !== 'sleep') return;
      setStartTime(e.startTime);
      setEnd(e.endTime ?? Date.now());
      setKind(e.data.kind);
      setLocation(e.data.location);
      setHow(e.data.fellAsleepHow);
      setMood(e.data.wakeMood);
      setNotes(e.notes ?? '');
      loadPhotos(e.data);
      setMeta({ createdBy: e.createdBy, updatedBy: e.updatedBy, updatedAt: e.updatedAt });
    });
  }, [db, id, loadPhotos]);

  const timerStart = sleepTimer ? firstStart(sleepTimer.segments) : null;
  const effectiveStart = mode === 'timer' ? (timerStart ?? now) : start;
  const effectiveKind = kind ?? suggestSleepKind(effectiveStart);
  const details: SleepData = { kind: effectiveKind, location, fellAsleepHow: how, wakeMood: mood };

  const overlaps =
    useLiveQuery(
      (d) => (mode === 'manual' && !still ? sleepOverlaps(d, baby.id, start, end, id) : Promise.resolve([])),
      ['entries'],
      [mode, still, start, end, id, baby.id],
    ) ?? [];

  const endBeforeStart = mode === 'manual' && !still && end <= start;

  const saveManual = async () => {
    let undo: Undo;
    if (still) {
      await saveTimer(db, baby.id, 'sleep', [{ start }], me);
      undo = () => clearTimer(db, baby.id, 'sleep');
    } else if (id) {
      undo = await editEntry(db, id, { startTime: start, endTime: end, notes, data: pics.add(details) }, me);
    } else {
      undo = await logEntry(db, { babyId: baby.id, type: 'sleep', startTime: start, endTime: end, notes, data: pics.add(details) }, me);
    }
    pics.saved();
    saved(id ? 'Sleep updated' : still ? 'Sleep timer started' : 'Sleep saved', undo);
    router.back();
  };

  const stopAndSave = async () => {
    if (!sleepTimer) return;
    const timer = sleepTimer;
    const entryId = await stopSleep(db, timer, me, pics.add(details), notes);
    pics.saved();
    saved('Sleep saved', () => undoStopSleep(db, entryId, timer, me));
    router.back();
  };

  const onDelete = () =>
    Alert.alert('Delete this sleep?', 'This removes it from the timeline.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (id) await deleteEntry(db, id);
          router.back();
        },
      },
    ]);

  const running = sleepTimer ? isRunning(sleepTimer.segments) : false;
  const total = sleepTimer ? elapsed(sleepTimer.segments, now) : 0;

  return (
    <Sheet
      title={id ? 'Edit sleep' : 'Sleep'}
      icon="sleep"
      color={k.ink}
      tile={k.tile}
      onSave={mode === 'manual' ? saveManual : sleepTimer ? stopAndSave : undefined}
      saveDisabled={endBeforeStart}
    >
      <SheetBaby />
      {!id ? (
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'timer', label: 'Timer' },
            { value: 'manual', label: 'Manual' },
          ]}
        />
      ) : null}

      <Row style={{ flexWrap: 'wrap' }}>
        <ChipGroup
          allowNone={false}
          color={k.icon}
          value={effectiveKind}
          onChange={(v) => setKind(v)}
          options={[
            { value: 'nap', label: 'Nap' },
            { value: 'night', label: 'Night sleep' },
          ]}
        />
        {!kind ? (
          <T size={12} muted>
            Suggested for {formatClock(effectiveStart, settings.use24h)}
          </T>
        ) : null}
      </Row>

      {mode === 'timer' ? (
        <View style={{ alignItems: 'center', gap: 14 }}>
          <Ring progress={(total % HOUR) / HOUR} track={dark ? c.segmentTrack : k.tile} color={k.icon}>
            <T size={13} weight="800" color={k.ink}>
              {sleepTimer ? (running ? 'Asleep' : 'Paused') : 'Ready'}
            </T>
            <T size={46} weight="800" style={{ letterSpacing: -1, fontVariant: ['tabular-nums'] }}>
              {formatTimer(total)}
            </T>
          </Ring>
          {sleepTimer && timerStart ? (
            <Card style={{ paddingVertical: 2, alignSelf: 'stretch' }}>
              <TimeField
                label="Started at"
                value={timerStart}
                maximum={now}
                onChange={(t) => saveTimer(db, baby.id, 'sleep', setStart(sleepTimer.segments, t, Date.now()), me)}
                last
              />
            </Card>
          ) : null}
          {sleepTimer ? (
            <Row gap={12} style={{ alignSelf: 'stretch' }}>
              <Button
                label={running ? 'Pause' : 'Resume'}
                variant="outline"
                color={k.icon}
                big
                style={{ flex: 1 }}
                onPress={() => saveTimer(db, baby.id, 'sleep', running ? pause(sleepTimer.segments, Date.now()) : resume(sleepTimer.segments, Date.now()), me)}
              />
              <Button label="Stop & save" big color={k.icon} textColor={dark ? '#0E0A08' : '#FFFFFF'} style={{ flex: 1 }} onPress={stopAndSave} />
            </Row>
          ) : (
            <Button
              label="Start sleep"
              icon="play"
              big
              color={k.icon}
              textColor={dark ? '#0E0A08' : '#FFFFFF'}
              style={{ alignSelf: 'stretch' }}
              onPress={async () => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                await startSleep(db, baby.id, me);
              }}
            />
          )}
          {sleepTimer ? (
            <Button
              label="Discard timer"
              variant="ghost"
              color={c.danger}
              onPress={() =>
                Alert.alert('Discard this timer?', 'Nothing will be saved.', [
                  { text: 'Keep', style: 'cancel' },
                  { text: 'Discard', style: 'destructive', onPress: () => clearTimer(db, baby.id, 'sleep') },
                ])
              }
            />
          ) : null}
        </View>
      ) : (
        <>
          <Card style={{ paddingVertical: 2 }}>
            <TimeField label="Start" value={start} onChange={setStartTime} maximum={now} />
            {!still ? <TimeField label="End" value={end} onChange={setEnd} maximum={now} /> : null}
            {!id ? <ToggleRow label="Still sleeping" value={still} onChange={setStill} color={k.icon} /> : null}
            <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
              <T size={15} muted>
                Duration
              </T>
              <T size={15} weight="800">
                {still ? formatDuration(now - start) : endBeforeStart ? '—' : formatDuration(end - start)}
              </T>
            </Row>
          </Card>
          {endBeforeStart ? <Warn text="End time is before the start time." /> : null}
          {overlaps.length ? (
            <Warn
              text={`Overlaps with a sleep logged ${formatClock(overlaps[0].startTime, settings.use24h)} – ${overlaps[0].endTime ? formatClock(overlaps[0].endTime, settings.use24h) : 'now'}. Save anyway or adjust the times.`}
            />
          ) : null}
        </>
      )}

      <View style={{ gap: 8 }}>
        <SectionLabel>Where</SectionLabel>
        <ChipGroup options={LOCATIONS} value={location} onChange={setLocation} color={k.icon} />
      </View>
      <View style={{ gap: 8 }}>
        <SectionLabel>How they fell asleep</SectionLabel>
        <ChipGroup options={HOW} value={how} onChange={setHow} color={k.icon} />
      </View>
      {mode === 'manual' && !still ? (
        <View style={{ gap: 8 }}>
          <SectionLabel>Mood on waking</SectionLabel>
          <ChipGroup options={MOODS} value={mood} onChange={setMood} color={k.icon} />
        </View>
      ) : null}
      <PhotoField value={pics.photos} onChange={pics.setPhotos} color={k.ink} />
      <NotesField value={notes} onChange={setNotes} />

      <LoggedBy
        name={meta?.createdBy ?? myName}
        extra={meta && meta.updatedBy !== meta.createdBy ? `last edited by ${meta.updatedBy} at ${formatClock(meta.updatedAt, settings.use24h)}` : undefined}
      />
      {id ? <Button label="Delete entry" icon="trash" variant="outline" color={c.danger} onPress={onDelete} /> : null}
    </Sheet>
  );
}

function Warn({ text }: { text: string }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 10, backgroundColor: c.warnSoft, borderRadius: 16, padding: 12 }}>
      <Icon name="symptom" size={20} color={c.warnInk} />
      <T size={14} color={c.warnInk} style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  );
}
