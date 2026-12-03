import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { TextField } from '@/components/TextField';
import { Button, Card, ChipGroup, Screen, SectionLabel, T } from '@/components/ui';
import { useApp, useBabyNames } from '@/data/AppState';
import { acceptInvite, previewInvite, type InvitePreview } from '@/data/family';
import { clearPendingInvite } from '@/data/pendingInvite';
import { switchFamily } from '@/data/repo';
import { useSync } from '@/data/sync/SyncProvider';
import { cleanInviteCode, familyErrorText, formatInviteCode, INVITE_LENGTH } from '@/lib/invites';
import { PERMISSIONS, ROLES, type Role } from '@/lib/permissions';
import { useTheme } from '@/theme/theme';

/** S-ONB-10 Accept Invite: from a link, Welcome, setup or the Family screen. */
export default function Join() {
  const params = useLocalSearchParams<{ code?: string }>();
  const db = useSQLiteContext();
  const router = useRouter();
  const { baby, me } = useApp();
  const names = useBabyNames();
  const { syncNow } = useSync();
  const { c } = useTheme();
  const [code, setCode] = useState(() => cleanInviteCode(params.code ?? ''));
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [name, setName] = useState(me?.name ?? '');
  const [role, setRole] = useState<Role>('other');
  const [caregiverId] = useState(() => randomUUID()); // the same for every retry
  const [joined, setJoined] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => clearPendingInvite(), []);

  // Leave only once the new family is what Joey is showing.
  const shown = !!joined && baby?.familyId === joined;
  useEffect(() => {
    if (shown) router.dismissTo('/');
  }, [shown, router]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(familyErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const check = () =>
    run(async () => {
      const p = await previewInvite(code);
      setPreview(p);
      setRole(p.role);
    });

  const load = async (familyId: string) => {
    await syncNow();
    if (!(await switchFamily(db, familyId))) setError("You've joined, but the family hasn't downloaded yet. Check your connection and try again.");
  };

  const accept = () =>
    run(async () => {
      const familyId = await acceptInvite(code, caregiverId, name.trim(), role);
      setJoined(familyId);
      await load(familyId);
    });

  const errorText = error ? (
    <T size={14} color={c.danger}>
      {error}
    </T>
  ) : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen bottomPad={40}>
        <T size={30} weight="800" style={{ marginTop: 24 }}>
          {joined ? "You're in" : preview ? `Join ${preview.baby ?? 'this'}${preview.baby ? "'s" : ''} family` : 'Enter your invite code'}
        </T>
        {joined ? (
          <>
            <T size={16} muted>
              {busy ? 'Loading the family…' : 'Almost there.'}
            </T>
            {errorText}
            <Button label={busy ? 'Loading…' : 'Try again'} big disabled={busy} onPress={() => run(() => load(joined))} />
          </>
        ) : preview ? (
          <>
            <Card style={{ gap: 6 }}>
              <T size={16}>{`${preview.inviter ?? 'A caregiver'} invited you.`}</T>
              <T size={14} muted>
                {PERMISSIONS.find((p) => p.value === preview.permission)?.label}
              </T>
              {baby ? (
                <T size={14} muted>
                  {`${names}'s family stays separate. You can switch between them in More → Family.`}
                </T>
              ) : null}
            </Card>
            <TextField label="Your name" value={name} onChangeText={setName} placeholder="Shown on entries you log" autoCapitalize="words" maxLength={100} />
            <SectionLabel>You are</SectionLabel>
            <ChipGroup options={ROLES} value={role} onChange={(v) => v && setRole(v)} color={c.primary} allowNone={false} />
            {errorText}
            <Button label={busy ? 'Joining…' : 'Join'} big disabled={busy || !name.trim()} onPress={accept} />
          </>
        ) : (
          <>
            <T size={16} muted>
              The person who invited you can find it in the message they shared.
            </T>
            <TextField
              label="Invite code"
              value={formatInviteCode(code)}
              onChangeText={(v) => {
                setCode(cleanInviteCode(v));
                setError(null);
              }}
              error={error}
              placeholder="ABCDE-FGHJK"
              autoCapitalize="characters"
              autoCorrect={false}
              style={{ fontSize: 24, letterSpacing: 2, textAlign: 'center' }}
            />
            <Button label={busy ? 'Checking…' : 'Continue'} big disabled={busy || code.length !== INVITE_LENGTH} onPress={check} />
          </>
        )}
        {!joined ? <Button label="Not now" variant="ghost" disabled={busy} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} /> : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}
