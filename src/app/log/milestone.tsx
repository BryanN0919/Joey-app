import { useEffect, useState } from 'react';
import { Button, Card, ChipGroup, Chip } from '@/components/ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Field, LogSheet, useLogForm } from '@/components/log';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { playMilestoneSound, preloadMilestoneSound } from '@/components/sounds';
import { celebrate } from '@/data/celebrate';
import { useLiveQuery, useNow } from '@/data/hooks';
import { entriesOfType } from '@/data/repo';
import type { MilestoneCategory } from '@/data/types';
import { MILESTONES, MILESTONE_CATEGORIES } from '@/lib/options';
import { useTheme } from '@/theme/theme';

/** S-LOG-MILESTONE */
export default function LogMilestone() {
  const k = useTheme().cat('milestone');
  const router = useRouter();
  const now = useNow(30_000);
  const [category, setCategory] = useState<MilestoneCategory>('motor');
  const [name, setName] = useState('');
  const form = useLogForm('milestone', (e) => {
    setCategory(e.data.category);
    setName(e.data.name);
  });
  const logged = useLiveQuery((d) => entriesOfType(d, form.baby.id, 'milestone'), ['entries'], [form.baby.id]) ?? [];
  const reached = new Set(logged.map((e) => e.data.name));
  useEffect(() => {
    if (!form.id) preloadMilestoneSound(); // ready to play the moment Save is tapped
  }, [form.id]);

  return (
    <LogSheet
      type="milestone"
      title="Milestone"
      form={form}
      canSave={!!name.trim()}
      onSave={async () => {
        const isNew = !form.id;
        const saved = await form.save({ name: name.trim(), category }, isNew ? `🎉 ${name.trim()}!` : 'Milestone updated');
        if (!saved || !isNew) return;
        celebrate(); // Joey cheers when Home is back on screen
        // A ta-da as the sheet closes. Quiet in Night Mode, when Celebration sounds is off, or on silent.
        if (form.settings.sounds && !form.settings.nightMode) playMilestoneSound();
      }}
    >
      <Field label="Type">
        <ChipGroup allowNone={false} options={MILESTONE_CATEGORIES} value={category} onChange={(v) => v && setCategory(v)} color={k.icon} />
      </Field>
      <Field label="Pick one">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {MILESTONES[category].map((m) => (
            <Chip key={m} label={reached.has(m) ? `✓ ${m}` : m} selected={name === m} onPress={() => setName(name === m ? '' : m)} color={k.icon} />
          ))}
        </View>
      </Field>
      <TextField label="Or write your own" value={name} onChangeText={setName} placeholder="What happened?" maxLength={100} />
      <Card style={{ paddingVertical: 2 }}>
        <TimeField label="Date" mode="date" value={form.time} onChange={form.setTime} maximum={now + 60_000} last />
      </Card>
      {form.id ? <Button label="Share as a card" icon="share" variant="outline" color={k.ink} onPress={() => router.push({ pathname: '/milestone-card', params: { id: form.id! } })} /> : null}
    </LogSheet>
  );
}
