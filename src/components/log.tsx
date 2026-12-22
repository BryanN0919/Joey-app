import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { editEntry, logEntry, type Undo } from '@/data/actions';
import { deleteEntry, getEntry } from '@/data/repo';
import { deletePhotos } from '@/data/photos';
import type { Entry, EntryDataMap, EntryType } from '@/data/types';
import { formatClock } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { SheetBaby } from './BabyPicker';
import { Icon } from './Icon';
import { PhotoField } from './PhotoField';
import { useSaved } from './Toast';
import { Button, Chip, LoggedBy, NotesField, SectionLabel, Sheet, T } from './ui';

/** State every log sheet shares: time, notes, loading an entry to edit, saving and deleting. */
export function useLogForm<T extends EntryType>(type: T, load: (e: Entry<T>) => void) {
  const { id, manual } = useLocalSearchParams<{ id?: string; manual?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const saved = useSaved();
  const baby = useBaby();
  const { id: me, name: myName } = useMe();
  const { settings } = useApp();
  const [time, setTime] = useState(() => Date.now());
  const [notes, setNotes] = useState('');
  /** Photos on any entry type, kept in its data as `photos`. */
  const [photos, setPhotos] = useState<string[]>([]);
  const savedPhotos = useRef<string[]>([]);
  const [entry, setEntry] = useState<Entry<T> | null>(null);
  const busy = useRef(false);
  const loadRef = useRef(load);

  useEffect(() => {
    if (!id) return;
    getEntry(db, id).then((e) => {
      if (!e || e.type !== type) return;
      const mine = e as unknown as Entry<T>;
      setTime(mine.startTime);
      setNotes(mine.notes ?? '');
      const kept = (mine.data as { photos?: string[] }).photos ?? [];
      setPhotos(kept);
      savedPhotos.current = kept;
      loadRef.current(mine);
      setEntry(mine);
    });
  }, [db, id, type]);

  /**
   * Runs once even if Save is tapped twice, then closes the sheet with a soft haptic, a check and
   * Undo. `write` returns the Undo for what it did (or nothing when there's nothing to undo).
   */
  const finish = async (write: () => Promise<Undo | void>, text: string, action?: { actionLabel: string; onAction: () => void }): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    let undo: Undo | void;
    try {
      undo = await write();
    } catch (err) {
      busy.current = false;
      console.warn('[joey] save failed', err);
      Alert.alert("That didn't save", 'Please try again.');
      return false;
    }
    saved(text, undo || null, action);
    router.back();
    return true;
  };

  const save = (data: EntryDataMap[T], text: string, opts: { startTime?: number; endTime?: number | null; action?: { actionLabel: string; onAction: () => void } } = {}) => {
    const withPhotos = (photos.length ? { ...data, photos } : data) as EntryDataMap[T];
    const row = { startTime: opts.startTime ?? time, endTime: opts.endTime ?? null, notes, data: withPhotos };
    const removed = savedPhotos.current.filter((p) => !photos.includes(p));
    return finish(() => (id ? editEntry(db, id, row, me) : logEntry(db, { babyId: baby.id, type, ...row }, me)), text, opts.action).then((ok) => {
      if (ok && removed.length) deletePhotos(removed); // only once the change is saved
      return ok;
    });
  };

  const remove = () =>
    Alert.alert('Delete this entry?', 'This removes it from the timeline.', [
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

  /** False while the entry being edited is still loading, so defaults can't be saved over it. */
  const ready = !id || !!entry;
  return { id, manual: !!manual, db, baby, me, myName, settings, time, setTime, notes, setNotes, photos, setPhotos, entry, ready, finish, save, remove };
}

type LogForm = Pick<ReturnType<typeof useLogForm>, 'id' | 'myName' | 'settings' | 'notes' | 'setNotes' | 'ready' | 'remove'> & {
  photos?: string[];
  setPhotos?: (p: string[]) => void;
  entry: { createdBy: string; updatedBy: string; updatedAt: number } | null;
};

/** The sheet around every log form: title, big Save button, notes, who logged it, and Delete when editing. */
export function LogSheet({
  type,
  title,
  form,
  onSave,
  canSave = true,
  saveLabel = 'Save',
  notes = true,
  children,
}: {
  type: EntryType;
  title: string;
  form: LogForm;
  onSave?: () => void;
  canSave?: boolean;
  saveLabel?: string;
  notes?: boolean;
  children: ReactNode;
}) {
  const { c, cat, dark } = useTheme();
  const k = cat(type);
  const { entry } = form;
  const disabled = !canSave || !form.ready;
  return (
    <Sheet title={form.id ? `Edit ${title.toLowerCase()}` : title} icon={type} color={k.ink} tile={k.tile} onSave={onSave} saveDisabled={disabled}>
      <SheetBaby />
      {children}
      {form.photos && form.setPhotos ? <PhotoField value={form.photos} onChange={form.setPhotos} color={k.ink} /> : null}
      {notes ? <NotesField value={form.notes} onChange={form.setNotes} /> : null}
      {onSave ? <Button label={saveLabel} big color={k.icon} textColor={dark ? '#0E0A08' : '#FFFFFF'} disabled={disabled} onPress={onSave} /> : null}
      <LoggedBy
        name={entry?.createdBy ?? form.myName}
        extra={entry && entry.updatedBy !== entry.createdBy ? `last edited by ${entry.updatedBy} at ${formatClock(entry.updatedAt, form.settings.use24h)}` : undefined}
      />
      {form.id ? <Button label="Delete entry" icon="trash" variant="outline" color={c.danger} onPress={form.remove} /> : null}
    </Sheet>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <SectionLabel>{label}</SectionLabel>
      {children}
    </View>
  );
}

export function toggle<V>(list: V[], v: V): V[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** Chips where any number can be on. */
export function MultiChips<V extends string>({ options, value, onChange, color }: { options: { value: V; label: string }[]; value: V[]; onChange: (v: V[]) => void; color: string }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} color={color} selected={value.includes(o.value)} onPress={() => onChange(toggle(value, o.value))} />
      ))}
    </View>
  );
}

export const asOptions = (labels: string[]) => labels.map((l) => ({ value: l, label: l }));

/** Coloured tip. Always carries the disclaimer, because it is guidance. */
export function Tip({ tone, children }: { tone: 'danger' | 'warn' | 'ok'; children: string }) {
  const { c, dark } = useTheme();
  const bg = { danger: c.dangerSoft, warn: c.warnSoft, ok: c.successSoft }[tone];
  const fg = dark ? c.ink : { danger: '#6E1E18', warn: c.warnInk, ok: '#1E5B26' }[tone];
  return (
    <View accessibilityRole={tone === 'ok' ? undefined : 'alert'} style={{ flexDirection: 'row', gap: 10, backgroundColor: bg, borderRadius: 14, padding: 12 }}>
      <Icon name="info" size={18} color={fg} />
      <T size={13} color={fg} style={{ flex: 1 }}>
        {`${children} General information only, not medical advice.`}
      </T>
    </View>
  );
}
