import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Alert, View } from 'react-native';
import { Card, Chip, ChipGroup, T } from '@/components/ui';
import { Field, LogSheet, Tip, asOptions, useLogForm } from '@/components/log';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { useMe } from '@/data/AppState';
import { useLiveQuery, useNow } from '@/data/hooks';
import { entriesOfType, getReminders } from '@/data/repo';
import type { MedicineData } from '@/data/types';
import { checkDose, savedMedicines } from '@/lib/health';
import { canLog } from '@/lib/permissions';
import { formatAgo, formatClock, formatShortDate, startOfDay } from '@/lib/time';
import { parseNumber } from '@/lib/units';
import { useTheme } from '@/theme/theme';

const UNITS = asOptions(['ml', 'mg', 'drops', 'tablet', 'IU']) as { value: MedicineData['unit']; label: string }[];

/** S-LOG-MED. Saving with a minimum gap offers a dose reminder. */
export default function LogMedicine() {
  const router = useRouter();
  const me = useMe();
  const k = useTheme().cat('medicine');
  const now = useNow(30_000);
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [unit, setUnit] = useState<MedicineData['unit']>('ml');
  const [gapText, setGapText] = useState<string | null>(null); // null = untouched, so the saved gap for this medicine applies
  const form = useLogForm('medicine', (e) => {
    setName(e.data.name);
    setDose(String(e.data.dose));
    setUnit(e.data.unit);
    setGapText(e.data.minHours ? String(e.data.minHours) : '');
  });
  const babyId = form.baby.id;
  const history = useLiveQuery(async (d) => ({ babyId, doses: await entriesOfType(d, babyId, 'medicine') }), ['entries'], [babyId]);
  const reminders = useLiveQuery(getReminders, ['reminders'], []);
  const doses = history?.babyId === babyId ? history.doses : undefined; // never check against a sibling's doses

  const saved = savedMedicines(doses ?? []);
  const known = saved.find((m) => m.name.toLowerCase() === name.trim().toLowerCase());
  const gap = gapText ?? (known?.minHours ? String(known.minHours) : '');
  const gapN = gap.trim() ? parseNumber(gap) : undefined;
  const minHours = gapN || undefined;
  const amount = parseNumber(dose);
  const check = checkDose(doses ?? [], name, form.time, minHours, form.id);
  const when = (t: number) => `${startOfDay(t) === startOfDay(now) ? '' : `${formatShortDate(t)}, `}${formatClock(t, form.settings.use24h)}`;

  const pick = (m: MedicineData) => {
    setName(m.name);
    setDose(String(m.dose));
    setUnit(m.unit);
    setGapText(null);
  };

  const save = () => {
    if (!amount) return;
    // A gap from the label: offer a reminder for the next dose, unless one is already set up.
    const hasReminder = (reminders ?? []).some((r) => r.type === 'medicine' && r.babyId === babyId && r.data.medicine?.name.trim().toLowerCase() === name.trim().toLowerCase());
    const action =
      !form.id && minHours && canLog(me) && !hasReminder
        ? { actionLabel: 'Remind me', onAction: () => router.push({ pathname: '/reminders/edit', params: { type: 'medicine', name: name.trim(), dose: String(amount), unit, every: String(minHours) } }) }
        : undefined;
    const write = () => form.save({ name: name.trim(), dose: amount, unit, minHours }, form.id ? 'Medicine updated' : `${name.trim()} logged`, { action });
    if (!check.tooSoon) return write();
    Alert.alert('Less than the minimum time between doses', `Another dose of ${name.trim()} is logged within ${minHours} hours of this one. Check before giving more.`, [
      { text: 'Go back', style: 'cancel' },
      { text: 'Log it anyway', style: 'destructive', onPress: write },
    ]);
  };

  return (
    <LogSheet type="medicine" title="Medicine" form={form} canSave={!!name.trim() && !!amount && gapN !== null && doses !== undefined} onSave={save}>
      {saved.length ? (
        <Field label="Saved">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {saved.map((m) => (
              <Chip key={m.name} label={m.name} selected={m === known} onPress={() => pick(m)} color={k.icon} />
            ))}
          </View>
        </Field>
      ) : null}
      <TextField label="Medicine or vitamin" value={name} onChangeText={setName} placeholder="Name on the label" maxLength={100} />
      {check.last ? (
        <Card>
          <T size={15} weight="800">{`Last dose ${formatAgo(check.last.startTime, now)}`}</T>
          <T size={14} muted>{`${check.last.data.dose} ${check.last.data.unit} at ${when(check.last.startTime)} · by ${check.last.createdBy}`}</T>
          {check.notBefore ? <T size={14} weight="800" style={{ marginTop: 4 }}>{`Next dose not before ${when(check.notBefore)}`}</T> : null}
        </Card>
      ) : null}
      {check.tooSoon ? <Tip tone="danger">{`This is less than ${minHours} hours from another dose. Check with your pediatrician or pharmacist before giving more.`}</Tip> : null}
      <TextField label="Dose" value={dose} onChangeText={setDose} keyboardType="decimal-pad" placeholder="Amount given" maxLength={7} error={dose.trim() && !amount ? 'Enter a number above zero' : null} />
      <ChipGroup allowNone={false} options={UNITS} value={unit} onChange={(v) => v && setUnit(v)} color={k.icon} />
      <TextField
        label="Minimum hours between doses (optional)"
        value={gap}
        onChangeText={setGapText}
        keyboardType="decimal-pad"
        placeholder="From the label or your doctor"
        maxLength={4}
        error={gapN === null ? 'Enter a number' : null}
      />
      <T size={12} muted>
        Counts doses from every caregiver once their phones have synced. General information only, not medical advice.
      </T>
      <Card style={{ paddingVertical: 2 }}>
        <TimeField label="Time given" value={form.time} onChange={form.setTime} maximum={now + 60_000} last />
      </Card>
    </LogSheet>
  );
}
