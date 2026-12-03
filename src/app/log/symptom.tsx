import { useState } from 'react';
import { Card, ChipGroup } from '@/components/ui';
import { Field, LogSheet, MultiChips, asOptions, useLogForm } from '@/components/log';
import { TimeField } from '@/components/TimeField';
import { useNow } from '@/data/hooks';
import type { Severity } from '@/data/types';
import { SEVERITY, SYMPTOMS } from '@/lib/options';
import { useTheme } from '@/theme/theme';

/** S-LOG-SYMPTOM */
export default function LogSymptom() {
  const k = useTheme().cat('symptom');
  const now = useNow(30_000);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [severity, setSeverity] = useState<Severity>();
  const form = useLogForm('symptom', (e) => {
    setSymptoms(e.data.symptoms);
    setSeverity(e.data.severity);
  });

  return (
    <LogSheet type="symptom" title="Symptom" form={form} canSave={symptoms.length > 0} onSave={() => form.save({ symptoms, severity }, form.id ? 'Symptom updated' : 'Symptom logged')}>
      <Field label="Symptoms">
        <MultiChips options={asOptions(SYMPTOMS)} value={symptoms} onChange={setSymptoms} color={k.icon} />
      </Field>
      <Field label="Severity">
        <ChipGroup options={SEVERITY} value={severity} onChange={setSeverity} color={k.icon} />
      </Field>
      <Card style={{ paddingVertical: 2 }}>
        <TimeField label="Time" value={form.time} onChange={form.setTime} maximum={now + 60_000} last />
      </Card>
    </LogSheet>
  );
}
