import { useState } from 'react';
import { Card, ChipGroup, Row, Segmented, Stepper, T } from '@/components/ui';
import { Field, LogSheet, useLogForm } from '@/components/log';
import { SimpleTimer } from '@/components/SimpleTimer';
import { TimeField } from '@/components/TimeField';
import { finishTimer, undoFinishedTimer } from '@/data/actions';
import { useApp } from '@/data/AppState';
import { useNow } from '@/data/hooks';
import type { PumpData } from '@/data/types';
import { DESTINATIONS } from '@/lib/options';
import { formatAmount } from '@/lib/summary';
import { MIN } from '@/lib/time';
import { useTheme } from '@/theme/theme';

/** S-LOG-PUMP. The milk stash (with expiry dates) is a later build; the destination is saved now. */
export default function LogPump() {
  const { settings, timer } = useApp();
  const { c, cat } = useTheme();
  const k = cat('pump');
  const now = useNow(30_000);
  const t = timer('pump');
  const [unit, setUnit] = useState<PumpData['unit']>(settings.units);
  const [left, setLeft] = useState(0);
  const [right, setRight] = useState(0);
  const [minutes, setMinutes] = useState(15);
  const [destination, setDestination] = useState<PumpData['destination']>();
  const form = useLogForm('pump', (e) => {
    setUnit(e.data.unit);
    setLeft(e.data.leftAmount);
    setRight(e.data.rightAmount);
    setDestination(e.data.destination);
    setMinutes(e.endTime ? Math.round((e.endTime - e.startTime) / MIN) : 0);
  });
  const [mode, setMode] = useState<'timer' | 'manual'>(form.id || form.manual ? 'manual' : 'timer');

  const step = unit === 'oz' ? 0.5 : 10;
  const less = (n: number) => Math.max(0, n - step);
  const data: PumpData = { leftAmount: left, rightAmount: right, unit, destination };
  const text = `${form.id ? 'Pumping updated' : 'Pumping logged'} · ${formatAmount(left + right, unit)}`;
  const save = () =>
    mode === 'timer' && t
      ? form.finish(async () => {
          const entryId = await finishTimer(form.db, t, form.me, { type: 'pump', data: form.photos.length ? { ...data, photos: form.photos } : data }, form.notes);
          return () => undoFinishedTimer(form.db, entryId, t, form.me);
        }, text)
      : form.save(data, text, { endTime: minutes ? form.time + minutes * MIN : null });

  const line = { justifyContent: 'space-between' as const, minHeight: 56, borderBottomWidth: 1, borderBottomColor: c.line };
  return (
    <LogSheet type="pump" title="Pumping" form={form} canSave={mode === 'timer' ? !!t : left + right > 0} saveLabel={mode === 'timer' ? 'Finish & save' : 'Save'} onSave={save}>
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
      {mode === 'timer' ? (
        <SimpleTimer type="pump" timer={t} />
      ) : (
        <Card style={{ paddingVertical: 2 }}>
          <TimeField label="Started" value={form.time} onChange={form.setTime} maximum={now + 60_000} />
          <Row style={{ justifyContent: 'space-between', minHeight: 56 }}>
            <T size={15}>Length</T>
            <Stepper value={`${minutes} min`} label="minutes" color={k.ink} onMinus={() => setMinutes((m) => Math.max(0, m - 1))} onPlus={() => setMinutes((m) => m + 1)} />
          </Row>
        </Card>
      )}
      <Card style={{ paddingVertical: 2 }}>
        <Row style={line}>
          <T size={15}>Left</T>
          <Stepper value={formatAmount(left, unit)} label="left amount" color={k.ink} onMinus={() => setLeft(less)} onPlus={() => setLeft((n) => n + step)} />
        </Row>
        <Row style={line}>
          <T size={15}>Right</T>
          <Stepper value={formatAmount(right, unit)} label="right amount" color={k.ink} onMinus={() => setRight(less)} onPlus={() => setRight((n) => n + step)} />
        </Row>
        <Row style={{ justifyContent: 'space-between', minHeight: 48 }}>
          <T size={15} muted>
            Total
          </T>
          <T size={15} weight="800">
            {formatAmount(left + right, unit)}
          </T>
        </Row>
      </Card>
      <Field label="Where it went">
        <ChipGroup options={DESTINATIONS} value={destination} onChange={setDestination} color={k.icon} />
      </Field>
    </LogSheet>
  );
}
