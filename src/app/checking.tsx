import { ActivityIndicator, View } from 'react-native';
import { Button, Screen, T } from '@/components/ui';
import { useAuth } from '@/data/auth/AuthProvider';
import { useSync } from '@/data/sync/SyncProvider';
import { useTheme } from '@/theme/theme';

/** Just signed in on a phone with no data: see whether this account already has a family. */
export default function Checking() {
  const { status, syncNow } = useSync();
  const { signOut } = useAuth();
  const { c } = useTheme();
  const failed = status === 'offline' || status === 'error';
  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
        {failed ? (
          <>
            <T size={24} weight="800">
              {"Can't load your family yet"}
            </T>
            <T size={16} muted>
              {status === 'offline' ? 'Connect to the internet to finish signing in.' : 'Something went wrong. Joey will keep trying.'}
            </T>
            <Button label="Try again" big onPress={syncNow} />
            <Button label="Sign out" variant="ghost" onPress={signOut} />
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={c.primary} />
            <T size={16} muted style={{ textAlign: 'center' }}>
              Loading your family…
            </T>
          </>
        )}
      </View>
    </Screen>
  );
}
