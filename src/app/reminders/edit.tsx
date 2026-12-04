import { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Field } from '@/components/log';
import { REMINDER_LOOK } from '@/components/reminderLook';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { useToast } from '@/components/Toast';
import { Button, Card, Chip, ChipGroup, IconButton, Row, Segmented, Sheet, Stepper, T, ToggleRow } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { useLiveQuery, useNow } from '@/data/hooks';
import { askForNotifications } from '@/data/notifications';
import { deleteReminder, entriesOfType, getCaregivers, getReminders, saveReminder } from '@/data/repo';
import type { MedicineData, ReminderData, ReminderType } from '@/data/types';
import { hhmmToTime, timeToHhmm } from '@/lib/clock';
import { savedMedicines } from '@/lib/health';
import { canEdit, canLog } from '@/lib/permissions';
import { REMINDER_LABELS } from '@/lib/reminders';
import { HOUR } from '@/lib/time';
import { parseNumber } from '@/lib/units';
import { useTheme } from '@/theme/theme';

const TYPES = (Object.keys(REMINDER_LABELS) as ReminderType[]).map((value) => ({ value, label: REMINDER_LABELS[value] }));
const UNITS: MedicineData['unit'][] = ['ml', 'mg', 'drops', 'tablet', 'IU'];
const DAYS = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ');
const LEADS = [0, 5, 10, 15, 20, 30];
/** Types that can count from the last log instead of set times. */
const COUNTS: Partial<Record<ReminderType, string>> = { feed: 'feed', diaper: 'diaper', pump: 'session', medicine: 'dose' };
const DEFAULT_EVERY: Partial<Record<ReminderType, number>> = { feed: 3, diaper: 3, pump: 3, medicine: 6 };

type Mode = 'after' | 'times' | 'once';

/**
 * S-REM-02 Create or edit a reminder. Opened from the list, or prefilled from a medicine or doctor
 * entry: ?type=medicine&name=&dose=&unit=&every= or ?type=appointment&title=&at=.
 */
export default function EditReminder() {
  const params = useLocalSearchParams<{ id?: string; type?: ReminderType; name?: string; dose?: string; unit?: string; every?: string; title?: string; at?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const toast = useToast();
  const { babies } = useApp();
  const shown = useBaby();
  const me = useMe();
  const { c, cat, dark } = useTheme();
  const now = useNow(30_000);

  const [babyId, setBabyId] = useState(shown.id);
  const [type, setType] = useState<ReminderType>(params.type && params.type in REMINDER_LABELS ? params.type : 'feed');
  const [mode, setMode] = useState<Mode>(params.type === 'appointment' ? 'once' : 'after');
  const [every, setEvery] = useState(Number(params.every) || DEFAULT_EVERY[type] || 3);
  const [times, setTimes] = useState<string[]>(['08:00']);
  const [days, setDays] = useState<number[]>([]);
  const [at, setAt] = useState(() => Number(params.at) || Date.now() + HOUR);
  const [lead, setLead] = useState(10);
  const [title, setTitle] = useState(params.title ?? '');
  const [medName, setMedName] = useState(params.name ?? '');
  const [dose, setDose] = useState(params.dose ?? '');
  const [unit, setUnit] = useState<MedicineData['unit']>(UNITS.includes(params.unit as MedicineData['unit']) ? (params.unit as MedicineData['unit']) : 'ml');
  const [recipients, setRecipients] = useState<string[]>([]);
  const [loud, setLoud] = useState<boolean | null>(null); // null = the type's default
  const [createdById, setCreatedById] = useState(me.id);
  const [loaded, setLoaded] = useState(!params.id);
  const busy = useRef(false);

  const caregivers = useLiveQuery((d) => getCaregivers(d, me.familyId), ['family'], [me.familyId]) ?? [];
  const doses = useLiveQuery((d) => entriesOfType(d, babyId, 'medicine'), ['entries'], [babyId]) ?? [];
  const saved = savedMedicines(doses);

  useEffect(() => {
    if (!params.id) return;
    getReminders(db).then((list) => {
      const r = list.find((x) => x.id === params.id);
      if (!r) return router.back();
      const d = r.data;
      setBabyId(r.babyId);
      setType(r.type);
      setMode(d.times?.length ? 'times' : d.at !== undefined ? 'once' : 'after');
      if (d.every) setEvery(d.every);
      if (d.times?.length) setTimes(d.times);
      setDays(d.days ?? []);
      if (d.at !== undefined) setAt(d.at);
      if (d.lead !== undefined) setLead(d.lead);
      setTitle(d.title ?? '');
      if (d.medicine) {
        setMedName(d.medicine.name);
        setDose(String(d.medicine.dose));
        setUnit(d.medicine.unit);
      }
      setRecipients(r.recipients);
      setLoud(d.loud ?? null);
      setCreatedById(r.createdById);
      setLoaded(true);
    });
  }, [db, params.id, router]);

  const pickType = (t: ReminderType) => {
    setType(t);
    if (DEFAULT_EVERY[t]) setEvery(DEFAULT_EVERY[t]!);
    setMode(t === 'appointment' ? 'once' : t === 'custom' ? 'times' : 'after');
  };

  const look = REMINDER_LOOK[type];
  const k = cat(look.color);
  const allowed = params.id ? canEdit(me, createdById) : canLog(me);
  const amount = parseNumber(dose);
  const defaultLoud = type === 'medicine';
  const isLoud = loud ?? defaultLoud;
  const modes: { value: Mode; label: string }[] = COUNTS[type]
    ? [
        { value: 'after', label: `After last ${COUNTS[type]}` },
        { value: 'times', label: 'Set times' },
      ]
    : type === 'custom'
      ? [
          { value: 'times', label: 'Daily' },
          { value: 'once', label: 'Once' },
        ]
      : [];

  const problem = (() => {
    if (!allowed) return 'Only the person who made it, or someone with full access, can change it.';
    if (type === 'medicine' && !medName.trim()) return 'Enter the medicine';
    if (type === 'medicine' && !amount) return 'Enter the dose';
    if ((type === 'appointment' || type === 'custom') && !title.trim()) return 'Give it a name';
    if (mode === 'once' && at <= now) return 'Pick a time in the future';
    return null;
  })();

  const build = (): ReminderData => {
    const d: ReminderData = {};
    if (type === 'appointment' || type === 'custom') d.title = title.trim();
    if (type === 'medicine') d.medicine = { name: medName.trim(), dose: amount ?? 0, unit };
    if (type === 'nap') d.lead = lead;
    else if (mode === 'after') d.every = every;
    else if (mode === 'times') {
      d.times = [...new Set(times)].sort();
      if (days.length && days.length < 7) d.days = [...days].sort();
    } else d.at = at;
    if (loud !== null && loud !== defaultLoud) d.loud = loud;
    return d;
  };

  const save = async () => {
    if (problem || busy.current) return;
    busy.current = true;
    try {
      await saveReminder(db, { id: params.id, babyId, type, data: build(), recipients, enabled: true }, me.id);
    } catch (err) {
      busy.current = false;
      console.warn('[joey] saving reminder failed', err);
      Alert.alert("That didn't save", 'Please try again.');
      return;
    }
    // The first reminder is the moment to ask (spec S-ONB-08), not app start.
    const permission = await askForNotifications().catch(() => 'denied' as const);
    toast({ text: permission === 'granted' ? 'Reminder saved' : 'Saved. Turn on notifications to get it.' });
    router.back();
  };

  const remove = () =>
    Alert.alert('Delete this reminder?', 'It stops on every phone in the family.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (params.id) await deleteReminder(db, params.id);
          router.back();
        },
      },
    ]);

  const toggleRecipient = (id: string) => {
    const next = recipients.includes(id) ? recipients.filter((x) => x !== id) : [...recipients, id];
    setRecipients(next.length === caregivers.length ? [] : next);
  };

  const ink = dark ? '#0E0A08' : '#FFFFFF';

  return (
    <Sheet
      title={params.id ? 'Edit reminder' : 'New reminder'}
      icon={look.icon}
      color={k.ink}
      tile={k.tile}
      onSave={save}
      saveDisabled={!!problem || !loaded}
    >
      {babies.length > 1 ? (
        <View accessibilityLabel="Which baby?" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
          {babies.map((b) => (
            <Chip key={b.id} label={b.name} selected={b.id === babyId} onPress={() => setBabyId(b.id)} color={c.primary} />
          ))}
        </View>
      ) : null}

      {params.id ? null : (
        <Field label="Remind me about">
          <ChipGroup allowNone={false} options={TYPES} value={type} onChange={(v) => v && pickType(v)} color={k.icon} />
        </Field>
      )}

      {type === 'medicine' ? (
        <>
          {saved.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {saved.map((m) => (
                <Chip
                  key={m.name}
                  label={m.name}
                  selected={m.name.toLowerCase() === medName.trim().toLowerCase()}
                  onPress={() => {
                    setMedName(m.name);
                    setDose(String(m.dose));
                    setUnit(m.unit);
                    if (m.minHours) setEvery(m.minHours);
                  }}
                  color={k.icon}
                />
              ))}
            </View>
          ) : null}
          <TextField label="Medicine or vitamin" value={medName} onChangeText={setMedName} placeholder="Name on the label" maxLength={100} />
          <TextField label="Dose" value={dose} onChangeText={setDose} keyboardType="decimal-pad" placeholder="Logged when you tap Mark given" maxLength={7} error={dose.trim() && !amount ? 'Enter a number above zero' : null} />
          <ChipGroup allowNone={false} options={UNITS.map((u) => ({ value: u, label: u }))} value={unit} onChange={(v) => v && setUnit(v)} color={k.icon} />
        </>
      ) : null}

      {type === 'appointment' || type === 'custom' ? (
        <TextField label={type === 'appointment' ? 'What' : 'Reminder'} value={title} onChangeText={setTitle} placeholder={type === 'appointment' ? 'Follow-up visit, vaccines…' : 'Vitamin D drops, bath…'} maxLength={80} />
      ) : null}

      {modes.length ? <Segmented options={modes} value={mode} onChange={setMode} /> : null}

      {type === 'nap' ? (
        <Field label="How early">
          <ChipGroup allowNone={false} options={LEADS.map((m) => ({ value: String(m), label: m ? `${m} min before` : 'When it opens' }))} value={String(lead)} onChange={(v) => v && setLead(Number(v))} color={k.icon} />
          <T size={13} muted>
            Counts from when the baby last woke, using an age-based nap window. Paused while a sleep timer runs. General information only, not medical advice.
          </T>
        </Field>
      ) : mode === 'after' ? (
        <Card style={{ gap: 6 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={15}>{`Hours after the last ${COUNTS[type] ?? 'entry'}`}</T>
            <Stepper value={`${every}h`} label="hours" color={k.icon} onMinus={() => setEvery((h) => Math.max(0.5, h - 0.5))} onPlus={() => setEvery((h) => Math.min(48, h + 0.5))} />
          </Row>
          <T size={13} muted>
            {type === 'medicine'
              ? 'Use the gap on the label or from your doctor. Counts doses from every caregiver once their phones have synced. General information only, not medical advice.'
              : 'Moves on its own whenever anyone logs one.'}
          </T>
        </Card>
      ) : mode === 'times' ? (
        <>
          <Card style={{ paddingVertical: 2 }}>
            {times.map((t, i) => (
              <Row key={i} gap={4}>
                <View style={{ flex: 1 }}>
                  <TimeField label={times.length > 1 ? `Time ${i + 1}` : 'Time'} mode="time" value={hhmmToTime(t)} onChange={(v) => setTimes((list) => list.map((x, j) => (j === i ? timeToHhmm(v) : x)))} last={i === times.length - 1} />
                </View>
                {times.length > 1 ? <IconButton icon="close" label={`Remove time ${i + 1}`} onPress={() => setTimes((list) => list.filter((_, j) => j !== i))} /> : null}
              </Row>
            ))}
          </Card>
          {times.length < 8 ? <Button label="Add a time" icon="plus" variant="outline" onPress={() => setTimes((list) => [...list, list[list.length - 1] ?? '08:00'])} /> : null}
          <Field label="Days">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {DAYS.map((name, n) => (
                <Chip key={name} label={name} selected={!days.length || days.includes(n)} onPress={() => setDays((list) => (list.length ? (list.includes(n) ? list.filter((x) => x !== n) : [...list, n]) : DAYS.map((_, j) => j).filter((j) => j !== n)))} color={k.icon} />
              ))}
            </View>
          </Field>
        </>
      ) : (
        <Card style={{ paddingVertical: 2 }}>
          <TimeField label="When" value={at} onChange={setAt} last />
        </Card>
      )}

      {caregivers.length > 1 ? (
        <Field label="Who gets it">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="Everyone" selected={!recipients.length} onPress={() => setRecipients([])} color={c.primary} />
            {caregivers.map((p) => (
              <Chip key={p.id} label={p.id === me.id ? `${p.name} (me)` : p.name} selected={recipients.includes(p.id)} onPress={() => toggleRecipient(p.id)} color={c.primary} />
            ))}
          </View>
        </Field>
      ) : null}

      <Card style={{ paddingVertical: 2 }}>
        <ToggleRow label="Come through during quiet hours" value={isLoud} onChange={setLoud} color={c.primary} last />
      </Card>

      {problem && loaded && (allowed || params.id) ? (
        <T size={13} muted style={{ textAlign: 'center' }}>
          {problem}
        </T>
      ) : null}
      <Button label="Save reminder" big color={k.icon} textColor={ink} disabled={!!problem || !loaded} onPress={save} />
      {params.id && allowed ? <Button label="Delete reminder" icon="trash" variant="outline" color={c.danger} onPress={remove} /> : null}
    </Sheet>
  );
}
