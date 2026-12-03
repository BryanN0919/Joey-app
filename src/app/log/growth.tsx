import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Card, ChipGroup, Row } from '@/components/ui';
import { Field, LogSheet, useLogForm } from '@/components/log';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { useApp } from '@/data/AppState';
import { useNow } from '@/data/hooks';
import type { GrowthData } from '@/data/types';
import { cmFrom, cmTo, kgFromLbOz, lbOzFromKg, parseNumber, trim } from '@/lib/units';
import { useTheme } from '@/theme/theme';

/** S-LOG-GROWTH. Percentiles come with Growth Charts (insights). */
export default function LogGrowth() {
  const { at, time } = useLocalSearchParams<{ at?: string; time?: string }>();
  const { settings } = useApp();
  const k = useTheme().cat('growth');
  const now = useNow(30_000);
  const [big, setBig] = useState(''); // lb or kg
  const [oz, setOz] = useState('');
  const [length, setLength] = useState('');
  const [head, setHead] = useState('');
  const [measuredAt, setMeasuredAt] = useState<GrowthData['measuredAt']>(at === 'doctor' ? 'doctor' : 'home');
  const form = useLogForm('growth', ({ data: d }) => {
    if (d.weightKg !== undefined) {
      const w = lbOzFromKg(d.weightKg);
      setBig(settings.weight === 'kg' ? trim(d.weightKg, 2) : String(w.lb));
      setOz(settings.weight === 'kg' ? '' : String(w.oz));
    }
    if (d.lengthCm !== undefined) setLength(trim(cmTo(d.lengthCm, settings.length), 1));
    if (d.headCm !== undefined) setHead(trim(cmTo(d.headCm, settings.length), 1));
    setMeasuredAt(d.measuredAt);
  });
  // Opened from a doctor visit: use the visit's time until it's changed here.
  const [moved, setMoved] = useState(false);
  const visit = !form.id && !moved && time ? Number(time) : null;

  const read = (text: string) => (text.trim() ? parseNumber(text) : undefined); // undefined = left blank, null = not a number
  const bigN = read(big);
  const ozN = settings.weight === 'lb' ? read(oz) : undefined;
  const lengthN = read(length);
  const headN = read(head);
  const values = [bigN, ozN, lengthN, headN];
  const bad = (n: number | null | undefined) => (n === null ? 'Enter a number' : null);
  const weightKg = bigN || ozN ? (settings.weight === 'kg' ? (bigN ?? 0) : kgFromLbOz(bigN ?? 0, ozN ?? 0)) : undefined;
  const data: GrowthData = {
    weightKg,
    lengthCm: lengthN ? cmFrom(lengthN, settings.length) : undefined,
    headCm: headN ? cmFrom(headN, settings.length) : undefined,
    measuredAt,
  };
  const canSave = !values.includes(null) && (!!data.weightKg || !!data.lengthCm || !!data.headCm);

  const number = { keyboardType: 'decimal-pad' as const, placeholder: '—', maxLength: 6 };
  return (
    <LogSheet type="growth" title="Growth" form={form} canSave={canSave} onSave={() => form.save(data, form.id ? 'Growth updated' : 'Growth logged', { startTime: visit ?? undefined })}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <TextField label={`Weight (${settings.weight})`} value={big} onChangeText={setBig} error={bad(bigN)} {...number} />
        </View>
        {settings.weight === 'lb' ? (
          <View style={{ flex: 1 }}>
            <TextField label="Ounces" value={oz} onChangeText={setOz} error={bad(ozN)} {...number} />
          </View>
        ) : null}
      </Row>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <TextField label={`Length (${settings.length})`} value={length} onChangeText={setLength} error={bad(lengthN)} {...number} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label={`Head (${settings.length})`} value={head} onChangeText={setHead} error={bad(headN)} {...number} />
        </View>
      </Row>
      <Field label="Measured at">
        <ChipGroup
          options={[
            { value: 'home' as const, label: 'Home' },
            { value: 'doctor' as const, label: 'Doctor' },
          ]}
          value={measuredAt}
          onChange={setMeasuredAt}
          color={k.icon}
        />
      </Field>
      <Card style={{ paddingVertical: 2 }}>
        <TimeField
          label="Date"
          value={visit ?? form.time}
          onChange={(t) => {
            setMoved(true);
            form.setTime(t);
          }}
          maximum={now + 60_000}
          last
        />
      </Card>
    </LogSheet>
  );
}
