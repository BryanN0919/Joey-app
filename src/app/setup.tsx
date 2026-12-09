import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, ChipGroup, Screen, SectionLabel, T } from '@/components/ui';
import { TimeField } from '@/components/TimeField';
import { useAuth } from '@/data/auth/AuthProvider';
import { setUpBaby } from '@/data/actions';
import { usePendingInvite } from '@/data/pendingInvite';
import { GENDERS, sexFromGender } from '@/lib/options';
import { toISODate } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

/**
 * S-ONB-04 (short version for step 1): baby's name, birth date and gender, plus your name.
 * Comes after sign-in. Notifications join the flow later.
 */
export default function Setup() {
  const db = useSQLiteContext();
  const { account } = useAuth();
  const { c } = useTheme();
  const router = useRouter();
  usePendingInvite();
  const [name, setName] = useState('');
  const [me, setMe] = useState('');
  const [birth, setBirth] = useState(() => Date.now());
  const [gender, setGender] = useState<(typeof GENDERS)[number]['value']>();
  const [saving, setSaving] = useState(false);

  const input = {
    minHeight: 52,
    borderWidth: 1,
    borderColor: c.chipOff,
    borderRadius: radius.input,
    paddingHorizontal: 14,
    fontFamily: fonts['700'],
    fontSize: 17,
    color: c.ink,
    backgroundColor: c.surface,
  } as const;

  const save = async () => {
    setSaving(true);
    try {
      await setUpBaby(db, me.trim() || 'You', account?.id ?? null, { name: name.trim(), birthDate: toISODate(new Date(birth)), sex: sexFromGender(gender) });
    } catch (err) {
      console.warn('[joey] setup failed', err);
      setSaving(false);
      Alert.alert("Couldn't save", 'Please try again.');
    }
  };

  // No navigation here: the root layout shows Home once the saved baby has loaded.

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen bottomPad={40}>
        <View style={{ gap: 6, marginTop: 24, marginBottom: 8 }}>
          <T size={44} weight="800" color={c.primary} style={{ letterSpacing: -1 }}>
            Joey
          </T>
          <T size={17} muted>
            Let's set up your little one. You can change this any time in More.
          </T>
        </View>

        <View style={{ gap: 8 }}>
          <SectionLabel>Baby's first name</SectionLabel>
          <TextInput value={name} onChangeText={setName} placeholder="e.g. Mia" placeholderTextColor={c.muted} autoCapitalize="words" accessibilityLabel="Baby's first name" style={input} />
        </View>

        <Card style={{ paddingVertical: 2 }}>
          <TimeField label="Birth date" mode="date" value={birth} onChange={setBirth} maximum={Date.now()} last />
        </Card>

        <View style={{ gap: 8 }}>
          <SectionLabel>Gender</SectionLabel>
          <ChipGroup options={GENDERS} value={gender} onChange={setGender} color={c.primary} />
        </View>

        <View style={{ gap: 8 }}>
          <SectionLabel>Your name</SectionLabel>
          <TextInput value={me} onChangeText={setMe} placeholder="Shown on entries you log" placeholderTextColor={c.muted} autoCapitalize="words" accessibilityLabel="Your name" style={input} />
        </View>

        <Button label={saving ? 'Saving…' : 'Continue'} big disabled={!name.trim() || saving} onPress={save} style={{ marginTop: 8 }} />
        <Button label="I have an invite" variant="ghost" disabled={saving} onPress={() => router.push('/join')} />
        <T size={12} muted style={{ textAlign: 'center' }}>
          Saved on this phone and works offline. Invite caregivers any time in More.
        </T>
      </Screen>
    </KeyboardAvoidingView>
  );
}
