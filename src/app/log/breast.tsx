import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Haptics from 'expo-haptics';
import { SheetBaby } from '@/components/BabyPicker';
import { TimeField } from '@/components/TimeField';
import { useSaved } from '@/components/Toast';
import { PhotoField, useEntryPhotos } from '@/components/PhotoField';
import { Button, Card, ChipGroup, LoggedBy, NotesField, Row, Segmented, SectionLabel, Sheet, Stepper, T } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { editEntry, logEntry, saveBreastTimer, undoFinishedTimer } from '@/data/actions';
import { useLiveQuery, useNow } from '@/data/hooks';
import { clearTimer, deleteEntry, getEntry, lastEntryOfTypes, saveTimer } from '@/data/repo';
import type { BreastData, Side } from '@/data/types';
import { MIN, formatClock, formatDuration, formatTimer } from '@/lib/time';
import { elapsed, runningSide, toggleSide } from '@/lib/timer';
import { useTheme } from '@/theme/theme';

const LATCH = [
  { value: 'good' as const, label: 'Good' },
  { value: 'ok' as const, label: 'OK' },
  { value: 'poor' as const, label: 'Poor' },
];

/** S-LOG-BREAST — dual L/R timer, manual and edit modes. */
export default function LogBreast() {
  const { id, manual } = useLocalSearchParams<{ id?: string; manual?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const saved = useSaved();
  const pics = useEntryPhotos();
  const loadPhotos = pics.load;
  const baby = useBaby();
  const { settings, timer } = useApp();
  const { c, cat, dark } = useTheme();
  const k = cat('breast');
  const now = useNow();
  const { id: me, name: myName } = useMe();
  const t = timer('breast');

  const [mode, setMode] = useState<'timer' | 'manual'>(id || manual ? 'manual' : 'timer');
  const [leftMin, setLeftMin] = useState(10);
  const [rightMin, setRightMin] = useState(0);
  const [start, setStart] = useState(() => Date.now() - 20 * MIN);
  const [lastSide, setLastSide] = useState<Side>('left');
  const [latch, setLatch] = useState<BreastData['latch']>();
  const [notes, setNotes] = useState('');
  const [meta, setMeta] = useState<{ createdBy: string; updatedBy: string; updatedAt: number } | null>(null);

  const last = useLiveQuery((d) => lastEntryOfTypes(d, baby.id, ['breast']), ['entries'], [baby.id]);
  const prevSide = last?.type === 'breast' ? last.data.lastSide : null;
  const suggested: Side = prevSide === 'left' ? 'right' : 'left';

  useEffect(() => {
    if (!id) return;
    getEntry(db, id).then((e) => {
      if (!e || e.type !== 'breast') return;
      setLeftMin(Math.round(e.data.leftSeconds / 60));
      setRightMin(Math.round(e.data.rightSeconds / 60));
      setStart(e.startTime);
      setLastSide(e.data.lastSide);
      setLatch(e.data.latch);
      setNotes(e.notes ?? '');
      loadPhotos(e.data);
      setMeta({ createdBy: e.createdBy, updatedBy: e.updatedBy, updatedAt: e.updatedAt });
    });
  }, [db, id, loadPhotos]);

  const segs = t?.segments ?? [];
  const active = runningSide(segs);
  const leftMs = elapsed(segs, now, 'left');
  const rightMs = elapsed(segs, now, 'right');

  const tapSide = (side: Side) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    saveTimer(db, baby.id, 'breast', toggleSide(segs, side, Date.now()), me);
  };

  const finish = async () => {
    if (!t) return;
    const entryId = await saveBreastTimer(db, t, me, pics.add({ latch }), notes);
    pics.saved();
    saved('Feed saved', () => undoFinishedTimer(db, entryId, t, me));
    router.back();
  };

  const saveManual = async () => {
    const data: BreastData = { leftSeconds: leftMin * 60, rightSeconds: rightMin * 60, lastSide, latch };
    const end = start + (leftMin + rightMin) * MIN;
    const row = { startTime: start, endTime: end, notes, data: pics.add(data) };
    const undo = id ? await editEntry(db, id, row, me) : await logEntry(db, { babyId: baby.id, type: 'breast', ...row }, me);
    pics.saved();
    saved(id ? 'Feed updated' : 'Feed saved', undo);
    router.back();
  };

  const sideButton = (side: Side) => {
    const on = active === side;
    const ms = side === 'left' ? leftMs : rightMs;
    const fg = on ? (dark ? '#0E0A08' : '#FFFFFF') : k.ink;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={`${side} side, ${formatTimer(ms)}, ${on ? 'running. Tap to pause' : 'tap to start'}`}
        onPress={() => tapSide(side)}
        style={({ pressed }) => ({
          flex: 1,
          aspectRatio: 1,
          borderRadius: 999,
          borderWidth: 3,
          borderColor: k.icon,
          backgroundColor: on ? k.icon : c.surface,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <T size={15} weight="800" color={fg} style={{ letterSpacing: 1.5 }}>
          {side.toUpperCase()}
        </T>
        <T size={32} weight="800" color={fg} style={{ fontVariant: ['tabular-nums'] }}>
          {formatTimer(ms)}
        </T>
        <T size={13} weight="800" color={fg}>
          {on ? 'Running' : ms > 0 ? 'Paused' : suggested === side && !t ? 'Start here' : 'Tap to start'}
        </T>
      </Pressable>
    );
  };

  return (
    <Sheet title={id ? 'Edit feed' : 'Breastfeed'} icon="breast" color={k.ink} tile={k.tile} onSave={mode === 'manual' ? saveManual : t ? finish : undefined}>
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

      {mode === 'timer' ? (
        <>
          <Row style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            <T size={14} muted>
              Last side: <T size={14} weight="800">{prevSide ? (prevSide === 'left' ? 'Left' : 'Right') : '—'}</T>
            </T>
            <T size={14} weight="800" color={k.ink}>
              · Start on {suggested === 'left' ? 'Left' : 'Right'}
            </T>
          </Row>
          <Row gap={14}>
            {sideButton('left')}
            {sideButton('right')}
          </Row>
          <T size={13} muted style={{ textAlign: 'center' }}>
            Tap a side to start or pause. Switching sides pauses the other.
          </T>
          <Card style={{ flexDirection: 'row', paddingHorizontal: 6 }}>
            <Total label="Left" value={formatDuration(leftMs, { seconds: true })} />
            <Total label="Right" value={formatDuration(rightMs, { seconds: true })} />
            <Total label="Total" value={formatDuration(leftMs + rightMs, { seconds: true })} color={k.ink} />
          </Card>
          {t ? (
            <>
              <Button label="Finish & save feed" big color={k.icon} textColor={dark ? '#0E0A08' : '#FFFFFF'} onPress={finish} />
              <Button
                label="Discard timer"
                variant="ghost"
                color={c.danger}
                onPress={() =>
                  Alert.alert('Discard this feed?', 'Nothing will be saved.', [
                    { text: 'Keep', style: 'cancel' },
                    { text: 'Discard', style: 'destructive', onPress: () => clearTimer(db, baby.id, 'breast') },
                  ])
                }
              />
            </>
          ) : null}
        </>
      ) : (
        <Card style={{ paddingVertical: 2 }}>
          <TimeField label="Started" value={start} onChange={setStart} maximum={now} />
          <Row style={{ justifyContent: 'space-between', minHeight: 56, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <T size={15}>Left</T>
            <Stepper value={`${leftMin} min`} label="left minutes" color={k.ink} onMinus={() => setLeftMin((m) => Math.max(0, m - 1))} onPlus={() => setLeftMin((m) => m + 1)} />
          </Row>
          <Row style={{ justifyContent: 'space-between', minHeight: 56, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <T size={15}>Right</T>
            <Stepper value={`${rightMin} min`} label="right minutes" color={k.ink} onMinus={() => setRightMin((m) => Math.max(0, m - 1))} onPlus={() => setRightMin((m) => m + 1)} />
          </Row>
          <View style={{ gap: 8, paddingVertical: 10 }}>
            <T size={15}>Finished on</T>
            <ChipGroup
              allowNone={false}
              color={k.icon}
              value={lastSide}
              onChange={(v) => v && setLastSide(v)}
              options={[
                { value: 'left', label: 'Left' },
                { value: 'right', label: 'Right' },
              ]}
            />
          </View>
        </Card>
      )}

      <View style={{ gap: 8 }}>
        <SectionLabel>Latch (optional)</SectionLabel>
        <ChipGroup options={LATCH} value={latch} onChange={setLatch} color={k.icon} />
      </View>
      <PhotoField value={pics.photos} onChange={pics.setPhotos} color={k.ink} />
      <NotesField value={notes} onChange={setNotes} />
      <LoggedBy
        name={meta?.createdBy ?? myName}
        extra={meta && meta.updatedBy !== meta.createdBy ? `last edited by ${meta.updatedBy} at ${formatClock(meta.updatedAt, settings.use24h)}` : undefined}
      />
      {id ? (
        <Button
          label="Delete entry"
          icon="trash"
          variant="outline"
          color={c.danger}
          onPress={() =>
            Alert.alert('Delete this feed?', 'This removes it from the timeline.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: async () => {
                  await deleteEntry(db, id);
                  router.back();
                },
              },
            ])
          }
        />
      ) : null}
    </Sheet>
  );
}

function Total({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <T size={12} weight="800" muted>
        {label}
      </T>
      <T size={18} weight="800" color={color}>
        {value}
      </T>
    </View>
  );
}
