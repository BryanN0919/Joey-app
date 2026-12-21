import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SexPicker } from '@/components/SexPicker';
import { TextField } from '@/components/TextField';
import { TimeField } from '@/components/TimeField';
import { useToast } from '@/components/Toast';
import { Button, Card, Screen, SectionLabel, T } from '@/components/ui';
import { addBaby } from '@/data/actions';
import { useBaby } from '@/data/AppState';
import { useNow } from '@/data/hooks';
import type { BabySex } from '@/data/types';
import { parseISODate, toISODate } from '@/lib/time';

/** "Add another baby" (spec S-ONB-04, S-FAM-01). Starts from the current baby's birth date, for twins. */
export default function AddBaby() {
  const db = useSQLiteContext();
  const router = useRouter();
  const toast = useToast();
  const sibling = useBaby();
  const now = useNow(60_000);
  const [name, setName] = useState('');
  const [birth, setBirth] = useState(() => parseISODate(sibling.birthDate)?.getTime() ?? Date.now());
  const [sex, setSex] = useState<BabySex | null>(null);
  const busy = useRef(false);

  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      await addBaby(db, { name: name.trim(), birthDate: toISODate(new Date(birth)), sex });
      toast({ text: `Now showing ${name.trim()}` });
      router.back();
    } catch (err) {
      busy.current = false;
      console.warn('[joey] add baby failed', err);
      Alert.alert("Couldn't save", 'Please try again.');
    }
  };

  return (
    <Screen bottomPad={40}>
      <T size={24} weight="800">
        Add another baby
      </T>
      <T size={15} muted>
        Everyone in your family can see them, with the same access they have now.
      </T>
      <TextField label="Baby's first name" value={name} onChangeText={setName} autoCapitalize="words" maxLength={100} autoFocus />
      <Card style={{ paddingVertical: 2 }}>
        <TimeField label="Birth date" mode="date" value={birth} onChange={setBirth} maximum={now} last />
      </Card>
      <SectionLabel>Girl or boy</SectionLabel>
      <SexPicker value={sex} onChange={setSex} />
      <Button label="Add baby" big disabled={!name.trim()} onPress={save} />
      <Button label="Cancel" variant="ghost" onPress={() => router.back()} />
    </Screen>
  );
}
