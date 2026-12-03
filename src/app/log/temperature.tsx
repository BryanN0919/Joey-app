import { useState } from 'react';
import { View } from 'react-native';
import { Card, ChipGroup, Row, Segmented } from '@/components/ui';
import { Field, LogSheet, Tip, useLogForm } from '@/components/log';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { useApp } from '@/data/AppState';
import { useNow } from '@/data/hooks';
import type { TemperatureData } from '@/data/types';
import { tempGuide } from '@/lib/health';
import { TEMP_METHODS } from '@/lib/options';
import { formatTemp, parseNumber, toTemp } from '@/lib/units';
import { useTheme } from '@/theme/theme';

/** S-LOG-TEMP */
export default function LogTemperature() {
  const { settings } = useApp();
  const k = useTheme().cat('temperature');
  const now = useNow(30_000);
  const [unit, setUnit] = useState<'F' | 'C'>(settings.temperature);
  const [text, setText] = useState('');
  const [method, setMethod] = useState<TemperatureData['method']>();
  const form = useLogForm('temperature', (e) => {
    setUnit(e.data.unit);
    setText(String(e.data.value));
    setMethod(e.data.method);
  });

  const value = parseNumber(text);
  const celsius = value === null ? null : toTemp(value, unit, 'C');
  const possible = celsius !== null && celsius >= 30 && celsius <= 45; // catches a missing digit or the wrong unit
  const guide = possible && value !== null ? tempGuide({ value, unit }, form.baby.birthDate, form.time) : null;

  const save = () => {
    if (value === null) return;
    form.save({ value, unit, method }, `${form.id ? 'Temperature updated' : 'Temperature logged'} · ${formatTemp(value, unit, unit)}`);
  };

  return (
    <LogSheet type="temperature" title="Temperature" form={form} canSave={possible} onSave={save}>
      <Row gap={12} style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <TextField label="Temperature" value={text} onChangeText={setText} keyboardType="decimal-pad" placeholder={unit === 'F' ? '98.6' : '37.0'} maxLength={5} autoFocus={!form.id} />
        </View>
        <View style={{ width: 130 }}>
          <Segmented
            options={[
              { value: 'F', label: '°F' },
              { value: 'C', label: '°C' },
            ]}
            value={unit}
            onChange={setUnit}
          />
        </View>
      </Row>
      {text.trim().length >= 2 && !possible ? <Tip tone="warn">Check the number and the unit.</Tip> : null}
      {guide ? <Tip tone={guide.level === 'urgent' ? 'danger' : guide.level === 'normal' ? 'ok' : 'warn'}>{guide.tip}</Tip> : null}
      <Field label="Method">
        <ChipGroup options={TEMP_METHODS} value={method} onChange={setMethod} color={k.icon} />
      </Field>
      <Card style={{ paddingVertical: 2 }}>
        <TimeField label="Time" value={form.time} onChange={form.setTime} maximum={now + 60_000} last />
      </Card>
    </LogSheet>
  );
}
