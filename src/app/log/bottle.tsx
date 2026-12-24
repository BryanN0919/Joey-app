import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import * as Haptics from 'expo-haptics';
import { SheetBaby } from '@/components/BabyPicker';
import { Icon } from '@/components/Icon';
import { TimeField } from '@/components/TimeField';
import { useSaved } from '@/components/Toast';
import { PhotoField, useEntryPhotos } from '@/components/PhotoField';
import { Button, Card, ChipGroup, LoggedBy, NotesField, Row, SectionLabel, Sheet, Stepper, T } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { editEntry, logEntry } from '@/data/actions';
import { useNow } from '@/data/hooks';
import { deleteEntry, getEntry } from '@/data/repo';
import type { BottleData } from '@/data/types';
import { formatAmount, toUnit } from '@/lib/summary';
import { formatClock } from '@/lib/time';
import { useTheme } from '@/theme/theme';

const CHIPS = { oz: [2, 3, 4, 5, 6], ml: [60, 90, 120, 150, 180] };
const STEP = { oz: 0.5, ml: 10 };

/** S-LOG-BOTTLE */
export default function LogBottle() {
  const { id } = useLocalSearchParams<{ id?: string; manual?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const saved = useSaved();
  const pics = useEntryPhotos();
  const loadPhotos = pics.load;
  const baby = useBaby();
  const { settings } = useApp();
  const { c, cat, dark } = useTheme();
  const k = cat('bottle');
  const now = useNow(30_000);
  const { id: me, name: myName } = useMe();

  const [unit, setUnit] = useState<'oz' | 'ml'>(settings.units);
  const [amount, setAmount] = useState(settings.units === 'oz' ? 4 : 120);
  const [leftover, setLeftover] = useState(0);
  const [contents, setContents] = useState<BottleData['contents']>('formula');
  const [time, setTime] = useState(() => Date.now());
  const [notes, setNotes] = useState('');
  const [meta, setMeta] = useState<{ createdBy: string; updatedBy: string; updatedAt: number } | null>(null);

  useEffect(() => {
    if (!id) return;
    getEntry(db, id).then((e) => {
      if (!e || e.type !== 'bottle') return;
      setUnit(e.data.unit);
      setAmount(e.data.amount);
      setLeftover(e.data.leftover ?? 0);
      setContents(e.data.contents);
      setTime(e.startTime);
      setNotes(e.notes ?? '');
      loadPhotos(e.data);
      setMeta({ createdBy: e.createdBy, updatedBy: e.updatedBy, updatedAt: e.updatedAt });
    });
  }, [db, id, loadPhotos]);

  const round = (n: number, u: 'oz' | 'ml') => (u === 'oz' ? Math.round(n * 2) / 2 : Math.round(n / 5) * 5);
  const switchUnit = (u: 'oz' | 'ml') => {
    if (u === unit) return;
    setAmount(round(toUnit(amount, unit, u), u));
    setLeftover(round(toUnit(leftover, unit, u), u));
    setUnit(u);
  };
  const step = STEP[unit];
  const consumed = Math.max(0, amount - leftover);

  const save = async () => {
    const data: BottleData = { amount, unit, contents, leftover: leftover || undefined };
    const undo = id
      ? await editEntry(db, id, { startTime: time, endTime: null, notes, data: pics.add(data) }, me)
      : await logEntry(db, { babyId: baby.id, type: 'bottle', startTime: time, notes, data: pics.add(data) }, me);
    pics.saved();
    saved(`${id ? 'Bottle updated' : 'Bottle logged'} · ${formatAmount(consumed, unit)}`, undo);
    router.back();
  };

  const roundBtn = (icon: 'minus' | 'plus', onPress: () => void, label: string, filled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      style={({ pressed }) => ({
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: filled ? k.icon : c.surface,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Icon name={icon} size={26} color={filled ? (dark ? '#0E0A08' : '#FFFFFF') : k.ink} strokeWidth={2.6} />
    </Pressable>
  );

  return (
    <Sheet title={id ? 'Edit bottle' : 'Bottle'} icon="bottle" color={k.ink} tile={k.tile} onSave={save} saveDisabled={amount <= 0}>
      <SheetBaby />
      <View style={{ backgroundColor: k.tile, borderRadius: 26, padding: 16, gap: 14 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          {roundBtn('minus', () => setAmount((a) => Math.max(step, round(a - step, unit))), 'Decrease amount', false)}
          <View style={{ alignItems: 'center' }} accessibilityLabel={`Amount ${formatAmount(amount, unit)}`}>
            <T size={52} weight="800" style={{ letterSpacing: -1, fontVariant: ['tabular-nums'] }}>
              {unit === 'oz' ? formatAmount(amount, 'oz').replace(' oz', '') : String(amount)}
            </T>
            <T size={15} weight="800" color={k.ink}>
              {unit}
            </T>
          </View>
          {roundBtn('plus', () => setAmount((a) => round(a + step, unit)), 'Increase amount', true)}
        </Row>
        <Row gap={8}>
          {CHIPS[unit].map((n) => {
            const on = n === amount;
            return (
              <Pressable
                key={n}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setAmount(n)}
                style={{ flex: 1, minHeight: 48, borderRadius: 14, backgroundColor: on ? k.icon : c.surface, alignItems: 'center', justifyContent: 'center' }}
              >
                <T size={14} weight="800" color={on ? (dark ? '#0E0A08' : '#FFFFFF') : k.ink}>
                  {n}
                </T>
              </Pressable>
            );
          })}
        </Row>
        <Row style={{ alignSelf: 'center', backgroundColor: c.surface, borderRadius: 12, padding: 3 }} gap={0}>
          {(['oz', 'ml'] as const).map((u) => (
            <Pressable
              key={u}
              accessibilityRole="radio"
              accessibilityState={{ checked: u === unit }}
              onPress={() => switchUnit(u)}
              style={{ minHeight: 36, minWidth: 56, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: u === unit ? k.icon : 'transparent' }}
            >
              <T size={13} weight="800" color={u === unit ? (dark ? '#0E0A08' : '#FFFFFF') : k.ink}>
                {u}
              </T>
            </Pressable>
          ))}
        </Row>
      </View>

      <View style={{ gap: 8 }}>
        <SectionLabel>Contents</SectionLabel>
        <ChipGroup
          allowNone={false}
          color={k.icon}
          value={contents}
          onChange={(v) => v && setContents(v)}
          options={[
            { value: 'formula', label: 'Formula' },
            { value: 'breast_milk', label: 'Breast milk' },
            { value: 'mixed', label: 'Mixed' },
          ]}
        />
      </View>

      <Card style={{ paddingVertical: 2 }}>
        <Row style={{ justifyContent: 'space-between', minHeight: 56, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <T size={15}>Left over</T>
          <Stepper
            value={formatAmount(leftover, unit)}
            label="left over"
            color={k.ink}
            onMinus={() => setLeftover((l) => Math.max(0, round(l - step, unit)))}
            onPlus={() => setLeftover((l) => Math.min(amount, round(l + step, unit)))}
          />
        </Row>
        <Row style={{ justifyContent: 'space-between', minHeight: 48, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <T size={15} muted>
            Consumed
          </T>
          <T size={15} weight="800">
            {formatAmount(consumed, unit)}
          </T>
        </Row>
        <TimeField label="Time" value={time} onChange={setTime} maximum={now + 60_000} last />
      </Card>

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
            Alert.alert('Delete this bottle?', 'This removes it from the timeline.', [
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
