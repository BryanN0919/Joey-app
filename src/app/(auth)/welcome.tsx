import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/Icon';
import { Button, Row, Screen, T } from '@/components/ui';
import { cancelInvitePrompt, setPendingInvite } from '@/data/pendingInvite';
import { useTheme } from '@/theme/theme';

/** S-ONB-02 (one screen for now; the carousel comes later). */
export default function Welcome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { c, cat } = useTheme();
  return (
    <Screen scroll={false} bottomPad={insets.bottom + 24}>
      <View style={{ flex: 1, justifyContent: 'center', gap: 18 }}>
        <Row gap={10}>
          {(['sleep', 'breast', 'bottle', 'diaper'] as const).map((k) => (
            <View key={k} style={{ width: 60, height: 60, borderRadius: 20, backgroundColor: cat(k).tile, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={k} size={30} color={cat(k).icon} />
            </View>
          ))}
        </Row>
        <T size={56} weight="800" color={c.primary} style={{ letterSpacing: -1.5 }}>
          Joey
        </T>
        <T size={24} weight="800">
          Sleep, feeds and diapers, logged in one tap.
        </T>
        <T size={17} muted>
          Calm enough for 3 a.m., and it works offline.
        </T>
      </View>
      <Button
        label="Get started"
        big
        onPress={() => {
          cancelInvitePrompt();
          router.push('/sign-in');
        }}
      />
      <Button
        label="I have an invite"
        variant="ghost"
        onPress={() => {
          setPendingInvite(''); // asked for after signing in
          router.push('/sign-in');
        }}
      />
    </Screen>
  );
}
