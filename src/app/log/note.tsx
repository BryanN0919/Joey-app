import { useState } from 'react';
import { Card, ChipGroup } from '@/components/ui';
import { Field, LogSheet, asOptions, useLogForm } from '@/components/log';
import { TimeField } from '@/components/TimeField';
import { useNow } from '@/data/hooks';
import { NOTE_TAGS } from '@/lib/options';
import { useTheme } from '@/theme/theme';

/** S-LOG-NOTE */
export default function LogNote() {
  const k = useTheme().cat('note');
  const now = useNow(30_000);
  const [tag, setTag] = useState<string>();
  const form = useLogForm('note', (e) => setTag(e.data.tag));

  return (
    <LogSheet type="note" title="Note" form={form} canSave={!!form.notes.trim()} onSave={() => form.save({ tag }, form.id ? 'Note updated' : 'Note saved')}>
      <Field label="Tag (optional)">
        <ChipGroup options={asOptions(NOTE_TAGS)} value={tag} onChange={setTag} color={k.icon} />
      </Field>
      <Card style={{ paddingVertical: 2 }}>
        <TimeField label="Time" value={form.time} onChange={form.setTime} maximum={now + 60_000} last />
      </Card>
    </LogSheet>
  );
}
