import { useState } from 'react';
import { Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useToast } from '@/components/Toast';
import { Button, Card, Chip, IconButton, Row, Screen, SectionLabel, T } from '@/components/ui';
import { useApp, useBaby } from '@/data/AppState';
import { QUICK_ACTIONS } from '@/lib/quicklog';
import { useTheme } from '@/theme/theme';

/** Links for Siri, Shortcuts and the Back Tap / Action button: each one logs in a single step. */
export default function Shortcuts() {
  const router = useRouter();
  const toast = useToast();
  const { babies } = useApp();
  const shown = useBaby();
  const { c } = useTheme();
  const [babyId, setBabyId] = useState<string | null>(null); // null = whichever baby is showing
  const baby = babies.find((b) => b.id === babyId);

  const link = (action: string) => Linking.createURL('quick', { queryParams: { action, ...(baby ? { baby: baby.name } : {}) } });

  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/more'))} />
        <T size={24} weight="800">
          Siri and Shortcuts
        </T>
      </Row>

      <Card style={{ gap: 8 }}>
        <T size={15} weight="800">
          {Platform.OS === 'ios' ? 'Log without opening Joey' : 'Log in one step'}
        </T>
        {Platform.OS === 'ios' ? (
          <T size={14} muted>
            {'1. Copy a link below.\n2. Open the Shortcuts app, tap +, add the "Open URLs" action and paste the link.\n3. Name the shortcut, for example "Wet diaper".\n\nThen say "Hey Siri, wet diaper", or put the shortcut on the Action button, Back Tap or the home screen.'}
          </T>
        ) : (
          <T size={14} muted>
            Copy a link and add it to a home-screen shortcut or an Assistant routine that opens a link. Joey logs it and shows Undo.
          </T>
        )}
      </Card>

      {babies.length > 1 ? (
        <>
          <SectionLabel>For</SectionLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label={`Whoever is showing (${shown.name})`} selected={!baby} onPress={() => setBabyId(null)} color={c.primary} />
            {babies.map((b) => (
              <Chip key={b.id} label={b.name} selected={b.id === babyId} onPress={() => setBabyId(b.id)} color={c.primary} />
            ))}
          </View>
        </>
      ) : null}

      <SectionLabel>Links</SectionLabel>
      <Card style={{ paddingVertical: 2 }}>
        {QUICK_ACTIONS.map((a, i) => (
          <View key={a.action} style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, paddingVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <T size={15} weight="800">
                {a.label}
              </T>
              <T size={12} muted numberOfLines={1}>{`Say: "${a.siri}"`}</T>
            </View>
            <Button
              label="Copy link"
              variant="outline"
              onPress={async () => {
                await Clipboard.setStringAsync(link(a.action));
                toast({ text: `Link for "${a.label}" copied` });
              }}
            />
          </View>
        ))}
      </Card>
      <T size={12} muted>
        A link logs for the person signed in on this phone. If Joey is signed out, it opens the sign-in screen instead.
      </T>
    </Screen>
  );
}
