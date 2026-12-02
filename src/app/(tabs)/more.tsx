import { useEffect, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Constants from 'expo-constants';
import { TimeField } from '@/components/TimeField';
import { Button, Card, Row, Screen, SectionLabel, Segmented, T, ToggleRow } from '@/components/ui';
import { useApp, useBaby, useMe } from '@/data/AppState';
import { useAuth } from '@/data/auth/AuthProvider';
import { syncText, useSync } from '@/data/sync/SyncProvider';
import { deleteAllData, renameMe, saveBaby, setSetting } from '@/data/repo';
import { canManage } from '@/lib/permissions';
import { parseISODate, toISODate } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

/** More tab — for step 1: baby profile, your name, preferences, data. Insights, Learn, Family come later. */
export default function More() {
  const db = useSQLiteContext();
  const baby = useBaby();
  const { settings } = useApp();
  const person = useMe();
  const myName = person.name;
  const manage = canManage(person);
  const router = useRouter();
  const { account, signOut } = useAuth();
  const sync = useSync();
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
            editable={manage}
            onChangeText={setBabyName}
            onEndEditing={() => babyName.trim() && saveBaby(db, { id: baby.id, name: babyName.trim(), birthDate: baby.birthDate })}
            accessibilityLabel="Baby's name"
            style={input}
          />
        </Row>
        {manage ? (
          <TimeField label="Birth date" mode="date" value={birth} maximum={Date.now()} onChange={(t) => saveBaby(db, { id: baby.id, name: baby.name, birthDate: toISODate(new Date(t)) })} last />
        ) : (
          <Row style={{ minHeight: 52, justifyContent: 'space-between' }}>
            <T size={15}>Birth date</T>
            <T size={15} weight="800">
              {new Date(birth).toLocaleDateString()}
            </T>
          </Row>
        )}
      </Card>

      <SectionLabel>Family</SectionLabel>
      <Button label="Caregivers and invites" variant="outline" onPress={() => router.push('/family')} />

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
        <T size={14} muted>
          {syncText(sync) ?? 'Everything is synced.'}
        </T>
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
          Everything is saved on this phone, works offline, and syncs to your account. Deleting it from your account too comes in a later build.
        </T>
        <Button
          label="Remove data from this phone"
          icon="trash"
          variant="outline"
          color={c.danger}
          onPress={() =>
            Alert.alert('Remove data from this phone?', 'This also signs you out. Synced data stays in your account and comes back when you sign in.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Continue',
                style: 'destructive',
                onPress: () =>
                  Alert.alert('Are you sure?', sync.waiting + sync.refused ? `${sync.waiting + sync.refused} changes have not been synced and will be lost for good.` : 'Everything on this phone has been synced.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Remove',
                      style: 'destructive',
                      onPress: async () => {
                        await signOut(); // first, so a sync can't bring the data straight back
                        await deleteAllData(db);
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
