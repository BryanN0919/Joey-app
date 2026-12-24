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
import { Button, Card, ChipGroup, LoggedBy, NotesField, Row, SectionLabel, Sheet, T, ToggleRow } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { editEntry, logEntry } from '@/data/actions';
import { useNow } from '@/data/hooks';
import { deleteEntry, getEntry } from '@/data/repo';
import type { DiaperData } from '@/data/types';
import { formatClock } from '@/lib/time';
import { useTheme } from '@/theme/theme';

const KINDS: { value: DiaperData['kind']; label: string }[] = [
  { value: 'wet', label: 'Wet' },
  { value: 'dirty', label: 'Dirty' },
  { value: 'both', label: 'Both' },
  { value: 'dry', label: 'Dry' },
];

const COLORS: { value: NonNullable<DiaperData['color']>; label: string; hex: string }[] = [
  { value: 'yellow', label: 'Yellow', hex: '#E8C547' },
  { value: 'green', label: 'Green', hex: '#7E9A3A' },
  { value: 'brown', label: 'Brown', hex: '#8A5A2B' },
  { value: 'black', label: 'Black', hex: '#2A2420' },
  { value: 'red', label: 'Red', hex: '#B8322A' },
  { value: 'white', label: 'White / gray', hex: '#D9D7D2' },
];

const CONSISTENCY = ['runny', 'seedy', 'soft', 'formed', 'hard'].map((v) => ({ value: v as NonNullable<DiaperData['consistency']>, label: v[0].toUpperCase() + v.slice(1) }));
const SIZES = [
  { value: 's' as const, label: 'S' },
  { value: 'm' as const, label: 'M' },
  { value: 'l' as const, label: 'L' },
];

/** S-LOG-DIAPER */
export default function LogDiaper() {
  const { id } = useLocalSearchParams<{ id?: string; manual?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const saved = useSaved();
  const pics = useEntryPhotos();
  const loadPhotos = pics.load;
  const baby = useBaby();
  const { settings } = useApp();
  const { c, cat, dark } = useTheme();
  const k = cat('diaper');
  const now = useNow(30_000);
  const { id: me, name: myName } = useMe();

  const [kind, setKind] = useState<DiaperData['kind']>('wet');
  const [color, setColor] = useState<DiaperData['color']>();
  const [consistency, setConsistency] = useState<DiaperData['consistency']>();
  const [size, setSize] = useState<DiaperData['size']>();
  const [rash, setRash] = useState(false);
  const [cream, setCream] = useState(false);
  const [blowout, setBlowout] = useState(false);
  const [time, setTime] = useState(() => Date.now());
  const [notes, setNotes] = useState('');
  const [meta, setMeta] = useState<{ createdBy: string; updatedBy: string; updatedAt: number } | null>(null);

  useEffect(() => {
    if (!id) return;
    getEntry(db, id).then((e) => {
      if (!e || e.type !== 'diaper') return;
      setKind(e.data.kind);
      setColor(e.data.color);
      setConsistency(e.data.consistency);
      setSize(e.data.size);
      setRash(!!e.data.rash);
      setCream(!!e.data.cream);
      setBlowout(!!e.data.blowout);
      setTime(e.startTime);
      setNotes(e.notes ?? '');
      loadPhotos(e.data);
      setMeta({ createdBy: e.createdBy, updatedBy: e.updatedBy, updatedAt: e.updatedAt });
    });
  }, [db, id, loadPhotos]);

  const dirty = kind === 'dirty' || kind === 'both';
  const warn = dirty && (color === 'black' || color === 'red' || color === 'white');

  const save = async () => {
    const data: DiaperData = {
      kind,
      ...(dirty ? { color, consistency, size } : {}),
      rash: rash || undefined,
      cream: cream || undefined,
      blowout: blowout || undefined,
    };
    const undo = id
      ? await editEntry(db, id, { startTime: time, endTime: null, notes, data: pics.add(data) }, me)
      : await logEntry(db, { babyId: baby.id, type: 'diaper', startTime: time, notes, data: pics.add(data) }, me);
    pics.saved();
    saved(id ? 'Diaper updated' : 'Diaper logged', undo);
    router.back();
  };

  const onFg = dark ? '#0E0A08' : '#FFFFFF';

  return (
    <Sheet title={id ? 'Edit diaper' : 'Diaper'} icon="diaper" color={k.ink} tile={k.tile} onSave={save}>
      <SheetBaby />
      <Row gap={8}>
        {KINDS.map((o) => {
          const on = o.value === kind;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setKind(o.value);
              }}
              style={{ flex: 1, minHeight: 84, borderRadius: 20, backgroundColor: on ? k.icon : k.tile, alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Icon name="diaper" size={26} color={on ? onFg : k.ink} />
              <T size={15} weight="800" color={on ? onFg : k.ink}>
                {o.label}
              </T>
            </Pressable>
          );
        })}
      </Row>
      <Button label={`Save ${KINDS.find((o) => o.value === kind)?.label.toLowerCase()} diaper`} big color={k.icon} textColor={onFg} onPress={save} />

      {dirty ? (
        <Card style={{ gap: 14 }}>
          <View style={{ gap: 10 }}>
            <SectionLabel>Color{color ? ` · ${COLORS.find((x) => x.value === color)?.label}` : ''}</SectionLabel>
            <Row gap={6}>
              {COLORS.map((o) => {
                const on = o.value === color;
                return (
                  <Pressable
                    key={o.value}
                    accessibilityRole="button"
                    accessibilityLabel={o.label}
                    accessibilityState={{ selected: on }}
                    onPress={() => setColor(on ? undefined : o.value)}
                    style={{ flex: 1, height: 48, borderRadius: 24, backgroundColor: o.hex, borderWidth: 3, borderColor: on ? c.ink : 'transparent' }}
                  />
                );
              })}
            </Row>
            {warn ? (
              <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: 10, backgroundColor: c.dangerSoft, borderRadius: 14, padding: 12 }}>
                <Icon name="info" size={18} color={dark ? c.ink : '#6E1E18'} />
                <T size={13} color={dark ? c.ink : '#6E1E18'} style={{ flex: 1 }}>
                  Red, black or white/gray stool can need attention. Contact your pediatrician. General information only, not medical advice.
                </T>
              </View>
            ) : null}
          </View>
          <View style={{ gap: 8 }}>
            <SectionLabel>Consistency</SectionLabel>
            <ChipGroup options={CONSISTENCY} value={consistency} onChange={setConsistency} color={k.icon} />
          </View>
          <View style={{ gap: 8 }}>
            <SectionLabel>Size</SectionLabel>
            <ChipGroup options={SIZES} value={size} onChange={setSize} color={k.icon} />
          </View>
        </Card>
      ) : null}

      <Card style={{ paddingVertical: 2 }}>
        <ToggleRow label="Diaper rash" value={rash} onChange={setRash} color={k.icon} />
        <ToggleRow label="Cream applied" value={cream} onChange={setCream} color={k.icon} />
        <ToggleRow label="Leak / blowout" value={blowout} onChange={setBlowout} color={k.icon} />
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
            Alert.alert('Delete this diaper?', 'This removes it from the timeline.', [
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
