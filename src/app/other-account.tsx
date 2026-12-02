import { Alert } from 'react-native';
import { Button, Screen, T } from '@/components/ui';
import { useAuth } from '@/data/auth/AuthProvider';
import { useSync } from '@/data/sync/SyncProvider';
import { useTheme } from '@/theme/theme';

/** Someone else signed in on a phone that holds another account's data. Show none of it. */
export default function OtherAccount() {
  const { account, signOut } = useAuth();
  const { clearPhone } = useSync();
  const { c } = useTheme();
  return (
    <Screen bottomPad={40}>
      <T size={30} weight="800" style={{ marginTop: 24 }}>
        This phone is set up for another account
      </T>
      <T size={16} muted>
        {`You're signed in as ${account?.email ?? 'a different account'}. Sign out, then sign in with the account that was used here before.`}
      </T>
      <Button label="Sign out" big onPress={signOut} />
      <Button
        label="Remove the other account's data"
        variant="ghost"
        color={c.danger}
        onPress={() =>
          Alert.alert("Remove the other account's data?", "It's removed from this phone, and you're signed out. Anything that hadn't synced is lost for good.", [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Remove', style: 'destructive', onPress: clearPhone },
          ])
        }
      />
    </Screen>
  );
}
