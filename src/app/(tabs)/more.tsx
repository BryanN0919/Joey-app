import { SexPicker } from '@/components/SexPicker';
import { SampleDataCard } from '@/components/SampleDataCard';
import { Icon } from '@/components/Icon';
import { useEffect, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import Constants from 'expo-constants';
import { TimeField } from '@/components/TimeField';
import { useTabPad } from '@/components/TimerPill';
import { Button, Card, Row, Screen, SectionLabel, Segmented, T, ToggleRow } from '@/components/ui';
import { useApp, useBaby, useBabyNames, useMe } from '@/data/AppState';
import { useAuth } from '@/data/auth/AuthProvider';
import { syncText, useSync } from '@/data/sync/SyncProvider';
import { deleteAccount, deleteFamily } from '@/data/family';
import { allowNapReminders } from '@/data/napReminder';
import { removeBaby, renameMe, saveBaby, setSetting, soleFullFamilies } from '@/data/repo';
import { pendingCounts } from '@/data/sync/engine';
import { familyErrorText } from '@/lib/invites';
import { canManage } from '@/lib/permissions';
import { parseISODate, toISODate } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { fonts } from '@/theme/tokens';

/** More tab: baby profile, your name, family, account, preferences, deletion. Insights and Learn come later. */
export default function More() {
  const db = useSQLiteContext();
  const baby = useBaby();
  const { settings, babies } = useApp();
  const names = useBabyNames();
  const tabPad = useTabPad();
  const person = useMe();
  const myName = person.name;
  const manage = canManage(person);
  const router = useRouter();
  const { account } = useAuth();
  const sync = useSync();
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const [babyName, setBabyName] = useState(baby.name);
  const [me, setMe] = useState(myName);

  useEffect(() => setBabyName(baby.name), [baby.id, baby.name]);
  useEffect(() => setMe(myName), [myName]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      Alert.alert("Couldn't finish", familyErrorText(err));
    } finally {
      setBusy(false);
    }
  };
  const confirm = (title: string, text: string, label: string, then: () => void) =>
    Alert.alert(title, text, [
      { text: 'Cancel', style: 'cancel' },
      { text: label, style: 'destructive', onPress: then },
    ]);

  const askSignOut = () =>
    run(async () => {
      let left = await pendingCounts(db);
      if (left.waiting) {
        await sync.syncNow();
        left = await pendingCounts(db);
      }
      const unsent = left.waiting + left.refused;
      confirm(
        unsent ? 'Sign out and lose changes?' : 'Sign out?',
        unsent
          ? `${unsent} ${unsent === 1 ? "change hasn't" : "changes haven't"} synced and will be lost for good. Everything else comes back when you sign in again.`
          : "Your family's data is removed from this phone and comes back when you sign in again.",
        'Sign out',
        () => run(sync.clearPhone),
      );
    });

  const askRemoveBaby = () =>
    confirm(`Remove ${baby.name}?`, `This deletes ${baby.name}'s profile and every entry for everyone in the family. Your other children stay.`, 'Continue', () =>
      confirm('Are you sure?', "This can't be undone.", `Remove ${baby.name}`, () => run(() => removeBaby(db, baby.id))),
    );

  const askDeleteFamily = () =>
    confirm(`Delete all of ${names}'s data?`, `This deletes the whole family: ${names}'s profile${babies.length > 1 ? 's' : ''} and every entry for everyone in the family, and removes all caregivers.`, 'Continue', () =>
      confirm('Are you sure?', "This can't be undone.", 'Delete for everyone', () =>
        run(async () => {
          await sync.syncNow(); // a family made offline has to exist on the server first
          await deleteFamily(person.familyId);
          await sync.syncNow(); // this phone clears itself, like everyone else's
        }),
      ),
    );

  const askDeleteAccount = () =>
    run(async () => {
      await sync.syncNow();
      const wipe = await soleFullFamilies(db);
      const wiped = wipe.map((f) => f.babyName ?? 'your baby').join(' and ');
      confirm(
        'Delete your account?',
        wipe.length
          ? `Nobody else has full access to ${wiped}'s family, so all of that data is deleted for everyone in it. To keep it, give someone else full access first.`
          : 'You leave your family. What you logged stays with them, without your name.',
        'Continue',
        () => confirm('Are you sure?', "Your account is deleted and this phone is cleared. This can't be undone.", 'Delete account', () =>
          run(async () => {
            await deleteAccount(wipe.map((f) => f.familyId));
            await sync.clearPhone();
          }),
        ),
      );
    });

  const input = { flex: 1, minHeight: 48, textAlign: 'right' as const, fontFamily: fonts['800'], fontSize: 15, color: c.primary };
  const birth = parseISODate(baby.birthDate)?.getTime() ?? Date.now();

  return (
    <Screen bottomPad={tabPad}>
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
      <SexPicker value={baby.sex} disabled={!manage} onChange={(sex) => saveBaby(db, { id: baby.id, name: baby.name, birthDate: baby.birthDate, sex })} />
      <BornAt weeks={baby.weeksAtBirth} disabled={!manage} onChange={(weeksAtBirth) => saveBaby(db, { id: baby.id, name: baby.name, birthDate: baby.birthDate, weeksAtBirth })} />

      {manage || babies.length > 1 ? <Button label={babies.length < 2 ? 'Add another baby' : manage ? 'Switch or add a baby' : 'Switch baby'} variant="outline" onPress={() => router.push(babies.length > 1 ? '/baby/switch' : '/baby/add')} /> : null}

      <SectionLabel>Insights and keepsakes</SectionLabel>
      <Card style={{ paddingVertical: 2 }}>
        {(
          [
            ['chart', 'Insights', 'Trends, growth percentiles, milk stash', '/insights'],
            ['bell', 'Reminders', 'Feeds, medicine, visits, quiet hours', '/reminders'],
            ['file', 'Reports', 'PDF for the pediatrician, CSV export', '/report'],
            ['camera', 'Memories', 'Milestones and photos', '/memories'],
          ] as const
        ).map(([icon, label, hint, href], i) => (
          <Pressable key={href} accessibilityRole="button" accessibilityLabel={`${label}. ${hint}`} onPress={() => router.push(href)} style={{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
            <Icon name={icon} size={20} color={c.primary} strokeWidth={2.2} />
            <View style={{ flex: 1 }}>
              <T size={15} weight="800">
                {label}
              </T>
              <T size={12} muted>
                {hint}
              </T>
            </View>
            <Icon name="chevronRight" size={18} color={c.muted} strokeWidth={2.4} />
          </Pressable>
        ))}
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
        <Button label={busy ? 'Please wait…' : 'Sign out'} variant="outline" disabled={busy} onPress={askSignOut} />
      </Card>

      <SectionLabel>Preferences</SectionLabel>
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 8 }}>
          <T size={15}>Milk amounts</T>
          <Segmented
            value={settings.units}
            onChange={(v) => setSetting(db, 'units', v)}
            options={[
              { value: 'oz', label: 'oz' },
              { value: 'ml', label: 'ml' },
            ]}
          />
        </View>
        <View style={{ gap: 8 }}>
          <T size={15}>Weight</T>
          <Segmented
            value={settings.weight}
            onChange={(v) => setSetting(db, 'weight', v)}
            options={[
              { value: 'lb', label: 'lb + oz' },
              { value: 'kg', label: 'kg' },
            ]}
          />
        </View>
        <View style={{ gap: 8 }}>
          <T size={15}>Length</T>
          <Segmented
            value={settings.length}
            onChange={(v) => setSetting(db, 'length', v)}
            options={[
              { value: 'in', label: 'in' },
              { value: 'cm', label: 'cm' },
            ]}
          />
        </View>
        <View style={{ gap: 8 }}>
          <T size={15}>Temperature</T>
          <Segmented
            value={settings.temperature}
            onChange={(v) => setSetting(db, 'temperature', v)}
            options={[
              { value: 'F', label: '°F' },
              { value: 'C', label: '°C' },
            ]}
          />
        </View>
        <View style={{ gap: 8 }}>
          <T size={15}>Appearance</T>
          <Segmented
            value={settings.appearance}
            onChange={(v) => setSetting(db, 'appearance', v)}
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
          {settings.nightMode ? (
            <T size={13} muted>
              Night Mode is on and overrides this.
            </T>
          ) : null}
        </View>
        <View>
          <ToggleRow label="24-hour time" value={settings.use24h} onChange={(v) => setSetting(db, 'use24h', v)} color={c.primary} />
          <ToggleRow label="Night Mode" value={settings.nightMode} onChange={(v) => setSetting(db, 'nightMode', v)} color={c.primary} />
          <ToggleRow label="Celebration sounds" value={settings.sounds} onChange={(v) => setSetting(db, 'sounds', v)} color={c.primary} />
          <ToggleRow
            label="Nap window reminders"
            value={settings.napReminders}
            onChange={async (v) => (v ? (await allowNapReminders()) && setSetting(db, 'napReminders', true) : setSetting(db, 'napReminders', false))}
            color={c.primary}
            last
          />
        </View>
      </Card>

      {__DEV__ ? (
        <>
          <SectionLabel>Developer</SectionLabel>
          <SampleDataCard />
        </>
      ) : null}

      <SectionLabel>Your data</SectionLabel>
      <Card style={{ gap: 10 }}>
        <T size={14} muted>
          Saved on this phone so it works offline, and synced so your family can share it.
        </T>
        {manage && babies.length > 1 ? <Button label={`Remove ${baby.name}`} icon="trash" variant="outline" color={c.danger} disabled={busy} onPress={askRemoveBaby} /> : null}
        {manage ? <Button label={`Delete all of ${names}'s data`} icon="trash" variant="outline" color={c.danger} disabled={busy} onPress={askDeleteFamily} /> : null}
        <Button label="Delete my account" icon="trash" variant="outline" color={c.danger} disabled={busy} onPress={askDeleteAccount} />
      </Card>

      <T size={12} muted style={{ textAlign: 'center' }}>
        Joey {Constants.expoConfig?.version ?? ''} · General information only, not medical advice.
      </T>
    </Screen>
  );
}

/** Weeks of pregnancy at birth. Under 37 weeks, growth charts use adjusted age until 2 years. */
function BornAt({ weeks, disabled, onChange }: { weeks: number | null; disabled: boolean; onChange: (w: number | null) => void }) {
  const { c } = useTheme();
  const shown = weeks ?? 40;
  const step = (d: number) => {
    const next = Math.min(40, Math.max(22, shown + d));
    onChange(next >= 37 ? null : next);
  };
  const btn = (label: string, d: number, off: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={d < 0 ? 'Fewer weeks' : 'More weeks'}
      disabled={disabled || off}
      onPress={() => step(d)}
      style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: c.line, alignItems: 'center', justifyContent: 'center', opacity: disabled || off ? 0.35 : 1 }}
    >
      <T size={20} weight="800">
        {label}
      </T>
    </Pressable>
  );
  return (
    <Card style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T size={15}>Born at</T>
          <T size={12} muted>
            {weeks ? `${40 - weeks} weeks early: growth charts use adjusted age` : 'Full term (37 weeks or more)'}
          </T>
        </View>
        <Row gap={10}>
          {btn('−', weeks === null ? -4 : -1, shown <= 22)}
          <T size={16} weight="800" style={{ minWidth: 64, textAlign: 'center' }}>
            {weeks ? `${weeks} wk` : 'Full term'}
          </T>
          {btn('+', 1, weeks === null)}
        </Row>
      </Row>
    </Card>
  );
}

