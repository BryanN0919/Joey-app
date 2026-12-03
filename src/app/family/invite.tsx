import { useState } from 'react';
import { Share } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Card, ChipGroup, IconButton, Row, Screen, SectionLabel, T } from '@/components/ui';
import { useBabyNames, useMe } from '@/data/AppState';
import { createInvite } from '@/data/family';
import type { Permission } from '@/data/types';
import { familyErrorText, formatInviteCode, inviteMessage } from '@/lib/invites';
import { canManage, PERMISSIONS, ROLES, type Role } from '@/lib/permissions';
import { formatShortDate } from '@/lib/time';
import { useTheme } from '@/theme/theme';

/** S-FAM-03 Invite Caregiver. The code is shown once: the server keeps only a hash of it. */
export default function InviteCaregiver() {
  const router = useRouter();
  const names = useBabyNames();
  const me = useMe();
  const { c } = useTheme();
  const [role, setRole] = useState<Role>('parent');
  const [permission, setPermission] = useState<Permission>('log');
  const [invite, setInvite] = useState<{ code: string; expires_at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      setInvite(await createInvite(me.familyId, permission, role));
    } catch (err) {
      setError(familyErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen bottomPad={60}>
      <Row gap={12}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => router.back()} />
        <T size={24} weight="800">
          Invite a caregiver
        </T>
      </Row>
      {!canManage(me) ? (
        <T size={16} muted>
          Only caregivers with full access can invite people.
        </T>
      ) : invite ? (
        <>
          <Card style={{ gap: 8, alignItems: 'center', paddingVertical: 24 }}>
            <T size={14} muted>
              Invite code
            </T>
            <T size={32} weight="800" style={{ letterSpacing: 2 }}>
              {formatInviteCode(invite.code)}
            </T>
            <T size={14} muted style={{ textAlign: 'center' }}>
              {`Works once, until ${formatShortDate(invite.expires_at)}. Share it now: Joey can't show it again.`}
            </T>
          </Card>
          <Button label="Share invite" big onPress={() => Share.share({ message: inviteMessage(invite.code, names) }).catch(() => {})} />
          <Button label="Done" variant="ghost" onPress={() => router.back()} />
        </>
      ) : (
        <>
          <SectionLabel>Who are they?</SectionLabel>
          <ChipGroup options={ROLES} value={role} onChange={(v) => v && setRole(v)} color={c.primary} allowNone={false} />
          <SectionLabel>What can they do?</SectionLabel>
          <ChipGroup options={PERMISSIONS} value={permission} onChange={(v) => v && setPermission(v)} color={c.primary} allowNone={false} />
          <T size={14} muted>
            {PERMISSIONS.find((p) => p.value === permission)?.detail}
          </T>
          {error ? (
            <T size={14} color={c.danger}>
              {error}
            </T>
          ) : null}
          <Button label={busy ? 'Creating…' : 'Create invite'} big disabled={busy} onPress={create} />
        </>
      )}
    </Screen>
  );
}
