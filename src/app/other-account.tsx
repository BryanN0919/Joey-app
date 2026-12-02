import { Button, Screen, T } from '@/components/ui';
import { useAuth } from '@/data/auth/AuthProvider';

/** Someone else signed in on a phone that holds another account's data. Show none of it. */
export default function OtherAccount() {
  const { account, signOut } = useAuth();
  return (
    <Screen bottomPad={40}>
      <T size={30} weight="800" style={{ marginTop: 24 }}>
        This phone is set up for another account
      </T>
      <T size={16} muted>
        {`You're signed in as ${account?.email ?? 'a different account'}. Sign out, then sign in with the account that was used here before.`}
      </T>
      <Button label="Sign out" big onPress={signOut} />
    </Screen>
  );
}
