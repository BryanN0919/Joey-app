import { useState } from 'react';
import { Card, ChipGroup, Row, Segmented, Stepper, T } from '@/components/ui';
import { Field, LogSheet, useLogForm } from '@/components/log';
import { SimpleTimer } from '@/components/SimpleTimer';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { finishTimer, undoFinishedTimer } from '@/data/actions';
import { useApp } from '@/data/AppState';
import { useNow } from '@/data/hooks';
import type { ActivityData, ActivityKind } from '@/data/types';
import { ACTIVITIES, activityLabel } from '@/lib/options';
import { MIN } from '@/lib/time';
import { timedActivity } from '@/lib/timer';
import { useTheme } from '@/theme/theme';

/** S-LOG-ACTIVITY */
export default function LogActivity() {
  const { timer } = useApp();
  const k = useTheme().cat('activity');
  const now = useNow(30_000);
  const t = timer('activity');
  const [kind, setKind] = useState<ActivityKind>('tummy');
  const [customName, setCustomName] = useState('');
  const [minutes, setMinutes] = useState(10);
  const form = useLogForm('activity', (e) => {
    setKind(e.data.activity);
    setCustomName(e.data.customName ?? '');
    setMinutes(e.endTime ? Math.round((e.endTime - e.startTime) / MIN) : 0);
  });
  const [mode, setMode] = useState<'timer' | 'manual'>(form.id || form.manual ? 'manual' : 'timer');

  const picked: ActivityData = { activity: kind, ...(kind === 'custom' ? { customName: customName.trim() } : {}) };
  const named = kind !== 'custom' || !!customName.trim();
  // While a timer runs, what it was started for is fixed, also when another phone started it.
  const timed = mode === 'timer' && t ? (timedActivity(t.segments) ?? picked) : null;

  const save = () =>
    timed && t
      ? form.finish(async () => {
          const entryId = await finishTimer(form.db, t, form.me, { type: 'activity', data: form.photos.length ? { ...timed, photos: form.photos } : timed }, form.notes);
          return () => undoFinishedTimer(form.db, entryId, t, form.me);
        }, `${activityLabel(timed)} saved`)
      : form.save(picked, `${activityLabel(picked)} ${form.id ? 'updated' : 'logged'}`, { endTime: minutes ? form.time + minutes * MIN : null });

  return (
    <LogSheet type="activity" title="Activity" form={form} canSave={mode === 'timer' ? !!t : named} saveLabel={mode === 'timer' ? 'Finish & save' : 'Save'} onSave={save}>
      {!form.id ? (
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'timer', label: 'Timer' },
            { value: 'manual', label: 'Manual' },
          ]}
        />
      ) : null}
      {timed ? (
        <T size={18} weight="800" style={{ textAlign: 'center' }}>
          {activityLabel(timed)}
        </T>
      ) : (
        <>
          <Field label="Activity">
            <ChipGroup allowNone={false} options={ACTIVITIES} value={kind} onChange={(v) => v && setKind(v)} color={k.icon} />
          </Field>
          {kind === 'custom' ? <TextField label="Name" value={customName} onChangeText={setCustomName} placeholder="What did you do?" maxLength={60} /> : null}
        </>
      )}
      {mode === 'timer' ? (
        <SimpleTimer type="activity" timer={t} activity={picked} disabled={!t && !named} />
      ) : (
        <Card style={{ paddingVertical: 2 }}>
          <TimeField label="Started" value={form.time} onChange={form.setTime} maximum={now + 60_000} />
          <Row style={{ justifyContent: 'space-between', minHeight: 56 }}>
            <T size={15}>Length</T>
            <Stepper value={minutes ? `${minutes} min` : 'None'} label="minutes" color={k.ink} onMinus={() => setMinutes((m) => Math.max(0, m - 1))} onPlus={() => setMinutes((m) => m + 1)} />
          </Row>
        </Card>
      )}
    </LogSheet>
  );
}
