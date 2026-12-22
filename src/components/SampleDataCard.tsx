// Development only: fills in two weeks of made-up history so the insights (learned nap window,
// daily recap, pattern alerts) can be tried at once. Sample entries never sync.
import { useState } from 'react';
import { Alert } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useSaved } from '@/components/Toast';
import { Button, Card, T } from '@/components/ui';
import { useBaby, useMe } from '@/data/AppState';
import { useLiveQuery } from '@/data/hooks';
import { addSampleEntries, clearSampleEntries, countSampleEntries } from '@/data/repo';
import { SAMPLE_DAYS, sampleHistory } from '@/lib/sampleData';
import { useTheme } from '@/theme/theme';

export function SampleDataCard() {
  const db = useSQLiteContext();
  const baby = useBaby();
  const me = useMe();
  const saved = useSaved();
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const count = useLiveQuery((d) => countSampleEntries(d, baby.id), ['entries'], [baby.id]) ?? 0;

  const load = async () => {
    setBusy(true);
    try {
      if (count > 0) await clearSampleEntries(db, baby.id);
      const n = await addSampleEntries(db, baby.id, sampleHistory(baby.birthDate, Date.now()), me.id);
      saved(`Added ${n} sample entries`);
    } catch (err) {
      Alert.alert("Couldn't add sample data", String(err));
    } finally {
      setBusy(false);
    }
  };

  const clear = () =>
    Alert.alert('Clear sample data?', `Removes the ${count} sample entries for ${baby.name}. Anything you logged yourself stays.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            const n = await clearSampleEntries(db, baby.id);
            saved(`Removed ${n} sample entries`);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <Card style={{ gap: 10 }}>
      <T size={14} muted>
        {SAMPLE_DAYS} days of made-up naps, nights, feeds and diapers for {baby.name}: a steady nap rhythm, a longer night last night, a growth spurt and few wet diapers today.
        Stays on this phone and never syncs. Only in development builds.
      </T>
      {count > 0 ? (
        <T size={13} weight="700" color={c.primary}>
          {count} sample entries loaded
        </T>
      ) : null}
      <Button label={count > 0 ? 'Reload sample history' : 'Load sample history'} icon="plus" disabled={busy} onPress={load} />
      {count > 0 ? <Button label="Clear sample data" icon="trash" variant="outline" color={c.danger} disabled={busy} onPress={clear} /> : null}
    </Card>
  );
}
