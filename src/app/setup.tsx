import { useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, Screen, SectionLabel, T } from '@/components/ui';
import { SexPicker } from '@/components/SexPicker';
import { TimeField } from '@/components/TimeField';
import { useAuth } from '@/data/auth/AuthProvider';
import { setUpBaby } from '@/data/actions';
import { usePendingInvite } from '@/data/pendingInvite';
import { toISODate } from '@/lib/time';
import type { BabySex } from '@/data/types';
import { brandFor, useTheme } from '@/theme/theme';
import { brands } from '@/theme/tokens';
import { fonts, radius } from '@/theme/tokens';

/**
 * S-ONB-04 (short version for step 1): baby's name and birth date, plus your name.
 * Comes after sign-in. Notifications join the flow later.
 */
export default function Setup() {
  const db = useSQLiteContext();
  const { account } = useAuth();
  const { c, look, dark } = useTheme();
  const router = useRouter();
  usePendingInvite();
  const [name, setName] = useState('');
  const [me, setMe] = useState('');
  const [birth, setBirth] = useState(() => Date.now());
  const [sex, setSex] = useState<BabySex | null>(null);
  const [saving, setSaving] = useState(false);
  // Preview the girl / boy look as soon as it's picked; the whole app follows once saved.
  const brand = brandFor(sex, look);
  const accent = look === 'night' ? c.primary : brands[brand.key][dark ? 'dark' : 'light'].primary;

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
      await setUpBaby(db, me.trim() || 'You', account?.id ?? null, { name: name.trim(), birthDate: toISODate(new Date(birth)), sex });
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
          {brand.mascot ? <Image source={brand.mascot} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 150, height: 143, alignSelf: 'center' }} /> : null}
          <T size={44} weight="800" color={accent} style={{ letterSpacing: -1 }}>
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
          <SectionLabel>Girl or boy</SectionLabel>
          <SexPicker value={sex} onChange={setSex} />
          <T size={12} muted>
            Picks the kangaroo and colors for {name.trim() || 'your baby'}'s screens. Optional.
          </T>
        </View>

        <View style={{ gap: 8 }}>
          <SectionLabel>Your name</SectionLabel>
          <TextInput value={me} onChangeText={setMe} placeholder="Shown on entries you log" placeholderTextColor={c.muted} autoCapitalize="words" accessibilityLabel="Your name" style={input} />
        </View>

        <Button label={saving ? 'Saving…' : 'Continue'} big color={accent} disabled={!name.trim() || saving} onPress={save} style={{ marginTop: 8 }} />
        <Button label="I have an invite" variant="ghost" disabled={saving} onPress={() => router.push('/join')} />
        <T size={12} muted style={{ textAlign: 'center' }}>
          Saved on this phone and works offline. Invite caregivers any time in More.
        </T>
      </Screen>
    </KeyboardAvoidingView>
  );
}
