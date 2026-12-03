import { Image, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, T } from '@/components/ui';
import { useAuth } from '@/data/auth/AuthProvider';
import { cancelInvitePrompt, setPendingInvite } from '@/data/pendingInvite';
import { useTheme } from '@/theme/theme';

const ART = {
  light: { image: require('../../../assets/welcome-light.jpg'), ground: '#F9FBFD', button: '#243B6B', onButton: '#FFFFFF', link: '#243B6B' },
  dark: { image: require('../../../assets/welcome-dark.jpg'), ground: '#061323', button: '#F59A1B', onButton: '#0B1730', link: '#FFFFFF' },
};

/**
 * S-ONB-02 (one screen for now; the carousel comes later). The logo and tagline are part of the
 * artwork, which leaves its bottom fifth free for the buttons. Dark follows Joey's appearance setting.
 */
export default function Welcome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { dark, c } = useTheme();
  const { ended } = useAuth();
  const { width, height } = useWindowDimensions();
  const art = dark ? ART.dark : ART.light;
  return (
    <View style={{ flex: 1, backgroundColor: art.ground }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {/* Phones are narrower than the artwork, so only its sides are trimmed. Wider screens show all of it. */}
      <Image
        source={art.image}
        resizeMode={width / height > 0.6 ? 'contain' : 'cover'}
        accessibilityRole="image"
        accessibilityLabel="Joey. Your baby's journey, all in one place."
        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
      />
      <View style={{ flex: 1, justifyContent: 'flex-end', gap: 6, paddingHorizontal: 24, paddingBottom: Math.max(insets.bottom, 12) }}>
        {ended ? (
          <View accessibilityRole="alert" style={{ backgroundColor: c.surface, borderRadius: 16, padding: 14, marginBottom: 6 }}>
            <T size={15}>{"You've been signed out. Sign in with the same email to keep everything on this phone and sync again."}</T>
          </View>
        ) : null}
        <Button
          label={ended ? 'Sign in again' : 'Get started'}
          big
          color={art.button}
          textColor={art.onButton}
          onPress={() => {
            cancelInvitePrompt();
            router.push('/sign-in');
          }}
        />
        <Button
          label="I have an invite"
          variant="ghost"
          textColor={art.link}
          onPress={() => {
            setPendingInvite(''); // asked for after signing in
            router.push('/sign-in');
          }}
        />
      </View>
    </View>
  );
}
