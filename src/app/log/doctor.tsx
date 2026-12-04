import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Card, ChipGroup, ToggleRow } from '@/components/ui';
import { Field, LogSheet, MultiChips, asOptions, useLogForm } from '@/components/log';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { useNow } from '@/data/hooks';
import type { DoctorData } from '@/data/types';
import { VACCINES, VISITS } from '@/lib/options';
import { DAY, parseISODate, toISODate } from '@/lib/time';
import { useTheme } from '@/theme/theme';

/** S-LOG-DOCTOR */
export default function LogDoctor() {
  const router = useRouter();
  const k = useTheme().cat('doctor');
  const now = useNow(30_000);
  const [visitType, setVisitType] = useState<DoctorData['visitType']>('well');
  const [provider, setProvider] = useState('');
  const [vaccines, setVaccines] = useState<string[]>([]);
  const [followUp, setFollowUp] = useState<number | null>(null);
  const form = useLogForm('doctor', (e) => {
    setVisitType(e.data.visitType);
    setProvider(e.data.provider ?? '');
    setVaccines(e.data.vaccines ?? []);
    setFollowUp(e.data.followUpDate ? (parseISODate(e.data.followUpDate)?.getTime() ?? null) : null);
  });

  /** A new or moved follow-up date: offer a reminder for it (S-REM-02, prefilled). */
  const followUpAction = () => {
    if (followUp === null || form.entry?.data.followUpDate === toISODate(new Date(followUp))) return undefined;
    const at = new Date(followUp);
    at.setHours(9, 0, 0, 0);
    if (at.getTime() <= Date.now()) return undefined;
    const title = provider.trim() ? `Follow-up with ${provider.trim()}` : 'Follow-up visit';
    return { actionLabel: 'Remind me', onAction: () => router.push({ pathname: '/reminders/edit', params: { type: 'appointment', title, at: String(at.getTime()) } }) };
  };

  const save = () =>
    form.save(
      {
        visitType,
        provider: provider.trim() || undefined,
        vaccines: vaccines.length ? vaccines : undefined,
        followUpDate: followUp ? toISODate(new Date(followUp)) : undefined,
      },
      form.id ? 'Visit updated' : 'Visit logged',
      { action: followUpAction() ?? (form.id ? undefined : { actionLabel: 'Add measurements', onAction: () => router.push({ pathname: '/log/growth', params: { at: 'doctor', time: String(form.time) } }) }) },
    );

  return (
    <LogSheet type="doctor" title="Doctor visit" form={form} onSave={save}>
      <Field label="Type">
        <ChipGroup allowNone={false} options={VISITS} value={visitType} onChange={(v) => v && setVisitType(v)} color={k.icon} />
      </Field>
      <TextField label="Provider (optional)" value={provider} onChangeText={setProvider} placeholder="Name or clinic" maxLength={100} />
      <Field label="Vaccines given">
        <MultiChips options={asOptions(VACCINES)} value={vaccines} onChange={setVaccines} color={k.icon} />
      </Field>
      <Card style={{ paddingVertical: 2 }}>
        <TimeField label="Visit" value={form.time} onChange={form.setTime} maximum={now + 60_000} />
        <ToggleRow label="Follow-up date" value={followUp !== null} onChange={(on) => setFollowUp(on ? now + 14 * DAY : null)} color={k.icon} last={followUp === null} />
        {followUp !== null ? <TimeField label="Follow-up" mode="date" value={followUp} onChange={setFollowUp} last /> : null}
      </Card>
    </LogSheet>
  );
}
