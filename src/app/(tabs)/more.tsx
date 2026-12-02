import { useEffect, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import Constants from 'expo-constants';
import { TimeField } from '@/components/TimeField';
import { Button, Card, Row, Screen, SectionLabel, Segmented, T, ToggleRow } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { useAuth } from '@/data/auth/AuthProvider';
import { deleteAllData, renameMe, saveBaby, setSetting } from '@/data/repo';
import { parseISODate, toISODate } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

/** More tab — for step 1: baby profile, your name, preferences, data. Insights, Learn, Family come later. */
export default function More() {
  const db = useSQLiteContext();
  const baby = useBaby();
  const { settings } = useApp();
  const myName = useMe().name;
  const { account, signOut } = useAuth();
  const { c } = useTheme();
  const [babyName, setBabyName] = useState(baby.name);
  const [me, setMe] = useState(myName);

  useEffect(() => setBabyName(baby.name), [baby.name]);
  useEffect(() => setMe(myName), [myName]);

  const input = { flex: 1, minHeight: 48, textAlign: 'right' as const, fontFamily: fonts['800'], fontSize: 15, color: c.primary };
  const birth = parseISODate(baby.birthDate)?.getTime() ?? Date.now();

  return (
    <Screen bottomPad={200}>
      <T size={24} weight="800">
        More
      </T>

      <SectionLabel>Baby</SectionLabel>
      <Card style={{ paddingVertical: 2 }}>
        <Row style={{ minHeight: 52, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <T size={15}>Name</T>
          <TextInput
            value={babyName}
            onChangeText={setBabyName}
            onEndEditing={() => babyName.trim() && saveBaby(db, { id: baby.id, name: babyName.trim(), birthDate: baby.birthDate })}
            accessibilityLabel="Baby's name"
            style={input}
          />
        </Row>
        <TimeField label="Birth date" mode="date" value={birth} maximum={Date.now()} onChange={(t) => saveBaby(db, { id: baby.id, name: baby.name, birthDate: toISODate(new Date(t)) })} last />
      </Card>

      <SectionLabel>You</SectionLabel>
      <Card style={{ paddingVertical: 2 }}>
        <Row style={{ minHeight: 52 }}>
          <T size={15}>Your name</T>
          <TextInput value={me} onChangeText={setMe} onEndEditing={() => renameMe(db, me.trim() || 'You')} accessibilityLabel="Your name" style={input} />
        </Row>
      </Card>

      <SectionLabel>Account</SectionLabel>
      <Card style={{ gap: 10 }}>
        <T size={15}>{account?.email ?? 'Signed in'}</T>
        <Button
          label="Sign out"
          variant="outline"
          onPress={() =>
            Alert.alert('Sign out?', "This phone's entries stay here. Sign in again with the same account to see them.", [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out', onPress: signOut },
            ])
          }
        />
      </Card>

      <SectionLabel>Preferences</SectionLabel>
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 8 }}>
          <T size={15}>Units</T>
          <Segmented
            value={settings.units}
            onChange={(v) => setSetting(db, 'units', v)}
            options={[
              { value: 'oz', label: 'oz' },
              { value: 'ml', label: 'ml' },
            ]}
          />
        </View>
        <View>
          <ToggleRow label="24-hour time" value={settings.use24h} onChange={(v) => setSetting(db, 'use24h', v)} color={c.primary} />
          <ToggleRow label="Night Mode" value={settings.nightMode} onChange={(v) => setSetting(db, 'nightMode', v)} color={c.primary} last />
        </View>
      </Card>

      <SectionLabel>Your data</SectionLabel>
      <Card style={{ gap: 10 }}>
        <T size={14} muted>
          Everything is saved on this phone and works offline. Syncing and sharing with other caregivers (iPhone or Android) arrives in the next build.
        </T>
        <Button
          label="Delete all data"
          icon="trash"
          variant="outline"
          color={c.danger}
          onPress={() =>
            Alert.alert('Delete all data?', 'This removes every entry, timer and your baby profile from this phone.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Continue',
                style: 'destructive',
                onPress: () =>
                  Alert.alert('Are you sure?', 'This cannot be undone.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete everything',
                      style: 'destructive',
                      onPress: async () => {
                        await deleteAllData(db); // the root layout shows setup once the baby is gone
                      },
                    },
                  ]),
              },
            ])
          }
        />
      </Card>

      <T size={12} muted style={{ textAlign: 'center' }}>
        Joey {Constants.expoConfig?.version ?? ''} · General information only, not medical advice.
      </T>
    </Screen>
  );
}
