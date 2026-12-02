import { useState } from 'react';
import { KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, Screen, SectionLabel, T } from '@/components/ui';
import { TimeField } from '@/components/TimeField';
import { saveBaby, setSetting } from '@/data/repo';
import { toISODate } from '@/lib/time';
import { useTheme } from '@/theme/theme';
import { fonts, radius } from '@/theme/tokens';

/**
 * S-ONB-04 (short version for step 1): baby's name and birth date, plus your name.
 * The full onboarding flow (sign in, invites, notifications) arrives with accounts in step 2.
 */
export default function Setup() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { c } = useTheme();
  const [name, setName] = useState('');
  const [me, setMe] = useState('');
  const [birth, setBirth] = useState(() => Date.now());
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
    await setSetting(db, 'caregiverName', me.trim() || 'You');
    await saveBaby(db, { name: name.trim(), birthDate: toISODate(new Date(birth)) });
    router.replace('/');
  };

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
          <SectionLabel>Your name</SectionLabel>
          <TextInput value={me} onChangeText={setMe} placeholder="Shown on entries you log" placeholderTextColor={c.muted} autoCapitalize="words" accessibilityLabel="Your name" style={input} />
        </View>

        <Button label={saving ? 'Saving…' : 'Continue'} big disabled={!name.trim() || saving} onPress={save} style={{ marginTop: 8 }} />
        <T size={12} muted style={{ textAlign: 'center' }}>
          Everything is saved on this phone for now. Sharing with caregivers comes next.
        </T>
      </Screen>
    </KeyboardAvoidingView>
  );
}
