import { useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { Button, Card, Screen, T } from '@/components/ui';
import { useApp } from '@/data/AppState';
import { useAuth } from '@/data/auth/AuthProvider';
import { claimFamily } from '@/data/repo';

/** After the first sign-in on a phone that already has data: nothing is uploaded without a yes here. */
export default function Claim() {
  const db = useSQLiteContext();
  const { baby } = useApp();
  const { account, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const name = baby?.name ?? 'your baby';
  return (
    <Screen bottomPad={40}>
      <T size={30} weight="800" style={{ marginTop: 24 }}>
        {`Add ${name}'s data to your account?`}
      </T>
      <Card style={{ gap: 10 }}>
        <T size={16}>{`This phone already has entries for ${name}.`}</T>
        <T size={15} muted>
          {`If you continue, they will be uploaded to ${account?.email ?? 'your account'} when syncing is on, so you can share them with caregivers you invite. Nothing is deleted from this phone.`}
        </T>
      </Card>
      <Button
        label={busy ? 'Adding…' : 'Add to my account'}
        big
        disabled={busy || !account}
        onPress={async () => {
          if (!account) return;
          setBusy(true);
          await claimFamily(db, account.id).finally(() => setBusy(false));
        }}
      />
      <Button label="Not now, sign out" variant="ghost" disabled={busy} onPress={signOut} />
    </Screen>
  );
}
